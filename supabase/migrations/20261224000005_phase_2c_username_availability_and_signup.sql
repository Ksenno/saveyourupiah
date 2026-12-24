-- Phase 2c: Public boolean username availability check + signup username support
-- Returns only { available, reason } without exposing any user profile fields.

create or replace function public.is_username_available(p_username text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_clean text := lower(btrim(coalesce(p_username, '')));
begin
  if v_clean !~ '^[a-z0-9_]{3,24}$' then
    return jsonb_build_object(
      'available', false,
      'reason', 'invalid_format'
    );
  end if;

  if exists (
    select 1 from public.users u
    where u.username = v_clean
  ) then
    return jsonb_build_object(
      'available', false,
      'reason', 'taken'
    );
  end if;

  return jsonb_build_object(
    'available', true,
    'reason', 'ok'
  );
end;
$$;

revoke all on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;

-- Use valid requested username at signup when free; fall back safely on race/invalid input.
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_requested_username text;
  v_username text;
begin
  v_display_name := left(
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'New user'),
    80
  );

  v_requested_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));

  if v_requested_username ~ '^[a-z0-9_]{3,24}$'
    and not exists (select 1 from public.users u where u.username = v_requested_username)
  then
    v_username := v_requested_username;
  else
    v_username := 'u_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;

  begin
    insert into public.users (id, username, display_name)
    values (new.id, v_username, v_display_name)
    on conflict (id) do nothing;
  exception
    when unique_violation then
      v_username := 'u_' || substr(replace(new.id::text, '-', ''), 1, 12);
      insert into public.users (id, username, display_name)
      values (new.id, v_username, v_display_name)
      on conflict (id) do nothing;
  end;

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public;
