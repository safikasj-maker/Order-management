-- Phase 4A: business details for printed slips and invoices, and a bucket for the logo.
-- Admin and staff read; only admin writes. Drivers and signed-out callers get nothing.

create table public.business_settings (
  id          boolean primary key default true check (id),   -- one row only
  name        text not null default '' check (char_length(name) <= 120),
  address     text not null default '' check (char_length(address) <= 400),
  phone       text not null default '' check (char_length(phone) <= 40),
  footer_note text not null default '' check (char_length(footer_note) <= 400),
  logo_path   text check (logo_path is null or logo_path ~ '^[A-Za-z0-9._-]{1,120}$'),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id)
);
insert into public.business_settings (id) values (true);

alter table public.business_settings enable row level security;
revoke all on public.business_settings from anon, authenticated;
grant select on public.business_settings to authenticated;
grant update (name, address, phone, footer_note, logo_path) on public.business_settings to authenticated;

create policy business_settings_select on public.business_settings for select to authenticated
  using ((select private.current_app_role()) in ('admin', 'staff'));
create policy business_settings_update on public.business_settings for update to authenticated
  using ((select private.current_app_role()) = 'admin')
  with check ((select private.current_app_role()) = 'admin');
-- No insert or delete policies: the single row always exists.

create or replace function private.business_settings_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
create trigger business_settings_touch before update on public.business_settings
  for each row execute function private.business_settings_touch();

-- Logo bucket: public read (a logo is not secret), images only, 1 MB, written by admins only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 1048576, array['image/png', 'image/jpeg', 'image/webp']);

create policy branding_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and (select private.current_app_role()) = 'admin');
create policy branding_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and (select private.current_app_role()) = 'admin')
  with check (bucket_id = 'branding' and (select private.current_app_role()) = 'admin');
create policy branding_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and (select private.current_app_role()) = 'admin');
-- Replacing a logo means finding and deleting the old file, which needs read access too.
create policy branding_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'branding' and (select private.current_app_role()) = 'admin');
