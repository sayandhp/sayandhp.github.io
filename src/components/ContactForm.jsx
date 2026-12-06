import { useState } from "react";
import { FaArrowRight } from "react-icons/fa6";
import { supabase } from "../lib/supabase";

const initialForm = { name: "", email: "", subject: "", message: "", website: "" };

export default function ContactForm() {
  const [form, setForm] = useState(initialForm);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setStatus(""); setError("");
    if (!supabase) { setError("The contact form is temporarily unavailable."); return; }
    setBusy(true);
    const { error: sendError } = await supabase.functions.invoke("contact-submit", {
      body: { ...form, idempotency_key: crypto.randomUUID() },
    });
    setBusy(false);
    if (sendError) setError("Your message could not be sent. Please try again in a moment.");
    else { setForm(initialForm); setStatus("Thanks — your message has been sent."); }
  }

  function update(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }

  return <form className="admin-form contact-form" onSubmit={submit}>
    <label>Name<input name="name" autoComplete="name" maxLength="120" value={form.name} onChange={update} required /></label>
    <label>Email address<input name="email" type="email" autoComplete="email" maxLength="254" value={form.email} onChange={update} required /></label>
    <label className="wide-field">Subject<input name="subject" maxLength="180" value={form.subject} onChange={update} required /></label>
    <label className="wide-field">Message<textarea name="message" rows="5" maxLength="5000" value={form.message} onChange={update} required /></label>
    <label className="honeypot" aria-hidden="true" tabIndex="-1">Leave this field empty<input name="website" autoComplete="off" tabIndex="-1" value={form.website} onChange={update} /></label>
    <div className="wide-field"><button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send message"}<FaArrowRight aria-hidden="true" /></button>{status && <p className="form-message" role="status">{status}</p>}{error && <p className="form-error" role="alert">{error}</p>}</div>
  </form>;
}
