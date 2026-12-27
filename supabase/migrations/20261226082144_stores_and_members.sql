create type public.member_role as enum ('owner', 'cashier');

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80 and name ~ '\S'),
  timezone text not null default 'Asia/Manila',
  created_at timestamptz not null default now()
);

-- user_id is the key, so a person belongs to one store.
create table public.store_members (
  user_id uuid primary key references auth.users on delete restrict,
  store_id uuid not null references public.stores,
  role public.member_role not null,
  display_name text not null check (length(trim(display_name)) between 1 and 80 and display_name ~ '\S'),
  active boolean not null default true,
  unique (store_id, user_id)
);

-- The helpers skip the access rules, because the rule on store_members uses them and would call itself forever.
create schema private;
grant usage on schema private to authenticated;

create function private.my_store() returns uuid
language sql stable security definer set search_path = ''
as $$
  select store_id from public.store_members
  where user_id = (select auth.uid()) and active
$$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.store_members
    where user_id = (select auth.uid()) and active and role = 'owner'
  )
$$;

revoke execute on function private.my_store(), private.is_owner() from public;
grant execute on function private.my_store(), private.is_owner() to authenticated;

alter table public.stores enable row level security;
alter table public.store_members enable row level security;

-- Supabase gives new tables every right by default. Signed-in people only read.
revoke all on public.stores, public.store_members from anon, authenticated;
grant select on public.stores, public.store_members to authenticated;
grant all on public.stores, public.store_members to service_role;

create policy read_stores on public.stores for select to authenticated
using (id = (select private.my_store()));

create policy read_store_members on public.store_members for select to authenticated
using (
  store_id = (select private.my_store())
  and (user_id = (select auth.uid()) or (select private.is_owner()))
);

-- Makes a store with the caller as its owner, and returns the store's id.
create function public.create_store(store_name text, owner_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_store uuid;
begin
  insert into public.stores (name) values (trim(store_name)) returning id into new_store;
  insert into public.store_members (user_id, store_id, role, display_name)
  values ((select auth.uid()), new_store, 'owner', trim(owner_name));
  return new_store;
exception when unique_violation then
  -- Undoes both inserts, also when two requests arrive at once.
  raise exception 'You already belong to a store' using errcode = 'unique_violation';
end
$$;

revoke execute on function public.create_store(text, text) from public, anon, service_role;
grant execute on function public.create_store(text, text) to authenticated;
