-- Soft-delete (archive) a shared goal strictly by an active goal admin.
-- Sets is_active = false and rotates the invite hash so existing invite codes
-- cannot be reused, while keeping historical contribution records intact.

create or replace function public.delete_shared_goal(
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
  v_is_active boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_goal_id is null then
    raise exception 'INVALID_ARGUMENT: goal_id is required' using errcode = '22023';
  end if;

  select g.is_active
  into v_is_active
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
    raise exception 'ADMIN_REQUIRED: only an active goal admin can delete this goal'
      using errcode = '42501';
  end if;

  if not v_is_active then
    return jsonb_build_object(
      'goal_id', p_goal_id,
      'deleted', true
    );
  end if;

  v_new_code := replace(
    translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'),
    E'\n',
    ''
  );
  v_new_hash := extensions.digest(convert_to(v_new_code, 'UTF8'), 'sha256');

  update public.shared_goals
  set
    is_active = false,
    invite_code = v_new_code,
    invite_code_hash = v_new_hash
  where id = p_goal_id;

  return jsonb_build_object(
    'goal_id', p_goal_id,
    'deleted', true
  );
end;
$$;

revoke all on function public.delete_shared_goal(uuid) from public, anon;
grant execute on function public.delete_shared_goal(uuid) to authenticated;
