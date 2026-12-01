-- Move from collecting general sign-ins to a public newsletter and a private
-- allow-listed editor. The old signup mirror is no longer needed.
drop trigger if exists capture_visitor_signup on auth.users;
drop function if exists private.capture_new_auth_user();
drop table if exists private.visitor_signups;

create table if not exists private.site_admins (
  email text primary key check (email = lower(email)),
  user_id uuid unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.site_admins enable row level security;
revoke all on table private.site_admins from public, anon, authenticated;

insert into private.site_admins (email)
values ('owner-email@example.invalid')
on conflict (email) do nothing;

create or replace function private.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.site_admins
    where user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_site_admin() from public, anon, authenticated;
grant execute on function private.is_site_admin() to anon, authenticated;
grant usage on schema private to anon, authenticated;

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select private.is_site_admin(); $$;
revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to anon, authenticated;

create or replace function private.bind_site_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.site_admins set user_id = null where user_id = new.id;
  update private.site_admins set user_id = new.id where email = lower(new.email);
  return new;
end;
$$;
revoke all on function private.bind_site_admin() from public, anon, authenticated;

drop trigger if exists bind_site_admin_email on auth.users;
create trigger bind_site_admin_email
  after insert or update of email on auth.users
  for each row execute function private.bind_site_admin();

create table if not exists public.site_profile (
  id integer primary key default 1 check (id = 1),
  name text not null default 'Sayandh P',
  headline text not null default 'Aspiring engineer & freelance developer',
  intro text not null default 'I’m ready to help turn thoughtful ideas into useful digital experiences.',
  about text not null default 'I’m an aspiring engineer who enjoys learning by making things. I’m open to freelance work and collaborations where I can help solve a real problem and keep growing along the way.',
  location text not null default 'Kannur, Kerala, India',
  contact_email text not null default '',
  github_url text not null default 'https://github.com/sayandhp',
  updated_at timestamptz not null default now()
);
alter table public.site_profile enable row level security;
revoke all on table public.site_profile from public, anon, authenticated;
grant select on table public.site_profile to anon, authenticated;
grant insert, update, delete on table public.site_profile to authenticated;
drop policy if exists "Published profile is public" on public.site_profile;
drop policy if exists "Only site admin can insert profile" on public.site_profile;
drop policy if exists "Only site admin can update profile" on public.site_profile;
drop policy if exists "Only site admin can delete profile" on public.site_profile;
create policy "Published profile is public" on public.site_profile
  for select to anon, authenticated using (true);
create policy "Only site admin can insert profile" on public.site_profile
  for insert to authenticated with check (private.is_site_admin());
create policy "Only site admin can update profile" on public.site_profile
  for update to authenticated using (private.is_site_admin()) with check (private.is_site_admin());
create policy "Only site admin can delete profile" on public.site_profile
  for delete to authenticated using (private.is_site_admin());
insert into public.site_profile (id) values (1) on conflict (id) do nothing;

create table if not exists public.site_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('project', 'experience', 'certificate')),
  title text not null,
  subtitle text not null default '',
  period text not null default '',
  description text not null default '',
  url text not null default '',
  tags text[] not null default '{}',
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.site_entries enable row level security;
revoke all on table public.site_entries from public, anon, authenticated;
grant select on table public.site_entries to anon, authenticated;
grant insert, update, delete on table public.site_entries to authenticated;
drop policy if exists "Public can read published entries" on public.site_entries;
drop policy if exists "Only site admin can insert entries" on public.site_entries;
drop policy if exists "Only site admin can update entries" on public.site_entries;
drop policy if exists "Only site admin can delete entries" on public.site_entries;
create policy "Public can read published entries" on public.site_entries
  for select to anon, authenticated using (is_published or private.is_site_admin());
create policy "Only site admin can insert entries" on public.site_entries
  for insert to authenticated with check (private.is_site_admin());
create policy "Only site admin can update entries" on public.site_entries
  for update to authenticated using (private.is_site_admin()) with check (private.is_site_admin());
create policy "Only site admin can delete entries" on public.site_entries
  for delete to authenticated using (private.is_site_admin());

create table if not exists public.newsletter_subscribers (
  email text primary key check (email = lower(trim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  subscribed_at timestamptz not null default now()
);
alter table public.newsletter_subscribers enable row level security;
revoke all on table public.newsletter_subscribers from public, anon, authenticated;
grant insert on table public.newsletter_subscribers to anon, authenticated;
grant select, delete on table public.newsletter_subscribers to authenticated;
drop policy if exists "Visitors can subscribe" on public.newsletter_subscribers;
drop policy if exists "Only site admin can view subscribers" on public.newsletter_subscribers;
drop policy if exists "Only site admin can remove subscribers" on public.newsletter_subscribers;
create policy "Visitors can subscribe" on public.newsletter_subscribers
  for insert to anon, authenticated
  with check (email = lower(trim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
create policy "Only site admin can view subscribers" on public.newsletter_subscribers
  for select to authenticated using (private.is_site_admin());
create policy "Only site admin can remove subscribers" on public.newsletter_subscribers
  for delete to authenticated using (private.is_site_admin());
