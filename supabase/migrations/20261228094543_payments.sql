create type public.provider as enum ('gcash', 'maya', 'bank', 'other');
create type public.pay_status as enum ('draft', 'saved', 'duplicate', 'removed');

create table public.payments (
  id uuid primary key, -- made by the phone
  store_id uuid not null,
  created_by uuid not null,
  provider public.provider,
  provider_name text, -- app or bank name, for 'bank' and 'other'
  status public.pay_status not null default 'draft',
  amount_centavos bigint check (amount_centavos > 0),
  reference_number text, -- as shown on the receipt
  reference_key text generated always as
    (nullif(upper(regexp_replace(reference_number, '[^A-Za-z0-9]', '', 'g')), '')) stored,
  paid_at timestamptz, -- printed on the receipt
  captured_at timestamptz not null default now(),
  image_path text unique,
  ai_result jsonb, -- original reading, never edited
  ai_model text,
  duplicate_of uuid, -- first entry with this reference
  arrived_at timestamptz, -- the owner saw the money
  arrived_by uuid,
  removed_at timestamptz,
  removed_by uuid,
  unique (store_id, id),
  foreign key (store_id, created_by) references public.store_members (store_id, user_id),
  foreign key (store_id, arrived_by) references public.store_members (store_id, user_id),
  foreign key (store_id, removed_by) references public.store_members (store_id, user_id),
  foreign key (store_id, duplicate_of) references public.payments (store_id, id),
  check (status not in ('saved', 'duplicate')
         or (provider is not null and amount_centavos is not null and reference_key is not null)),
  check ((arrived_at is null) = (arrived_by is null)),
  check (arrived_at is null or status = 'saved'),
  check ((status = 'removed') = (removed_at is not null)),
  check ((removed_at is null) = (removed_by is null))
);
create unique index one_use_per_reference on public.payments (store_id, provider, reference_key) where status = 'saved';
create index on public.payments (store_id, captured_at desc);
create index on public.payments (store_id, reference_key);

alter table public.payments enable row level security;

-- Nobody writes here directly, not even the server. Only database functions do.
revoke all on public.payments from anon, authenticated, service_role;
grant select on public.payments to authenticated, service_role;

create policy read_payments on public.payments for select to authenticated using (
  store_id = (select private.my_store())
  and (created_by = (select auth.uid()) or (select private.is_owner()))
);

-- 4 MB, and only what the phone sends after shrinking.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 4194304, '{image/jpeg}');

-- Whoever can read the payment can read its photo: the rule above also applies inside this one.
-- There is no rule for writing, so only the server can upload.
create policy read_receipt_photos on storage.objects for select to authenticated using (
  bucket_id = 'receipts'
  and exists (select from public.payments p where p.image_path = storage.objects.name)
);

-- How many photos the AI was asked to read on the store's last busy day.
alter table public.stores
  add column ai_day date,
  add column ai_reads integer not null default 0;

-- Makes the draft for a photo, or finds it when the phone sends the same payment again.
-- `may_read` says whether the AI may read the photo now: not if it was read before, and at most 200 times a day for
-- each store. The draft is kept either way, so the cashier can type the values. Two sends at the same moment may both
-- read, and both count. save_extraction keeps one answer.
create function public.start_receipt(payment_id uuid, member_id uuid, photo_path text)
returns table (reading jsonb, is_draft boolean, may_read boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  member_store uuid;
  payment public.payments;
begin
  select m.store_id into member_store from public.store_members m where m.user_id = member_id and m.active;
  if member_store is null then
    raise exception 'Not an active member' using errcode = 'insufficient_privilege';
  end if;

  insert into public.payments (id, store_id, created_by, image_path)
  values (payment_id, member_store, member_id, photo_path)
  on conflict do nothing;

  select * into payment from public.payments p
  where p.id = payment_id and p.store_id = member_store and p.created_by = member_id and p.image_path = photo_path;
  if not found then
    raise exception 'This payment belongs to someone else' using errcode = 'insufficient_privilege';
  end if;

  reading := payment.ai_result;
  is_draft := payment.status = 'draft';
  may_read := false;
  if is_draft and payment.ai_result is null then
    update public.stores s
    -- A request that began just before midnight must not turn the day back, which would start the count again.
    set ai_day = greatest(s.ai_day, today.day), ai_reads = case when s.ai_day >= today.day then s.ai_reads + 1 else 1 end
    from (select (now() at time zone z.timezone)::date as day from public.stores z where z.id = member_store) today
    where s.id = member_store and (s.ai_day is null or s.ai_day < today.day or s.ai_reads < 200);
    may_read := found;
  end if;
  return next;
end
$$;

-- Keeps the first reading of a draft, and returns the one that is kept. Returns null if it is no longer a draft.
create function public.save_extraction(payment_id uuid, new_reading jsonb, model text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  update public.payments p set ai_result = new_reading, ai_model = model
  where p.id = payment_id and p.status = 'draft' and p.ai_result is null;
  return (select p.ai_result from public.payments p where p.id = payment_id and p.status = 'draft');
end
$$;

revoke execute on function public.start_receipt(uuid, uuid, text), public.save_extraction(uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.start_receipt(uuid, uuid, text), public.save_extraction(uuid, jsonb, text) to service_role;
