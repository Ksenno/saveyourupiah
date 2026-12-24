-- Phase 1 (Storage): Private buckets and path-scoped storage.objects RLS policies
-- Aligned with BACKEND_PRD.md Section 8

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('transfer-proofs', 'transfer-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payout-qris', 'payout-qris', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.is_active_goal_member_path(p_goal_id_text text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_members gm
    where gm.goal_id::text = p_goal_id_text
      and gm.user_id = (select auth.uid())
      and gm.left_at is null
  );
$$;

create or replace function private.can_read_goal_proof_path(
  p_goal_id_text text,
  p_owner_id_text text
)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.shared_goals g
    join public.goal_members gm on gm.goal_id = g.id
    where g.id::text = p_goal_id_text
      and gm.user_id = (select auth.uid())
      and gm.left_at is null
      and (
        gm.user_id::text = p_owner_id_text
        or g.treasurer_user_id = (select auth.uid())
      )
  );
$$;

revoke all on function private.is_active_goal_member_path(text) from public;
revoke all on function private.can_read_goal_proof_path(text, text) from public;
grant execute on function private.is_active_goal_member_path(text) to authenticated;
grant execute on function private.can_read_goal_proof_path(text, text) to authenticated;

create policy receipts_insert_own_folder
on storage.objects for insert to authenticated
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy receipts_select_own_folder
on storage.objects for select to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy payout_qris_insert_own_folder
on storage.objects for insert to authenticated
with check (
  bucket_id = 'payout-qris'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy payout_qris_select_own_folder
on storage.objects for select to authenticated
using (
  bucket_id = 'payout-qris'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy transfer_proofs_insert_member_folder
on storage.objects for insert to authenticated
with check (
  bucket_id = 'transfer-proofs'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and private.is_active_goal_member_path((storage.foldername(name))[1])
);

create policy transfer_proofs_select_submitter_or_treasurer
on storage.objects for select to authenticated
using (
  bucket_id = 'transfer-proofs'
  and private.can_read_goal_proof_path(
    (storage.foldername(name))[1],
    (storage.foldername(name))[2]
  )
);
