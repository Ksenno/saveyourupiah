-- Phase 4: Public Bill Projection RPC, Server-Only QRIS Path Resolver, and Media Rate Limiter
-- Aligned with BACKEND_PRD.md Sections 7.8, 7.9, 8.6, 10.4, 11, 12, and 14 (Phase 4)

-- 1. Public read-only bill projection by bearer share token
-- Callable by anon and authenticated; returns ONLY the fixed safe projection from PRD §7.8.
-- Invalid, blank, disabled, revoked, and unknown tokens all raise the exact same BILL_NOT_FOUND error.
create or replace function public.get_public_bill_by_token(
  p_share_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token_hash bytea;
  v_bill record;
  v_host_payment_info jsonb;
  v_payout_methods jsonb := '[]'::jsonb;
  v_qris_available boolean := false;
  v_payout_enabled boolean := false;
  v_method jsonb;
  v_method_type text;
  v_qris_path text;
  v_host_prefix text;
  v_participants jsonb;
  v_items jsonb;
begin
  if p_share_token is null or p_share_token !~ '^[A-Za-z0-9_-]{32}$' then
    raise exception 'BILL_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_token_hash := extensions.digest(convert_to(p_share_token, 'UTF8'), 'sha256');

  select
    b.id,
    b.host_user_id,
    b.title,
    b.created_at,
    b.grand_total,
    b.subtotal_amount,
    b.tax_amount,
    b.service_amount,
    b.discount_amount,
    b.split_mode,
    b.public_payout_info_enabled
  into v_bill
  from public.split_bills b
  where b.share_token_hash = v_token_hash
    and b.share_enabled = true;

  if not found then
    raise exception 'BILL_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Live payout check: expose only when bill-level flag is enabled AND method has is_public = true.
  -- Never expose qris_path / qris_image_path or internal storage paths.
  if v_bill.public_payout_info_enabled then
    select u.payment_info
    into v_host_payment_info
    from public.users u
    where u.id = v_bill.host_user_id
      and u.deleted_at is null;

    if v_host_payment_info is not null and jsonb_typeof(v_host_payment_info) = 'array' then
      v_host_prefix := v_bill.host_user_id::text || '/';

      for v_method in
        select m
        from jsonb_array_elements(v_host_payment_info) with ordinality as t(m, ord)
        where jsonb_typeof(m) = 'object'
          and jsonb_typeof(m -> 'is_public') = 'boolean'
          and (m ->> 'is_public')::boolean = true
        order by
          (case when jsonb_typeof(m -> 'is_default') = 'boolean' and (m ->> 'is_default')::boolean then 0 else 1 end) asc,
          ord asc
      loop
        v_method_type := coalesce(v_method ->> 'type', '');

        v_qris_path := coalesce(
          nullif(btrim(v_method ->> 'qris_path'), ''),
          nullif(btrim(v_method ->> 'qris_image_path'), '')
        );

        if v_qris_path is not null
          and left(v_qris_path, char_length(v_host_prefix)) = v_host_prefix
          and position('..' in v_qris_path) = 0
          and position('\' in v_qris_path) = 0
          and left(v_qris_path, 1) <> '/'
        then
          v_qris_available := true;
        end if;

        if v_method_type in ('bank', 'ewallet')
          and nullif(btrim(coalesce(v_method ->> 'provider', '')), '') is not null
          and nullif(btrim(coalesce(v_method ->> 'account_number', '')), '') is not null
          and nullif(btrim(coalesce(v_method ->> 'account_name', '')), '') is not null
        then
          v_payout_methods := v_payout_methods || jsonb_build_array(
            jsonb_build_object(
              'type', v_method_type,
              'provider', btrim(v_method ->> 'provider'),
              'account_number', btrim(v_method ->> 'account_number'),
              'account_name', btrim(v_method ->> 'account_name')
            )
          );
        end if;
      end loop;
    end if;

    v_payout_enabled := (jsonb_array_length(v_payout_methods) > 0 or v_qris_available);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'display_name', p.display_name_snapshot,
        'calculated_total', p.calculated_total::text,
        'is_paid', p.is_paid,
        'item_count', coalesce(assign_counts.item_count, 0)
      )
      order by p.sort_order asc, p.id asc
    ),
    '[]'::jsonb
  )
  into v_participants
  from public.split_participants p
  left join (
    select
      a.participant_id,
      count(*)::integer as item_count
    from public.split_item_assignments a
    where a.bill_id = v_bill.id
    group by a.participant_id
  ) assign_counts on assign_counts.participant_id = p.id
  where p.bill_id = v_bill.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', i.item_name,
        'quantity', i.quantity,
        'unit_price', i.unit_price::text
      )
      order by i.sort_order asc, i.id asc
    ),
    '[]'::jsonb
  )
  into v_items
  from public.split_items i
  where i.bill_id = v_bill.id;

  return jsonb_build_object(
    'bill', jsonb_build_object(
      'title', v_bill.title,
      'created_at', v_bill.created_at,
      'grand_total', v_bill.grand_total::text,
      'subtotal', v_bill.subtotal_amount::text,
      'tax_amount', v_bill.tax_amount::text,
      'service_amount', v_bill.service_amount::text,
      'discount_amount', v_bill.discount_amount::text,
      'split_mode', v_bill.split_mode
    ),
    'participants', v_participants,
    'items', v_items,
    'payout', jsonb_build_object(
      'enabled', v_payout_enabled,
      'methods', v_payout_methods,
      'qris_available', v_qris_available
    )
  );
end;
$$;

revoke all on function public.get_public_bill_by_token(text) from public;
grant execute on function public.get_public_bill_by_token(text) to anon, authenticated;

-- 2. Server-only rate limit state table (in non-exposed private schema)
-- Stores ONLY SHA-256 token hashes, never raw share tokens.
create table if not exists private.public_bill_media_rate_limits (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  window_start timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now()
);

revoke all on table private.public_bill_media_rate_limits from public, anon, authenticated;

-- 3. Server-only atomic rate-limit check (10 requests per 60-second window per token hash)
create or replace function public.consume_public_bill_media_rate_limit(
  p_token_hash_hex text,
  p_limit integer default 10,
  p_window_seconds integer default 60
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token_hash bytea;
  v_now timestamptz := now();
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 100));
  v_window interval := make_interval(secs => greatest(1, least(coalesce(p_window_seconds, 60), 3600)));
  v_row private.public_bill_media_rate_limits%rowtype;
  v_retry_after integer;
begin
  if p_token_hash_hex is null or p_token_hash_hex !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_ARGUMENT: invalid token hash' using errcode = '22023';
  end if;

  v_token_hash := decode(p_token_hash_hex, 'hex');

  -- Opportunistic cleanup of stale windows to keep table bounded
  delete from private.public_bill_media_rate_limits
  where updated_at < (v_now - interval '10 minutes');

  select *
  into v_row
  from private.public_bill_media_rate_limits
  where token_hash = v_token_hash
  for update;

  if not found then
    insert into private.public_bill_media_rate_limits (
      token_hash,
      window_start,
      request_count,
      updated_at
    )
    values (
      v_token_hash,
      v_now,
      1,
      v_now
    )
    on conflict (token_hash) do update
      set
        window_start = case
          when private.public_bill_media_rate_limits.window_start + v_window <= v_now
            then v_now
          else private.public_bill_media_rate_limits.window_start
        end,
        request_count = case
          when private.public_bill_media_rate_limits.window_start + v_window <= v_now
            then 1
          else private.public_bill_media_rate_limits.request_count + 1
        end,
        updated_at = v_now
    returning * into v_row;

    if v_row.request_count > v_limit then
      v_retry_after := greatest(
        1,
        ceil(extract(epoch from ((v_row.window_start + v_window) - v_now)))::integer
      );
      return jsonb_build_object(
        'allowed', false,
        'retry_after_seconds', v_retry_after,
        'remaining', 0
      );
    end if;

    return jsonb_build_object(
      'allowed', true,
      'retry_after_seconds', 0,
      'remaining', greatest(0, v_limit - v_row.request_count)
    );
  end if;

  if v_row.window_start + v_window <= v_now then
    update private.public_bill_media_rate_limits
    set
      window_start = v_now,
      request_count = 1,
      updated_at = v_now
    where token_hash = v_token_hash;

    return jsonb_build_object(
      'allowed', true,
      'retry_after_seconds', 0,
      'remaining', greatest(0, v_limit - 1)
    );
  end if;

  if v_row.request_count >= v_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_row.window_start + v_window) - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'retry_after_seconds', v_retry_after,
      'remaining', 0
    );
  end if;

  update private.public_bill_media_rate_limits
  set
    request_count = v_row.request_count + 1,
    updated_at = v_now
  where token_hash = v_token_hash;

  return jsonb_build_object(
    'allowed', true,
    'retry_after_seconds', 0,
    'remaining', greatest(0, v_limit - (v_row.request_count + 1))
  );
end;
$$;

revoke all on function public.consume_public_bill_media_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_public_bill_media_rate_limit(text, integer, integer) to service_role;

-- 4. Server-only helper to resolve a bill's public payout-qris storage path
-- Revoked from public, anon, and authenticated; callable ONLY by service_role.
create or replace function public.resolve_public_bill_qris_path(
  p_share_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token_hash bytea;
  v_token_hash_hex text;
  v_bill record;
  v_host_payment_info jsonb;
  v_host_prefix text;
  v_method jsonb;
  v_qris_path text;
begin
  if p_share_token is null or p_share_token !~ '^[A-Za-z0-9_-]{32}$' then
    return jsonb_build_object(
      'found', false,
      'token_hash', null,
      'qris_path', null
    );
  end if;

  v_token_hash := extensions.digest(convert_to(p_share_token, 'UTF8'), 'sha256');
  v_token_hash_hex := encode(v_token_hash, 'hex');

  select
    b.id,
    b.host_user_id
  into v_bill
  from public.split_bills b
  where b.share_token_hash = v_token_hash
    and b.share_enabled = true
    and b.public_payout_info_enabled = true;

  if not found then
    return jsonb_build_object(
      'found', false,
      'token_hash', v_token_hash_hex,
      'qris_path', null
    );
  end if;

  select u.payment_info
  into v_host_payment_info
  from public.users u
  where u.id = v_bill.host_user_id
    and u.deleted_at is null;

  if v_host_payment_info is null or jsonb_typeof(v_host_payment_info) <> 'array' then
    return jsonb_build_object(
      'found', false,
      'token_hash', v_token_hash_hex,
      'qris_path', null
    );
  end if;

  v_host_prefix := v_bill.host_user_id::text || '/';

  for v_method in
    select m
    from jsonb_array_elements(v_host_payment_info) with ordinality as t(m, ord)
    where jsonb_typeof(m) = 'object'
      and jsonb_typeof(m -> 'is_public') = 'boolean'
      and (m ->> 'is_public')::boolean = true
    order by
      (case when jsonb_typeof(m -> 'is_default') = 'boolean' and (m ->> 'is_default')::boolean then 0 else 1 end) asc,
      ord asc
  loop
    v_qris_path := coalesce(
      nullif(btrim(v_method ->> 'qris_path'), ''),
      nullif(btrim(v_method ->> 'qris_image_path'), '')
    );

    if v_qris_path is not null
      and left(v_qris_path, char_length(v_host_prefix)) = v_host_prefix
      and position('..' in v_qris_path) = 0
      and position('\' in v_qris_path) = 0
      and left(v_qris_path, 1) <> '/'
    then
      return jsonb_build_object(
        'found', true,
        'token_hash', v_token_hash_hex,
        'qris_path', v_qris_path
      );
    end if;
  end loop;

  return jsonb_build_object(
    'found', false,
    'token_hash', v_token_hash_hex,
    'qris_path', null
  );
end;
$$;

revoke all on function public.resolve_public_bill_qris_path(text) from public, anon, authenticated;
grant execute on function public.resolve_public_bill_qris_path(text) to service_role;
