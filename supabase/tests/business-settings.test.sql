-- Phase 4A tests: business settings and the logo bucket. One transaction, ROLLED BACK.
begin;
create temp table results (name text, ok boolean);
grant all on results to public;
create function pg_temp.check(n text, c boolean) returns void language sql as $$ insert into pg_temp.results values (n, coalesce(c, false)) $$;
create function pg_temp.rj(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return coalesce(r, 'null');
exception when others then return sqlstate || ':' || sqlerrm; end $$;
create function pg_temp.dml(q text) returns int language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; return n;
exception when others then return -1; end $$;
create function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, instance_id, aud, role, email)
select ('a4000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u' || n || '@bs.test'
from generate_series(1, 3) n;
update public.profiles set role = 'admin', active = true where id = 'a4000000-0000-0000-0000-000000000001';
update public.profiles set role = 'staff', active = true where id = 'a4000000-0000-0000-0000-000000000002';
update public.profiles set role = 'driver', active = true where id = 'a4000000-0000-0000-0000-000000000003';

-- ───── settings: who reads ─────
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
select pg_temp.check('settings: admin reads the row', (select count(*) from public.business_settings) = 1);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000002');
select pg_temp.check('settings: staff reads the row', (select count(*) from public.business_settings) = 1);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000003');
select pg_temp.check('settings: driver sees nothing', (select count(*) from public.business_settings) = 0);
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('settings: signed out is refused', pg_temp.rj($$select count(*)::text from public.business_settings$$) like '42501:%');
reset role;

-- ───── settings: who writes ─────
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
select pg_temp.check('settings: admin saves the details', pg_temp.dml($$update public.business_settings set name = 'Test Bakery', address = '1 Road', phone = '03-1234 5678', footer_note = 'Thank you', logo_path = 'logo-1.png'$$) = 1);
select pg_temp.check('settings: updated_by is the admin', (select updated_by from public.business_settings) = 'a4000000-0000-0000-0000-000000000001');
select pg_temp.check('settings: values saved', (select concat_ws('|', name, address, phone, footer_note, logo_path) from public.business_settings) = 'Test Bakery|1 Road|03-1234 5678|Thank you|logo-1.png');
select pg_temp.check('settings: admin cannot change the key column', pg_temp.dml($$update public.business_settings set id = false$$) = -1);
select pg_temp.check('settings: admin cannot insert a second row', pg_temp.dml($$insert into public.business_settings (id) values (false)$$) = -1);
select pg_temp.check('settings: admin cannot delete the row', pg_temp.dml($$delete from public.business_settings$$) = -1);
select pg_temp.check('settings: a path with slashes is refused', pg_temp.rj($$update public.business_settings set logo_path = '../x.png' returning 'ok'$$) like '23514:%');
select pg_temp.check('settings: an overlong name is refused', pg_temp.rj($$update public.business_settings set name = repeat('x', 121) returning 'ok'$$) like '23514:%');
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000002');
select pg_temp.check('settings: staff cannot save', pg_temp.dml($$update public.business_settings set name = 'Hacked'$$) <= 0);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000003');
select pg_temp.check('settings: driver cannot save', pg_temp.dml($$update public.business_settings set name = 'Hacked'$$) <= 0);
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('settings: signed out cannot save', pg_temp.dml($$update public.business_settings set name = 'Hacked'$$) = -1);
reset role;
select pg_temp.check('settings: nobody changed it but the admin', (select name from public.business_settings) = 'Test Bakery');

-- ───── logo bucket ─────
select pg_temp.check('bucket: public, 1 MB, images only',
  (select public and file_size_limit = 1048576 and allowed_mime_types @> array['image/png', 'image/jpeg', 'image/webp'] and cardinality(allowed_mime_types) = 3
   from storage.buckets where id = 'branding'));
select pg_temp.as_user('a4000000-0000-0000-0000-000000000002');
select pg_temp.check('bucket: staff cannot upload', pg_temp.dml($$insert into storage.objects (bucket_id, name) values ('branding', 'staff.png')$$) = -1);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000003');
select pg_temp.check('bucket: driver cannot upload', pg_temp.dml($$insert into storage.objects (bucket_id, name) values ('branding', 'driver.png')$$) = -1);
reset role; select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.check('bucket: signed out cannot upload', pg_temp.dml($$insert into storage.objects (bucket_id, name) values ('branding', 'anon.png')$$) = -1);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
select pg_temp.check('bucket: admin uploads', pg_temp.dml($$insert into storage.objects (bucket_id, name) values ('branding', 'logo-1.png')$$) = 1);
select pg_temp.check('bucket: admin cannot write to another bucket', pg_temp.dml($$insert into storage.objects (bucket_id, name) values ('avatars', 'x.png')$$) = -1);
reset role;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000002');
select pg_temp.check('bucket: staff cannot delete the logo', pg_temp.dml($$delete from storage.objects where bucket_id = 'branding' and name = 'logo-1.png'$$) <= 0);
reset role;
select pg_temp.check('bucket: the logo is still there', (select count(*) from storage.objects where bucket_id = 'branding' and name = 'logo-1.png') = 1);
select pg_temp.as_user('a4000000-0000-0000-0000-000000000001');
-- Deleting an old logo goes through the Storage API; the platform blocks direct SQL deletes for everyone.
select pg_temp.check('bucket: direct SQL delete is blocked by the platform', pg_temp.rj($$delete from storage.objects where bucket_id = 'branding' and name = 'logo-1.png' returning 'ok'$$) like '42501:Direct deletion%');
reset role;

select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed,
       coalesce(string_agg(name, '; ') filter (where not ok), 'none') as failures from pg_temp.results;
rollback;
