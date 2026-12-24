# BACKEND_PRD.md

# saveyourupiah — Backend Product Requirements Document

**Product:** `saveyourupiah` — Snap-to-Track Finance & Goal Manager  
**Document:** Backend PRD v1.0  
**Status:** Implementation specification for MVP  
**Target:** Android, iOS, and lightweight public Web  
**Currency:** Indonesian Rupiah (`Rp`), integer-only  
**Primary UI language:** English  
**Date:** 23 December 2026

---

## 0. Executive Summary

`saveyourupiah` is a non-custodial social finance logbook. It records who owes whom after a shared bill, stores transfer evidence, and tracks collective or personal saving goals. It does **not** hold funds, initiate transfers, create balances that can be redeemed, or act as a payment gateway.

The backend is built on the already-selected stack:

- Supabase Cloud PostgreSQL for relational data, constraints, transactions, and RLS.
- Supabase Auth for Google Sign-In and Email/Password.
- Supabase Realtime for member-visible goal updates.
- Supabase Storage with private buckets for receipts, transfer proofs, and payout QRIS images.
- Supabase Edge Functions using Deno/TypeScript for trusted application logic and Gemini Vision proxying.
- Vercel Function with `@vercel/og` for PNG bill cards and Open Graph previews.

The design intentionally retains **nine core application tables**. Operational scan quotas live in server-only columns on `users`; no tenth quota table is introduced.

### 0.1 Non-negotiable rules

1. No real-money custody, collection, transfer processing, payment gateway, or wallet balance.
2. Guests can participate in a bill without an account. Guest-mode bills remain local-only until an authenticated host saves them to the cloud.
3. Anyone with a valid bill link can read a restricted bill view without logging in. Anonymous users cannot query private tables directly.
4. Gemini only extracts receipt data. It never calculates who owes what.
5. All Rupiah arithmetic is deterministic and server-authoritative. TypeScript uses `BigInt`; PostgreSQL stores `bigint`.
6. Critical multi-row operations run in one PostgreSQL transaction through a narrowly scoped RPC.
7. The browser/mobile bundle contains only the Supabase project URL and publishable/anon key. Server secrets never enter the client.
8. RLS is enabled on every application table. Direct table writes are denied; controlled RPCs implement mutations.

### 0.2 MVP boundaries

**Included:** auth, profile and saved payout details, friendships, guests, Snap-to-Split, public bill links, PNG bill cards, Treasurer Mode, Self-Managed goals, dashboard summaries, Realtime goal refresh, private image storage, and security verification.

**Excluded:** wallet/payment gateway, actual payment transfer, AI financial persona/roast, OS Share Sheet integration, complex push notifications, and advanced spending analytics.

---

## 1. Product Context and Design Alignment

The backend must support the five supplied product mockups:

| Reference | Backend-supported screen | Required data |
|---|---|---|
| `01-home-dashboard.jpg` | Home | Pending to Collect, Active Shared Goals, Recent Split Bills |
| `02-snap-to-split-assign.jpg` | Snap-to-Split | Bill header, tax mode, participants, receipt items, weighted assignments, deterministic totals |
| `03-shareable-bill-card.jpg` | Public bill | Read-only bill breakdown, amount per person, payment destination, QRIS availability, share state |
| `04-shared-goals-detail.jpg` | Goal detail | Treasurer payout destination, pending proof review, member contributions, Self-Managed progress and streak |
| `05-friends-qr-profile.jpg` | Friends/Profile | Username lookup, friend list, invite/deep links, saved payout details |

### 1.1 Visual system constraints

Backend-generated bill cards and status labels must respect `DESIGN.md`:

- Canvas `#111A14`, primary surface `#203627`, secondary surface `#18281D`, border `#2D4836`.
- Lemon Lime `#E8FF40` is a focal/action color and must use dark text (`#111A14` or `#203627`).
- Sky Blue `#9DC4D5` is reserved for secondary status/utility cues.
- No gradients, blur-glass layers, neon glow, or decorative emojis in the generated bill card.
- Use `#EFEFEF` for primary text and `#9FB0A4` for secondary text.
- Rupiah values use tabular numerals where supported.

The backend returns semantic data and status values; the frontend and OG renderer apply these design tokens. Do not store display colors in financial records.

---

## 2. Architecture Overview

### 2.1 Logical architecture

```mermaid
flowchart TB
  subgraph Clients[Untrusted client boundary]
    IOS[iOS / Android<br/>React Native + Expo]
    WEB[Lightweight Web<br/>Expo Router]
    GUEST[Local Guest Mode<br/>device only]
  end

  subgraph Supabase[Supabase Cloud trusted platform]
    AUTH[Supabase Auth<br/>Google + Email/Password]
    DB[(PostgreSQL<br/>9 core tables + RLS)]
    RT[Supabase Realtime]
    ST[(Private Storage<br/>receipts / transfer-proofs / payout-qris)]
    EDGE[Edge Functions<br/>Deno + TypeScript]
  end

  GEMINI[Gemini Flash Vision API]
  VERCEL[Vercel Function<br/>/api/bill-card/[token]<br/>@vercel/og]
  PUBLIC[Public /bill/[token]<br/>read-only]

  IOS --> AUTH
  WEB --> AUTH
  IOS --> DB
  WEB --> DB
  IOS --> ST
  WEB --> ST
  IOS --> EDGE
  WEB --> EDGE
  GUEST --> GUEST
  EDGE --> GEMINI
  EDGE --> DB
  EDGE --> ST
  DB <--> RT
  PUBLIC --> DB
  PUBLIC --> EDGE
  VERCEL --> DB
  VERCEL --> PUBLIC
```

### 2.2 Component responsibilities

| Component | Responsibilities | Must not do |
|---|---|---|
| Expo mobile/web client | UI, Auth session, local guest split, image compression, form validation, query caching, Realtime subscription, invoking functions | Hold service-role/Gemini secrets; decide authoritative totals; bypass RLS |
| Supabase Auth | Account creation, Google OAuth, email/password, password hashing, access/refresh tokens | Delegate custom password hashing/JWT creation to app code |
| PostgreSQL | Durable records, constraints, transactional writes, token hashes, role/membership checks, RLS | Process or store real transfer funds |
| Supabase Storage | Private media objects and access control | Serve public permanent URLs for sensitive images |
| Edge Functions | Verify caller, enforce quotas, call Gemini, validate schemas, run trusted deterministic calculations, sign authorized media URLs | Return internal stack traces or leak secrets |
| Gemini Flash Vision | Extract receipt text/items/totals into structured JSON | Calculate splits, assign participants, approve financial values |
| Vercel OG Function | Read public bill projection and render a PNG/OG image | Query private tables broadly or use client-side-only metadata |
| Realtime | Notify authorized members that goal records changed | Become the source of truth for progress; clients refetch authoritative totals |

### 2.3 Trust boundaries

**TB-1: Client boundary.** Every client request is untrusted, including authenticated requests. User IDs, totals, roles, storage paths, and status fields supplied by the client must be revalidated on the server.

**TB-2: Auth boundary.** Supabase Auth validates identity. Use the user's Supabase access token in `Authorization: Bearer <JWT>`. Do not accept a publishable key as proof of user identity.

**TB-3: Database boundary.** RLS protects direct Data API access. Sensitive multi-row changes are exposed only through RPCs that derive the actor from `auth.uid()` and validate membership/role/state inside the transaction.

**TB-4: AI boundary.** Receipt images and Gemini output are untrusted input. The Edge Function validates file metadata, response structure, integer amounts, and arithmetic consistency before returning data.

**TB-5: Public-link boundary.** A bill token is a bearer capability. Possession allows read-only access to the limited projection, so tokens must be high entropy, revocable, excluded from analytics logs where possible, and never reused as an account credential.

**TB-6: Storage boundary.** A storage path is not authorization. Every upload/download/sign operation must pass bucket-specific `storage.objects` RLS, or be signed by a server after an explicit authorization check.

**TB-7: Server-secret boundary.** `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` exist only in Supabase Edge Function/Vercel environment secrets. Service-role requests bypass RLS and therefore require explicit ownership checks in server code.

### 2.4 Secret inventory

| Variable | Location | Client-visible? | Purpose |
|---|---|---:|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Expo public environment | Yes | Supabase endpoint |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` or current Supabase publishable key | Expo public environment | Yes | Public client identification; RLS remains mandatory |
| `SUPABASE_URL` | Edge/Vercel server environment | No | Server endpoint |
| `SUPABASE_ANON_KEY` / publishable key | Server environment if needed | No | Non-privileged server RPC calls |
| `SUPABASE_SERVICE_ROLE_KEY` / secret key | Edge/Vercel server environment only | **Never** | Narrow privileged Storage operations and scheduled cleanup only |
| `GEMINI_API_KEY` | Edge Function secrets only | **Never** | Gemini Vision request |

**Repository controls:** commit `.env.example` with variable names only; ignore `.env*` except safe templates; scan commits/build output for secret patterns; rotate any key ever committed. The service-role key must not be used by ordinary client-scoped user operations.

---

## 3. Identity, Roles, and Authorization Model

### 3.1 Global actors

- `anon`: no authenticated Supabase session.
- `authenticated`: a valid Supabase Auth user. This is the only client role allowed to access private application rows through RLS.
- `service_role`: server credential only; bypasses RLS. Never used by mobile or browser clients.

### 3.2 Contextual roles

These are application relationships, not PostgreSQL login roles:

| Context | Role | Meaning |
|---|---|---|
| Split bill | Host | Creator/owner of a saved split bill; can manage bill and participant payment states |
| Split bill | Registered participant | `split_participants.user_id` matches the authenticated user |
| Split bill | Guest participant | `user_id IS NULL`; local identity only, no authenticated table access |
| Shared goal | Admin | `goal_members.is_admin = true`; controls group configuration/membership |
| Shared goal | Treasurer | `shared_goals.treasurer_user_id = auth.uid()` and active membership; the only Mode A proof reviewer |
| Shared goal | Member | Active row in `goal_members`; can view group and create own contribution |

**Important role clarification:** a Mode A creator can be both admin and treasurer. `goal_members.role` stores the primary role (`treasurer` for Mode A creator, `admin` for Self-Managed creator); `is_admin` grants the additional group-administration capability. A group admin who is not the treasurer cannot approve/reject Treasurer Mode contributions.

### 3.3 Authorization invariants

1. `auth.uid()` is the actor for every authenticated mutation. RPCs must not accept a caller-controlled actor ID.
2. A user may only edit their own profile and payout details.
3. A user can only read split bills if they are the host or a registered participant. Guests use only the public bill projection.
4. A host may assign any existing account as a participant; being friends is not a prerequisite. Friendships only power discovery and the Friends UI.
5. A goal member may only access goals where they have an active membership.
6. Only `shared_goals.treasurer_user_id` can review Mode A contributions.
7. An admin cannot self-promote another member to treasurer through a normal membership update. Treasurer transfer is a dedicated atomic RPC.
8. A contribution submitter cannot set `confirmed_by`, `confirmed_at`, or a client-selected `confirmed` status in Treasurer Mode.
9. A guest never receives a `user_id`, Auth session, or cloud permissions by implication.
10. `anon` receives zero direct `SELECT`, `INSERT`, `UPDATE`, or `DELETE` privileges on the nine tables.

---

## 4. Data Model — Nine Core Tables

### 4.1 Entity relationship diagram

```mermaid
erDiagram
  auth_users ||--|| users : profile
  users ||--o{ friendships : requester_or_addressee
  users ||--o{ split_bills : hosts
  split_bills ||--o{ split_participants : contains
  split_bills ||--o{ split_items : contains
  split_items ||--o{ split_item_assignments : assigned
  split_participants ||--o{ split_item_assignments : receives
  users ||--o{ shared_goals : creates
  shared_goals ||--o{ goal_members : has
  users ||--o{ goal_members : joins
  goal_members ||--o{ goal_contributions : records
  shared_goals ||--o{ goal_contributions : tracks
```

### 4.2 Tables and ownership

| # | Table | Primary ownership rule | Main purpose |
|---:|---|---|---|
| 1 | `users` | `id = auth.uid()` for direct row read | Profile, private payout JSON, scan quota counters |
| 2 | `friendships` | Requester or addressee | Pending/accepted friendship edges |
| 3 | `split_bills` | Host or registered participant | Bill header, totals, public token hash, sharing flags |
| 4 | `split_participants` | Bill host or registered participant of the bill | Registered and guest participant snapshots, amount due, paid state |
| 5 | `split_items` | Bill host or registered participant | Receipt/manual line items |
| 6 | `split_item_assignments` | Bill host or registered participant | Item-to-participant weighted allocation |
| 7 | `shared_goals` | Active goal member | Goal target, mode, treasurer, invite hash, payout destination |
| 8 | `goal_members` | Active member of the same goal | Membership, role, admin flag, personal target |
| 9 | `goal_contributions` | Active member of the same goal | Contribution ledger and private proof path |

### 4.3 Security-conscious schema decisions

- Amounts are `bigint`; JSON API payloads serialize money as **decimal strings** to avoid JavaScript number precision loss.
- `share_token_hash` stores SHA-256 of a 24-byte random token for indexed public lookup. The raw `share_token` is stored in a restricted server-only column (excluded from broad `SELECT` grants and logs) so the bill host can re-copy the active share link via `get_bill_share_link` without breaking existing links, or revoke/rotate it via `rotate_bill_share_token`.
- `invite_code_hash` uses the same indexed hash lookup alongside a restricted server-only `invite_code` column (excluded from broad `SELECT` grants and logs) so the goal admin can re-copy the invite link via `get_goal_invite_code` or rotate/revoke it via `rotate_goal_invite_code`.
- `users.payment_info` and `shared_goals.payment_destination` are private JSONB structures. Do not select them in public profile search or public bill responses except for explicitly enabled public bill fields.
- Scan quota counters are server-managed fields on `users`, not exposed by client column grants.
- `goal_members.is_admin` is separate from the primary `role`, allowing the Mode A creator to be both admin and treasurer without duplicate membership rows.
- Bill participant names are snapshotted at creation so historical bills remain readable if a profile changes or account is later deactivated.
- **Account deletion & `ON DELETE RESTRICT`:** `split_bills.host_user_id`, `shared_goals.created_by`, and `goal_members.user_id` use `ON DELETE RESTRICT` to preserve shared financial logbook integrity. To satisfy Apple App Store account-deletion requirements (Guideline 5.1.1(v)), account deletion before public App Store release must use a soft-delete and anonymization flow (marking `users.deleted_at`, stripping PII and `payment_info`, and revoking Auth sessions) rather than hard-deleting `auth.users` directly.

#### JSONB contract for payout fields

`users.payment_info` is an array of at most five validated objects. A supported object is:

```json
{
  "id": "uuid",
  "type": "bank",
  "provider": "BCA",
  "account_number": "8291044210",
  "account_name": "Ardi Saputra",
  "is_default": true,
  "is_public": false,
  "qris_path": null
}
```

`type` is `bank`, `ewallet`, or `qris`. For QRIS, `qris_path` must point to the owner's `payout-qris/<user_id>/...` folder. For a bank/e-wallet method, `provider`, `account_number`, and `account_name` are required. Exactly one method may be default. `is_public` defaults to false. This JSON is validated by `update_my_profile`, not by trusting a client-side Zod result alone.

`shared_goals.payment_destination` uses a single validated destination object with the same bank/e-wallet fields, or a QRIS storage path. It is permitted only for `mode = 'treasurer'`; it must be `{}` for `self_managed`. Only the group's current treasurer/admin mutation RPC may change it.

---

## 5. PostgreSQL Schema and Migration Specification

The following is the proposed initial migration. Apply it to a fresh Supabase project, then test it with `supabase db reset` and pgTAP before deploying to production. Names are intentionally explicit to make policy reviews easier.

### 5.1 Extensions, schemas, and enum types

```sql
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
```

### 5.2 Full table DDL

```sql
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

-- Enforce one relationship per unordered pair (A-B and B-A are duplicates).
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
```

### 5.3 Timestamp and account bootstrap triggers

```sql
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

-- Create a minimal profile when Supabase Auth creates an account.
-- Never trust auth metadata for authorization or payout details.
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

-- Preserve a historical label when a registered participant account is removed.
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
```

### 5.4 Indexes

```sql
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
create index goal_contributions_member_created_idx
  on public.goal_contributions (member_id, created_at desc);
create index goal_contributions_pending_idx
  on public.goal_contributions (goal_id, created_at)
  where status = 'pending';
```

### 5.5 Helper functions used by RLS

These helpers return only booleans about the current caller. They must not accept a caller-supplied user ID. They are kept in the non-exposed `private` schema and use a fixed empty `search_path` with schema-qualified objects.

```sql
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
```

### 5.6 Enable RLS and define direct table policies

All nine tables must have RLS enabled. There are **no direct anonymous policies**. Mutations are RPC-only, so direct `INSERT`, `UPDATE`, and `DELETE` grants are revoked from `anon` and `authenticated`. This is intentional: policy rules are not the only control; the SQL privilege layer also blocks direct writes.

```sql
alter table public.users enable row level security;
alter table public.friendships enable row level security;
alter table public.split_bills enable row level security;
alter table public.split_participants enable row level security;
alter table public.split_items enable row level security;
alter table public.split_item_assignments enable row level security;
alter table public.shared_goals enable row level security;
alter table public.goal_members enable row level security;
alter table public.goal_contributions enable row level security;

-- USERS: users may directly read only their own row.
create policy users_select_self on public.users
  for select to authenticated
  using (id = (select auth.uid()));

-- FRIENDSHIPS: either endpoint may read the relationship.
create policy friendships_select_endpoint on public.friendships
  for select to authenticated
  using (
    requester_id = (select auth.uid())
    or addressee_id = (select auth.uid())
  );

-- SPLIT BILLS: host and registered participants only.
create policy split_bills_select_authorized on public.split_bills
  for select to authenticated
  using (private.can_read_bill(id));

-- PARTICIPANTS: host and registered participants see the bill roster so shared item splits
-- and paid_count / participant_count summaries work accurately.
create policy split_participants_select_authorized on public.split_participants
  for select to authenticated
  using (private.can_read_bill(bill_id));

-- ITEMS AND ASSIGNMENTS: visible to the host and registered bill participants.
create policy split_items_select_authorized on public.split_items
  for select to authenticated
  using (private.can_read_bill(bill_id));

create policy split_item_assignments_select_authorized on public.split_item_assignments
  for select to authenticated
  using (private.can_read_bill(bill_id));

-- GOALS: active members only.
create policy shared_goals_select_members on public.shared_goals
  for select to authenticated
  using (private.is_goal_member(id));

create policy goal_members_select_members on public.goal_members
  for select to authenticated
  using (private.is_goal_member(goal_id));

create policy goal_contributions_select_members on public.goal_contributions
  for select to authenticated
  using (private.is_goal_member(goal_id));

-- Restrict all direct mutations. SECURITY DEFINER RPCs are the only write path.
revoke all on public.users from anon, authenticated;
revoke all on public.friendships from anon, authenticated;
revoke all on public.split_bills from anon, authenticated;
revoke all on public.split_participants from anon, authenticated;
revoke all on public.split_items from anon, authenticated;
revoke all on public.split_item_assignments from anon, authenticated;
revoke all on public.shared_goals from anon, authenticated;
revoke all on public.goal_members from anon, authenticated;
revoke all on public.goal_contributions from anon, authenticated;

-- Grant only safe SELECT columns for users; scan counters and deleted_at remain server-only.
grant select (id, username, display_name, avatar_url, payment_info, created_at, updated_at)
  on public.users to authenticated;
grant select on public.friendships to authenticated;
-- Do not expose raw share tokens, token hashes, receipt paths, or proof paths through broad table SELECT.
grant select (
  id, host_user_id, share_enabled, public_payout_info_enabled, title,
  subtotal_amount, tax_amount, service_amount, discount_amount,
  grand_total, split_mode, created_at, updated_at
) on public.split_bills to authenticated;
grant select on public.split_participants to authenticated;
grant select on public.split_items to authenticated;
grant select on public.split_item_assignments to authenticated;
-- invite_code and invite_code_hash are intentionally not selectable by clients.
grant select (
  id, created_by, title, target_amount, mode, treasurer_user_id,
  payment_destination, deadline, is_active, created_at, updated_at
) on public.shared_goals to authenticated;
grant select on public.goal_members to authenticated;
-- proof_image_path and proof_retention_until remain server-only.
grant select (
  id, goal_id, member_id, amount, status, confirmed_by,
  confirmed_at, rejection_reason, created_at, updated_at
) on public.goal_contributions to authenticated;
```

**Migration note:** Supabase projects may have broad default grants on `public`. Revoke inherited/default privileges and inspect `information_schema.role_table_grants` after migration. Do not assume RLS alone protects a table if a role has unexpected grants or a function bypasses RLS.

### 5.7 RLS policy matrix

Legend: **R** = direct read allowed by RLS; **RPC** = operation only through a named trusted RPC/Edge Function; **—** = denied. `anon` never receives direct table access. `host`, `participant`, `treasurer`, `admin`, and `member` are contextual roles held by an `authenticated` actor.

| Table | anon SELECT | authenticated SELECT | Host SELECT | Participant SELECT | Treasurer SELECT | Admin SELECT | Member SELECT | Direct INSERT | Direct UPDATE | Direct DELETE |
|---|---:|---:|---|---|---|---|---|---:|---:|---:|
| `users` | — | Own row only | — | — | — | — | — | — | — | — |
| `friendships` | — | Requester or addressee | — | — | — | — | — | — | — | — |
| `split_bills` | — | Host or registered participant | R | R | — | — | — | — | — | — |
| `split_participants` | — | Host or registered participant | R | R | — | — | — | — | — | — |
| `split_items` | — | Host or registered participant | R | R | — | — | — | — | — | — |
| `split_item_assignments` | — | Host or registered participant | R | R | — | — | — | — | — | — |
| `shared_goals` | — | Active goal members | if member | if member | R | R if member | R | — | — | — |
| `goal_members` | — | Active goal members | R | R | R | R | R | — | — | — |
| `goal_contributions` | — | Active goal members | if member | if member | R | R if member | R | — | — | — |

**Mutation route for every `—` above:** named authenticated RPC/Edge Function only. This includes profile edits, friendship state transitions, bill creation/paid-state changes, group creation/join, contribution creation/review, and membership administration. No contextual role receives raw table DML grants.

### 5.8 RPC-level write permission matrix

| Operation | Host / submitter | Registered participant / member | Treasurer | Admin | anon |
|---|---|---|---|---|---|
| Create bill | Authenticated host via Edge Function | — | — | — | — |
| Set participant paid state | Host only | — | — | — | — |
| Read/rotate/revoke bill link | Host only | — | — | — | — |
| Request/respond/remove friendship | Requester/addressee only | — | — | — | — |
| Create goal | Creator becomes admin; treasurer in Mode A | — | — | — | — |
| Read/rotate goal invite code | — | — | Only if also admin | Admin only | — |
| Join goal by invite | — | Authenticated invite holder | — | — | — |
| Submit contribution | — | Own active membership only | Own contribution as member | Own contribution as member | — |
| Review Mode A contribution | — | — | Sole treasurer only | Not unless also treasurer | — |
| Change goal details/membership | — | — | Only if also admin | Admin only | — |
| Transfer treasurer role | — | — | Current treasurer + target member confirmation | Admin can initiate, current treasurer must authorize | — |
| Read public bill | — | — | — | — | Valid token through restricted RPC only |

### 5.9 Function hardening rules

Every `SECURITY DEFINER` function must:

- use `SET search_path = ''` and schema-qualify every referenced object;
- derive caller identity using `auth.uid()`; never accept `p_user_id` as the authority;
- validate all row ownership and membership inside the function;
- use `SELECT ... FOR UPDATE` for state transitions and uniqueness/race-sensitive operations;
- have `EXECUTE` revoked from `PUBLIC` and explicitly granted only to required roles;
- return the minimum necessary fields;
- be covered by positive and negative pgTAP tests.

The public bill RPC is an intentional exception to the normal private-function placement: it must be callable through the Data API by `anon`, but it returns a pre-approved projection only and cannot query arbitrary rows based on caller-supplied IDs.

After defining each function in the migration, apply explicit grants, for example:

```sql
revoke all on function public.get_public_bill_by_token(text) from public;
grant execute on function public.get_public_bill_by_token(text) to anon, authenticated;

revoke all on function public.persist_split_bill(text, public.split_mode, jsonb, jsonb, jsonb, text, text, boolean) from public;
grant execute on function public.persist_split_bill(text, public.split_mode, jsonb, jsonb, jsonb, text, text, boolean) to authenticated;
```

The exact `persist_split_bill` signature must match the final migration definition. Apply the same revoke-then-explicit-grant pattern to every RPC in Section 7.13. The Edge Function may call the persistence RPC with the caller's JWT so `auth.uid()` remains the signed-in host.

---

## 6. Deterministic Split Calculation Specification

### 6.1 Authority and input trust

The client may preview totals for responsiveness, but the server is authoritative. The `create-split-bill` Edge Function runs the shared deterministic TypeScript module `calculateSplitBill()` using `BigInt`. It ignores any client-supplied `calculated_total` and recomputes participant totals from line items, assignments, weights, and header amounts. The persistence RPC checks invariants again before inserting.

Gemini output is never accepted as a final calculation. The user must be able to edit all extracted fields before saving.

### 6.2 Canonical calculation rules

1. `line_total = unit_price × quantity` for every item.
2. `subtotal = Σ line_total`; the supplied header subtotal must match, or the user must correct it before save.
3. Each item must have at least one assignment.
4. For an assigned item, calculate each participant's raw share as `line_total × share_weight / Σ share_weight`.
5. Use integer division plus the **largest-remainder method** to distribute leftover Rupiah. Ties are broken by participant `sort_order`, then stable participant UUID. This guarantees no fractional Rupiah and deterministic output.
6. `proportional` mode allocates tax and service according to each participant's pre-adjustment item subtotal.
7. `equal` mode allocates tax and service equally across bill participants using largest remainder. It does not force item costs to be equal.
8. Discount is allocated proportionally against each participant's pre-discount amount. If all pre-discount bases are zero, allocate equally.
9. Final adjustment is performed only through deterministic remainder allocation; no hidden “rounding correction” may change a participant's share arbitrarily.
10. `Σ participant.calculated_total` must equal `grand_total` exactly.
11. `grand_total = subtotal + tax + service - discount` and must be non-negative.

### 6.3 Example

For a bill with `grand_total = 284500`, the server computes participant totals whose sum is exactly `284500`. The UI may show `Rp 86.250`, `Rp 74.750`, `Rp 69.500`, and `Rp 54.000`, but those values are only illustrative mockup data; production totals are calculated from that bill's actual assignments and charges.

### 6.4 Rounding acceptance tests

- One item assigned to 3 participants with equal weights and a value that does not divide by 3.
- Shared item with weights `2:1` and a remainder.
- One participant with zero item subtotal but included in equal tax/service mode.
- Discount that produces an odd remainder.
- Zero tax/service/discount.
- Single participant bill.
- Many items with mixed quantities and different assignments.
- Maximum accepted integer values and overflow rejection.
- Verify exact sum and repeatability across Node/Deno and test fixtures.

---

## 7. API, RPC, and Edge Function Contracts

### 7.1 General API conventions

- Base Supabase function URL: `/functions/v1/<function-name>`.
- Authenticated calls include `Authorization: Bearer <Supabase access token>` and the Supabase publishable key in `apikey`.
- Leave platform JWT verification enabled for user-only Edge Functions.
- JSON amounts use decimal strings, e.g. `"284500"`, never floating-point JSON numbers.
- UUIDs use canonical strings. Timestamps use ISO-8601 UTC.
- All functions return `{ "data": ..., "error": null, "request_id": "..." }` on success, or `{ "data": null, "error": { "code": "...", "message": "...", "retryable": false }, "request_id": "..." }` on failure.
- Do not return stack traces, SQL text, provider keys, or raw Gemini error bodies.

### 7.2 Standard HTTP error mapping

| HTTP | Code | Meaning |
|---:|---|---|
| 400 | `INVALID_ARGUMENT` | Malformed JSON, invalid field, unsupported value |
| 401 | `UNAUTHENTICATED` | Missing/invalid/expired Supabase JWT |
| 403 | `FORBIDDEN` | Authenticated caller lacks ownership, membership, or role |
| 404 | `NOT_FOUND` | Resource/token not found; public bill uses same response for revoked/invalid token |
| 409 | `CONFLICT` | Duplicate state, already reviewed, duplicate friendship, incompatible state |
| 413 | `FILE_TOO_LARGE` | Upload exceeds 5 MB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | MIME type is not JPEG/PNG/WebP |
| 422 | `RECEIPT_UNREADABLE` / `VALIDATION_FAILED` | OCR cannot reliably extract receipt or business validation fails |
| 429 | `RATE_LIMITED` | User quota or edge-level abuse limit reached; include `Retry-After` |
| 500 | `INTERNAL_ERROR` | Unexpected server error; no internal detail returned |
| 502 | `VISION_PROVIDER_ERROR` | Gemini upstream unavailable/invalid response |
| 503 | `TEMPORARILY_UNAVAILABLE` | Supabase/Storage/Realtime dependency unavailable |

### 7.3 Edge Function: `scan-receipt`

**Purpose:** Secure Gemini Vision proxy for receipt extraction only.

**Method:** `POST /functions/v1/scan-receipt`  
**Authentication:** Required; `verify_jwt = true`.  
**Rate limit (MVP defaults):** 5 scans per fixed UTC hour bucket and 20 scans per UTC day per user. Keep limits configurable as server constants.  
**File requirements:** The client compresses/resizes before upload; private Storage object max 5 MB; MIME must be JPEG, PNG, or WebP.

Input:

```json
{
  "receipt_path": "<auth.uid()>/draft/<uuid>.jpg",
  "mime_type": "image/jpeg",
  "locale": "id-ID"
}
```

Input validation:

- `receipt_path` must start with the authenticated user's UUID folder.
- The function downloads the object through the user-scoped Supabase client; a caller cannot scan another user's receipt.
- Validate actual content type and byte length, not only the request's MIME string.
- Consume quota atomically before calling Gemini. Do not consume quota for malformed requests rejected before provider use.
- Never accept a remote URL supplied by the client; this avoids arbitrary URL fetch/SSRF.

Gemini output schema (conceptual Zod contract):

```ts
const ReceiptResultSchema = z.object({
  items: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    qty: z.number().int().min(1).max(10_000),
    unit_price: z.string().regex(/^\d+$/),
  })).min(1).max(100),
  subtotal: z.string().regex(/^\d+$/),
  tax_amount: z.string().regex(/^\d+$/),
  service_amount: z.string().regex(/^\d+$/),
  discount_amount: z.string().regex(/^\d+$/),
  grand_total: z.string().regex(/^\d+$/),
  confidence: z.enum(["high", "medium", "low"]),
  notes: z.array(z.string().max(200)).max(10).default([]),
});
```

All amounts are decimal strings converted to `BigInt` for validation. The function rejects negative, fractional, unsafe, overflowing, or arithmetically inconsistent values. If provider extraction confidence is low, return a controlled `RECEIPT_UNREADABLE` response so the client can show Manual Entry.

Success response:

```json
{
  "data": {
    "items": [{ "name": "Iced Matcha Latte", "qty": 2, "unit_price": "38000" }],
    "subtotal": "76000",
    "tax_amount": "7600",
    "service_amount": "3800",
    "discount_amount": "0",
    "grand_total": "87400",
    "confidence": "high",
    "notes": []
  },
  "error": null,
  "request_id": "uuid"
}
```

The values above are an example payload, not expected OCR output. The client must allow user correction and must not save the bill from OCR response alone.

Quota response on limit:

```json
{
  "data": null,
  "error": {
    "code": "RATE_LIMITED",
    "message": "Receipt scan limit reached. Try again later.",
    "retryable": true
  },
  "request_id": "uuid"
}
```

The response includes `Retry-After` seconds and optional `remaining_hourly` / `remaining_daily` values. Never return another user's usage data.

### 7.4 Atomic scan quota function

Use `users.scan_hour_bucket`, `scan_hour_count`, `scan_day_bucket`, and `scan_day_count`. A `SECURITY DEFINER` RPC locks the current user's profile row with `FOR UPDATE`, resets bucket counters when a boundary changes, checks both limits, then increments both counters in one transaction. It accepts **no user ID parameter** and derives the user from `auth.uid()`.

If a user row is missing, fail closed. The `scan_*` columns are excluded from client `SELECT` grants. Add an Edge-level IP/network abuse limit in addition to per-user quota because a bot can create multiple accounts.

### 7.5 Edge Function: `create-split-bill`

**Purpose:** Recalculate bill totals in trusted TypeScript and save the bill plus all child rows atomically.  
**Method:** `POST /functions/v1/create-split-bill`  
**Authentication:** Required; signed-in host only.

Input:

```json
{
  "title": "Kopi Senja",
  "receipt_image_path": "<host-uuid>/draft/<file>.jpg",
  "split_mode": "proportional",
  "amounts": {
    "subtotal": "284500",
    "tax": "24500",
    "service": "12250",
    "discount": "15000"
  },
  "participants": [
    { "client_ref": "p1", "user_id": "<uuid>", "guest_name": null, "display_name": "Ardi" },
    { "client_ref": "p2", "user_id": null, "guest_name": "Guest 1", "display_name": "Guest 1" }
  ],
  "items": [
    {
      "client_ref": "i1",
      "name": "Truffle Fries",
      "quantity": 1,
      "unit_price": "55000",
      "assignments": [
        { "participant_ref": "p1", "share_weight": "1" },
        { "participant_ref": "p2", "share_weight": "1" }
      ]
    }
  ],
  "public_payout_info_enabled": false
}
```

Behavior:

1. Validate request with Zod and enforce participant/item count limits (MVP: 2–30 participants, 1–100 items).
2. Reject duplicate participant user IDs and invalid guest identity combinations.
3. Validate referenced users exist. Guest rows always have `user_id = null`.
4. Run `calculateSplitBill()` using `BigInt`; ignore any incoming per-participant calculated totals.
5. Generate 24 cryptographically random bytes for `share_token`; encode as unpadded base64url. This yields 192 bits of entropy and a 32-character token.
6. Call one SQL persistence RPC with the computed server result, full bill snapshot, and raw token. The RPC stores the SHA-256 hash in `share_token_hash` for public lookup and stores the raw token in the restricted server-only `share_token` column (excluded from broad `SELECT`), inserts header/participants/items/assignments, validates total sums and same-bill relationships, and commits once.
7. Return the share URL and token to the host. Do not persist the raw token in logs or analytics; the host may retrieve it later via `get_bill_share_link` or invalidate it via `rotate_bill_share_token` / disabling `share_enabled`.

Success response:

```json
{
  "data": {
    "bill_id": "uuid",
    "share_url": "https://app.example.com/bill/<token>",
    "share_token": "<raw-token>",
    "grand_total": "284500",
    "participants": [
      { "participant_id": "uuid", "display_name": "Ardi", "calculated_total": "74750" }
    ]
  },
  "error": null,
  "request_id": "uuid"
}
```

**Atomicity guarantee:** if any participant, item, assignment, or invariant fails, no bill rows are committed. A failed save must never leave a header-only bill.

### 7.6 SQL RPC: persistence for split bill

Suggested internal signature:

```sql
public.persist_split_bill(
  p_title text,
  p_split_mode public.split_mode,
  p_amounts jsonb,
  p_participants jsonb,
  p_items jsonb,
  p_share_token text,
  p_receipt_image_path text,
  p_public_payout_info_enabled boolean
) returns jsonb
```

Required checks inside RPC:

- `auth.uid()` is not null and becomes `host_user_id`.
- Token matches the expected base64url length/character set; store both `share_token` (restricted server-only column) and `share_token_hash = extensions.digest(convert_to(p_share_token, 'UTF8'), 'sha256')`.
- A bill token hash is unique.
- This endpoint is invoked only when the host confirms **Generate Shareable Bill**; create with `share_enabled = true`. A non-shared draft must use a separate draft path and must not expose a token.
- `receipt_image_path`, when present, starts with the authenticated host's UUID folder and references an object in the private `receipts` bucket.
- All `user_id` participant references exist and are not the host if product policy chooses to prevent self-duplication; otherwise enforce only unique-per-bill.
- Every item and participant reference belongs to this new bill.
- Every item has at least one assignment; each assignment weight is positive.
- `subtotal_amount` matches `Σ(unit_price × quantity)`.
- `Σ calculated_total` equals `grand_total`.
- No client-controlled host ID, `is_paid`, `paid_at`, or privileged flag is accepted.

The function is callable only by `authenticated` through the trusted Edge Function. If the RPC uses `SECURITY DEFINER`, pin its search path to empty and schema-qualify all references.

### 7.7 RPC: `set_split_participant_paid`

**Signature:** `set_split_participant_paid(p_participant_id uuid, p_is_paid boolean)`  
**Caller:** bill host only.  
**Behavior:** resolve participant and bill, verify `host_user_id = auth.uid()`, lock participant row, update `is_paid`, and set `paid_at = now()` on paid or `NULL` on unpaid. Guests cannot call it. Return updated participant paid state only.

**Companion host-only share-link RPCs:**

- `get_bill_share_link(p_bill_id uuid)`: host only; returns the active `share_token` and `share_enabled` flag so the host can re-share from bill history without rotating an active link.
- `rotate_bill_share_token(p_bill_id uuid)` / `set_bill_share_enabled(p_bill_id uuid, p_enabled boolean)`: host only; rotates both `share_token` and `share_token_hash` (immediately invalidating the old link) or disables public sharing.

### 7.8 RPC: `get_public_bill_by_token`

**Signature:** `get_public_bill_by_token(p_share_token text) returns jsonb`  
**Allowed roles:** `anon`, `authenticated`.  
**Read-only:** yes.  
**Access:** token hash match + `share_enabled = true`.

Response projection:

```json
{
  "bill": {
    "title": "Kopi Senja",
    "created_at": "2026-12-21T10:00:00Z",
    "grand_total": "284500",
    "subtotal": "...",
    "tax_amount": "...",
    "service_amount": "...",
    "discount_amount": "...",
    "split_mode": "proportional"
  },
  "participants": [
    {
      "display_name": "Budi",
      "calculated_total": "86250",
      "is_paid": false,
      "item_count": 3
    }
  ],
  "items": [
    { "name": "Truffle Fries", "quantity": 1, "unit_price": "55000" }
  ],
  "payout": {
    "enabled": true,
    "methods": [
      { "type": "bank", "provider": "BCA", "account_number": "...", "account_name": "..." }
    ],
    "qris_available": true
  }
}
```

Public projection rules:

- Never return host email, Auth ID, username, private profile fields, friend list, internal storage path, receipt image path, invite code, or goal data.
- Return payout fields only when both the bill-level `public_payout_info_enabled` flag and the selected payout object's explicit `is_public = true` flag are set.
- Return only default payout method(s) intentionally marked for bill display, read live from `users.payment_info` so disabling `is_public` or removing a payout method immediately stops exposing it on older shared bills (privacy-first default; per-bill payout snapshots are deferred unless product needs change). Validate JSON shape at write time.
- Do not return QRIS Storage path. Return a boolean and use a separate token-validated Edge Function to issue a short-lived signed URL.
- Invalid, disabled, revoked, and unknown tokens produce the same public `404 BILL_NOT_FOUND` response.
- The function must be `SECURITY DEFINER`, `SET search_path = ''`, fully schema-qualified, and return only the fixed projection.

### 7.9 Edge Function: `get-public-bill-media`

**Purpose:** Create a short-lived URL for a QRIS image attached to a bill's intentionally public payout method.  
**Method:** `POST /functions/v1/get-public-bill-media`  
**Authentication:** No user account required; bill token required.  
**Behavior:** validate token through the public bill RPC, resolve the linked `payout-qris` path server-side, confirm that public payout sharing is enabled, and create a signed URL with 5-minute TTL. The path is never returned. Do not sign a QRIS file for an unshared/disabled bill.

### 7.10 Friend RPCs

| RPC | Input | Authorization and behavior |
|---|---|---|
| `search_users` | `p_query text`, `p_limit int` | Authenticated; exact/prefix username only; return `id`, `username`, `display_name`, `avatar_url`; cap results (e.g. 20); never return email/payment info |
| `request_friendship` | `p_addressee_id uuid` | Actor is `auth.uid()`; reject self-friend; reject duplicate; if reverse pending exists, either atomically accept it or return conflict per UX decision |
| `respond_friendship` | `p_friendship_id uuid`, `p_accept boolean` | Only addressee may respond to pending request; accept changes status; reject deletes the pending row or stores a rejected state only if enum is extended in a future migration |
| `remove_friendship` | `p_friendship_id uuid` | Requester or addressee may remove the relationship |

The QR profile deep link resolves to the same authenticated username lookup flow; a QR code is an identifier, not an authorization token.

### 7.11 Shared Goal RPCs

#### `create_shared_goal`

Input:

```json
{
  "title": "Bali Trip 2026",
  "target_amount": "6000000",
  "mode": "treasurer",
  "deadline": "2027-03-01T00:00:00Z",
  "payment_destination": { "type": "bank", "provider": "BCA", "account_number": "...", "account_name": "..." }
}
```

Behavior:

- Authenticated creator becomes an active goal member in the same transaction.
- `treasurer` mode: set `treasurer_user_id = auth.uid()`, insert creator membership with `role = 'treasurer'` and `is_admin = true`.
- `self_managed` mode: set `treasurer_user_id = NULL`, do not store a shared payout destination, insert creator with `role = 'admin'` and `is_admin = true`.
- Generate a 24-byte cryptographically random invite code (192-bit entropy, base64url without padding), store its SHA-256 hash in `invite_code_hash` for lookup and store the raw code in the restricted server-only `invite_code` column (excluded from broad `SELECT` and logs) so the admin can re-copy it via `get_goal_invite_code` or revoke/rotate it via `rotate_goal_invite_code`.
- Reject a self-managed goal that includes a shared payout destination.

#### `join_goal_by_invite_code`

**Signature:** `join_goal_by_invite_code(p_invite_code text) returns jsonb`  
**Caller:** authenticated only.  
**Behavior:** hash the code, locate an active goal, lock the goal row, enforce membership cap and duplicate rules, insert member with `role = 'member'`, and return safe goal summary. The raw invite code is never logged or exposed via broad `SELECT`. A code may be revoked by rotating both `invite_code` and `invite_code_hash` via `rotate_goal_invite_code`.

#### `create_goal_contribution`

**Input:** `goal_id`, `amount` as decimal string, optional `proof_image_path`.  
**Treasurer Mode:** submitter must be active member; proof is required by MVP policy; path must match `<goal_id>/<auth.uid()>/<contribution_id>.<ext>`; contribution status is forced to `pending`; `confirmed_by` and `confirmed_at` remain null.  
**Self-Managed Mode:** submitter must be active member; proof optional; if present, path must match the same goal/user structure; status is set to `confirmed`; `confirmed_by = auth.uid()` and `confirmed_at = now()`.  
Client cannot choose the status or confirmer fields.

#### `review_goal_contribution`

**Signature:** `review_goal_contribution(p_contribution_id uuid, p_decision text, p_rejection_reason text default null)`  
**Caller:** sole current treasurer for the goal.  
**Decision:** `confirm` or `reject`.  
**Atomicity:** lock contribution row `FOR UPDATE`; verify Mode A and treasurer identity; require current status `pending`; execute `UPDATE ... WHERE id = ... AND status = 'pending'`; set `confirmed_by = auth.uid()` and `confirmed_at = now()`; for rejection, require a bounded non-empty reason. If update count is not exactly one, return `409 CONTRIBUTION_ALREADY_REVIEWED`. A second confirmation must not add progress twice.

#### Goal summary and streak

`get_goal_summary(p_goal_id uuid)` returns only for active members. It aggregates confirmed contribution amounts, target progress, per-member totals, pending count for the treasurer, and Mode B weekly streaks.

Streak definition for MVP:

- A personal weekly streak increments for each consecutive ISO week with at least one confirmed contribution.
- The group streak increments for each consecutive ISO week in which every active member with a non-zero `personal_target` has at least one confirmed contribution.
- Use `Asia/Makassar` as the product's initial week-boundary timezone; store all timestamps as `timestamptz` in UTC and compute week buckets explicitly in that timezone.
- Rejected and pending contributions do not count.
- Streaks are derived data, not client-editable persisted balances.

### 7.12 `get_home_dashboard`

**Signature:** `get_home_dashboard()`  
**Caller:** authenticated only.  
**Recommended execution:** `SECURITY INVOKER` so RLS continues to filter underlying rows.  
**Response sections:**

```json
{
  "pending_to_collect": {
    "amount": "140250",
    "unpaid_participant_count": 2
  },
  "active_shared_goals": [
    {
      "goal_id": "uuid",
      "title": "Bali Trip 2026",
      "mode": "treasurer",
      "confirmed_amount": "4200000",
      "target_amount": "6000000",
      "pending_proof_count": 1,
      "group_streak_weeks": null
    }
  ],
  "recent_split_bills": [
    {
      "bill_id": "uuid",
      "title": "Kopi Senja",
      "grand_total": "284500",
      "paid_count": 3,
      "participant_count": 4,
      "created_at": "2026-12-21T10:00:00Z"
    }
  ]
}
```

Rules:

- `Pending to Collect` sums unpaid participant totals only for bills hosted by the current user. It does not treat money as held by the app.
- Active goals include only active memberships. In Treasurer Mode, show pending proofs only to the treasurer; other members receive no private reviewer queue.
- In Self-Managed mode, show the derived streak and personal progress only for data visible to that member under the goal privacy model.
- Recent bills include bills hosted by the user and bills where the user is a registered participant. Guest-only local data is not part of cloud dashboard.

### 7.13 Suggested RPC list and grants

| Function | Role grants | `SECURITY DEFINER`? | Reason |
|---|---|---:|---|
| `get_public_bill_by_token(text)` | anon, authenticated | Yes | Fixed safe projection without table grants |
| `persist_split_bill(...)` | authenticated | Yes | Atomic inserts across four tables; validates `auth.uid()` |
| `set_split_participant_paid(...)` | authenticated | Yes | Host-only status change |
| `get_bill_share_link(uuid)` | authenticated | Yes | Host-only retrieval of server-only `share_token` for re-sharing |
| `rotate_bill_share_token(uuid)` / `set_bill_share_enabled(uuid, boolean)` | authenticated | Yes | Host-only link rotation or revocation |
| `update_my_profile(...)` | authenticated | Yes | Safe profile columns; payout JSON validation |
| `search_users(...)` | authenticated | Yes | Return limited public profile fields only |
| `request_friendship(...)` | authenticated | Yes | Pair uniqueness and direction checks |
| `respond_friendship(...)` | authenticated | Yes | Addressee-only transition |
| `remove_friendship(...)` | authenticated | Yes | Endpoint-only removal |
| `create_shared_goal(...)` | authenticated | Yes | Goal + creator membership + invite hash atomically |
| `get_goal_invite_code(uuid)` / `rotate_goal_invite_code(uuid)` | authenticated | Yes | Admin-only retrieval or rotation of server-only `invite_code` |
| `join_goal_by_invite_code(...)` | authenticated | Yes | Hash lookup, lock, membership insert |
| `create_goal_contribution(...)` | authenticated | Yes | Force status by goal mode |
| `review_goal_contribution(...)` | authenticated | Yes | Treasurer-only locked status transition |
| `get_goal_summary(uuid)` | authenticated | Prefer invoker | RLS-visible aggregate |
| `get_home_dashboard()` | authenticated | Prefer invoker | RLS-visible dashboard aggregate |
| `consume_scan_quota()` | authenticated | Yes | Atomic row lock/update of server-only quota counters |

For every `SECURITY DEFINER` RPC, explicitly revoke default `PUBLIC` execute permission and grant only the listed role. The public RPC must not accept arbitrary IDs as authority; all other mutations use `auth.uid()` as the actor.

### 7.14 Feature-specific error codes

| Operation | Code | HTTP | Trigger |
|---|---|---:|---|
| `scan-receipt` | `RECEIPT_UNREADABLE` | 422 | Image is valid but extraction confidence/structure is insufficient |
| `scan-receipt` | `SCAN_HOURLY_LIMIT` / `SCAN_DAILY_LIMIT` | 429 | Per-user quota reached |
| `scan-receipt` | `VISION_PROVIDER_ERROR` | 502 | Gemini unavailable or invalid upstream response |
| `create-split-bill` | `BILL_TOTAL_MISMATCH` | 422 | Item/header/participant totals do not reconcile |
| `create-split-bill` | `INVALID_ASSIGNMENT` | 422 | Missing item assignment, bad weight, or cross-bill reference |
| `create-split-bill` | `DUPLICATE_PARTICIPANT` | 409 | Same registered user appears more than once in a bill |
| `create-split-bill` | `BILL_SAVE_CONFLICT` | 409 | Token/hash or transaction conflict after safe retry policy |
| `set_split_participant_paid` | `NOT_BILL_HOST` | 403 | Caller is not the bill host |
| `get_public_bill_by_token` | `BILL_NOT_FOUND` | 404 | Invalid, revoked, or unknown token (same response) |
| `join_goal_by_invite_code` | `INVITE_INVALID` | 404 | Unknown, revoked, or inactive invite |
| `join_goal_by_invite_code` | `ALREADY_MEMBER` | 409 | Membership already exists |
| `create_goal_contribution` | `GOAL_NOT_MEMBER` | 403 | Caller is not an active member |
| `review_goal_contribution` | `TREASURER_REQUIRED` | 403 | Caller is not the current treasurer |
| `review_goal_contribution` | `CONTRIBUTION_ALREADY_REVIEWED` | 409 | Contribution no longer has `pending` status |
| Storage media signing | `MEDIA_NOT_SHARED` | 403 | Resource does not meet the applicable sharing/role check |

---

## 8. Supabase Storage Specification

### 8.1 Buckets

All buckets are **Private**. Storage path values in application tables are internal object names, not public URLs.

| Bucket | Purpose | Path pattern | Who can upload | Who can read |
|---|---|---|---|---|
| `receipts` | Source receipt image | `<user_id>/draft/<random-file-id>.<ext>` | Authenticated owner | Owner; optionally bill host only |
| `transfer-proofs` | Member proof for a Treasurer Mode contribution | `<goal_id>/<user_id>/<contribution_id>.<ext>` | Active goal member who owns the folder | Submitter and current goal treasurer; active admins only if product privacy policy explicitly allows |
| `payout-qris` | Private saved QRIS/payment image | `<user_id>/<random-file-id>.<ext>` | Owner | Owner; authorized goal members or public bill media Edge Function only after explicit sharing flag |

### 8.2 Bucket configuration

| Setting | Value |
|---|---|
| Public | `false` |
| Max file size | `5 MB` |
| Allowed MIME | `image/jpeg`, `image/png`, `image/webp` |
| File extension | Must match validated MIME; reject SVG and executable formats |
| Upload filename | Server/client-generated UUID; no user-supplied path segments |
| Signed URL TTL | 5 minutes for private image display; use 1–5 minutes for public bill QRIS |
| Permanent public URL | Forbidden for all three buckets |

### 8.3 Bucket provisioning

Apply the bucket restrictions through migration/management tooling and verify them in the Supabase dashboard:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('transfer-proofs', 'transfer-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('payout-qris', 'payout-qris', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
```

### 8.4 Storage RLS policy requirements

Supabase Storage access is controlled by RLS on `storage.objects`. Policies must include `bucket_id` and path ownership checks. Use `storage.foldername(name)` rather than trusting a client-supplied owner field.

Illustrative policy pattern for receipt uploads:

```sql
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
```

Equivalent policies must be added for `payout-qris`, with the same first-folder ownership rule. For clarity, its own-folder policies are:

```sql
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
```

For `transfer-proofs`, the first path segment is `goal_id`, so use a helper that validates both:

- second path segment equals `auth.uid()`;
- the caller has an active `goal_members` row for the first segment;
- for reads of another member's proof, the caller is the current `treasurer_user_id` for that goal, or an explicitly allowed admin under the selected privacy policy.

Recommended policy shape (the helper compares path segments as text and returns only a boolean):

```sql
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
```

Implement those two helper functions as follows:

```sql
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
```

Do not grant these helpers to `anon`. The two Storage policies above plus owner-only `receipts`/`payout-qris` policies are the complete user-facing Storage read/write surface. No broad `bucket_id = ...` select policy is permitted. No client receives `service_role` to circumvent Storage RLS. `UPDATE`, `MOVE`, and `DELETE` are denied unless a dedicated cleanup/replacement flow has explicit ownership checks.

Because the base `goal_contributions` SELECT grant deliberately omits `proof_image_path`, add `get_goal_contribution_proof_path(p_contribution_id uuid)` as an authenticated RPC. It returns the object path only when `auth.uid()` is the contribution submitter or the current goal treasurer. The caller then requests a short-lived Storage signed URL; the Storage `SELECT` policy independently validates access. Apply the same pattern to `get_bill_receipt_path(p_bill_id uuid)`, host-only, if the UI needs to reopen a stored receipt.

### 8.5 Upload flow

1. Client compresses/resizes image locally.
2. Client creates a UUID filename and deterministic path under its allowed folder.
3. Client uploads using its authenticated Supabase session.
4. Backend validates object existence, bucket, owner path, byte size, MIME, and association before accepting the path into a database row.
5. Read access uses `createSignedUrl()` only after RLS authorization or server authorization.
6. Signed URLs are treated as temporary bearer secrets. Do not persist them in database rows or analytics events.

### 8.6 QRIS sharing flow

- Saved QRIS defaults to private.
- A bill host must explicitly enable `public_payout_info_enabled` for a specific bill and the payout method must have `is_public = true`.
- A goal treasurer's payment destination is visible only to active goal members.
- Public bill JSON contains `qris_available`, not the Storage path.
- `get-public-bill-media` revalidates the bill token and share flags, then returns a 5-minute signed URL.
- Revoke share access by disabling the bill link and/or public payout flag. Already-issued signed URLs remain valid until their short TTL expires.

### 8.7 Retention and deletion policy

| Media | Retention | Cleanup rule |
|---|---|---|
| Receipt photo | 90 days after bill creation by default | Nightly scheduled `purge-expired-media` deletes the object and clears `receipt_image_path`; bill line items remain |
| Transfer proof | Until goal closure + 180 days, or 180 days after review if the goal is still active | Keep evidence for reasonable dispute/audit window; then delete object and clear path |
| Saved QRIS | Until user replaces/removes payout method | Delete replaced object only after database reference has been updated successfully |

Scheduled cleanup must be idempotent. Delete Storage objects first only after confirming no active database reference remains; then clear stale paths. Log object IDs and outcome, never signed URLs or QRIS image bytes. Retention windows are MVP defaults and must be shown in the privacy notice before public beta.

---

## 9. Supabase Realtime Specification

### 9.1 Realtime scope

Realtime is required for Shared Goals, not for every UI update.

Subscribe to Postgres Changes for:

- `goal_contributions` INSERT/UPDATE;
- `shared_goals` UPDATE when title, target, deadline, or activity changes;
- optionally `goal_members` INSERT/UPDATE for membership changes.

Only publish the tables needed by MVP. Do not publish `users.payment_info` changes or private Storage paths through a public Broadcast channel.

### 9.2 Client behavior

1. User opens a goal and the app confirms membership through RLS-backed query/RPC.
2. Client subscribes with the current Supabase Auth session.
3. On a relevant event, invalidate the TanStack Query key for that goal.
4. Fetch `get_goal_summary(goal_id)` again. The server-computed summary remains the source of truth.
5. On reconnect, resubscribe and refetch; Realtime event delivery is not guaranteed to be a durable event log.

### 9.3 Acceptance criteria

- Non-member receives no row payload for a goal.
- A member sees a new contribution after server commit without manual reload.
- Treasurer sees pending proof count change and updated review state.
- Members see confirmed progress change after treasurer review.
- Rejected contributions do not increase confirmed progress.
- A duplicated/out-of-order event does not duplicate progress because the client refetches aggregate state.

---

## 10. Vercel Public Bill and OG Card Contract

### 10.1 Route

`GET /api/bill-card/[token]`

**Purpose:** Return a PNG image for WhatsApp preview and “Save PNG Card” UI. The endpoint reads the restricted public RPC and renders with `@vercel/og` / `ImageResponse`.

**Input:** `token` from URL path. No account login required.

**Data source:** `get_public_bill_by_token(token)` only. Do not query `users`, `split_bills`, `split_participants`, or payout JSON directly with a broad service-role query.

**Successful response:**

- `200 OK`
- `Content-Type: image/png`
- `X-Content-Type-Options: nosniff`
- `Cache-Control: public, max-age=60, s-maxage=60, must-revalidate` so WhatsApp and social crawlers reliably fetch `og:image`, while keeping edge cache TTL short (60 seconds) so link revocation takes effect promptly. Public bill JSON responses remain `private, no-store`.

**Errors:**

- Invalid/revoked link: `404` branded generic unavailable image or `404` JSON if the request explicitly asks for JSON.
- Upstream Supabase failure: `503` fallback image with no private data.
- Rendering error: `500` generic fallback; log request ID only.

### 10.2 Card composition

The generated card should follow `DESIGN.md` and the `03-shareable-bill-card.jpg` reference:

- Dark Forest canvas and matte card surfaces.
- Lemon Lime title/total header with dark ink text.
- Bill title, creation date, split mode, grand total.
- Per-person name and calculated amount.
- Payment destination only when `payout.enabled = true`.
- No email, username, Auth ID, receipt photo, QRIS Storage path, friend information, or private goal data.
- If there are too many participants, render a bounded number and a `+N more` indicator rather than creating an excessively tall image.

### 10.3 OG metadata on `/bill/[token]`

The public route must render server-readable metadata:

- `og:title`: bill title + `saveyourupiah` descriptor.
- `og:description`: grand total and participant count, without exposing extra personal data.
- `og:image`: absolute URL to `/api/bill-card/[token]`.
- `og:type`: `website`.
- `twitter:card`: `summary_large_image`.
- canonical URL: public bill URL.

**Critical implementation caveat:** changing `<meta>` tags in a client-side React effect is not enough for social crawlers. The deployment must provide server-rendered HTML or a Vercel rewrite/edge response that injects valid OG tags for `/bill/[token]` before the client hydrates. Keep Expo Router as the client stack; do not silently replace the chosen frontend framework. Verify the actual deployed HTML source with a crawler/debugger before launch.

### 10.4 Caching and revocation

- MVP: `private, no-store` for bill JSON responses; `public, max-age=60, s-maxage=60, must-revalidate` for `/api/bill-card/[token]` PNG responses so social crawlers (such as WhatsApp) reliably render `og:image` while capping revocation lag to 60 seconds.
- `share_enabled = false` immediately blocks fresh RPC reads and uncached PNG requests. Previously downloaded PNGs, screenshots, or crawler-cached previews cannot be recalled; disclose this in UX.
- Rate-limit by token hash and IP at the edge, while avoiding raw-token logging.

---

## 11. Privacy and Data Handling

### 11.1 Data classification

| Data | Classification | Exposure rule |
|---|---|---|
| Email/Auth identity | Private account data | Supabase Auth only; never returned by public profile or bill RPC |
| Username/display name/avatar | Limited profile data | Self plus restricted search result; bill participant name comes from snapshot |
| `payment_info` | Sensitive financial contact information | Owner-only by default; bill/goal display requires explicit sharing |
| Split bill amounts/items | Shared financial record | Host and registered participants; public projection only with valid share token |
| Transfer proof image | Sensitive evidence | Submitter and designated treasurer only |
| QRIS image | Sensitive payout media | Owner by default; short-lived signed URL after explicit sharing |
| Invite/share token | Bearer capability | Stored in restricted server-only column alongside SHA-256 hash; retrievable only by host/admin RPC; never log |
| Scan quota fields | Operational private metadata | Server-only; excluded from client column grants |

### 11.2 Logging rules

Allowed: request ID, function name, duration, result code, anonymized user ID hash, quota outcome, provider status class.

Forbidden: access/refresh JWT, service-role/Gemini keys, raw share/invite token, bank account number, QRIS image bytes, receipt image bytes, transfer proof image bytes, signed URL, raw email, and complete provider request payloads.

### 11.3 Non-custodial product language

Use “recorded”, “marked as paid”, “confirmed by treasurer”, and “tracked contribution”. Avoid language that implies the app received, held, transferred, guaranteed, or settled money. `confirmed` means a group member reviewed the record/evidence; it is not bank verification.

---

## 12. Rate Limits and Abuse Controls

| Surface | Initial MVP limit | Additional controls |
|---|---:|---|
| `scan-receipt` | 5/user/hour and 20/user/day | Atomic DB quota, 5 MB cap, IP-level edge limit, provider timeout |
| `search_users` | 30 requests/minute/user | Prefix-only search, max 20 results, generic empty response |
| `request_friendship` | 20 new requests/day/user | Unique unordered pair, duplicate conflict, optional abuse/report flow later |
| `join_goal_by_invite_code` | 10 attempts/minute/user | Hash lookup, generic invalid code response, IP edge limit |
| Public bill RPC | 60 requests/minute/IP per token family (initial) | WAF/edge limit, no-store response, token entropy, generic 404 |
| `get-public-bill-media` | 10 signed URL requests/minute/token | 5-minute signed URL, link flag verification |

These are initial operational values, not hard product promises. Instrument false positives and adjust only through server configuration. Do not rely on client-side timers or UI disable states as rate limiting.

---

## 13. Security Testing and Beta Gate

### 13.1 Supabase Security Advisor checklist

Before beta, review both Security Advisor and Performance Advisor. Required checks:

- [ ] RLS enabled on all nine public application tables.
- [ ] No application table accidentally exposed without RLS.
- [ ] No `anon` `SELECT`/`INSERT`/`UPDATE`/`DELETE` grants on private tables.
- [ ] No SECURITY DEFINER function with mutable/unpinned `search_path`.
- [ ] No unnecessary SECURITY DEFINER functions in exposed schemas.
- [ ] All exposed RPCs have explicit `REVOKE EXECUTE FROM PUBLIC` and explicit role grants.
- [ ] No service-role or Gemini key in app bundles, source maps, logs, or public environment variables.
- [ ] Storage buckets are private with MIME/size restrictions.
- [ ] Storage RLS does not allow broad bucket-wide reads.
- [ ] RLS policy predicates use indexes on ownership/membership columns.
- [ ] No unused indexes or unindexed high-volume filter paths.
- [ ] Realtime publication contains only required tables.
- [ ] Database backups and point-in-time recovery settings are reviewed before public beta.

### 13.2 Negative RLS tests — account isolation

Create User A, User B, and an anonymous client. Use real JWTs for each role.

| Test | Attempt | Expected result |
|---|---|---|
| RLS-001 | Anon selects `users` | Denied/no rows |
| RLS-002 | Anon selects `split_bills` | Denied/no rows |
| RLS-003 | Anon selects any of the nine tables | Denied |
| RLS-004 | User A selects User B's `users` row | No rows |
| RLS-005 | User A edits User B's profile/payout | Denied |
| RLS-006 | User A directly inserts/updates/deletes any core table | Permission denied; RPC required |
| RLS-007 | User B selects a bill where B is not host/participant | No rows |
| RLS-008 | User B selects a bill where B is a registered participant | Allowed only for that bill |
| RLS-009 | User B attempts to mark another participant paid | Denied |
| RLS-010 | User A tries to read another goal's payment destination | No rows |
| RLS-011 | User A attempts to read another goal's contributions | No rows |
| RLS-012 | Guest participant attempts to use cloud table access | Impossible; guest has no Auth identity |

### 13.3 Negative goal authorization tests

- [ ] Member submits Mode A contribution with `status = confirmed` in payload; server ignores/rejects and persists `pending` only.
- [ ] Member sends `confirmed_by` for self; field is ignored/rejected and remains null.
- [ ] Member calls `review_goal_contribution`; receives `403 FORBIDDEN`.
- [ ] Admin who is not treasurer calls `review_goal_contribution`; receives `403 FORBIDDEN`.
- [ ] Current treasurer reviews a pending contribution; exactly one transition succeeds.
- [ ] Two concurrent review requests race; one succeeds, the other returns `409 CONTRIBUTION_ALREADY_REVIEWED`.
- [ ] User not in goal calls `get_goal_summary`; receives `403` or safe `404`.
- [ ] Expired/revoked invite code cannot join a group.
- [ ] User cannot change their own role to admin/treasurer using direct API or forged payload.

### 13.4 Split bill integrity tests

- [ ] Host saves bill; four tables commit in one transaction.
- [ ] Force an invalid assignment halfway through; no bill or child rows remain.
- [ ] Participant from another bill is assigned to an item; composite FK rejects it.
- [ ] Every item has at least one assignment.
- [ ] Every assignment weight is positive.
- [ ] Client-supplied participant totals are ignored.
- [ ] Participant totals sum exactly to `grand_total`.
- [ ] Duplicate participant account in one bill is rejected.
- [ ] `share_token_hash` collision is retried safely; raw token is not logged.
- [ ] Disabled/revoked token returns the same public 404 as unknown token.
- [ ] Public response contains no email, Auth ID, username, private storage path, or friend list.

### 13.5 Storage tests

- [ ] Upload non-image MIME; denied.
- [ ] Upload SVG/HTML/PDF; denied.
- [ ] Upload image larger than 5 MB; denied.
- [ ] User A uploads to User B's folder; denied.
- [ ] Non-member accesses another goal's proof; denied.
- [ ] Goal member reads own proof; allowed.
- [ ] Treasurer reads a proof submitted to their goal; allowed.
- [ ] Public visitor cannot download private bucket path directly.
- [ ] Signed URL expires within configured TTL.
- [ ] QRIS signed URL cannot be created when bill payout sharing is disabled.
- [ ] Replaced QRIS image is not deleted until its new database reference is committed.

### 13.6 Edge Function / AI abuse tests

- [ ] Missing JWT to `scan-receipt`; 401.
- [ ] Expired/wrong-project JWT; 401.
- [ ] Valid JWT but another user's storage path; 403/404 without revealing path existence.
- [ ] Oversized image; 413.
- [ ] Fake MIME with non-image bytes; 415/422.
- [ ] Hour/day quota exceeded; 429 and correct `Retry-After`.
- [ ] Simultaneous requests at quota boundary cannot exceed the limit because counter update is locked.
- [ ] Gemini malformed JSON; 502/422 safe error, no stack trace.
- [ ] Gemini prompt injection text inside receipt does not alter output schema or application behavior.
- [ ] Gemini attempts to return decimal/fraction amounts; rejected.
- [ ] Gemini totals do not reconcile; rejected or returned for manual correction.
- [ ] Gemini timeout; controlled retryable error.
- [ ] Logs contain no image bytes, keys, tokens, or account numbers.

### 13.7 Client bundle and deployment tests

- [ ] Scan Android/iOS build output and Expo Web bundle for `SUPABASE_SERVICE_ROLE_KEY`/secret key and `GEMINI_API_KEY`; zero matches.
- [ ] Verify only Supabase URL and publishable/anon key are public.
- [ ] Verify Vercel project environment variables are server-only.
- [ ] Verify edge function config keeps JWT verification enabled for authenticated functions.
- [ ] Verify the public bill route emits server-readable OG tags in the raw HTTP response.
- [ ] Verify `/api/bill-card/[token]` returns PNG with correct content type and no private data.
- [ ] Verify share revocation blocks future JSON/PNG requests.

### 13.8 Beta exit criteria

Beta may proceed only when:

1. No critical/high Security Advisor finding remains unresolved.
2. All negative RLS tests pass across User A, User B, and anon.
3. Storage isolation and MIME/size tests pass.
4. Atomic double-review and split-save rollback tests pass.
5. Server secrets are absent from all client artifacts.
6. Public bill and OG response expose only the approved projection.
7. Realtime updates work for authorized members and do not leak rows to non-members.
8. Privacy copy clearly explains public bill links, proof retention, QRIS sharing, and the non-custodial nature of the app.

---

## 14. Implementation Task Breakdown

### Phase 0 — Project and environment hardening

- [ ] Start with 1 Supabase Cloud MVP/dev project plus local Supabase CLI workflow; split dedicated staging and production projects before public beta, never sharing production secrets across environments.
- [ ] Set up Supabase CLI migrations and local development workflow.
- [ ] Configure Auth providers: Google and Email/Password.
- [ ] Configure allowed OAuth redirect URLs and deep-link scheme `saveyourupiah://`.
- [ ] Configure server-only Edge Function secrets and Vercel server environment variables.
- [ ] Add secret scanning and `.gitignore` checks.

**Deliverable:** reproducible local Supabase environment and verified Auth session from Expo.

### Phase 1 — Database foundation

- [ ] Apply enum/schema/table migration for nine tables.
- [ ] Add indexes, constraints, timestamp triggers, Auth profile trigger.
- [ ] Add helper functions in non-exposed `private` schema.
- [ ] Enable RLS and apply table grants/policies.
- [ ] Add pgTAP tests for table isolation and function grants.

**Deliverable:** secure relational foundation with no direct anonymous access.

### Phase 2 — Profile, payout, and friendships

- [ ] Implement `update_my_profile` with username validation and unique conflict handling.
- [ ] Validate `payment_info` JSON shape and per-method field limits.
- [ ] Implement `search_users`, `request_friendship`, `respond_friendship`, `remove_friendship`.
- [ ] Add QR profile deep link resolution.
- [ ] Add rate limiting for search and friend requests.

**Deliverable:** Profile and Friends screens backed by authenticated RPCs.

### Phase 3 — Snap-to-Split

- [ ] Configure private `receipts` bucket and RLS policies.
- [ ] Implement client image compression and private upload.
- [ ] Implement `scan-receipt` Edge Function with JWT check, quota RPC, Gemini request, Zod validation, and safe errors.
- [ ] Implement shared `calculateSplitBill` TypeScript module using `BigInt`.
- [ ] Create deterministic rounding fixtures and property-based tests.
- [ ] Implement `persist_split_bill` transaction RPC.
- [ ] Implement `set_split_participant_paid` and bill-link revocation RPCs.
- [ ] Verify atomicity and public-token behavior.

**Deliverable:** end-to-end receipt extraction, manual correction, assignment, exact bill calculation, and saved split.

### Phase 4 — Public bill and OG card

- [ ] Implement `get_public_bill_by_token` fixed projection.
- [ ] Implement `get-public-bill-media` signed QRIS path flow.
- [ ] Implement Expo Router public `/bill/[token]` read-only page.
- [ ] Implement Vercel `/api/bill-card/[token]` using `@vercel/og`.
- [ ] Ensure server-readable metadata for social crawlers.
- [ ] Add rate limit, cache headers (`private, no-store` for bill JSON; 60s edge cache for OG PNG), invalid/revoked fallback, and token redaction in logs.

**Deliverable:** guest-readable public bill URL and branded PNG/WhatsApp preview.

### Phase 5 — Shared Goals

- [ ] Configure private `transfer-proofs` and `payout-qris` buckets.
- [ ] Implement `create_shared_goal` and `join_goal_by_invite_code` atomically.
- [ ] Implement `create_goal_contribution` with mode-based status assignment.
- [ ] Implement treasurer-only `review_goal_contribution` with row lock and compare-and-set.
- [ ] Implement goal summaries, confirmed totals, personal progress, and streak aggregation.
- [ ] Configure Realtime publication and membership-scoped subscriptions.

**Deliverable:** Treasurer and Self-Managed goals with secure proof workflow and real-time progress.

### Phase 6 — Home dashboard and hardening

- [ ] Implement `get_home_dashboard` and typed TanStack Query integration.
- [ ] Verify Pending to Collect counts only bills hosted by current user.
- [ ] Verify Recent Split Bills includes host and registered participant records.
- [ ] Add scheduled media-retention cleanup.
- [ ] Run Security/Performance Advisors and full negative test suite.
- [ ] Verify client bundle and Vercel deployment configuration.
- [ ] Complete beta privacy/security acceptance checklist.

**Deliverable:** complete MVP backend and signed security review.

---

## 15. Frontend Integration Contract

The existing frontend stack remains unchanged: React Native, Expo SDK 58, TypeScript strict, Expo Router, NativeWind v4, TanStack Query, Zustand, React Hook Form, and Zod.

Recommended query/mutation ownership:

| UI route | Read query / mutation |
|---|---|
| `/(tabs)/index` | `get_home_dashboard()` |
| `/(tabs)/goals` | RLS-backed active goals list / `get_goal_summary()` |
| `/(tabs)/friends` | friendship list + `search_users()` |
| `/(tabs)/profile` | own `users` profile and `update_my_profile()` |
| `/scan/receipt` | private Storage upload → `scan-receipt` → local edit → `create-split-bill` |
| `/scan/friend-qr` | parse deep link → `search_users()` / request friendship |
| `/scan/transfer-proof` | private Storage upload → `create_goal_contribution()` |
| `/goals/new` | `create_shared_goal()` |
| `/bill/[token]` | `get_public_bill_by_token()`; optional `get-public-bill-media` |
| `/api/bill-card/[token]` | Vercel server route, not a TanStack client query |

The frontend can validate forms with Zod, but database/Edge Function validation remains authoritative. TanStack Query handles remote cache; Zustand should hold only transient UI/session workflow state, not authoritative balances.

---

## 16. Operational Monitoring and Recovery

Monitor, without recording sensitive payloads:

- Edge Function invocation count, latency, non-2xx rate, Gemini provider error rate, quota rejection rate.
- PostgreSQL transaction duration and deadlocks for bill/goal mutation RPCs.
- `review_goal_contribution` conflict count (double-submit/race attempts).
- Storage upload failures, signed URL failures, and cleanup job failures.
- Realtime connection/reconnect rate and goal summary refetch errors.
- Public bill 404/429 rates and OG rendering failures.

Set alerts for sudden scan volume spikes, repeated invalid invite attempts, abnormal public token probing, and service-role usage outside expected Edge/Vercel functions.

Recovery requirements:

- A failed Edge Function must not leave partially inserted relational data.
- A failed Storage cleanup must be retried idempotently.
- A failed Realtime delivery is recovered by query refetch on reconnect.
- A provider timeout returns a retryable error; the user can use Manual Entry.
- A revoked share token must block subsequent fetches even if an old image was already downloaded.

---

## 17. Key Product Decisions Requiring Explicit Sign-off

These defaults are selected so implementation can proceed without hidden assumptions:

1. **Guest persistence:** guest-only split remains device-local; cloud save/share requires an authenticated host.
2. **Public payout:** saved payout methods are private by default. The host must enable payout sharing per bill, and the selected payout method must also be explicitly marked public (read live from `users.payment_info` so disabling `is_public` takes effect immediately).
3. **Bill token storage:** database stores SHA-256 hash for lookup plus a restricted server-only `share_token` column (excluded from broad `SELECT` and logs) so the host can re-copy via `get_bill_share_link` or rotate/revoke via `rotate_bill_share_token`.
4. **Invite token storage:** database stores SHA-256 hash for lookup plus a restricted server-only `invite_code` column (excluded from broad `SELECT` and logs) so the admin can re-copy via `get_goal_invite_code` or rotate/revoke via `rotate_goal_invite_code`.
5. **Split authority:** trusted Edge Function calculates amounts with `BigInt`; PostgreSQL persistence RPC rechecks invariants and saves atomically.
6. **Direct table writes:** blocked for clients; all mutations use named RPC/Edge Function contracts.
7. **Treasurer authority:** only `treasurer_user_id` may approve/reject Mode A contributions, even when another member is an admin.
8. **Streak timezone:** `Asia/Makassar` is the initial weekly boundary timezone; timestamps remain UTC.
9. **OG caching:** `private, no-store` for bill JSON responses; `public, max-age=60, s-maxage=60, must-revalidate` for `/api/bill-card/[token]` PNG responses so social crawlers reliably render `og:image` while capping revocation lag to 60 seconds.
10. **Media retention:** receipt 90 days; reviewed proof 180 days; saved QRIS until replaced/removed.

Any change to these decisions should be documented as a migration/product decision before implementation.

---

## 18. Authoritative References

The following official documentation informs implementation details. These references do not replace the project-specific authorization and test requirements above.

- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Edge Function authentication/security: https://supabase.com/docs/guides/functions/auth
- Supabase Authorization headers and `verify_jwt`: https://supabase.com/docs/guides/functions/auth-headers
- Supabase Storage access control and private buckets: https://supabase.com/docs/guides/storage/security/access-control
- Supabase Storage bucket fundamentals: https://supabase.com/docs/guides/storage/buckets/fundamentals
- Supabase Auth `getUser`: https://supabase.com/docs/reference/javascript/auth-getuser
- Vercel OG image generation: https://vercel.com/docs/og-image-generation

---

## 19. Definition of Done

The backend MVP is complete when all nine tables are migrated, every table has RLS enabled, direct anonymous table access is denied, authenticated profile and friend workflows work, receipt OCR is schema-validated and rate-limited, split totals are exact and transactionally stored, public bills expose only approved fields, QRIS/proof/receipt images remain private, goal contributions are mode-correct and treasurer review is race-safe, dashboard summaries are accurate, Realtime is membership-scoped, Vercel OG metadata is crawler-readable, and all security beta gates pass.

**Product invariant:** `saveyourupiah` records and tracks financial activity. It never holds, transfers, or guarantees the underlying money.
