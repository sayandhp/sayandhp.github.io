import { useEffect, useState } from "react";
import { FaArrowLeft, FaArrowRight, FaPlus, FaTrash } from "react-icons/fa6";
import { supabase } from "../lib/supabase";

const blankProfile = { name: "", headline: "", intro: "", about: "", location: "", contact_email: "", github_url: "" };
const blankEntry = { id: null, kind: "project", title: "", subtitle: "", period: "", description: "", url: "", tags: "", sort_order: 0, is_published: true };

export default function AdminPortal() {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState(blankProfile);
  const [entries, setEntries] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [entryForm, setEntryForm] = useState(blankEntry);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !supabase) { setIsAdmin(false); return; }
    let active = true;
    supabase.rpc("is_site_admin").then(({ data, error: accessError }) => {
      if (!active) return;
      setIsAdmin(data === true && !accessError);
      if (accessError) setError(accessError.message);
      else if (!data) setError("This email doesn’t have access to the site editor.");
    });
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!isAdmin || !supabase) return;
    let active = true;
    Promise.all([
      supabase.from("site_profile").select("*").eq("id", 1).single(),
      supabase.from("site_entries").select("*").order("sort_order").order("created_at"),
      supabase.from("newsletter_subscribers").select("email, subscribed_at").order("subscribed_at", { ascending: false }),
    ]).then(([profileResult, entryResult, subscriberResult]) => {
      if (!active) return;
      if (profileResult.data) setProfile({ ...blankProfile, ...profileResult.data });
      if (entryResult.data) setEntries(entryResult.data);
      if (subscriberResult.data) setSubscribers(subscriberResult.data);
      const firstError = profileResult.error || entryResult.error || subscriberResult.error;
      if (firstError) setError(firstError.message);
    });
    return () => { active = false; };
  }, [isAdmin]);

  async function sendLink(event) {
    event.preventDefault();
    if (!supabase) { setError("The editor is not connected to Supabase yet."); return; }
    setBusy(true); setError(""); setStatus("");
    const { error: signInError } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/#admin` } });
    setBusy(false);
    if (signInError) setError(signInError.message);
    else setStatus("Check your inbox for your sign-in link. Only the approved admin email can open the editor.");
  }

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    const { error: saveError } = await supabase.from("site_profile").upsert({ id: 1, ...profile, updated_at: new Date().toISOString() });
    setBusy(false);
    if (saveError) setError(saveError.message); else setStatus("Profile saved.");
  }

  async function saveEntry(event) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    const payload = {
      kind: entryForm.kind,
      title: entryForm.title,
      subtitle: entryForm.subtitle || "",
      period: entryForm.period || "",
      description: entryForm.description || "",
      url: entryForm.url || "",
      tags: entryForm.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      sort_order: Number(entryForm.sort_order) || 0,
      is_published: entryForm.is_published,
      updated_at: new Date().toISOString(),
    };
    const id = entryForm.id;
    const query = id ? supabase.from("site_entries").update(payload).eq("id", id) : supabase.from("site_entries").insert(payload);
    const { error: saveError } = await query;
    setBusy(false);
    if (saveError) setError(saveError.message);
    else { setStatus("Entry saved."); setEntryForm(blankEntry); refreshEntries(); }
  }

  async function refreshEntries() {
    const { data } = await supabase.from("site_entries").select("*").order("sort_order").order("created_at");
    if (data) setEntries(data);
  }

  async function deleteEntry(id) {
    if (!window.confirm("Delete this entry?")) return;
    const { error: deleteError } = await supabase.from("site_entries").delete().eq("id", id);
    if (deleteError) setError(deleteError.message); else { setEntries((current) => current.filter((entry) => entry.id !== id)); setStatus("Entry deleted."); }
  }

  async function removeSubscriber(emailToRemove) {
    if (!window.confirm(`Remove ${emailToRemove} from the updates list?`)) return;
    const { error: removeError } = await supabase.from("newsletter_subscribers").delete().eq("email", emailToRemove);
    if (removeError) setError(removeError.message);
    else { setSubscribers((current) => current.filter((subscriber) => subscriber.email !== emailToRemove)); setStatus("Subscriber removed."); }
  }

  async function signOut() { await supabase.auth.signOut(); setIsAdmin(false); window.location.hash = "#top"; }

  return <main className="admin-shell">
    <header className="admin-header"><a href="#top" className="simple-link"><FaArrowLeft /> Back to website</a>{session && <button className="simple-link plain-button" onClick={signOut}>Sign out</button>}</header>
    {status && <p className="admin-status" role="status">{status}</p>}{error && <p className="admin-error" role="alert">{error}</p>}
    {!supabase ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Editor setup needed.</h1><p>Connect the site to its Supabase project to continue.</p></section> : !session ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Sign in to edit your site.</h1><p>Use the approved admin email. A one-time link will arrive in your inbox.</p><form className="admin-login" onSubmit={sendLink}><label htmlFor="admin-email">Admin email</label><input id="admin-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /><button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send sign-in link"}<FaArrowRight /></button></form></section> : !isAdmin ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Access is restricted.</h1><p>This account is not on the site’s admin list.</p></section> : <>
      <section className="admin-heading"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Update your website.</h1><p>Changes here appear on the public site after you save them.</p></section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">01 · INTRODUCTION</p><h2>Profile</h2></div></div><form className="admin-form" onSubmit={saveProfile}>
        {[ ["name", "Name"], ["headline", "Headline"], ["intro", "Short introduction"], ["about", "About you"], ["location", "Location"], ["contact_email", "Public contact email"], ["github_url", "GitHub URL"] ].map(([key, label]) => <label className={key === "about" || key === "intro" ? "wide-field" : ""} key={key}>{label}{key === "about" || key === "intro" ? <textarea rows={key === "about" ? 4 : 2} value={profile[key] || ""} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} /> : <input type={key === "contact_email" ? "email" : "text"} value={profile[key] || ""} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} />}</label>)}
        <button className="button button-primary" disabled={busy}>Save profile</button>
      </form></section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">02 · YOUR WORK</p><h2>Projects, experience & certificates</h2></div><span>{entries.length} entries</span></div>
        <div className="admin-entry-list">{entries.map((entry) => <div className="admin-entry" key={entry.id}><button className="admin-entry-main" onClick={() => setEntryForm({ ...entry, tags: (entry.tags || []).join(", ") })}><span>{entry.kind} · {entry.is_published ? "Published" : "Draft"}</span><strong>{entry.title}</strong></button><button className="icon-danger" onClick={() => deleteEntry(entry.id)} aria-label={`Delete ${entry.title}`}><FaTrash /></button></div>)}</div>
        <form className="admin-form entry-editor" onSubmit={saveEntry}><h3>{entryForm.id ? "Edit entry" : "Add an entry"}</h3>
          <label>Type<select value={entryForm.kind} onChange={(event) => setEntryForm({ ...entryForm, kind: event.target.value })}><option value="project">Project</option><option value="experience">Experience</option><option value="certificate">Certificate</option></select></label>
          <label>Title<input value={entryForm.title} onChange={(event) => setEntryForm({ ...entryForm, title: event.target.value })} required /></label>
          <label>Role, organization, or issuer<input value={entryForm.subtitle || ""} onChange={(event) => setEntryForm({ ...entryForm, subtitle: event.target.value })} /></label>
          <label>Dates / period<input value={entryForm.period || ""} onChange={(event) => setEntryForm({ ...entryForm, period: event.target.value })} /></label>
          <label className="wide-field">Description<textarea rows="3" value={entryForm.description || ""} onChange={(event) => setEntryForm({ ...entryForm, description: event.target.value })} /></label>
          <label>Link<input type="url" value={entryForm.url || ""} onChange={(event) => setEntryForm({ ...entryForm, url: event.target.value })} /></label>
          <label>Tags, separated by commas<input value={entryForm.tags || ""} onChange={(event) => setEntryForm({ ...entryForm, tags: event.target.value })} /></label>
          <label>Display order<input type="number" value={entryForm.sort_order ?? 0} onChange={(event) => setEntryForm({ ...entryForm, sort_order: event.target.value })} /></label>
          <label className="checkbox-field"><input type="checkbox" checked={entryForm.is_published} onChange={(event) => setEntryForm({ ...entryForm, is_published: event.target.checked })} />Show on public site</label>
          <div className="form-buttons"><button className="button button-primary" disabled={busy}>{entryForm.id ? "Save changes" : <><FaPlus /> Add entry</>}</button>{entryForm.id && <button type="button" className="simple-link plain-button" onClick={() => setEntryForm(blankEntry)}>Cancel edit</button>}</div>
        </form>
      </section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">03 · COMMUNITY</p><h2>Subscribers</h2></div><span>{subscribers.length} people</span></div><p className="admin-help">Email addresses are private. This list is stored in your Supabase database; sending updates will need an email provider integration.</p>{subscribers.map((subscriber) => <div className="subscriber-row" key={subscriber.email}><span>{subscriber.email}</span><time>{new Date(subscriber.subscribed_at).toLocaleDateString()}</time><button className="simple-link plain-button" onClick={() => removeSubscriber(subscriber.email)}>Remove</button></div>)}</section>
    </>}
  </main>;
}
