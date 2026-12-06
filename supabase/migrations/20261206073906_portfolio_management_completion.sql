alter table public.site_entries drop constraint if exists site_entries_kind_check;
alter table public.site_entries add constraint site_entries_kind_check
  check (kind in ('project', 'experience', 'certificate', 'skill', 'achievement'));
alter table public.site_entries
  add column if not exists demo_url text not null default '',
  add column if not exists is_featured boolean not null default false,
  add column if not exists issue_date date,
  add column if not exists asset_path text not null default '',
  add column if not exists asset_bucket text not null default '',
  add column if not exists asset_mime_type text not null default '',
  add column if not exists asset_name text not null default '';
