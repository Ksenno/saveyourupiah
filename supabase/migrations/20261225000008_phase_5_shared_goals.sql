-- Phase 5: Shared Goals RPCs, Invite Rate Limiting, Streak Aggregation, and Realtime Publication
-- Aligned with BACKEND_PRD.md Sections 3, 4, 7.11, 8, 9, 11, 12, and 14 (Phase 5)

-- =============================================================================
-- 0. Schema adjustments for Phase 5 Shared Goals
-- =============================================================================

-- Widen shared_goals.title upper bound to 120 chars to match create_shared_goal validation (3..120)
alter table public.shared_goals
  drop constraint if exists shared_goals_title_check;
alter table public.shared_goals
  add constraint shared_goals_title_check
  check (char_length(btrim(title)) between 1 and 120);

-- Add optional bounded note column to goal_contributions (<= 280 chars)
alter table public.goal_contributions
  add column if not exists note text null;
alter table public.goal_contributions
  drop constraint if exists goal_contributions_note_check;
alter table public.goal_contributions
  add constraint goal_contributions_note_check
  check (note is null or char_length(btrim(note)) <= 280);

-- Grant SELECT on the new safe note column (proof_image_path remains excluded)
grant select (note) on public.goal_contributions to authenticated;

-- Widen rejection_reason upper bound to 300 chars to match review_goal_contribution validation (1..300)
alter table public.goal_contributions
  drop constraint if exists contribution_state_fields;
alter table public.goal_contributions
  add constraint contribution_state_fields check (
    (status = 'pending' and confirmed_by is null and confirmed_at is null and rejection_reason is null)
    or
    (status = 'confirmed' and confirmed_by is not null and confirmed_at is not null and rejection_reason is null)
    or
    (status = 'rejected' and confirmed_by is not null and confirmed_at is not null
      and rejection_reason is not null and char_length(btrim(rejection_reason)) between 1 and 300)
  );

-- =============================================================================
-- 1. Private helpers & invite join rate-limit table
-- =============================================================================

-- Server-only invite join rate-limit state (10 attempts/minute/user).
-- Stores only user_id and counters, NEVER raw invite codes.
create table if not exists private.goal_invite_rate_limits (
  user_id uuid primary key,
  window_start timestamptz not null,
  attempt_count integer not null check (attempt_count >= 0),
  updated_at timestamptz not null default now()
);

revoke all on table private.goal_invite_rate_limits from public, anon, authenticated;

-- Validate transfer-proofs storage object path:
-- <goal_id>/<user_id>/<filename>.(jpg|jpeg|png|webp), no '..', no leading '/', no '\'
create or replace function private.is_valid_goal_proof_path(
  p_goal_id uuid,
  p_user_id uuid,
  p_path text
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_prefix text;
  v_filename text;
begin
  if p_goal_id is null or p_user_id is null or p_path is null then
    return false;
  end if;

  if left(p_path, 1) = '/'
    or position('..' in p_path) > 0
    or position('\' in p_path) > 0
  then
    return false;
  end if;

  v_prefix := p_goal_id::text || '/' || p_user_id::text || '/';
  if left(p_path, char_length(v_prefix)) <> v_prefix then
    return false;
  end if;

  v_filename := substr(p_path, char_length(v_prefix) + 1);
  if v_filename = '' or position('/' in v_filename) > 0 then
    return false;
  end if;

  return v_filename ~* '^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp)$';
end;
$$;

revoke all on function private.is_valid_goal_proof_path(uuid, uuid, text) from public, anon, authenticated;

-- Validate payout-qris storage object path scoped to owner:
-- <user_id>/<filename>.(jpg|jpeg|png|webp), no '..', no leading '/', no '\'
create or replace function private.is_valid_user_qris_path(
  p_user_id uuid,
  p_path text
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_prefix text;
  v_rest text;
begin
  if p_user_id is null or p_path is null then
    return false;
  end if;

  if left(p_path, 1) = '/'
    or position('..' in p_path) > 0
    or position('\' in p_path) > 0
  then
    return false;
  end if;

  v_prefix := p_user_id::text || '/';
  if left(p_path, char_length(v_prefix)) <> v_prefix then
    return false;
  end if;

  v_rest := substr(p_path, char_length(v_prefix) + 1);
  if v_rest = '' or position('/' in v_rest) > 0 then
    return false;
  end if;

  return v_rest ~* '^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp)$';
end;
$$;

revoke all on function private.is_valid_user_qris_path(uuid, text) from public, anon, authenticated;

-- Compute consecutive ISO-week streak ending at current week or previous week.
-- Input week Mondays must already be truncated in the target timezone (Asia/Makassar).
create or replace function private.compute_consecutive_iso_weeks(
  p_week_mondays date[],
  p_current_week_monday date
)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_anchor date;
  v_expected date;
  v_streak integer := 0;
  v_w date;
begin
  if p_week_mondays is null or array_length(p_week_mondays, 1) is null then
    return 0;
  end if;

  if p_current_week_monday = any(p_week_mondays) then
    v_anchor := p_current_week_monday;
  elsif (p_current_week_monday - 7) = any(p_week_mondays) then
    v_anchor := p_current_week_monday - 7;
  else
    return 0;
  end if;

  v_expected := v_anchor;
  for v_w in
    select sub.w
    from (
      select distinct unnest(p_week_mondays) as w
    ) sub
    where sub.w <= v_anchor
    order by sub.w desc
  loop
    if v_w = v_expected then
      v_streak := v_streak + 1;
      v_expected := v_expected - 7;
    else
      exit;
    end if;
  end loop;

  return v_streak;
end;
$$;

revoke all on function private.compute_consecutive_iso_weeks(date[], date) from public, anon, authenticated;

-- =============================================================================
-- 2. RPC: public.create_shared_goal
-- =============================================================================

create or replace function public.create_shared_goal(
  p_title text,
  p_target_amount bigint,
  p_mode text,
  p_deadline timestamptz default null,
  p_payment_destination jsonb default null,
  p_personal_target bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text;
  v_mode public.goal_mode;
  v_personal_target bigint := coalesce(p_personal_target, 0);
  v_clean_dest jsonb := '{}'::jsonb;
  v_dest_type text;
  v_provider text;
  v_account_number text;
  v_account_name text;
  v_qris_path text;
  v_invite_code text;
  v_invite_hash bytea;
  v_goal_id uuid;
  v_created_at timestamptz;
  v_treasurer_id uuid;
  v_creator_role public.goal_role;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.users u
    where u.id = v_uid
      and u.deleted_at is null
  ) then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_title := btrim(coalesce(p_title, ''));
  if char_length(v_title) < 3 or char_length(v_title) > 120 then
    raise exception 'INVALID_ARGUMENT: goal title must be 3-120 characters'
      using errcode = '22023';
  end if;

  if p_target_amount is null or p_target_amount <= 0 then
    raise exception 'INVALID_ARGUMENT: target_amount must be greater than zero'
      using errcode = '22023';
  end if;

  if v_personal_target < 0 then
    raise exception 'INVALID_ARGUMENT: personal_target must be non-negative'
      using errcode = '22023';
  end if;

  if p_mode is null or p_mode not in ('treasurer', 'self_managed') then
    raise exception 'INVALID_ARGUMENT: mode must be treasurer or self_managed'
      using errcode = '22023';
  end if;

  v_mode := p_mode::public.goal_mode;

  if v_mode = 'self_managed' then
    if p_payment_destination is not null and p_payment_destination <> '{}'::jsonb then
      raise exception 'INVALID_ARGUMENT: payment_destination is not allowed in self_managed mode'
        using errcode = '22023';
    end if;
    v_clean_dest := '{}'::jsonb;
    v_treasurer_id := null;
    v_creator_role := 'admin'::public.goal_role;
  else
    v_treasurer_id := v_uid;
    v_creator_role := 'treasurer'::public.goal_role;

    if p_payment_destination is null or p_payment_destination = '{}'::jsonb then
      v_clean_dest := '{}'::jsonb;
    else
      if jsonb_typeof(p_payment_destination) <> 'object' then
        raise exception 'INVALID_ARGUMENT: payment_destination must be a JSON object'
          using errcode = '22023';
      end if;

      v_dest_type := coalesce(p_payment_destination ->> 'type', '');
      if v_dest_type not in ('bank', 'ewallet', 'qris') then
        raise exception 'INVALID_ARGUMENT: payment_destination.type must be bank, ewallet, or qris'
          using errcode = '22023';
      end if;

      if v_dest_type = 'qris' then
        v_qris_path := btrim(coalesce(p_payment_destination ->> 'qris_path', ''));
        if not private.is_valid_user_qris_path(v_uid, v_qris_path) then
          raise exception 'INVALID_ARGUMENT: payment_destination.qris_path must belong to your payout-qris folder'
            using errcode = '22023';
        end if;

        v_clean_dest := jsonb_build_object(
          'type', 'qris',
          'qris_path', v_qris_path
        );

        v_provider := nullif(btrim(coalesce(p_payment_destination ->> 'provider', '')), '');
        if v_provider is not null then
          if char_length(v_provider) > 40 then
            raise exception 'INVALID_ARGUMENT: payment_destination.provider exceeds 40 characters'
              using errcode = '22023';
          end if;
          v_clean_dest := v_clean_dest || jsonb_build_object('provider', v_provider);
        end if;

        v_account_name := nullif(btrim(coalesce(p_payment_destination ->> 'account_name', '')), '');
        if v_account_name is not null then
          if char_length(v_account_name) > 80 then
            raise exception 'INVALID_ARGUMENT: payment_destination.account_name exceeds 80 characters'
              using errcode = '22023';
          end if;
          v_clean_dest := v_clean_dest || jsonb_build_object('account_name', v_account_name);
        end if;
      else
        v_provider := btrim(coalesce(p_payment_destination ->> 'provider', ''));
        v_account_number := btrim(coalesce(p_payment_destination ->> 'account_number', ''));
        v_account_name := btrim(coalesce(p_payment_destination ->> 'account_name', ''));

        if char_length(v_provider) < 1 or char_length(v_provider) > 40
          or char_length(v_account_number) < 3 or char_length(v_account_number) > 40
          or char_length(v_account_name) < 1 or char_length(v_account_name) > 80
        then
          raise exception 'INVALID_ARGUMENT: bank or ewallet payment_destination requires valid provider, account_number, and account_name'
            using errcode = '22023';
        end if;

        v_clean_dest := jsonb_build_object(
          'type', v_dest_type,
          'provider', v_provider,
          'account_number', v_account_number,
          'account_name', v_account_name
        );
      end if;
    end if;
  end if;

  -- Generate 24-byte random base64url (32 chars, no padding) invite code and SHA-256 hash
  v_invite_code := replace(
    translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'),
    E'\n',
    ''
  );
  v_invite_hash := extensions.digest(convert_to(v_invite_code, 'UTF8'), 'sha256');

  insert into public.shared_goals (
    created_by,
    title,
    target_amount,
    mode,
    treasurer_user_id,
    payment_destination,
    invite_code,
    invite_code_hash,
    deadline,
    is_active
  )
  values (
    v_uid,
    v_title,
    p_target_amount,
    v_mode,
    v_treasurer_id,
    v_clean_dest,
    v_invite_code,
    v_invite_hash,
    p_deadline,
    true
  )
  returning id, created_at into v_goal_id, v_created_at;

  insert into public.goal_members (
    goal_id,
    user_id,
    role,
    is_admin,
    personal_target
  )
  values (
    v_goal_id,
    v_uid,
    v_creator_role,
    true,
    v_personal_target
  );

  return jsonb_build_object(
    'goal_id', v_goal_id,
    'title', v_title,
    'mode', v_mode::text,
    'target_amount', p_target_amount::text,
    'invite_code', v_invite_code,
    'deadline', p_deadline,
    'created_at', v_created_at
  );
end;
$$;

revoke all on function public.create_shared_goal(text, bigint, text, timestamptz, jsonb, bigint) from public, anon;
grant execute on function public.create_shared_goal(text, bigint, text, timestamptz, jsonb, bigint) to authenticated;

-- =============================================================================
-- 3. RPCs: public.get_goal_invite_code & public.rotate_goal_invite_code
-- =============================================================================

create or replace function public.get_goal_invite_code(
  p_goal_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite_code text;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_goal_id is null then
    raise exception 'INVALID_ARGUMENT: goal_id is required' using errcode = '22023';
  end if;

  select g.invite_code
  into v_invite_code
  from public.shared_goals g
  where g.id = p_goal_id;

  if not found then
    raise exception 'NOT_FOUND: goal not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.goal_members gm
    where gm.goal_id = p_goal_id
      and gm.user_id = v_uid
      and gm.is_admin = true
      and gm.left_at is null
  ) then
    raise exception 'ADMIN_REQUIRED: only an active goal admin can access the invite code'
      using errcode = '42501';
  end if;

  return jsonb_build_object(
    'goal_id', p_goal_id,
    'invite_code', v_invite_code
  );
end;
$$;

revoke all on function public.get_goal_invite_code(uuid) from public, anon;
grant execute on function public.get_goal_invite_code(uuid) to authenticated;

create or replace function public.rotate_goal_invite_code(
  p_goal_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_new_code text;
  v_new_hash bytea;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_goal_id is null then
    raise exception 'INVALID_ARGUMENT: goal_id is required' using errcode = '22023';
  end if;

  perform 1
  from public.shared_goals g
  where g.id = p_goal_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: goal not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.goal_members gm
    where gm.goal_id = p_goal_id
      and gm.user_id = v_uid
      and gm.is_admin = true
      and gm.left_at is null
  ) then
    raise exception 'ADMIN_REQUIRED: only an active goal admin can rotate the invite code'
      using errcode = '42501';
  end if;

  v_new_code := replace(
    translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'),
    E'\n',
    ''
  );
  v_new_hash := extensions.digest(convert_to(v_new_code, 'UTF8'), 'sha256');

  update public.shared_goals
  set
    invite_code = v_new_code,
    invite_code_hash = v_new_hash
  where id = p_goal_id;

  return jsonb_build_object(
    'goal_id', p_goal_id,
    'invite_code', v_new_code
  );
end;
$$;

revoke all on function public.rotate_goal_invite_code(uuid) from public, anon;
grant execute on function public.rotate_goal_invite_code(uuid) to authenticated;

-- =============================================================================
-- 4. RPC: public.join_goal_by_invite_code
-- =============================================================================

create or replace function public.join_goal_by_invite_code(
  p_invite_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := now();
  v_limit constant integer := 10;
  v_window constant interval := interval '60 seconds';
  v_rate_row private.goal_invite_rate_limits%rowtype;
  v_code text;
  v_code_hash bytea;
  v_goal record;
  v_existing_member_id uuid;
  v_existing_left_at timestamptz;
  v_active_count integer;
  v_joined_at timestamptz;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.users u
    where u.id = v_uid
      and u.deleted_at is null
  ) then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Enforce 10 attempts/minute/user rate limit backed by private.goal_invite_rate_limits
  delete from private.goal_invite_rate_limits
  where updated_at < (v_now - interval '10 minutes');

  select *
  into v_rate_row
  from private.goal_invite_rate_limits
  where user_id = v_uid
  for update;

  if not found then
    insert into private.goal_invite_rate_limits (
      user_id,
      window_start,
      attempt_count,
      updated_at
    )
    values (
      v_uid,
      v_now,
      1,
      v_now
    )
    on conflict (user_id) do update
      set
        window_start = case
          when private.goal_invite_rate_limits.window_start + v_window <= v_now
            then v_now
          else private.goal_invite_rate_limits.window_start
        end,
        attempt_count = case
          when private.goal_invite_rate_limits.window_start + v_window <= v_now
            then 1
          else private.goal_invite_rate_limits.attempt_count + 1
        end,
        updated_at = v_now
    returning * into v_rate_row;

    if v_rate_row.attempt_count > v_limit then
      return jsonb_build_object(
        'ok', false,
        'error_code', 'RATE_LIMITED'
      );
    end if;
  elsif v_rate_row.window_start + v_window <= v_now then
    update private.goal_invite_rate_limits
    set
      window_start = v_now,
      attempt_count = 1,
      updated_at = v_now
    where user_id = v_uid;
  elsif v_rate_row.attempt_count >= v_limit then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'RATE_LIMITED'
    );
  else
    update private.goal_invite_rate_limits
    set
      attempt_count = v_rate_row.attempt_count + 1,
      updated_at = v_now
    where user_id = v_uid;
  end if;

  v_code := btrim(coalesce(p_invite_code, ''));
  if v_code = '' or v_code !~ '^[A-Za-z0-9_-]{32}$' then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INVITE_INVALID'
    );
  end if;

  v_code_hash := extensions.digest(convert_to(v_code, 'UTF8'), 'sha256');

  select g.id, g.title, g.mode, g.target_amount
  into v_goal
  from public.shared_goals g
  where g.invite_code_hash = v_code_hash
    and g.is_active = true
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INVITE_INVALID'
    );
  end if;

  select gm.id, gm.left_at
  into v_existing_member_id, v_existing_left_at
  from public.goal_members gm
  where gm.goal_id = v_goal.id
    and gm.user_id = v_uid
  for update;

  if v_existing_member_id is not null and v_existing_left_at is null then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'ALREADY_MEMBER'
    );
  end if;

  select count(*)::integer
  into v_active_count
  from public.goal_members gm
  where gm.goal_id = v_goal.id
    and gm.left_at is null;

  if v_active_count >= 50 then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'GOAL_MEMBER_LIMIT_REACHED'
    );
  end if;

  if v_existing_member_id is not null then
    update public.goal_members
    set
      role = 'member'::public.goal_role,
      is_admin = false,
      joined_at = now(),
      left_at = null
    where id = v_existing_member_id
    returning joined_at into v_joined_at;
  else
    insert into public.goal_members (
      goal_id,
      user_id,
      role,
      is_admin,
      personal_target
    )
    values (
      v_goal.id,
      v_uid,
      'member'::public.goal_role,
      false,
      0
    )
    returning joined_at into v_joined_at;
  end if;

  return jsonb_build_object(
    'ok', true,
    'goal_id', v_goal.id,
    'title', v_goal.title,
    'mode', v_goal.mode::text,
    'target_amount', v_goal.target_amount::text,
    'joined_at', v_joined_at
  );
end;
$$;

revoke all on function public.join_goal_by_invite_code(text) from public, anon;
grant execute on function public.join_goal_by_invite_code(text) to authenticated;

-- =============================================================================
-- 5. RPC: public.create_goal_contribution
-- =============================================================================

create or replace function public.create_goal_contribution(
  p_goal_id uuid,
  p_amount bigint,
  p_proof_image_path text default null,
  p_note text default null,
  p_contribution_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ctx record;
  v_proof_path text;
  v_note text;
  v_status public.contribution_status;
  v_confirmed_by uuid;
  v_confirmed_at timestamptz;
  v_contrib_id uuid;
  v_out_id uuid;
  v_created_at timestamptz;
  v_out_confirmed_at timestamptz;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_goal_id is null then
    raise exception 'INVALID_ARGUMENT: goal_id is required' using errcode = '22023';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_ARGUMENT: amount must be greater than zero' using errcode = '22023';
  end if;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if v_note is not null and char_length(v_note) > 280 then
    raise exception 'INVALID_ARGUMENT: note must be at most 280 characters'
      using errcode = '22023';
  end if;

  select gm.id as member_id, g.mode, g.is_active
  into v_ctx
  from public.goal_members gm
  join public.shared_goals g on g.id = gm.goal_id
  where gm.goal_id = p_goal_id
    and gm.user_id = v_uid
    and gm.left_at is null;

  if not found then
    raise exception 'GOAL_NOT_MEMBER' using errcode = '42501';
  end if;

  if not v_ctx.is_active then
    raise exception 'GOAL_INACTIVE: goal is no longer active' using errcode = 'P0001';
  end if;

  v_proof_path := nullif(btrim(coalesce(p_proof_image_path, '')), '');

  if v_ctx.mode = 'treasurer' then
    if v_proof_path is null then
      raise exception 'INVALID_ARGUMENT: proof_image_path is required in treasurer mode'
        using errcode = '22023';
    end if;

    if not private.is_valid_goal_proof_path(p_goal_id, v_uid, v_proof_path) then
      raise exception 'INVALID_ARGUMENT: proof_image_path must match <goal_id>/<user_id>/<filename>.(jpg|jpeg|png|webp)'
        using errcode = '22023';
    end if;

    v_status := 'pending'::public.contribution_status;
    v_confirmed_by := null;
    v_confirmed_at := null;
  else
    if v_proof_path is not null
      and not private.is_valid_goal_proof_path(p_goal_id, v_uid, v_proof_path)
    then
      raise exception 'INVALID_ARGUMENT: proof_image_path must match <goal_id>/<user_id>/<filename>.(jpg|jpeg|png|webp)'
        using errcode = '22023';
    end if;

    v_status := 'confirmed'::public.contribution_status;
    v_confirmed_by := v_uid;
    v_confirmed_at := now();
  end if;

  v_contrib_id := coalesce(p_contribution_id, gen_random_uuid());

  insert into public.goal_contributions (
    id,
    goal_id,
    member_id,
    amount,
    proof_image_path,
    note,
    status,
    confirmed_by,
    confirmed_at
  )
  values (
    v_contrib_id,
    p_goal_id,
    v_ctx.member_id,
    p_amount,
    v_proof_path,
    v_note,
    v_status,
    v_confirmed_by,
    v_confirmed_at
  )
  returning id, created_at, confirmed_at
  into v_out_id, v_created_at, v_out_confirmed_at;

  return jsonb_build_object(
    'id', v_out_id,
    'goal_id', p_goal_id,
    'amount', p_amount::text,
    'status', v_status::text,
    'proof_image_path', v_proof_path,
    'created_at', v_created_at,
    'confirmed_at', v_out_confirmed_at
  );
end;
$$;

revoke all on function public.create_goal_contribution(uuid, bigint, text, text, uuid) from public, anon;
grant execute on function public.create_goal_contribution(uuid, bigint, text, text, uuid) to authenticated;

-- =============================================================================
-- 6. RPC: public.review_goal_contribution
-- =============================================================================

create or replace function public.review_goal_contribution(
  p_contribution_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_contrib record;
  v_goal record;
  v_reason text;
  v_new_status public.contribution_status;
  v_now timestamptz;
  v_updated integer;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_contribution_id is null then
    raise exception 'INVALID_ARGUMENT: contribution_id is required' using errcode = '22023';
  end if;

  if p_decision is null or p_decision not in ('confirm', 'reject') then
    raise exception 'INVALID_ARGUMENT: decision must be confirm or reject'
      using errcode = '22023';
  end if;

  if p_decision = 'reject' then
    v_reason := btrim(coalesce(p_rejection_reason, ''));
    if char_length(v_reason) < 1 or char_length(v_reason) > 300 then
      raise exception 'INVALID_ARGUMENT: rejection_reason must be 1-300 characters'
        using errcode = '22023';
    end if;
    v_new_status := 'rejected'::public.contribution_status;
  else
    v_reason := null;
    v_new_status := 'confirmed'::public.contribution_status;
  end if;

  select c.id, c.goal_id, c.status
  into v_contrib
  from public.goal_contributions c
  where c.id = p_contribution_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: contribution not found' using errcode = 'P0002';
  end if;

  select g.id, g.mode, g.treasurer_user_id
  into v_goal
  from public.shared_goals g
  where g.id = v_contrib.goal_id;

  -- Sole current treasurer who is an active member only (non-treasurer admins rejected)
  if v_goal.mode <> 'treasurer'
    or v_goal.treasurer_user_id is distinct from v_uid
    or not exists (
      select 1
      from public.goal_members gm
      where gm.goal_id = v_goal.id
        and gm.user_id = v_uid
        and gm.left_at is null
    )
  then
    raise exception 'TREASURER_REQUIRED' using errcode = '42501';
  end if;

  v_now := now();

  update public.goal_contributions
  set
    status = v_new_status,
    confirmed_by = v_uid,
    confirmed_at = v_now,
    rejection_reason = v_reason
  where id = p_contribution_id
    and status = 'pending';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'CONTRIBUTION_ALREADY_REVIEWED' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', p_contribution_id,
    'goal_id', v_contrib.goal_id,
    'status', v_new_status::text,
    'confirmed_by', v_uid,
    'confirmed_at', v_now,
    'rejection_reason', v_reason
  );
end;
$$;

revoke all on function public.review_goal_contribution(uuid, text, text) from public, anon;
grant execute on function public.review_goal_contribution(uuid, text, text) to authenticated;

-- =============================================================================
-- 7. RPC: public.list_my_shared_goals
-- =============================================================================

create or replace function public.list_my_shared_goals()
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

  return coalesce((
    select jsonb_agg(goal_json order by goal_created_at desc, goal_id asc)
    from (
      select
        g.id as goal_id,
        g.created_at as goal_created_at,
        jsonb_build_object(
          'id', g.id,
          'title', g.title,
          'mode', g.mode::text,
          'target_amount', g.target_amount::text,
          'confirmed_total', trunc(coalesce(agg.confirmed_total, 0))::text,
          'progress_percent', least(
            100,
            greatest(
              0,
              floor((coalesce(agg.confirmed_total, 0) * 100) / g.target_amount::numeric)::integer
            )
          ),
          'member_count', coalesce(mc.member_count, 0),
          'pending_count', case
            when g.mode = 'treasurer' and g.treasurer_user_id = v_uid
              then coalesce(agg.pending_count, 0)
            else 0
          end,
          'deadline', g.deadline,
          'my_role', my_gm.role::text,
          'is_admin', my_gm.is_admin,
          'is_treasurer', (g.mode = 'treasurer' and g.treasurer_user_id = v_uid),
          'created_at', g.created_at
        ) as goal_json
      from public.goal_members my_gm
      join public.shared_goals g on g.id = my_gm.goal_id
      left join lateral (
        select
          sum(c.amount) filter (where c.status = 'confirmed') as confirmed_total,
          count(*) filter (where c.status = 'pending')::integer as pending_count
        from public.goal_contributions c
        where c.goal_id = g.id
      ) agg on true
      left join lateral (
        select count(*)::integer as member_count
        from public.goal_members gm2
        where gm2.goal_id = g.id
          and gm2.left_at is null
      ) mc on true
      where my_gm.user_id = v_uid
        and my_gm.left_at is null
        and g.is_active = true
    ) sub
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_my_shared_goals() from public, anon;
grant execute on function public.list_my_shared_goals() to authenticated;

-- =============================================================================
-- 8. RPC: public.get_goal_summary
-- =============================================================================

create or replace function public.get_goal_summary(
  p_goal_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_my_member record;
  v_goal public.shared_goals%rowtype;
  v_is_treasurer boolean;
  v_confirmed_total numeric := 0;
  v_pending_count integer := 0;
  v_progress_percent integer := 0;
  v_current_week_monday date := date_trunc('week', timezone('Asia/Makassar', now()))::date;
  v_personal_weeks integer := 0;
  v_group_weeks integer := 0;
  v_targeted_member_count integer := 0;
  v_group_week_mondays date[];
  v_members jsonb;
  v_contributions jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_goal_id is null then
    raise exception 'INVALID_ARGUMENT: goal_id is required' using errcode = '22023';
  end if;

  select gm.id as member_id, gm.role, gm.is_admin
  into v_my_member
  from public.goal_members gm
  where gm.goal_id = p_goal_id
    and gm.user_id = v_uid
    and gm.left_at is null;

  if not found then
    raise exception 'GOAL_NOT_MEMBER' using errcode = '42501';
  end if;

  select *
  into v_goal
  from public.shared_goals g
  where g.id = p_goal_id;

  if not found then
    raise exception 'NOT_FOUND: goal not found' using errcode = 'P0002';
  end if;

  v_is_treasurer := (v_goal.mode = 'treasurer' and v_goal.treasurer_user_id = v_uid);

  select
    coalesce(sum(c.amount) filter (where c.status = 'confirmed'), 0),
    count(*) filter (where c.status = 'pending')::integer
  into v_confirmed_total, v_pending_count
  from public.goal_contributions c
  where c.goal_id = p_goal_id;

  v_progress_percent := least(
    100,
    greatest(
      0,
      floor((v_confirmed_total * 100) / v_goal.target_amount::numeric)::integer
    )
  );

  -- Compute group streak in Asia/Makassar timezone across active members with personal_target > 0
  select count(*)::integer
  into v_targeted_member_count
  from public.goal_members gm
  where gm.goal_id = p_goal_id
    and gm.left_at is null
    and coalesce(gm.personal_target, 0) > 0;

  if v_targeted_member_count > 0 then
    select array_agg(sub.week_monday)
    into v_group_week_mondays
    from (
      select
        date_trunc('week', timezone('Asia/Makassar', c.created_at))::date as week_monday
      from public.goal_contributions c
      join public.goal_members gm
        on gm.id = c.member_id
        and gm.goal_id = c.goal_id
      where c.goal_id = p_goal_id
        and c.status = 'confirmed'
        and gm.left_at is null
        and coalesce(gm.personal_target, 0) > 0
      group by 1
      having count(distinct c.member_id) = v_targeted_member_count
    ) sub;

    v_group_weeks := private.compute_consecutive_iso_weeks(
      v_group_week_mondays,
      v_current_week_monday
    );
  else
    v_group_weeks := 0;
  end if;

  -- Compute caller's personal streak in Asia/Makassar timezone (confirmed contributions only)
  select private.compute_consecutive_iso_weeks(
    array_agg(distinct date_trunc('week', timezone('Asia/Makassar', c.created_at))::date),
    v_current_week_monday
  )
  into v_personal_weeks
  from public.goal_contributions c
  where c.goal_id = p_goal_id
    and c.member_id = v_my_member.member_id
    and c.status = 'confirmed';

  v_personal_weeks := coalesce(v_personal_weeks, 0);

  -- Active members list with per-member confirmed/pending totals and personal streak
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', gm.user_id,
        'display_name', u.display_name,
        'username', u.username,
        'role', gm.role::text,
        'is_admin', gm.is_admin,
        'personal_target', coalesce(gm.personal_target, 0)::text,
        'confirmed_total', trunc(coalesce(ms.confirmed_total, 0))::text,
        'pending_total', trunc(coalesce(ms.pending_total, 0))::text,
        'personal_streak_weeks', coalesce(
          private.compute_consecutive_iso_weeks(ms.confirmed_weeks, v_current_week_monday),
          0
        )
      )
      order by gm.joined_at asc, gm.id asc
    ),
    '[]'::jsonb
  )
  into v_members
  from public.goal_members gm
  join public.users u on u.id = gm.user_id
  left join lateral (
    select
      sum(c.amount) filter (where c.status = 'confirmed') as confirmed_total,
      sum(c.amount) filter (where c.status = 'pending') as pending_total,
      array_agg(distinct date_trunc('week', timezone('Asia/Makassar', c.created_at))::date)
        filter (where c.status = 'confirmed') as confirmed_weeks
    from public.goal_contributions c
    where c.goal_id = p_goal_id
      and c.member_id = gm.id
  ) ms on true
  where gm.goal_id = p_goal_id
    and gm.left_at is null;

  -- Contributions list; proof_image_path exposed ONLY to submitter or current treasurer
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'member_user_id', gm.user_id,
        'display_name', u.display_name,
        'amount', c.amount::text,
        'status', c.status::text,
        'proof_image_path', case
          when gm.user_id = v_uid or v_is_treasurer then c.proof_image_path
          else null
        end,
        'rejection_reason', c.rejection_reason,
        'note', c.note,
        'created_at', c.created_at,
        'confirmed_at', c.confirmed_at
      )
      order by c.created_at desc, c.id desc
    ),
    '[]'::jsonb
  )
  into v_contributions
  from public.goal_contributions c
  join public.goal_members gm
    on gm.id = c.member_id
    and gm.goal_id = c.goal_id
  join public.users u on u.id = gm.user_id
  where c.goal_id = p_goal_id;

  return jsonb_build_object(
    'goal', jsonb_build_object(
      'id', v_goal.id,
      'title', v_goal.title,
      'mode', v_goal.mode::text,
      'target_amount', v_goal.target_amount::text,
      'confirmed_total', trunc(v_confirmed_total)::text,
      'progress_percent', v_progress_percent,
      'deadline', v_goal.deadline,
      'is_active', v_goal.is_active,
      'treasurer_user_id', v_goal.treasurer_user_id,
      'payment_destination', case
        when v_goal.payment_destination = '{}'::jsonb then null
        else v_goal.payment_destination
      end,
      'my_role', v_my_member.role::text,
      'is_admin', v_my_member.is_admin,
      'is_treasurer', v_is_treasurer,
      'pending_count', case when v_is_treasurer then v_pending_count else 0 end,
      'created_at', v_goal.created_at
    ),
    'members', v_members,
    'contributions', v_contributions,
    'streaks', jsonb_build_object(
      'personal_weeks', v_personal_weeks,
      'group_weeks', v_group_weeks,
      'timezone', 'Asia/Makassar'
    )
  );
end;
$$;

revoke all on function public.get_goal_summary(uuid) from public, anon;
grant execute on function public.get_goal_summary(uuid) to authenticated;

-- =============================================================================
-- 9. Realtime publication: idempotently include Shared Goals tables
-- =============================================================================

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'goal_contributions'
    ) then
      alter publication supabase_realtime add table public.goal_contributions;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'shared_goals'
    ) then
      alter publication supabase_realtime add table public.shared_goals;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'goal_members'
    ) then
      alter publication supabase_realtime add table public.goal_members;
    end if;
  end if;
end;
$$;
