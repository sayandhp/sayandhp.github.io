create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  subject text not null check (char_length(subject) between 1 and 180),
  message text not null check (char_length(message) between 1 and 5000),
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  email_notified_at timestamptz,
  telegram_notified_at timestamptz
);
create index if not exists contact_messages_created_at_idx on public.contact_messages (created_at desc);
alter table public.contact_messages enable row level security;
revoke all on table public.contact_messages from public, anon, authenticated;
grant select, update, delete on table public.contact_messages to authenticated;
create policy "Only site admin can read contact messages" on public.contact_messages
  for select to authenticated using (private.is_site_admin());
create policy "Only site admin can update contact messages" on public.contact_messages
  for update to authenticated using (private.is_site_admin()) with check (private.is_site_admin());
create policy "Only site admin can delete contact messages" on public.contact_messages
  for delete to authenticated using (private.is_site_admin());
