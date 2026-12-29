-- How many photos the AI was asked to read for the whole app, on each day in Manila. Only the functions here use it.
create table private.ai_days (
  day date primary key,
  reads integer not null default 0
);
alter table private.ai_days enable row level security;
revoke all on private.ai_days from public, anon, authenticated, service_role;

-- As before, but at most 25 times a day for each store, and `app_limit` times for all stores together. The version of
-- the app that doesn't send `app_limit` yet gets 100.
drop function public.start_receipt(uuid, uuid, text);
create function public.start_receipt(payment_id uuid, member_id uuid, photo_path text, app_limit integer default 100)
returns table (reading jsonb, is_draft boolean, may_read boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  member_store uuid;
  payment public.payments;
  app_day date := (now() at time zone 'Asia/Manila')::date;
  app_reads integer;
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
    insert into private.ai_days (day) values (app_day) on conflict do nothing;
    -- The lock makes readings wait for each other here, or many at once would pass the limit together.
    select d.reads into app_reads from private.ai_days d where d.day = app_day for update;
    if app_reads < app_limit then
      update public.stores s
      -- A request that began just before midnight must not turn the day back, which would start the count again.
      set ai_day = greatest(s.ai_day, today.day), ai_reads = case when s.ai_day >= today.day then s.ai_reads + 1 else 1 end
      from (select (now() at time zone z.timezone)::date as day from public.stores z where z.id = member_store) today
      where s.id = member_store and (s.ai_day is null or s.ai_day < today.day or s.ai_reads < 25);
      may_read := found;
    end if;
    if may_read then
      update private.ai_days d set reads = d.reads + 1 where d.day = app_day;
    end if;
  end if;
  return next;
end
$$;

-- Whether start_receipt would refuse this store a reading now, by the same two limits.
create function public.ai_limit_reached(for_store uuid, app_limit integer) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.stores s
    where s.id = for_store and s.ai_day >= (now() at time zone s.timezone)::date and s.ai_reads >= 25
  ) or coalesce(
    (select d.reads from private.ai_days d where d.day = (now() at time zone 'Asia/Manila')::date), 0
  ) >= app_limit
$$;

-- Photos from more than 7 days ago, also those that never got a payment. The app deletes them through the storage
-- service, because deleting the row here would leave the file.
create function public.old_photos(at_most integer) returns setof text
language sql stable security definer set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'receipts' and o.created_at < now() - interval '7 days'
  order by o.created_at
  limit at_most
$$;

-- Takes the path off payments whose photo was deleted. It looks at what is really gone, so a job that stopped halfway
-- is finished by the next one. A photo is stored just before its payment, so 6 days here finds each one that
-- old_photos gave. The demo's pictures come with the app and were never in storage.
create function public.forget_deleted_photos() returns void
language sql security definer set search_path = ''
as $$
  update public.payments p set image_path = null
  where p.captured_at < now() - interval '6 days' and p.image_path not like 'demo/%'
    and not exists (select from storage.objects o where o.bucket_id = 'receipts' and o.name = p.image_path)
$$;

revoke execute on function public.start_receipt(uuid, uuid, text, integer), public.ai_limit_reached(uuid, integer),
  public.old_photos(integer), public.forget_deleted_photos() from public, anon, authenticated;
grant execute on function public.start_receipt(uuid, uuid, text, integer), public.ai_limit_reached(uuid, integer),
  public.old_photos(integer), public.forget_deleted_photos() to service_role;
