create table if not exists public.contact_rate_limits (
  key_hash text primary key check (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 1)
);
alter table public.contact_rate_limits enable row level security;
revoke all on table public.contact_rate_limits from public, anon, authenticated;
grant all on table public.contact_rate_limits to service_role;

create or replace function public.consume_contact_rate_limit(p_key_hash text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_window timestamptz; v_count integer;
begin
  if p_key_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into public.contact_rate_limits (key_hash, window_started_at, request_count)
  values (p_key_hash, now(), 1)
  on conflict (key_hash) do update
    set window_started_at = case
          when public.contact_rate_limits.window_started_at < now() - interval '1 hour' then now()
          else public.contact_rate_limits.window_started_at end,
        request_count = case
          when public.contact_rate_limits.window_started_at < now() - interval '1 hour' then 1
          else public.contact_rate_limits.request_count + 1 end
  returning window_started_at, request_count into v_window, v_count;
  return v_window >= now() - interval '1 hour' and v_count <= 5;
end;
$$;
revoke all on function public.consume_contact_rate_limit(text) from public, anon, authenticated;
grant execute on function public.consume_contact_rate_limit(text) to service_role;
