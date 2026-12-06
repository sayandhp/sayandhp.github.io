insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('portfolio-public-assets', 'portfolio-public-assets', true, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']),
  ('portfolio-private-assets', 'portfolio-private-assets', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Public can view published portfolio files" on storage.objects;
drop policy if exists "Site admin manages portfolio files" on storage.objects;
create policy "Public can view published portfolio files" on storage.objects
  for select to anon, authenticated using (bucket_id = 'portfolio-public-assets');
create policy "Site admin manages portfolio files" on storage.objects
  for all to authenticated
  using (bucket_id in ('portfolio-public-assets', 'portfolio-private-assets') and private.is_site_admin())
  with check (bucket_id in ('portfolio-public-assets', 'portfolio-private-assets') and private.is_site_admin());

alter table public.newsletter_subscribers
  add column if not exists consented_at timestamptz;
drop policy if exists "Visitors can subscribe" on public.newsletter_subscribers;
create policy "Visitors can subscribe" on public.newsletter_subscribers
  for insert to anon, authenticated
  with check (
    email = lower(trim(email))
    and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and consented_at is not null
    and consented_at <= now()
    and consented_at >= now() - interval '10 minutes'
  );
