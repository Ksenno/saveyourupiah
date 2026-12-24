-- Phase 1: saveyourupiah Database Foundation (9 core tables, triggers, indexes, private helpers, RLS & column grants)
-- Aligned with BACKEND_PRD.md v1.0

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.friendship_status as enum ('pending', 'accepted');
create type public.split_mode as enum ('proportional', 'equal');
create type public.goal_mode as enum ('treasurer', 'self_managed');
create type public.goal_role as enum ('admin', 'treasurer', 'member');
create type public.contribution_status as enum ('pending', 'confirmed', 'rejected');

-- 1. USERS
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 80),
  avatar_url text null,
  payment_info jsonb not null default '[]'::jsonb
    check (jsonb_typeof(payment_info) = 'array'),
  -- Server-only scan quota counters. Never grant these columns to clients.
  scan_hour_bucket timestamptz null,
  scan_hour_count integer not null default 0 check (scan_hour_count >= 0),
  scan_day_bucket date null,
  scan_day_count integer not null default 0 check (scan_day_count >= 0),
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. FRIENDSHIPS
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  addressee_id uuid not null references public.users(id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_not_self check (requester_id <> addressee_id)
);

create unique index friendships_unique_unordered_pair
  on public.friendships (
    least(requester_id, addressee_id),
    greatest(requester_id, addressee_id)
  );

-- 3. SPLIT BILLS
create table public.split_bills (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.users(id) on delete restrict,
  -- Server-only raw token for host re-share via RPC; never granted to broad SELECT.
  share_token text not null unique
    check (share_token ~ '^[A-Za-z0-9_-]{32}$'),
  share_token_hash bytea not null unique
    check (octet_length(share_token_hash) = 32),
  share_enabled boolean not null default false,
  public_payout_info_enabled boolean not null default false,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  receipt_image_path text null,
  subtotal_amount bigint not null check (subtotal_amount >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  service_amount bigint not null default 0 check (service_amount >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  grand_total bigint not null check (grand_total >= 0),
  split_mode public.split_mode not null default 'proportional',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint split_bills_total_matches_components check (
    grand_total::numeric = subtotal_amount::numeric
      + tax_amount::numeric
      + service_amount::numeric
      - discount_amount::numeric
  ),
  constraint split_bills_discount_not_excessive check (
    discount_amount::numeric <= subtotal_amount::numeric
      + tax_amount::numeric + service_amount::numeric
  )
);

-- 4. SPLIT PARTICIPANTS
create table public.split_participants (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.split_bills(id) on delete cascade,
  user_id uuid null references public.users(id) on delete set null,
  guest_name text null,
  display_name_snapshot text not null
    check (char_length(btrim(display_name_snapshot)) between 1 and 80),
  calculated_total bigint not null check (calculated_total >= 0),
  is_paid boolean not null default false,
  paid_at timestamptz null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint split_participant_identity check (
    (user_id is not null and guest_name is null)
    or
    (user_id is null and guest_name is not null and char_length(btrim(guest_name)) between 1 and 80)
  ),
  constraint split_participant_paid_timestamp check (
    (is_paid = false and paid_at is null)
    or
    (is_paid = true and paid_at is not null)
  ),
  unique (id, bill_id)
);

create unique index split_participants_one_user_per_bill
  on public.split_participants (bill_id, user_id)
  where user_id is not null;

-- 5. SPLIT ITEMS
create table public.split_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.split_bills(id) on delete cascade,
  item_name text not null check (char_length(btrim(item_name)) between 1 and 120),
  unit_price bigint not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 10000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, bill_id)
);

-- 6. SPLIT ITEM ASSIGNMENTS
create table public.split_item_assignments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null,
  item_id uuid not null,
  participant_id uuid not null,
  share_weight numeric(12, 6) not null default 1
    check (share_weight > 0),
  created_at timestamptz not null default now(),
  constraint assignment_item_same_bill
    foreign key (item_id, bill_id)
    references public.split_items(id, bill_id) on delete cascade,
  constraint assignment_participant_same_bill
    foreign key (participant_id, bill_id)
    references public.split_participants(id, bill_id) on delete cascade,
  unique (item_id, participant_id)
);

-- 7. SHARED GOALS
create table public.shared_goals (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  target_amount bigint not null check (target_amount > 0),
  mode public.goal_mode not null,
  treasurer_user_id uuid null references public.users(id) on delete restrict,
  payment_destination jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payment_destination) = 'object'),
  -- Server-only raw invite code for admin re-share via RPC; never granted to broad SELECT.
  invite_code text not null unique
    check (invite_code ~ '^[A-Za-z0-9_-]{32}$'),
  invite_code_hash bytea not null unique
    check (octet_length(invite_code_hash) = 32),
  deadline timestamptz null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shared_goal_mode_treasurer_consistency check (
    (mode = 'treasurer' and treasurer_user_id is not null)
    or
    (mode = 'self_managed' and treasurer_user_id is null and payment_destination = '{}'::jsonb)
  )
);

-- 8. GOAL MEMBERS
create table public.goal_members (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.shared_goals(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete restrict,
  role public.goal_role not null default 'member',
  is_admin boolean not null default false,
  personal_target bigint null check (personal_target is null or personal_target >= 0),
  joined_at timestamptz not null default now(),
  left_at timestamptz null,
  unique (goal_id, user_id),
  unique (id, goal_id)
);

create unique index goal_members_one_treasurer_per_goal
  on public.goal_members (goal_id)
  where role = 'treasurer' and left_at is null;

-- 9. GOAL CONTRIBUTIONS
create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  member_id uuid not null,
  amount bigint not null check (amount > 0),
  proof_image_path text null,
  status public.contribution_status not null,
  confirmed_by uuid null references public.users(id) on delete restrict,
  confirmed_at timestamptz null,
  rejection_reason text null,
  proof_retention_until timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contribution_member_same_goal
    foreign key (member_id, goal_id)
    references public.goal_members(id, goal_id) on delete cascade,
  constraint contribution_state_fields check (
    (status = 'pending' and confirmed_by is null and confirmed_at is null and rejection_reason is null)
    or
    (status = 'confirmed' and confirmed_by is not null and confirmed_at is not null and rejection_reason is null)
    or
    (status = 'rejected' and confirmed_by is not null and confirmed_at is not null
      and rejection_reason is not null and char_length(btrim(rejection_reason)) between 1 and 240)
  )
);

-- Timestamp and account bootstrap triggers
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public;

create trigger users_set_updated_at before update on public.users
for each row execute function private.set_updated_at();
create trigger friendships_set_updated_at before update on public.friendships
for each row execute function private.set_updated_at();
create trigger split_bills_set_updated_at before update on public.split_bills
for each row execute function private.set_updated_at();
create trigger shared_goals_set_updated_at before update on public.shared_goals
for each row execute function private.set_updated_at();
create trigger goal_contributions_set_updated_at before update on public.goal_contributions
for each row execute function private.set_updated_at();

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_username text;
begin
  v_display_name := left(
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'New user'),
    80
  );
  v_username := 'u_' || substr(replace(new.id::text, '-', ''), 1, 12);

  insert into public.users (id, username, display_name)
  values (new.id, v_username, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

create or replace function private.preserve_participant_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.user_id is not null and new.user_id is null and new.guest_name is null then
    new.guest_name := new.display_name_snapshot;
  end if;
  return new;
end;
$$;

revoke all on function private.preserve_participant_snapshot() from public;

create trigger preserve_split_participant_snapshot
  before update of user_id on public.split_participants
  for each row execute function private.preserve_participant_snapshot();

-- Indexes (including covering FK indexes)
create index users_username_prefix_idx
  on public.users (username text_pattern_ops);

create index friendships_requester_status_idx
  on public.friendships (requester_id, status, created_at desc);
create index friendships_addressee_status_idx
  on public.friendships (addressee_id, status, created_at desc);

create index split_bills_host_created_idx
  on public.split_bills (host_user_id, created_at desc);
create index split_participants_user_bill_idx
  on public.split_participants (user_id, bill_id)
  where user_id is not null;
create index split_participants_bill_paid_idx
  on public.split_participants (bill_id, is_paid);
create index split_items_bill_sort_idx
  on public.split_items (bill_id, sort_order);
create index split_item_assignments_bill_idx
  on public.split_item_assignments (bill_id, item_id, participant_id);
create index split_item_assignments_item_bill_idx
  on public.split_item_assignments (item_id, bill_id);
create index split_item_assignments_participant_bill_idx
  on public.split_item_assignments (participant_id, bill_id);

create index shared_goals_created_by_idx
  on public.shared_goals (created_by);
create index shared_goals_active_created_idx
  on public.shared_goals (is_active, created_at desc);
create index shared_goals_treasurer_idx
  on public.shared_goals (treasurer_user_id)
  where treasurer_user_id is not null;
create index goal_members_user_active_idx
  on public.goal_members (user_id, goal_id)
  where left_at is null;
create index goal_members_goal_active_idx
  on public.goal_members (goal_id, joined_at)
  where left_at is null;
create index goal_contributions_goal_created_idx
  on public.goal_contributions (goal_id, created_at desc);
create index goal_contributions_member_goal_idx
  on public.goal_contributions (member_id, goal_id);
create index goal_contributions_member_created_idx
  on public.goal_contributions (member_id, created_at desc);
create index goal_contributions_confirmed_by_idx
  on public.goal_contributions (confirmed_by)
  where confirmed_by is not null;
create index goal_contributions_pending_idx
  on public.goal_contributions (goal_id, created_at)
  where status = 'pending';

-- Helper functions used by RLS (non-exposed private schema, fixed search_path)
create or replace function private.is_bill_host(p_bill_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.split_bills b
    where b.id = p_bill_id and b.host_user_id = (select auth.uid())
  );
$$;

create or replace function private.is_bill_participant(p_bill_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.split_participants p
    where p.bill_id = p_bill_id and p.user_id = (select auth.uid())
  );
$$;

create or replace function private.can_read_bill(p_bill_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_bill_host(p_bill_id) or private.is_bill_participant(p_bill_id);
$$;

create or replace function private.is_goal_member(p_goal_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_members gm
    where gm.goal_id = p_goal_id
      and gm.user_id = (select auth.uid())
      and gm.left_at is null
  );
$$;

create or replace function private.is_goal_admin(p_goal_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_members gm
    where gm.goal_id = p_goal_id
      and gm.user_id = (select auth.uid())
      and gm.is_admin = true
      and gm.left_at is null
  );
$$;

create or replace function private.is_goal_treasurer(p_goal_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shared_goals g
    join public.goal_members gm on gm.goal_id = g.id
    where g.id = p_goal_id
      and g.mode = 'treasurer'
      and g.treasurer_user_id = (select auth.uid())
      and gm.user_id = (select auth.uid())
      and gm.left_at is null
  );
$$;

revoke all on function private.is_bill_host(uuid) from public;
revoke all on function private.is_bill_participant(uuid) from public;
revoke all on function private.can_read_bill(uuid) from public;
revoke all on function private.is_goal_member(uuid) from public;
revoke all on function private.is_goal_admin(uuid) from public;
revoke all on function private.is_goal_treasurer(uuid) from public;

grant execute on function private.is_bill_host(uuid) to authenticated;
grant execute on function private.is_bill_participant(uuid) to authenticated;
grant execute on function private.can_read_bill(uuid) to authenticated;
grant execute on function private.is_goal_member(uuid) to authenticated;
grant execute on function private.is_goal_admin(uuid) to authenticated;
grant execute on function private.is_goal_treasurer(uuid) to authenticated;

-- Enable RLS on all 9 core tables
alter table public.users enable row level security;
alter table public.friendships enable row level security;
alter table public.split_bills enable row level security;
alter table public.split_participants enable row level security;
alter table public.split_items enable row level security;
alter table public.split_item_assignments enable row level security;
alter table public.shared_goals enable row level security;
alter table public.goal_members enable row level security;
alter table public.goal_contributions enable row level security;

-- Read-only policies (all writes go through named RPCs)
create policy users_select_self on public.users
  for select to authenticated
  using (id = (select auth.uid()));

create policy friendships_select_endpoint on public.friendships
  for select to authenticated
  using (
    requester_id = (select auth.uid())
    or addressee_id = (select auth.uid())
  );

create policy split_bills_select_authorized on public.split_bills
  for select to authenticated
  using (private.can_read_bill(id));

create policy split_participants_select_authorized on public.split_participants
  for select to authenticated
  using (private.can_read_bill(bill_id));

create policy split_items_select_authorized on public.split_items
  for select to authenticated
  using (private.can_read_bill(bill_id));

create policy split_item_assignments_select_authorized on public.split_item_assignments
  for select to authenticated
  using (private.can_read_bill(bill_id));

create policy shared_goals_select_members on public.shared_goals
  for select to authenticated
  using (private.is_goal_member(id));

create policy goal_members_select_members on public.goal_members
  for select to authenticated
  using (private.is_goal_member(goal_id));

create policy goal_contributions_select_members on public.goal_contributions
  for select to authenticated
  using (private.is_goal_member(goal_id));

-- Revoke all default table privileges from anon and authenticated
revoke all on public.users from anon, authenticated;
revoke all on public.friendships from anon, authenticated;
revoke all on public.split_bills from anon, authenticated;
revoke all on public.split_participants from anon, authenticated;
revoke all on public.split_items from anon, authenticated;
revoke all on public.split_item_assignments from anon, authenticated;
revoke all on public.shared_goals from anon, authenticated;
revoke all on public.goal_members from anon, authenticated;
revoke all on public.goal_contributions from anon, authenticated;

-- Explicit safe column-level SELECT grants for authenticated only
grant select (id, username, display_name, avatar_url, payment_info, created_at, updated_at)
  on public.users to authenticated;
grant select on public.friendships to authenticated;
grant select (
  id, host_user_id, share_enabled, public_payout_info_enabled, title,
  subtotal_amount, tax_amount, service_amount, discount_amount,
  grand_total, split_mode, created_at, updated_at
) on public.split_bills to authenticated;
grant select on public.split_participants to authenticated;
grant select on public.split_items to authenticated;
grant select on public.split_item_assignments to authenticated;
grant select (
  id, created_by, title, target_amount, mode, treasurer_user_id,
  payment_destination, deadline, is_active, created_at, updated_at
) on public.shared_goals to authenticated;
grant select on public.goal_members to authenticated;
grant select (
  id, goal_id, member_id, amount, status, confirmed_by,
  confirmed_at, rejection_reason, created_at, updated_at
) on public.goal_contributions to authenticated;
