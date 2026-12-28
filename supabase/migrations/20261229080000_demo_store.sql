-- Demo stores. Every visitor gets their own, with made-up receipts, and it is deleted after a day. The app takes no
-- photos for these stores, so nothing in them is ever sent to the AI.
alter table public.stores add column demo boolean not null default false;

-- How many demos were started in the last hour.
create function private.recent_demos() returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*) from public.stores s where s.demo and s.created_at > now() - interval '1 hour'
$$;
revoke execute on function private.recent_demos() from public;

-- Makes a demo store with its people and receipts, all or nothing. Someone who already has a store is refused, so
-- starting twice can't add the receipts twice. The server makes the logins and the receipts, see lib/demo-store.ts.
create function public.start_demo(store_name text, people jsonb, receipts jsonb, hourly_limit integer) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_store uuid;
begin
  -- One start at a time, or many at once would pass the limit together.
  perform pg_advisory_xact_lock(hashtext('start_demo'));
  if private.recent_demos() >= hourly_limit then
    raise exception 'Too many demos' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.stores (name, demo) values (store_name, true) returning id into new_store;
  insert into public.store_members (user_id, store_id, role, display_name)
  select p.id, new_store, p.role, p.name
  from jsonb_to_recordset(people) as p(id uuid, role public.member_role, name text);
  insert into public.payments (
    id, store_id, created_by, provider, provider_name, status, amount_centavos, reference_number, captured_at,
    image_path, ai_result, ai_model, duplicate_of, arrived_at, arrived_by
  )
  select r.id, new_store, r.created_by, r.provider, r.provider_name, r.status, r.amount_centavos, r.reference_number,
    r.captured_at, r.image_path, r.ai_result, 'demo', r.duplicate_of, r.arrived_at, r.arrived_by
  from jsonb_to_recordset(receipts) as r(
    id uuid, created_by uuid, provider public.provider, provider_name text, status public.pay_status,
    amount_centavos bigint, reference_number text, captured_at timestamptz, image_path text, ai_result jsonb,
    duplicate_of uuid, arrived_at timestamptz, arrived_by uuid
  );
  return new_store;
end
$$;

-- Makes a draft with a stored reading, as if the AI had read a photo. Only in a demo store, and at most 200 receipts
-- in each, so nobody can fill the database with it.
create function public.scan_demo_receipt(payment_id uuid, member_id uuid, photo_path text, new_reading jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  demo_store uuid;
begin
  -- The lock makes scans in one store wait for each other, or many at once would pass the limit together.
  select s.id into demo_store
  from public.stores s join public.store_members m on m.store_id = s.id
  where m.user_id = member_id and m.active and s.demo
  for update of s;
  if demo_store is null then
    raise exception 'Not in a demo store' using errcode = 'insufficient_privilege';
  end if;
  if (select count(*) from public.payments p where p.store_id = demo_store) >= 200 then
    raise exception 'This demo store is full' using errcode = 'program_limit_exceeded';
  end if;
  insert into public.payments (id, store_id, created_by, image_path, ai_result, ai_model)
  values (payment_id, demo_store, member_id, photo_path, new_reading, 'demo');
end
$$;

-- Deletes demo stores older than a day, with their logins. Returns how many were started in the last hour, so that the
-- app can refuse when there are too many.
create function public.clear_old_demos() returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  old uuid[];
begin
  begin
    -- Locks the stores first, as scan_demo_receipt does, or the two could wait for each other. A store that is in use
    -- right now is for the next time.
    old := array(
      select s.id from public.stores s where s.demo and s.created_at < now() - interval '1 day' for update skip locked
    );
    delete from public.payments p where p.store_id = any (old);
    delete from public.store_members m where m.store_id = any (old);
    delete from public.stores s where s.id = any (old);
    -- Only the server can set this mark. Also finds logins whose store was never made.
    delete from auth.users u
    where u.raw_app_meta_data ->> 'demo' = 'true' and u.created_at < now() - interval '1 day'
      and not exists (select from public.store_members m where m.user_id = u.id);
  exception when foreign_key_violation or deadlock_detected then
    -- Someone saved a receipt in an old demo store just now. The next visitor's start clears it.
    null;
  end;
  return private.recent_demos();
end
$$;

revoke execute on function public.start_demo(text, jsonb, jsonb, integer), public.scan_demo_receipt(uuid, uuid, text, jsonb),
  public.clear_old_demos() from public, anon, authenticated;
grant execute on function public.start_demo(text, jsonb, jsonb, integer), public.scan_demo_receipt(uuid, uuid, text, jsonb),
  public.clear_old_demos() to service_role;

-- A visitor has a real session, so they can ask Supabase itself to change the login. This refuses it. For a new email
-- address Supabase sends its mail before that, as it does for anyone who signs up, and within the same limit.
-- Supabase changes a new login while it makes it, so this counts from the first sign-in. Signing in and out changes
-- none of these.
create function private.keep_demo_login() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  raise exception 'A demo login can''t be changed' using errcode = 'insufficient_privilege';
end
$$;
revoke execute on function private.keep_demo_login() from public;

create trigger keep_demo_login before update on auth.users for each row
when (
  old.raw_app_meta_data ->> 'demo' = 'true' and old.last_sign_in_at is not null and (
    new.email is distinct from old.email
    or new.encrypted_password is distinct from old.encrypted_password
    or new.email_change is distinct from old.email_change
    or new.phone_change is distinct from old.phone_change
    or new.raw_user_meta_data is distinct from old.raw_user_meta_data
  )
)
execute function private.keep_demo_login();
