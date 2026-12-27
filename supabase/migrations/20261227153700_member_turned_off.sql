-- A member who was turned off reads nothing, so the app can't tell them from someone without a store.
-- This says only that, and only about the caller.
create function public.am_i_turned_off() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.store_members
    where user_id = (select auth.uid()) and not active
  )
$$;

revoke execute on function public.am_i_turned_off() from public, anon, service_role;
grant execute on function public.am_i_turned_off() to authenticated;
