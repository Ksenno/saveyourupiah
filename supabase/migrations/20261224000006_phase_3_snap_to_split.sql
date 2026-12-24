-- Phase 3: Snap-to-Split RPCs and Security Hardening
-- Aligned with BACKEND_PRD.md Sections 6, 7.1-7.7, 7.13-7.14

-- 1. Atomic per-user receipt scan quota (5/UTC hour, 20/UTC day)
create or replace function public.consume_scan_quota()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_user public.users%rowtype;
  v_now timestamptz := now();
  v_hour_bucket timestamptz := date_trunc('hour', timezone('UTC', v_now)) at time zone 'UTC';
  v_day_bucket date := (timezone('UTC', v_now))::date;
  v_hour_count integer;
  v_day_count integer;
  v_hourly_limit constant integer := 5;
  v_daily_limit constant integer := 20;
  v_retry_after integer;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select * into v_user
  from public.users
  where id = v_uid and deleted_at is null
  for update;

  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_user.scan_hour_bucket is distinct from v_hour_bucket then
    v_hour_count := 0;
  else
    v_hour_count := v_user.scan_hour_count;
  end if;

  if v_user.scan_day_bucket is distinct from v_day_bucket then
    v_day_count := 0;
  else
    v_day_count := v_user.scan_day_count;
  end if;

  if v_hour_count >= v_hourly_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_hour_bucket + interval '1 hour') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'code', 'SCAN_HOURLY_LIMIT',
      'retry_after_seconds', v_retry_after,
      'remaining_hourly', 0,
      'remaining_daily', greatest(0, v_daily_limit - v_day_count)
    );
  end if;

  if v_day_count >= v_daily_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from (((v_day_bucket + 1)::timestamp at time zone 'UTC') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'code', 'SCAN_DAILY_LIMIT',
      'retry_after_seconds', v_retry_after,
      'remaining_hourly', greatest(0, v_hourly_limit - v_hour_count),
      'remaining_daily', 0
    );
  end if;

  v_hour_count := v_hour_count + 1;
  v_day_count := v_day_count + 1;

  update public.users
  set
    scan_hour_bucket = v_hour_bucket,
    scan_hour_count = v_hour_count,
    scan_day_bucket = v_day_bucket,
    scan_day_count = v_day_count
  where id = v_uid;

  return jsonb_build_object(
    'allowed', true,
    'remaining_hourly', v_hourly_limit - v_hour_count,
    'remaining_daily', v_daily_limit - v_day_count
  );
end;
$$;

revoke execute on function public.consume_scan_quota() from anon, public;
grant execute on function public.consume_scan_quota() to authenticated;

-- 2. Atomic split bill persistence with full server-side invariant verification
create or replace function public.persist_split_bill(
  p_title text,
  p_split_mode public.split_mode,
  p_amounts jsonb,
  p_participants jsonb,
  p_items jsonb,
  p_share_token text,
  p_receipt_image_path text default null,
  p_public_payout_info_enabled boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text;
  v_receipt_path text;
  v_token_hash bytea;
  v_max_bigint constant numeric := 9223372036854775807;

  v_subtotal_txt text;
  v_tax_txt text;
  v_service_txt text;
  v_discount_txt text;
  v_grand_total_txt text;
  v_subtotal numeric;
  v_tax numeric;
  v_service numeric;
  v_discount numeric;
  v_grand_total numeric;

  v_part jsonb;
  v_part_count integer;
  v_part_ref text;
  v_part_user_id_txt text;
  v_part_user_id uuid;
  v_part_guest_name text;
  v_part_display_name text;
  v_part_calc_txt text;
  v_part_calc numeric;
  v_part_sort integer;
  v_part_id uuid;
  v_seen_refs text[] := array[]::text[];
  v_seen_user_ids uuid[] := array[]::uuid[];
  v_participant_map jsonb := '{}'::jsonb;
  v_participants_sum numeric := 0;

  v_item jsonb;
  v_item_count integer;
  v_item_name text;
  v_item_qty_txt text;
  v_item_qty integer;
  v_item_unit_txt text;
  v_item_unit numeric;
  v_item_sort integer;
  v_item_id uuid;
  v_items_sum numeric := 0;

  v_assign jsonb;
  v_assign_ref text;
  v_assign_weight_txt text;
  v_assign_weight numeric(12, 6);
  v_assign_seen_refs text[];
  v_assign_part_id uuid;

  v_bill_id uuid;
  v_out_participants jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  v_title := btrim(coalesce(p_title, ''));
  if char_length(v_title) < 1 or char_length(v_title) > 100 then
    raise exception 'INVALID_ARGUMENT: bill title must be 1-100 characters'
      using errcode = '22023';
  end if;

  if p_split_mode is null then
    raise exception 'INVALID_ARGUMENT: split_mode is required'
      using errcode = '22023';
  end if;

  if p_share_token is null or p_share_token !~ '^[A-Za-z0-9_-]{32}$' then
    raise exception 'INVALID_ARGUMENT: invalid share token format'
      using errcode = '22023';
  end if;

  v_token_hash := extensions.digest(convert_to(p_share_token, 'UTF8'), 'sha256');

  -- Validate optional private receipt path belongs to caller and exists in storage
  v_receipt_path := nullif(btrim(coalesce(p_receipt_image_path, '')), '');
  if v_receipt_path is not null then
    if left(v_receipt_path, char_length(v_uid::text) + 1) <> (v_uid::text || '/')
      or position('..' in v_receipt_path) > 0
      or left(v_receipt_path, 1) = '/'
    then
      raise exception 'INVALID_RECEIPT_PATH: receipt must belong to your private folder'
        using errcode = '22023';
    end if;

    if not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'receipts'
        and o.name = v_receipt_path
    ) then
      raise exception 'INVALID_RECEIPT_PATH: receipt object not found in storage'
        using errcode = '22023';
    end if;
  end if;

  -- Validate header amounts
  if p_amounts is null or jsonb_typeof(p_amounts) <> 'object' then
    raise exception 'INVALID_ARGUMENT: amounts must be a JSON object'
      using errcode = '22023';
  end if;

  v_subtotal_txt := coalesce(p_amounts ->> 'subtotal', '');
  v_tax_txt := coalesce(p_amounts ->> 'tax', '');
  v_service_txt := coalesce(p_amounts ->> 'service', '');
  v_discount_txt := coalesce(p_amounts ->> 'discount', '');
  v_grand_total_txt := coalesce(p_amounts ->> 'grand_total', '');

  if v_subtotal_txt !~ '^\d+$'
    or v_tax_txt !~ '^\d+$'
    or v_service_txt !~ '^\d+$'
    or v_discount_txt !~ '^\d+$'
    or v_grand_total_txt !~ '^\d+$'
  then
    raise exception 'INVALID_ARGUMENT: amounts must be non-negative integer strings'
      using errcode = '22023';
  end if;

  v_subtotal := v_subtotal_txt::numeric;
  v_tax := v_tax_txt::numeric;
  v_service := v_service_txt::numeric;
  v_discount := v_discount_txt::numeric;
  v_grand_total := v_grand_total_txt::numeric;

  if v_subtotal > v_max_bigint
    or v_tax > v_max_bigint
    or v_service > v_max_bigint
    or v_discount > v_max_bigint
    or v_grand_total > v_max_bigint
  then
    raise exception 'INVALID_ARGUMENT: amount exceeds maximum supported integer'
      using errcode = '22023';
  end if;

  if v_discount > (v_subtotal + v_tax + v_service)
    or v_grand_total <> (v_subtotal + v_tax + v_service - v_discount)
  then
    raise exception 'BILL_TOTAL_MISMATCH: grand total does not match header components'
      using errcode = '22023';
  end if;

  -- Validate participants array
  if p_participants is null or jsonb_typeof(p_participants) <> 'array' then
    raise exception 'INVALID_ARGUMENT: participants must be a JSON array'
      using errcode = '22023';
  end if;

  v_part_count := jsonb_array_length(p_participants);
  if v_part_count < 2 or v_part_count > 30 then
    raise exception 'INVALID_ARGUMENT: participants must contain between 2 and 30 entries'
      using errcode = '22023';
  end if;

  v_part_sort := 0;
  for v_part in select value from jsonb_array_elements(p_participants)
  loop
    if jsonb_typeof(v_part) <> 'object' then
      raise exception 'INVALID_ARGUMENT: each participant must be a JSON object'
        using errcode = '22023';
    end if;

    v_part_ref := btrim(coalesce(v_part ->> 'client_ref', ''));
    if v_part_ref = '' or char_length(v_part_ref) > 64 or v_part_ref = any(v_seen_refs) then
      raise exception 'INVALID_ARGUMENT: invalid or duplicate participant client_ref'
        using errcode = '22023';
    end if;
    v_seen_refs := array_append(v_seen_refs, v_part_ref);

    v_part_user_id_txt := nullif(btrim(coalesce(v_part ->> 'user_id', '')), '');
    v_part_guest_name := nullif(btrim(coalesce(v_part ->> 'guest_name', '')), '');

    if (v_part_user_id_txt is not null and v_part_guest_name is not null)
      or (v_part_user_id_txt is null and v_part_guest_name is null)
    then
      raise exception 'INVALID_ARGUMENT: participant must specify either user_id or guest_name'
        using errcode = '22023';
    end if;

    if v_part_user_id_txt is not null then
      if v_part_user_id_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'INVALID_ARGUMENT: invalid participant user_id'
          using errcode = '22023';
      end if;
      v_part_user_id := v_part_user_id_txt::uuid;

      if v_part_user_id = any(v_seen_user_ids) then
        raise exception 'DUPLICATE_PARTICIPANT: registered user appears more than once'
          using errcode = '23505';
      end if;
      v_seen_user_ids := array_append(v_seen_user_ids, v_part_user_id);

      if not exists (
        select 1 from public.users u
        where u.id = v_part_user_id and u.deleted_at is null
      ) then
        raise exception 'INVALID_ARGUMENT: referenced participant user does not exist'
          using errcode = '22023';
      end if;
    else
      v_part_user_id := null;
      if char_length(v_part_guest_name) < 1 or char_length(v_part_guest_name) > 80 then
        raise exception 'INVALID_ARGUMENT: guest_name must be 1-80 characters'
          using errcode = '22023';
      end if;
    end if;

    v_part_display_name := btrim(coalesce(
      nullif(v_part ->> 'display_name', ''),
      nullif(v_part ->> 'display_name_snapshot', ''),
      v_part_guest_name,
      ''
    ));
    if char_length(v_part_display_name) < 1 or char_length(v_part_display_name) > 80 then
      raise exception 'INVALID_ARGUMENT: participant display_name must be 1-80 characters'
        using errcode = '22023';
    end if;

    v_part_calc_txt := coalesce(v_part ->> 'calculated_total', '');
    if v_part_calc_txt !~ '^\d+$' then
      raise exception 'INVALID_ARGUMENT: calculated_total must be a non-negative integer string'
        using errcode = '22023';
    end if;

    v_part_calc := v_part_calc_txt::numeric;
    if v_part_calc > v_max_bigint then
      raise exception 'INVALID_ARGUMENT: calculated_total exceeds maximum supported integer'
        using errcode = '22023';
    end if;

    v_participants_sum := v_participants_sum + v_part_calc;
    v_part_sort := v_part_sort + 1;
  end loop;

  if v_participants_sum <> v_grand_total then
    raise exception 'BILL_TOTAL_MISMATCH: participant totals do not sum to grand total'
      using errcode = '22023';
  end if;

  -- Validate items array and assignments before any insert
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ARGUMENT: items must be a JSON array'
      using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 100 then
    raise exception 'INVALID_ARGUMENT: items must contain between 1 and 100 entries'
      using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'INVALID_ASSIGNMENT: each item must be a JSON object'
        using errcode = '22023';
    end if;

    v_item_name := btrim(coalesce(v_item ->> 'name', ''));
    if char_length(v_item_name) < 1 or char_length(v_item_name) > 120 then
      raise exception 'INVALID_ARGUMENT: item name must be 1-120 characters'
        using errcode = '22023';
    end if;

    v_item_qty_txt := coalesce(v_item ->> 'quantity', '');
    if v_item_qty_txt !~ '^\d+$' then
      raise exception 'INVALID_ARGUMENT: item quantity must be a positive integer'
        using errcode = '22023';
    end if;
    if v_item_qty_txt::numeric < 1 or v_item_qty_txt::numeric > 10000 then
      raise exception 'INVALID_ARGUMENT: item quantity must be between 1 and 10000'
        using errcode = '22023';
    end if;
    v_item_qty := v_item_qty_txt::integer;

    v_item_unit_txt := coalesce(v_item ->> 'unit_price', '');
    if v_item_unit_txt !~ '^\d+$' then
      raise exception 'INVALID_ARGUMENT: item unit_price must be a non-negative integer string'
        using errcode = '22023';
    end if;
    v_item_unit := v_item_unit_txt::numeric;
    if v_item_unit > v_max_bigint or (v_item_unit * v_item_qty::numeric) > v_max_bigint then
      raise exception 'INVALID_ARGUMENT: item line total exceeds maximum supported integer'
        using errcode = '22023';
    end if;

    v_items_sum := v_items_sum + (v_item_unit * v_item_qty::numeric);

    if jsonb_typeof(coalesce(v_item -> 'assignments', 'null'::jsonb)) <> 'array'
      or jsonb_array_length(v_item -> 'assignments') < 1
    then
      raise exception 'INVALID_ASSIGNMENT: every item must have at least one assignment'
        using errcode = '22023';
    end if;

    v_assign_seen_refs := array[]::text[];
    for v_assign in select value from jsonb_array_elements(v_item -> 'assignments')
    loop
      if jsonb_typeof(v_assign) <> 'object' then
        raise exception 'INVALID_ASSIGNMENT: assignment must be a JSON object'
          using errcode = '22023';
      end if;

      v_assign_ref := btrim(coalesce(v_assign ->> 'participant_ref', ''));
      if not (v_assign_ref = any(v_seen_refs)) then
        raise exception 'INVALID_ASSIGNMENT: unknown participant_ref'
          using errcode = '22023';
      end if;
      if v_assign_ref = any(v_assign_seen_refs) then
        raise exception 'INVALID_ASSIGNMENT: duplicate participant assignment on item'
          using errcode = '22023';
      end if;
      v_assign_seen_refs := array_append(v_assign_seen_refs, v_assign_ref);

      v_assign_weight_txt := btrim(coalesce(v_assign ->> 'share_weight', ''));
      if v_assign_weight_txt !~ '^\d+(\.\d{1,6})?$' then
        raise exception 'INVALID_ASSIGNMENT: share_weight must be a positive decimal with up to 6 places'
          using errcode = '22023';
      end if;
      v_assign_weight := v_assign_weight_txt::numeric(12, 6);
      if v_assign_weight <= 0 then
        raise exception 'INVALID_ASSIGNMENT: share_weight must be greater than zero'
          using errcode = '22023';
      end if;
    end loop;
  end loop;

  if v_items_sum <> v_subtotal then
    raise exception 'BILL_TOTAL_MISMATCH: sum of item totals does not match subtotal'
      using errcode = '22023';
  end if;

  -- Perform atomic inserts
  insert into public.split_bills (
    host_user_id,
    share_token,
    share_token_hash,
    share_enabled,
    public_payout_info_enabled,
    title,
    receipt_image_path,
    subtotal_amount,
    tax_amount,
    service_amount,
    discount_amount,
    grand_total,
    split_mode
  )
  values (
    v_uid,
    p_share_token,
    v_token_hash,
    true,
    coalesce(p_public_payout_info_enabled, false),
    v_title,
    v_receipt_path,
    v_subtotal::bigint,
    v_tax::bigint,
    v_service::bigint,
    v_discount::bigint,
    v_grand_total::bigint,
    p_split_mode
  )
  returning id into v_bill_id;

  v_part_sort := 0;
  for v_part in select value from jsonb_array_elements(p_participants)
  loop
    v_part_ref := btrim(v_part ->> 'client_ref');
    v_part_user_id_txt := nullif(btrim(coalesce(v_part ->> 'user_id', '')), '');
    v_part_user_id := case when v_part_user_id_txt is not null then v_part_user_id_txt::uuid else null end;
    v_part_guest_name := case when v_part_user_id is null then btrim(v_part ->> 'guest_name') else null end;
    v_part_display_name := btrim(coalesce(
      nullif(v_part ->> 'display_name', ''),
      nullif(v_part ->> 'display_name_snapshot', ''),
      v_part_guest_name
    ));
    v_part_calc := (v_part ->> 'calculated_total')::numeric;

    insert into public.split_participants (
      bill_id,
      user_id,
      guest_name,
      display_name_snapshot,
      calculated_total,
      is_paid,
      paid_at,
      sort_order
    )
    values (
      v_bill_id,
      v_part_user_id,
      v_part_guest_name,
      v_part_display_name,
      v_part_calc::bigint,
      false,
      null,
      v_part_sort
    )
    returning id into v_part_id;

    v_participant_map := v_participant_map || jsonb_build_object(v_part_ref, v_part_id::text);
    v_out_participants := v_out_participants || jsonb_build_array(
      jsonb_build_object(
        'participant_id', v_part_id,
        'client_ref', v_part_ref,
        'display_name', v_part_display_name,
        'calculated_total', v_part_calc::bigint::text,
        'is_paid', false
      )
    );
    v_part_sort := v_part_sort + 1;
  end loop;

  v_item_sort := 0;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    insert into public.split_items (
      bill_id,
      item_name,
      unit_price,
      quantity,
      sort_order
    )
    values (
      v_bill_id,
      btrim(v_item ->> 'name'),
      (v_item ->> 'unit_price')::bigint,
      (v_item ->> 'quantity')::integer,
      v_item_sort
    )
    returning id into v_item_id;

    for v_assign in select value from jsonb_array_elements(v_item -> 'assignments')
    loop
      v_assign_ref := btrim(v_assign ->> 'participant_ref');
      v_assign_part_id := (v_participant_map ->> v_assign_ref)::uuid;
      v_assign_weight := btrim(v_assign ->> 'share_weight')::numeric(12, 6);

      insert into public.split_item_assignments (
        bill_id,
        item_id,
        participant_id,
        share_weight
      )
      values (
        v_bill_id,
        v_item_id,
        v_assign_part_id,
        v_assign_weight
      );
    end loop;

    v_item_sort := v_item_sort + 1;
  end loop;

  return jsonb_build_object(
    'bill_id', v_bill_id,
    'grand_total', v_grand_total::bigint::text,
    'share_enabled', true,
    'participants', v_out_participants
  );
exception
  when unique_violation then
    raise exception 'BILL_SAVE_CONFLICT: conflict while saving split bill'
      using errcode = '23505';
end;
$$;

revoke execute on function public.persist_split_bill(
  text, public.split_mode, jsonb, jsonb, jsonb, text, text, boolean
) from anon, public;
grant execute on function public.persist_split_bill(
  text, public.split_mode, jsonb, jsonb, jsonb, text, text, boolean
) to authenticated;

-- 3. Host-only participant paid status update
create or replace function public.set_split_participant_paid(
  p_participant_id uuid,
  p_is_paid boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_host_id uuid;
  v_bill_id uuid;
  v_paid_at timestamptz;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  if p_participant_id is null or p_is_paid is null then
    raise exception 'INVALID_ARGUMENT: participant_id and is_paid are required'
      using errcode = '22023';
  end if;

  select b.host_user_id, p.bill_id
  into v_host_id, v_bill_id
  from public.split_participants p
  join public.split_bills b on b.id = p.bill_id
  where p.id = p_participant_id
  for update of p;

  if not found then
    raise exception 'NOT_FOUND: participant not found' using errcode = 'P0002';
  end if;

  if v_host_id <> v_uid then
    raise exception 'NOT_BILL_HOST: only the bill host can update payment status'
      using errcode = '42501';
  end if;

  v_paid_at := case when p_is_paid then now() else null end;

  update public.split_participants
  set
    is_paid = p_is_paid,
    paid_at = v_paid_at
  where id = p_participant_id;

  return jsonb_build_object(
    'participant_id', p_participant_id,
    'bill_id', v_bill_id,
    'is_paid', p_is_paid,
    'paid_at', v_paid_at
  );
end;
$$;

revoke execute on function public.set_split_participant_paid(uuid, boolean) from anon, public;
grant execute on function public.set_split_participant_paid(uuid, boolean) to authenticated;

-- 4. Host-only retrieval of active share link token
create or replace function public.get_bill_share_link(
  p_bill_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_host_id uuid;
  v_token text;
  v_enabled boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select b.host_user_id, b.share_token, b.share_enabled
  into v_host_id, v_token, v_enabled
  from public.split_bills b
  where b.id = p_bill_id;

  if not found then
    raise exception 'NOT_FOUND: bill not found' using errcode = 'P0002';
  end if;

  if v_host_id <> v_uid then
    raise exception 'NOT_BILL_HOST: only the bill host can access the share link'
      using errcode = '42501';
  end if;

  return jsonb_build_object(
    'bill_id', p_bill_id,
    'share_token', v_token,
    'share_enabled', v_enabled
  );
end;
$$;

revoke execute on function public.get_bill_share_link(uuid) from anon, public;
grant execute on function public.get_bill_share_link(uuid) to authenticated;

-- 5. Host-only rotation of share token (immediately invalidates old public link)
create or replace function public.rotate_bill_share_token(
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
  v_enabled boolean;
  v_new_token text;
  v_new_hash bytea;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  select b.host_user_id, b.share_enabled
  into v_host_id, v_enabled
  from public.split_bills b
  where b.id = p_bill_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: bill not found' using errcode = 'P0002';
  end if;

  if v_host_id <> v_uid then
    raise exception 'NOT_BILL_HOST: only the bill host can rotate the share link'
      using errcode = '42501';
  end if;

  v_new_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  v_new_hash := extensions.digest(convert_to(v_new_token, 'UTF8'), 'sha256');

  update public.split_bills
  set
    share_token = v_new_token,
    share_token_hash = v_new_hash
  where id = p_bill_id;

  return jsonb_build_object(
    'bill_id', p_bill_id,
    'share_token', v_new_token,
    'share_enabled', v_enabled
  );
end;
$$;

revoke execute on function public.rotate_bill_share_token(uuid) from anon, public;
grant execute on function public.rotate_bill_share_token(uuid) to authenticated;

-- 6. Host-only enable/disable public sharing
create or replace function public.set_bill_share_enabled(
  p_bill_id uuid,
  p_enabled boolean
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

  if p_enabled is null then
    raise exception 'INVALID_ARGUMENT: enabled flag is required'
      using errcode = '22023';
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
    raise exception 'NOT_BILL_HOST: only the bill host can change share settings'
      using errcode = '42501';
  end if;

  update public.split_bills
  set share_enabled = p_enabled
  where id = p_bill_id;

  return jsonb_build_object(
    'bill_id', p_bill_id,
    'share_enabled', p_enabled
  );
end;
$$;

revoke execute on function public.set_bill_share_enabled(uuid, boolean) from anon, public;
grant execute on function public.set_bill_share_enabled(uuid, boolean) to authenticated;

-- 7. List recent split bills for host or registered participant (never returns share_token)
create or replace function public.list_my_split_bills(
  p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  return coalesce((
    select jsonb_agg(bill_json order by bill_created_at desc)
    from (
      select
        b.created_at as bill_created_at,
        jsonb_build_object(
          'id', b.id,
          'title', b.title,
          'host_user_id', b.host_user_id,
          'is_host', (b.host_user_id = v_uid),
          'split_mode', b.split_mode,
          'grand_total', b.grand_total::text,
          'share_enabled', b.share_enabled,
          'created_at', b.created_at,
          'participants', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', p.id,
                'user_id', p.user_id,
                'guest_name', p.guest_name,
                'display_name_snapshot', p.display_name_snapshot,
                'calculated_total', p.calculated_total::text,
                'is_paid', p.is_paid,
                'paid_at', p.paid_at
              )
              order by p.sort_order asc, p.id asc
            )
            from public.split_participants p
            where p.bill_id = b.id
          ), '[]'::jsonb)
        ) as bill_json
      from public.split_bills b
      where b.host_user_id = v_uid
        or exists (
          select 1
          from public.split_participants p
          where p.bill_id = b.id
            and p.user_id = v_uid
        )
      order by b.created_at desc
      limit v_limit
    ) sub
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.list_my_split_bills(integer) from anon, public;
grant execute on function public.list_my_split_bills(integer) to authenticated;
