import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://sayandhp.github.io",
  "https://sayandhp.io",
  "https://www.sayandhp.io",
]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (status: number, body: Record<string, unknown>, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function hashClientKey(ip: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sendGmail(message: { name: string; email: string; subject: string; message: string }) {
  const clientId = Deno.env.get("GMAIL_CLIENT_ID");
  const clientSecret = Deno.env.get("GMAIL_CLIENT_SECRET");
  const refreshToken = Deno.env.get("GMAIL_REFRESH_TOKEN");
  const sender = Deno.env.get("GMAIL_SENDER");
  const recipient = Deno.env.get("NOTIFY_EMAIL_TO");
  if (!clientId || !clientSecret || !refreshToken || !sender || !recipient) return false;

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!tokenResponse.ok) return false;
  const { access_token: accessToken } = await tokenResponse.json();
  const raw = [
    `To: ${recipient}`, `From: ${sender}`, `Reply-To: ${message.email}`,
    `Subject: Portfolio message: ${message.subject.replace(/[\r\n]+/g, " ")}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "",
    `Name: ${message.name}`, `Email: ${message.email}`, `Subject: ${message.subject}`, "", message.message,
  ].join("\r\n");
  const bytes = new TextEncoder().encode(raw);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: encoded }),
  });
  return response.ok;
}

async function sendTelegram(message: { name: string; email: string; subject: string; message: string }) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chatId) return false;
  const preview = message.message.length > 600 ? `${message.message.slice(0, 600)}…` : message.message;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: `New portfolio message\nFrom: ${message.name}\nEmail: ${message.email}\nSubject: ${message.subject}\n\n${preview}` }),
  });
  return response.ok;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") ?? "";
  if (!allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (request.method !== "POST") return json(405, { error: "Method not allowed" }, origin);
  let body: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 12_000) return json(413, { error: "Message too large" }, origin);
    body = JSON.parse(rawBody);
  } catch { return json(400, { error: "Invalid request" }, origin); }
  // Silent success for automated bots that complete this hidden field.
  if (clean(body.website, 200)) return json(200, { ok: true }, origin);

  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const subject = clean(body.subject, 180);
  const messageText = clean(body.message, 5000);
  const idempotencyKey = clean(body.idempotency_key, 36);
  if (!name || !subject || messageText.length < 1 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
    return json(400, { error: "Please provide valid contact details and a message." }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
    const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
    try { return keys ? JSON.parse(keys).default : undefined; } catch { return undefined; }
  })();
  const rateSecret = Deno.env.get("CONTACT_RATE_LIMIT_SECRET") ?? serviceKey;
  if (!supabaseUrl || !serviceKey || !rateSecret) return json(503, { error: "Contact form is temporarily unavailable." }, origin);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? forwardedFor ?? "unknown-client";
  const keyHash = await hashClientKey(ip, rateSecret);
  const { data: allowed, error: rateError } = await admin.rpc("consume_contact_rate_limit", { p_key_hash: keyHash });
  if (rateError) return json(503, { error: "Contact form is temporarily unavailable." }, origin);
  if (allowed !== true) return json(429, { error: "Please wait before sending another message." }, origin);

  const record = { idempotency_key: idempotencyKey, name, email, subject, message: messageText };
  const { data: inserted, error: insertError } = await admin.from("contact_messages").insert(record).select("id").single();
  if (insertError?.code === "23505") return json(200, { ok: true }, origin);
  if (insertError || !inserted) return json(500, { error: "Your message could not be saved." }, origin);

  // Message persistence is authoritative; notification providers are best effort.
  const notified = await Promise.allSettled([sendGmail(record), sendTelegram(record)]);
  const updates: Record<string, string> = {};
  if (notified[0].status === "fulfilled" && notified[0].value) updates.email_notified_at = new Date().toISOString();
  if (notified[1].status === "fulfilled" && notified[1].value) updates.telegram_notified_at = new Date().toISOString();
  if (Object.keys(updates).length) await admin.from("contact_messages").update(updates).eq("id", inserted.id);
  return json(200, { ok: true }, origin);
});
