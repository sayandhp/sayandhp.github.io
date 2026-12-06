import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const origins = new Set(["https://sayandhp.github.io", "https://sayandhp.io", "https://www.sayandhp.io"]);
const headers = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const response = (status: number, body: Record<string, unknown>, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers(origin), "Content-Type": "application/json" } });

async function hash(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const result = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result), (part) => part.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") ?? "";
  if (!origins.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (request.method !== "POST") return response(405, { error: "Method not allowed" }, origin);
  let body: { email?: unknown };
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 2000) return response(413, { error: "Invalid request" }, origin);
    body = JSON.parse(raw);
  } catch { return response(400, { error: "Invalid request" }, origin); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return response(400, { error: "Enter a valid email address." }, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
    try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default; } catch { return undefined; }
  })();
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? (() => {
    try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default; } catch { return undefined; }
  })();
  const rateSecret = Deno.env.get("CONTACT_RATE_LIMIT_SECRET") ?? secret;
  if (!url || !secret || !publicKey || !rateSecret) return response(503, { error: "Sign-in is temporarily unavailable." }, origin);

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const clientIp = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown-client";
  const rateKey = await hash(clientIp, rateSecret);
  const { data: allowedToRequest, error: rateError } = await admin.rpc("consume_contact_rate_limit", { p_key_hash: rateKey });
  if (rateError) return response(503, { error: "Sign-in is temporarily unavailable." }, origin);
  // Keep the response the same for unapproved addresses so the allowlist cannot
  // be queried as a public directory.
  const { data: isAllowlisted, error: lookupError } = await admin.rpc("is_allowlisted_admin_email", { p_email: email });
  if (allowedToRequest === true && !lookupError && isAllowlisted === true) {
    const client = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${origin}/#admin`,
    });
    if (inviteError) await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${origin}/#admin` },
    });
  }
  return response(200, { ok: true }, origin);
});
