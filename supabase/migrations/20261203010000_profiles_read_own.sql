-- Minimal policy so a signed-in user can read their own profile (needed for login, incl. detecting a deactivated account).
-- Full role-based policies arrive in task 0.5.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

grant select on public.profiles to authenticated;
