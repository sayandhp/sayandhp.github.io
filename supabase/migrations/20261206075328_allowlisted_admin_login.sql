-- This lookup is only callable with the server-side key; it reveals no private
-- allowlist data to public or authenticated clients.
create or replace function public.is_allowlisted_admin_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.site_admins where email = lower(trim(p_email))
  );
$$;
revoke all on function public.is_allowlisted_admin_email(text) from public, anon, authenticated;
grant execute on function public.is_allowlisted_admin_email(text) to service_role;
