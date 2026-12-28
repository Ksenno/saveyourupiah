-- Hard-delete a split bill strictly by its host.
-- Cascades to split_participants, split_items, and split_item_assignments.

create or replace function public.delete_split_bill(
  p_bill_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_host_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_bill_id is null then
    raise exception 'INVALID_ARGUMENT: bill_id is required' using errcode = '22023';
  end if;

  select b.host_user_id
  into v_host_id
  from public.split_bills b
  where b.id = p_bill_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: bill not found' using errcode = 'P0002';
  end if;

  if v_host_id <> v_uid then
    raise exception 'NOT_BILL_HOST: only the bill host can delete this bill'
      using errcode = '42501';
  end if;

  delete from public.split_bills
  where id = p_bill_id;

  return jsonb_build_object(
    'bill_id', p_bill_id,
    'deleted', true
  );
end;
$$;

revoke all on function public.delete_split_bill(uuid) from public, anon;
grant execute on function public.delete_split_bill(uuid) to authenticated;
