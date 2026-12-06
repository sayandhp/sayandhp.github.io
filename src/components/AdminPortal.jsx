import { useEffect, useState } from "react";
import { FaArrowLeft, FaArrowRight, FaPlus, FaTrash } from "react-icons/fa6";
import { supabase } from "../lib/supabase";

const blankProfile = { name: "", headline: "", intro: "", about: "", location: "", contact_email: "", github_url: "" };
const blankEntry = { id: null, kind: "project", title: "", subtitle: "", period: "", issue_date: "", description: "", url: "", repository_url: "", demo_url: "", is_featured: false, tags: "", sort_order: 0, is_published: true, asset_path: "", asset_bucket: "", asset_mime_type: "", asset_name: "" };

export default function AdminPortal() {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState(blankProfile);
  const [entries, setEntries] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [messages, setMessages] = useState([]);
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
      supabase.from("contact_messages").select("*").order("created_at", { ascending: false }),
    ]).then(([profileResult, entryResult, subscriberResult, messagesResult]) => {
      if (!active) return;
      if (profileResult.data) setProfile({ ...blankProfile, ...profileResult.data });
      if (entryResult.data) setEntries(entryResult.data);
      if (subscriberResult.data) setSubscribers(subscriberResult.data);
      if (messagesResult.data) setMessages(messagesResult.data);
      const firstError = profileResult.error || entryResult.error || subscriberResult.error || messagesResult.error;
      if (firstError) setError(firstError.message);
    });
    return () => { active = false; };
  }, [isAdmin]);

  async function sendLink(event) {
    event.preventDefault();
    if (!supabase) { setError("The editor is not connected to Supabase yet."); return; }
    setBusy(true); setError(""); setStatus("");
    const { error: signInError } = await supabase.functions.invoke("admin-login", { body: { email: email.trim() } });
    setBusy(false);
    if (signInError) setError(signInError.message);
    else setStatus("If this is the approved admin email, a sign-in link will arrive in your inbox.");
  }

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    const { error: saveError } = await supabase.from("site_profile").upsert({ id: 1, ...profile, updated_at: new Date().toISOString() });
    setBusy(false);
    if (saveError) setError(saveError.message); else setStatus("Profile saved.");
  }

  async function saveEntry(event) {
    event.preventDefault(); setBusy(true); setError(""); setStatus("");
    let assetBucket = entryForm.asset_bucket || "";
    let transferSource = null;
    let copiedBucket = "";
    if (entryForm.asset_path && assetBucket) {
      const targetBucket = entryForm.is_published ? "portfolio-public-assets" : "portfolio-private-assets";
      if (targetBucket !== assetBucket) {
        const storage = supabase.storage.from(assetBucket);
        const { error: copyError } = await storage.copy(entryForm.asset_path, entryForm.asset_path, { destinationBucket: targetBucket });
        if (copyError) { setBusy(false); setError(`Could not change file visibility: ${copyError.message}`); return; }
        transferSource = { bucket: assetBucket, path: entryForm.asset_path };
        copiedBucket = targetBucket;
        assetBucket = targetBucket;
      }
    }
    const payload = {
      kind: entryForm.kind,
      title: entryForm.title,
      subtitle: entryForm.subtitle || "",
      period: entryForm.period || "",
      description: entryForm.description || "",
      url: entryForm.url || "",
      repository_url: entryForm.repository_url || "",
      demo_url: entryForm.demo_url || "",
      is_featured: Boolean(entryForm.is_featured),
      issue_date: entryForm.issue_date || null,
      asset_path: entryForm.asset_path || "",
      asset_bucket: assetBucket,
      asset_mime_type: entryForm.asset_mime_type || "",
      asset_name: entryForm.asset_name || "",
      tags: entryForm.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      sort_order: Number(entryForm.sort_order) || 0,
      is_published: entryForm.is_published,
      updated_at: new Date().toISOString(),
    };
    const id = entryForm.id;
    const query = id ? supabase.from("site_entries").update(payload).eq("id", id) : supabase.from("site_entries").insert(payload);
    const { error: saveError } = await query;
    setBusy(false);
    if (saveError) {
      if (copiedBucket) await supabase.storage.from(copiedBucket).remove([entryForm.asset_path]);
      setError(saveError.message);
    } else {
      const previous = entries.find((entry) => entry.id === id);
      if (transferSource) await supabase.storage.from(transferSource.bucket).remove([transferSource.path]);
      if (previous?.asset_path && previous.asset_path !== entryForm.asset_path && previous.asset_bucket) await supabase.storage.from(previous.asset_bucket).remove([previous.asset_path]);
      setStatus("Entry saved."); setEntryForm(blankEntry); refreshEntries();
    }
  }

  async function refreshEntries() {
    const { data } = await supabase.from("site_entries").select("*").order("sort_order").order("created_at");
    if (data) setEntries(data);
  }

  async function deleteEntry(id) {
    if (!window.confirm("Delete this entry?")) return;
    const entry = entries.find((item) => item.id === id);
    if (entry?.asset_path && entry.asset_bucket) {
      const { error: storageError } = await supabase.storage.from(entry.asset_bucket).remove([entry.asset_path]);
      if (storageError) { setError(`Could not remove its uploaded file: ${storageError.message}`); return; }
    }
    const { error: deleteError } = await supabase.from("site_entries").delete().eq("id", id);
    if (deleteError) setError(deleteError.message); else { setEntries((current) => current.filter((entry) => entry.id !== id)); setStatus("Entry deleted."); }
  }

  async function removeSubscriber(emailToRemove) {
    if (!window.confirm(`Remove ${emailToRemove} from the updates list?`)) return;
    const { error: removeError } = await supabase.from("newsletter_subscribers").delete().eq("email", emailToRemove);
    if (removeError) setError(removeError.message);
    else { setSubscribers((current) => current.filter((subscriber) => subscriber.email !== emailToRemove)); setStatus("Subscriber removed."); }
  }

  function exportSubscribers() {
    const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = ["email,subscribed_at", ...subscribers.map((subscriber) => `${quote(subscriber.email)},${quote(subscriber.subscribed_at)}`)].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "newsletter-subscribers.csv"; link.click();
    URL.revokeObjectURL(url);
  }

  async function uploadAsset(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const accepted = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!accepted.includes(file.type) || file.size > 10 * 1024 * 1024) { setError("Choose a PDF, JPG, PNG, or WebP file up to 10 MB."); event.target.value = ""; return; }
    setBusy(true); setError(""); setStatus("");
    const bucket = "portfolio-private-assets";
    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120);
    const path = `${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    setBusy(false);
    if (uploadError) setError(uploadError.message);
    else setEntryForm((current) => ({ ...current, asset_path: path, asset_bucket: bucket, asset_mime_type: file.type, asset_name: file.name }));
    event.target.value = "";
  }

  async function setMessageRead(message, isRead) {
    const { error: updateError } = await supabase.from("contact_messages").update({ is_read: isRead }).eq("id", message.id);
    if (updateError) setError(updateError.message);
    else setMessages((current) => current.map((item) => item.id === message.id ? { ...item, is_read: isRead } : item));
  }

  async function deleteMessage(message) {
    if (!window.confirm(`Delete the message from ${message.name}?`)) return;
    const { error: deleteError } = await supabase.from("contact_messages").delete().eq("id", message.id);
    if (deleteError) setError(deleteError.message);
    else setMessages((current) => current.filter((item) => item.id !== message.id));
  }

  async function signOut() { await supabase.auth.signOut(); setIsAdmin(false); window.location.hash = "#top"; }

  return <main className="admin-shell">
    <header className="admin-header"><a href="#top" className="simple-link"><FaArrowLeft /> Back to website</a>{session && <button className="simple-link plain-button" onClick={signOut}>Sign out</button>}</header>
    {status && <p className="admin-status" role="status">{status}</p>}{error && <p className="admin-error" role="alert">{error}</p>}
    {!supabase ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Editor setup needed.</h1><p>Connect the site to its Supabase project to continue.</p></section> : !session ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Sign in to edit your site.</h1><p>Use the approved administrator email. Only the allowlisted address can receive an editor sign-in link.</p><form className="admin-login" onSubmit={sendLink}><label htmlFor="admin-email">Admin email</label><input id="admin-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /><button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Send sign-in link"}<FaArrowRight /></button></form></section> : !isAdmin ? <section className="admin-gate"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Access is restricted.</h1><p>This account is not on the site’s admin list.</p></section> : <>
      <section className="admin-heading"><p className="eyebrow">PRIVATE SITE EDITOR</p><h1>Update your website.</h1><p>Changes here appear on the public site after you save them.</p></section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">01 · INTRODUCTION</p><h2>Profile</h2></div></div><form className="admin-form" onSubmit={saveProfile}>
        {[ ["name", "Name"], ["headline", "Headline"], ["intro", "Short introduction"], ["about", "About you"], ["location", "Location"], ["contact_email", "Public contact email"], ["github_url", "GitHub URL"] ].map(([key, label]) => <label className={key === "about" || key === "intro" ? "wide-field" : ""} key={key}>{label}{key === "about" || key === "intro" ? <textarea rows={key === "about" ? 4 : 2} value={profile[key] || ""} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} /> : <input type={key === "contact_email" ? "email" : "text"} value={profile[key] || ""} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })} />}</label>)}
        <button className="button button-primary" disabled={busy}>Save profile</button>
      </form></section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">02 · YOUR WORK</p><h2>Projects, experience & certificates</h2></div><span>{entries.length} entries</span></div>
        <div className="admin-entry-list">{entries.map((entry) => <div className="admin-entry" key={entry.id}><button type="button" className="admin-entry-main" onClick={() => setEntryForm({ ...blankEntry, ...entry, issue_date: entry.issue_date || "", tags: (entry.tags || []).join(", ") })}><span>{entry.kind} · {entry.is_published ? "Published" : "Draft"}</span><strong>{entry.title}</strong></button><button type="button" className="icon-danger" onClick={() => deleteEntry(entry.id)} aria-label={`Delete ${entry.title}`}><FaTrash /></button></div>)}</div>
        <form className="admin-form entry-editor" onSubmit={saveEntry}><h3>{entryForm.id ? "Edit entry" : "Add an entry"}</h3>
          <label>Type<select value={entryForm.kind} onChange={(event) => setEntryForm({ ...entryForm, kind: event.target.value })}><option value="project">Project</option><option value="experience">Experience</option><option value="certificate">Certificate</option><option value="skill">Skill</option><option value="achievement">Achievement</option></select></label>
          <label>Title<input value={entryForm.title} onChange={(event) => setEntryForm({ ...entryForm, title: event.target.value })} required /></label>
          <label>Role, organization, or issuer<input value={entryForm.subtitle || ""} onChange={(event) => setEntryForm({ ...entryForm, subtitle: event.target.value })} /></label>
          <label>Dates / period<input value={entryForm.period || ""} onChange={(event) => setEntryForm({ ...entryForm, period: event.target.value })} /></label>
          {entryForm.kind === "certificate" && <label>Issue date<input type="date" value={entryForm.issue_date || ""} onChange={(event) => setEntryForm({ ...entryForm, issue_date: event.target.value })} /></label>}
          <label className="wide-field">Description<textarea rows="3" value={entryForm.description || ""} onChange={(event) => setEntryForm({ ...entryForm, description: event.target.value })} /></label>
          <label>Credential / reference URL<input type="url" value={entryForm.url || ""} onChange={(event) => setEntryForm({ ...entryForm, url: event.target.value })} /></label>
          {entryForm.kind === "project" && <><label>GitHub repository URL<input type="url" value={entryForm.repository_url || ""} onChange={(event) => setEntryForm({ ...entryForm, repository_url: event.target.value })} /></label><label>Live demo URL<input type="url" value={entryForm.demo_url || ""} onChange={(event) => setEntryForm({ ...entryForm, demo_url: event.target.value })} /></label></>}
          <label>Tags, separated by commas<input value={entryForm.tags || ""} onChange={(event) => setEntryForm({ ...entryForm, tags: event.target.value })} /></label>
          <label>Display order<input type="number" value={entryForm.sort_order ?? 0} onChange={(event) => setEntryForm({ ...entryForm, sort_order: event.target.value })} /></label>
          {entryForm.kind === "project" && <label className="checkbox-field"><input type="checkbox" checked={Boolean(entryForm.is_featured)} onChange={(event) => setEntryForm({ ...entryForm, is_featured: event.target.checked })} />Featured project</label>}
          {(entryForm.kind === "certificate" || entryForm.kind === "project") && <label className="wide-field">Certificate or project file (PDF, JPG, PNG, WebP; max 10 MB)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={uploadAsset} disabled={busy} />{entryForm.asset_name && <span className="admin-help">Current file: {entryForm.asset_name}</span>}</label>}
          <label className="checkbox-field"><input type="checkbox" checked={entryForm.is_published} onChange={(event) => setEntryForm({ ...entryForm, is_published: event.target.checked })} />Show on public site</label>
          <div className="form-buttons"><button className="button button-primary" disabled={busy}>{entryForm.id ? "Save changes" : <><FaPlus /> Add entry</>}</button>{entryForm.id && <button type="button" className="simple-link plain-button" onClick={() => setEntryForm(blankEntry)}>Cancel edit</button>}</div>
        </form>
      </section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">03 · INBOX</p><h2>Contact messages</h2></div><span>{messages.filter((item) => !item.is_read).length} unread</span></div>{messages.length ? messages.map((message) => <article className={`message-row${message.is_read ? " is-read" : ""}`} key={message.id}><div className="message-heading"><strong>{message.subject}</strong><time>{new Date(message.created_at).toLocaleString()}</time></div><p><a href={`mailto:${message.email}`}>{message.name} · {message.email}</a></p><p className="message-body">{message.message}</p><div className="message-actions"><button className="simple-link plain-button" onClick={() => setMessageRead(message, !message.is_read)}>{message.is_read ? "Mark unread" : "Mark read"}</button><button className="simple-link plain-button" onClick={() => deleteMessage(message)}>Delete</button></div></article>) : <p className="admin-help">New contact messages will appear here.</p>}</section>
      <section className="admin-card"><div className="admin-card-heading"><div><p className="eyebrow">04 · COMMUNITY</p><h2>Subscribers</h2></div><div className="subscriber-tools"><span>{subscribers.length} people</span><button className="simple-link plain-button" onClick={exportSubscribers} disabled={!subscribers.length}>Export CSV</button></div></div><p className="admin-help">Email addresses are private. Export the list for your email provider; sending campaigns from this dashboard is not configured.</p>{subscribers.map((subscriber) => <div className="subscriber-row" key={subscriber.email}><span>{subscriber.email}</span><time>{new Date(subscriber.subscribed_at).toLocaleDateString()}</time><button className="simple-link plain-button" onClick={() => removeSubscriber(subscriber.email)}>Remove</button></div>)}</section>
    </>}
  </main>;
}
