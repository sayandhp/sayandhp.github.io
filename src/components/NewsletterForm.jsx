import { useState } from "react";
import { FaArrowRight } from "react-icons/fa6";
import { supabase } from "../lib/supabase";

export default function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function subscribe(event) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!supabase) {
      setError("Subscriptions aren’t connected yet.");
      return;
    }
    setLoading(true);
    const normalizedEmail = email.trim().toLowerCase();
    const { error: insertError } = await supabase.from("newsletter_subscribers").insert({ email: normalizedEmail });
    setLoading(false);
    if (insertError?.code === "23505") setMessage("You’re already on the list.");
    else if (insertError) setError("That didn’t go through. Please try again.");
    else { setMessage("You’re on the list. Thanks for subscribing."); setEmail(""); }
  }

  return <div className="subscribe-wrap"><form className="subscribe-form" onSubmit={subscribe}><label className="sr-only" htmlFor="subscriber-email">Your email address</label><input id="subscriber-email" type="email" autoComplete="email" placeholder="Your email address" value={email} onChange={(event) => setEmail(event.target.value)} required /><button className="button button-primary" type="submit" disabled={loading}>{loading ? "Joining…" : "Subscribe"}<FaArrowRight aria-hidden="true" /></button></form><p className="subscribe-privacy">Occasional notes only. Your email stays private.</p>{message && <p className="form-message" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
