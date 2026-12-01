import { useEffect, useState } from "react";
import { FaArrowRight, FaArrowUpRightFromSquare } from "react-icons/fa6";
import AdminPortal from "./components/AdminPortal";
import NewsletterForm from "./components/NewsletterForm";
import { supabase } from "./lib/supabase";

const emptyProfile = {
  name: "Sayandh P",
  headline: "Aspiring engineer & freelance developer",
  intro: "I’m ready to help turn thoughtful ideas into useful digital experiences.",
  about: "I’m an aspiring engineer who enjoys learning by making things. I’m open to freelance work and collaborations where I can help solve a real problem and keep growing along the way.",
  location: "Kannur, Kerala, India",
  contact_email: "",
  github_url: "https://github.com/sayandhp",
};

const categories = [
  { kind: "project", title: "Selected work" },
  { kind: "experience", title: "Experience" },
  { kind: "certificate", title: "Certificates" },
];

function EntrySection({ kind, title, entries }) {
  const items = entries.filter((entry) => entry.kind === kind && entry.is_published);
  return (
    <section className="content-section" id={kind === "project" ? "work" : kind === "certificate" ? "certificates" : kind}>
      <div className="section-topline"><span>{title}</span><span>{String(items.length).padStart(2, "0")}</span></div>
      {items.length ? <div className="entry-list">{items.map((item) => (
        <article className="entry-row" key={item.id}>
          <div className="entry-main"><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}{item.tags?.length > 0 && <div className="tag-list">{item.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}</div>
          <div className="entry-meta">{item.subtitle && <span>{item.subtitle}</span>}{item.period && <span>{item.period}</span>}{item.url && <a href={item.url} target="_blank" rel="noreferrer" aria-label={`Open ${item.title}`}><FaArrowUpRightFromSquare /></a>}</div>
        </article>
      ))}</div> : <p className="empty-copy">{kind === "project" ? "Selected projects will appear here as I add them." : kind === "experience" ? "Experience details will appear here." : "Certificates will appear here."}</p>}
    </section>
  );
}

function PersonalSite() {
  const [profile, setProfile] = useState(emptyProfile);
  const [entries, setEntries] = useState([]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    Promise.all([
      supabase.from("site_profile").select("*").eq("id", 1).maybeSingle(),
      supabase.from("site_entries").select("*").eq("is_published", true).order("sort_order").order("created_at"),
    ]).then(([profileResult, entriesResult]) => {
      if (!active) return;
      if (profileResult.data) setProfile({ ...emptyProfile, ...profileResult.data });
      if (entriesResult.data) setEntries(entriesResult.data);
    });
    return () => { active = false; };
  }, []);

  const [headlineFirst, ...headlineRest] = profile.headline.split(" & ");

  return (
    <>
      <header className="site-header page-shell">
        <a className="wordmark" href="#top" aria-label="Home">{profile.name.split(" ").map((part) => part[0]).join("")}<span>.</span></a>
        <nav aria-label="Main navigation" className="main-nav">
          <a href="#about">About</a><a href="#work">Work</a><a href="#experience">Experience</a><a href="#certificates">Certificates</a>
        </nav>
        <a className="nav-contact" href="#contact">Let’s talk <FaArrowRight aria-hidden="true" /></a>
      </header>

      <main id="top">
        <section className="hero page-shell">
          <p className="eyebrow">ASPIRING ENGINEER <span>·</span> FREELANCE DEVELOPER</p>
          <h1>{headlineFirst}{headlineRest.length > 0 && <><br /><span>&amp; {headlineRest.join(" & ")}</span></>}</h1>
          <p className="hero-intro">{profile.intro}</p>
          <div className="hero-links"><a className="button button-primary" href="#work">Explore my work <FaArrowRight aria-hidden="true" /></a><a className="simple-link" href="#contact">Have a project in mind?</a></div>
          <div className="hero-bottom"><span>{profile.location}</span><span>OPEN TO FREELANCE WORK</span></div>
        </section>

        <section className="content-section page-shell about-section" id="about">
          <div className="section-topline"><span>A LITTLE ABOUT ME</span><span>01</span></div>
          <div className="about-grid"><h2>Curious by nature.<br />Useful by design.</h2><div><p>{profile.about}</p>{profile.github_url && <a className="simple-link" href={profile.github_url} target="_blank" rel="noreferrer">More on GitHub <FaArrowUpRightFromSquare aria-hidden="true" /></a>}</div></div>
        </section>

        {categories.map((category) => <div className="page-shell" key={category.kind}><EntrySection {...category} entries={entries} /></div>)}

        <section className="contact-section page-shell" id="contact">
          <div className="section-topline"><span>GET IN TOUCH</span><span>05</span></div>
          <div className="contact-grid"><h2>Let’s make<br />something useful.</h2><div><p>Have a project, a question, or an idea you’d like to explore? I’m happy to hear about it.</p>{profile.contact_email ? <a className="button button-primary" href={`mailto:${profile.contact_email}`}>Email me <FaArrowRight aria-hidden="true" /></a> : <span className="contact-placeholder">Contact details coming soon</span>}</div></div>
        </section>

        <section className="newsletter-section page-shell" id="updates">
          <div><p className="eyebrow">OCCASIONAL NOTES</p><h2>Keep in touch.</h2><p>Get a short email when I share a new project or update.</p></div>
          <NewsletterForm />
        </section>
      </main>

      <footer className="site-footer page-shell"><a className="wordmark" href="#top">{profile.name.split(" ").map((part) => part[0]).join("")}<span>.</span></a><span>{profile.location}</span><a className="editor-link" href="#admin">Site editor</a><span>© {new Date().getFullYear()} {profile.name}</span></footer>
    </>
  );
}

export default function App() {
  const hasAdminRoute = () => window.location.hash === "#admin" || window.location.hash.includes("access_token") || new URLSearchParams(window.location.search).has("code");
  const [isAdminRoute, setIsAdminRoute] = useState(hasAdminRoute);
  useEffect(() => {
    const handleRoute = () => setIsAdminRoute(hasAdminRoute());
    window.addEventListener("hashchange", handleRoute);
    return () => window.removeEventListener("hashchange", handleRoute);
  }, []);
  return isAdminRoute ? <AdminPortal /> : <PersonalSite />;
}
