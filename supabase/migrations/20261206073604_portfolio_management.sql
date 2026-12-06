alter table public.site_entries add column if not exists repository_url text not null default '';
