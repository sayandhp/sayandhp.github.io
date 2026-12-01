# Sayandh P — personal website

A minimal white-and-black personal site with a private editor and an email updates list. Public copy is intentionally editable while personal details are still being gathered.

## Run locally

```sh
npm install
npm run dev
```

The local Supabase project settings are in `.env.local` (ignored by Git). The browser uses only a publishable key; database row-level policies protect editing and subscriber records.

## Owner editor

Open the **Site editor** link in the footer or visit `/#admin`. Sign in with the approved owner email using the one-time email link. The editor lets you update your introduction and add, edit, publish, or remove projects, experience, and certificates.

Before using email sign-in, add `http://localhost:5173/**` to **Supabase → Authentication → URL Configuration**. Add the exact production URL there when the site is deployed. Other signed-in accounts cannot change the site or read the subscriber list.

## Subscriber list

The public site has an email subscription form. Emails are stored in `public.newsletter_subscribers`; the public client can insert addresses but cannot read them. The owner editor can view the list. To inspect it from the Supabase SQL Editor:

```sql
select email, subscribed_at
from public.newsletter_subscribers
order by subscribed_at desc;
```

The form collects subscribers but does not send bulk mail yet. Sending updates will need an email provider such as Resend and a server-side function so provider secrets stay private.

## Database

`supabase/migrations/20261128150208_personal_site_cms.sql` creates the profile and work-entry tables, the subscriber list, and a private admin allowlist for the owner email. The `site_profile` and `site_entries` tables provide the content used by the public page and editor.
