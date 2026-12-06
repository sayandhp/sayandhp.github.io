# Sayandh P — Personal website

A minimal personal website and portfolio for freelance work, projects, experience, and certificates.

## Run locally

```sh
npm ci
npm run dev
```

The site is built with React and Vite and is published through GitHub Pages. Local environment settings belong in `.env.local`; that file is ignored by Git.

## Existing backend

The site uses its existing Supabase project for the profile, portfolio entries, newsletter subscriptions, authentication, file storage, contact inbox and the `contact-submit` Edge Function. Database changes are in `supabase/migrations/`. Do not put a Supabase secret/service-role key in the Vite app, GitHub Pages workflow, or any committed file. The Vite publishable key is public client configuration and relies on database RLS for access control.

The admin route is `/#admin`. Admin access is controlled by the existing `private.site_admins` allowlist and database policies. The `admin-login` Edge Function provisions/signs in only the allowlisted address; all other addresses receive no sign-in link. In **Authentication → URL Configuration**, set the deployed site URL to `https://sayandhp.github.io` and add `https://sayandhp.github.io/**` to the redirect URL allowlist. Configure custom SMTP in Supabase Auth for reliable invite and magic-link delivery.

## Contact notifications

Contact messages are saved even when notifications are not configured or a provider is temporarily unavailable. To enable notifications, add these Edge Function secrets in **Supabase Dashboard → Edge Functions → Secrets**:

- Gmail: `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER`, and `NOTIFY_EMAIL_TO`. The Google OAuth grant needs Gmail send permission.
- Telegram: `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- Optional: `CONTACT_RATE_LIMIT_SECRET` (otherwise the function uses Supabase’s server-side key for HMAC rate-limit hashes).

Never add these values to `.env.local`, Vite variables, or Git. The contact endpoint accepts the deployed site origins only and limits each caller to five submissions per hour. Public files go in `portfolio-public-assets`; unpublished uploads stay in `portfolio-private-assets` until published.

## Publishing

Pushing to `main` runs the existing GitHub Pages workflow. The public site is `https://sayandhp.github.io/`. GitHub Pages deployment status is available in the repository’s **Actions** tab.
