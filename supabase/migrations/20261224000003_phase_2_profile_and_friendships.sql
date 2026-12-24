-- Phase 2: Profile, Payout Validation, and Friendship RPCs
-- Aligned with BACKEND_PRD.md Sections 4.3, 5.9, 7.10, 7.13

-- 1. Update authenticated user's profile and validated payout methods
create or replace function public.update_my_profile(
  p_username text default null,
  p_display_name text default null,
  p_avatar_url text default null,
  p_payment_info jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_current public.users%rowtype;
  v_username text;
  v_display_name text;
  v_avatar_url text;
  v_payment_info jsonb;
  v_item jsonb;
  v_default_count integer := 0;
  v_type text;
  v_qris_path text;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select * into v_current
  from public.users
  where id = v_uid and deleted_at is null
  for update;

  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_username := case
    when p_username is null then v_current.username
    else lower(btrim(p_username))
  end;

  if v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'INVALID_USERNAME: use 3-24 lowercase letters, numbers, or underscores'
      using errcode = '22023';
  end if;

  v_display_name := case
    when p_display_name is null then v_current.display_name
    else btrim(p_display_name)
  end;

  if char_length(v_display_name) < 1 or char_length(v_display_name) > 80 then
    raise exception 'INVALID_DISPLAY_NAME: must be between 1 and 80 characters'
      using errcode = '22023';
  end if;

  v_avatar_url := case
    when p_avatar_url is null then v_current.avatar_url
    when btrim(p_avatar_url) = '' then null
    else btrim(p_avatar_url)
  end;

  if v_avatar_url is not null and v_avatar_url !~ '^https://' then
    raise exception 'INVALID_AVATAR_URL: must use https://'
      using errcode = '22023';
  end if;

  v_payment_info := coalesce(p_payment_info, v_current.payment_info);

  if jsonb_typeof(v_payment_info) <> 'array' then
    raise exception 'INVALID_PAYMENT_INFO: must be a JSON array'
      using errcode = '22023';
  end if;

  if jsonb_array_length(v_payment_info) > 5 then
    raise exception 'INVALID_PAYMENT_INFO: maximum of 5 payout methods allowed'
      using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_payment_info)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'INVALID_PAYMENT_INFO: each payout method must be an object'
        using errcode = '22023';
    end if;

    v_type := coalesce(v_item ->> 'type', '');
    if v_type not in ('bank', 'ewallet', 'qris') then
      raise exception 'INVALID_PAYMENT_INFO: unsupported payout type'
        using errcode = '22023';
    end if;

    if coalesce(v_item ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'INVALID_PAYMENT_INFO: each payout method requires a valid UUID id'
        using errcode = '22023';
    end if;

    if jsonb_typeof(coalesce(v_item -> 'is_default', 'false'::jsonb)) <> 'boolean' then
      raise exception 'INVALID_PAYMENT_INFO: is_default must be a boolean'
        using errcode = '22023';
    end if;

    if jsonb_typeof(coalesce(v_item -> 'is_public', 'false'::jsonb)) <> 'boolean' then
      raise exception 'INVALID_PAYMENT_INFO: is_public must be a boolean'
        using errcode = '22023';
    end if;

    if coalesce((v_item ->> 'is_default')::boolean, false) then
      v_default_count := v_default_count + 1;
    end if;

    if v_type = 'qris' then
      v_qris_path := coalesce(btrim(v_item ->> 'qris_path'), '');
      if v_qris_path = '' or left(v_qris_path, char_length(v_uid::text) + 1) <> (v_uid::text || '/') then
        raise exception 'INVALID_PAYMENT_INFO: QRIS path must belong to your payout-qris folder'
          using errcode = '22023';
      end if;
    else
      if char_length(btrim(coalesce(v_item ->> 'provider', ''))) < 1
        or char_length(btrim(coalesce(v_item ->> 'provider', ''))) > 40
        or char_length(btrim(coalesce(v_item ->> 'account_number', ''))) < 3
        or char_length(btrim(coalesce(v_item ->> 'account_number', ''))) > 40
        or char_length(btrim(coalesce(v_item ->> 'account_name', ''))) < 1
        or char_length(btrim(coalesce(v_item ->> 'account_name', ''))) > 80
      then
        raise exception 'INVALID_PAYMENT_INFO: bank or e-wallet requires provider, account_number, and account_name'
          using errcode = '22023';
      end if;
    end if;
  end loop;

  if v_default_count > 1 then
    raise exception 'INVALID_PAYMENT_INFO: only one payout method can be default'
      using errcode = '22023';
  end if;

  update public.users
  set
    username = v_username,
    display_name = v_display_name,
    avatar_url = v_avatar_url,
    payment_info = v_payment_info
  where id = v_uid;

  return (
    select jsonb_build_object(
      'id', u.id,
      'username', u.username,
      'display_name', u.display_name,
      'avatar_url', u.avatar_url,
      'payment_info', u.payment_info,
      'updated_at', u.updated_at
    )
    from public.users u
    where u.id = v_uid
  );
exception
  when unique_violation then
    raise exception 'USERNAME_TAKEN: that username is already registered'
      using errcode = '23505';
end;
$$;

revoke all on function public.update_my_profile(text, text, text, jsonb) from public;
grant execute on function public.update_my_profile(text, text, text, jsonb) to authenticated;

-- 2. Prefix-only username search returning minimal public fields
create or replace function public.search_users(
  p_query text,
  p_limit integer default 20
)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean text;
  v_escaped text;
  v_limit integer;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  v_clean := lower(btrim(coalesce(p_query, '')));
  if char_length(v_clean) < 2 then
    return;
  end if;

  v_escaped := replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_');
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 20);

  return query
  select u.id, u.username, u.display_name, u.avatar_url
  from public.users u
  where u.id <> v_uid
    and u.deleted_at is null
    and u.username like (v_escaped || '%') escape '\'
  order by (u.username = v_clean) desc, u.username asc
  limit v_limit;
end;
$$;

revoke all on function public.search_users(text, integer) from public;
grant execute on function public.search_users(text, integer) to authenticated;

-- 3. List accepted friends and pending requests for the current user
create or replace function public.list_my_friends()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  return jsonb_build_object(
    'accepted', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'friendship_id', f.id,
          'user_id', u.id,
          'username', u.username,
          'display_name', u.display_name,
          'avatar_url', u.avatar_url,
          'created_at', f.created_at
        )
        order by u.display_name asc
      )
      from public.friendships f
      join public.users u
        on u.id = case when f.requester_id = v_uid then f.addressee_id else f.requester_id end
      where (f.requester_id = v_uid or f.addressee_id = v_uid)
        and f.status = 'accepted'
        and u.deleted_at is null
    ), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'friendship_id', f.id,
          'user_id', u.id,
          'username', u.username,
          'display_name', u.display_name,
          'avatar_url', u.avatar_url,
          'created_at', f.created_at
        )
        order by f.created_at desc
      )
      from public.friendships f
      join public.users u on u.id = f.requester_id
      where f.addressee_id = v_uid
        and f.status = 'pending'
        and u.deleted_at is null
    ), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'friendship_id', f.id,
          'user_id', u.id,
          'username', u.username,
          'display_name', u.display_name,
          'avatar_url', u.avatar_url,
          'created_at', f.created_at
        )
        order by f.created_at desc
      )
      from public.friendships f
      join public.users u on u.id = f.addressee_id
      where f.requester_id = v_uid
        and f.status = 'pending'
        and u.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.list_my_friends() from public;
grant execute on function public.list_my_friends() to authenticated;

-- 4. Send friend request (with daily limit and reverse-pending auto-accept)
create or replace function public.request_friendship(
  p_addressee_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_existing public.friendships%rowtype;
  v_recent_count integer;
  v_result public.friendships%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_addressee_id is null or p_addressee_id = v_uid then
    raise exception 'INVALID_ARGUMENT: cannot add yourself as a friend'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.users
    where id = p_addressee_id and deleted_at is null
  ) then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.friendships
  where least(requester_id, addressee_id) = least(v_uid, p_addressee_id)
    and greatest(requester_id, addressee_id) = greatest(v_uid, p_addressee_id)
  for update;

  if found then
    if v_existing.status = 'accepted' then
      raise exception 'ALREADY_FRIENDS' using errcode = '23505';
    elsif v_existing.addressee_id = v_uid then
      update public.friendships
      set status = 'accepted'
      where id = v_existing.id
      returning * into v_result;

      return jsonb_build_object(
        'friendship_id', v_result.id,
        'status', v_result.status,
        'auto_accepted', true
      );
    else
      raise exception 'FRIEND_REQUEST_EXISTS' using errcode = '23505';
    end if;
  end if;

  select count(*) into v_recent_count
  from public.friendships
  where requester_id = v_uid
    and created_at >= now() - interval '24 hours';

  if v_recent_count >= 20 then
    raise exception 'RATE_LIMITED: daily friend request limit reached'
      using errcode = 'P0001';
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_uid, p_addressee_id, 'pending')
  returning * into v_result;

  return jsonb_build_object(
    'friendship_id', v_result.id,
    'status', v_result.status,
    'auto_accepted', false
  );
end;
$$;

revoke all on function public.request_friendship(uuid) from public;
grant execute on function public.request_friendship(uuid) to authenticated;

-- 5. Accept or decline an incoming pending friend request (addressee only)
create or replace function public.respond_friendship(
  p_friendship_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.friendships%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select * into v_row
  from public.friendships
  where id = p_friendship_id
  for update;

  if not found then
    raise exception 'FRIENDSHIP_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_row.addressee_id <> v_uid then
    raise exception 'FORBIDDEN: only the recipient can respond to this request'
      using errcode = '42501';
  end if;

  if v_row.status <> 'pending' then
    raise exception 'CONFLICT: friend request is no longer pending'
      using errcode = '23505';
  end if;

  if p_accept then
    update public.friendships
    set status = 'accepted'
    where id = p_friendship_id
    returning * into v_row;

    return jsonb_build_object(
      'friendship_id', v_row.id,
      'status', v_row.status
    );
  end if;

  delete from public.friendships where id = p_friendship_id;

  return jsonb_build_object(
    'friendship_id', p_friendship_id,
    'status', 'declined'
  );
end;
$$;

revoke all on function public.respond_friendship(uuid, boolean) from public;
grant execute on function public.respond_friendship(uuid, boolean) to authenticated;

-- 6. Remove a friendship or cancel an outgoing request (either endpoint only)
create or replace function public.remove_friendship(
  p_friendship_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_deleted uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  delete from public.friendships
  where id = p_friendship_id
    and (requester_id = v_uid or addressee_id = v_uid)
  returning id into v_deleted;

  if v_deleted is null then
    raise exception 'FRIENDSHIP_NOT_FOUND' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'friendship_id', v_deleted,
    'removed', true
  );
end;
$$;

revoke all on function public.remove_friendship(uuid) from public;
grant execute on function public.remove_friendship(uuid) to authenticated;
