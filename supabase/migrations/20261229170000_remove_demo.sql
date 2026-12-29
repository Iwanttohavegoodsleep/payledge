-- The app has no demo any more. Deploy the app without the demo before running this online: the version before it
-- reads stores.demo on every page.
drop trigger keep_demo_login on auth.users;

delete from public.payments p using public.stores s where s.id = p.store_id and s.demo;
delete from public.store_members m using public.stores s where s.id = m.store_id and s.demo;
delete from public.stores s where s.demo;
-- Only the server could set this mark. Someone who is in a real store is never deleted.
delete from auth.users u
where u.raw_app_meta_data ->> 'demo' = 'true'
  and not exists (select from public.store_members m where m.user_id = u.id);

drop function private.keep_demo_login(), public.start_demo(text, jsonb, jsonb, integer),
  public.scan_demo_receipt(uuid, uuid, text, jsonb), public.clear_old_demos(), private.recent_demos();
alter table public.stores drop column demo;

-- The same as before, without the exception for the demo's pictures.
create or replace function public.forget_deleted_photos() returns void
language sql security definer set search_path = ''
as $$
  update public.payments p set image_path = null
  where p.captured_at < now() - interval '6 days' and p.image_path is not null
    and not exists (select from storage.objects o where o.bucket_id = 'receipts' and o.name = p.image_path)
$$;
