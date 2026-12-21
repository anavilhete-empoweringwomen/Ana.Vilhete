#!/usr/bin/env node
// Builds the /notes/ pages of anavilhete.com from notes.json.
//
// Usage: node .github/scripts/build_notes.mjs <site-folder>
//
// notes.json is edited in the /admin/ editor ("Articles"). Only posts with status "published" are
// built. The script also adds the published notes to sitemap.xml and llms.txt in the site folder,
// and removes notes.json from it, so drafts never appear on the website.
// The article text format is converted by assets/notes-md.js (the same file the editor preview uses).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const dir = process.argv[2];
if (!dir) { console.error("usage: build_notes.mjs <site-folder>"); process.exit(2); }
const require = createRequire(import.meta.url);
const md = require(path.resolve(dir, "assets/notes-md.js"));
const SITE = "https://anavilhete.com";
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..700;1,6..96,400..600&family=DM+Mono:wght@400;500&family=Hanken+Grotesk:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/assets/static.css">`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Same escaping as Python's html.escape(), so pages stay byte-identical to the old builder.
const e = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const longDate = d => { const [y, m, day] = d.split("-").map(Number); return `${day} ${MONTHS[m - 1]} ${y}`; };
const warn = msg => console.log(`::warning::${msg}`);

const src = path.join(dir, "notes.json");
if (!fs.existsSync(src)) { console.log("no notes.json: nothing to build"); process.exit(0); }
const data = JSON.parse(fs.readFileSync(src, "utf8"));
const all = Array.isArray(data) ? data : data.posts || [];

const posts = [];
for (const p of all) {
  if (p.status !== "published") continue;
  const problems = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug || "")) problems.push("web address");
  if (!(p.title || "").trim()) problems.push("title");
  if (!(p.description || "").trim()) problems.push("description");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || "")) problems.push("date");
  if (!(p.body || "").trim()) problems.push("text");
  if (posts.some(o => o.slug === p.slug)) problems.push("web address used twice");
  if (problems.length) { warn(`Article "${p.title || p.slug}" not built: check its ${problems.join(", ")}`); continue; }
  posts.push({ ...p, short: (p.short || "").trim() || p.title, image: p.image || "/images/lean.webp",
    keywords: p.keywords || [], faq: (p.faq || []).filter(f => (f.q || "").trim() && (f.a || "").trim()),
    // optional fields (kept by the editor when it saves): key takeaways and a source list
    takeaways: (Array.isArray(p.takeaways) ? p.takeaways : []).map(t => String(t || "").trim()).filter(Boolean),
    sources: (Array.isArray(p.sources) ? p.sources : []).filter(s => s && /^https?:\/\//.test(s.url || "") && (s.title || "").trim()),
    words: md.words(p.body) });
}

// Photo details (alt text, size) come from the photo library in the home page's site-content block.
const PHOTOS = (() => {
  try {
    const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
    const json = html.match(/<script type="application\/json" id="site-content">([\s\S]*?)<\/script>/);
    const list = JSON.parse(json[1]).photos || [];
    return Object.fromEntries(list.map(ph => ["/" + String(ph.src || "").replace(/^\//, ""), ph]));
  } catch (err) { warn("photo details not found in index.html; using defaults"); return {}; }
})();
const photoOf = src => { const ph = PHOTOS[src] || {}; return { alt: ph.alt || "Ana Vilhete", w: +ph.w || 1000, h: +ph.h || 1250 }; };
const mins = p => Math.max(1, Math.round(p.words / 200));
const enc = encodeURIComponent;
// "Lede" = the first paragraph (the short answer). Headings get ids so the contents list can link to them.
function bodyHtml(p) {
  const toc = [], used = new Set();
  // A link to a note that isn't published (yet) becomes plain text, so the site never links to a 404.
  // It turns into a link automatically once that note is published.
  const live = new Set(posts.map(o => o.slug));
  let html = md.toHtml(p.body).replace(/<a href="\/notes\/([a-z0-9-]+)\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g, (m, slug, text) => live.has(slug) ? m : text);
  html = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (m, inner) => {
    let id = md.slugify(inner.replace(/<[^>]+>/g, "")) || "section", n = 2;
    while (used.has(id)) id = id.replace(/-\d+$/, "") + "-" + n++;
    used.add(id); toc.push({ id, text: inner.replace(/<[^>]+>/g, "") });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  html = html.replace(/^<p>/, '<p class="post-lede">');
  return { html, toc };
}
// Related notes: most shared keywords first, then newest.
function related(p) {
  const kw = new Set(p.keywords.map(k => k.toLowerCase()).filter(k => k !== "ana vilhete"));
  return posts.filter(o => o !== p)
    .map(o => ({ o, s: o.keywords.filter(k => kw.has(k.toLowerCase())).length }))
    .sort((a, b) => b.s - a.s || (a.o.date < b.o.date ? 1 : a.o.date > b.o.date ? -1 : 0))
    .slice(0, 3).map(x => x.o);
}
// Call to action at the end of each article, matched to its topic (conversion strategy 2027).
// A post can choose one with "cta": "alium" | "themis" | "mentoring" | "speaking"; otherwise the title and
// keywords decide. Outbound links carry UTM tags so Themis and Alium can see which article sent the visitor.
// NEWSLETTER: replace with the newsletter's own LinkedIn address once known (it is the profile for now).
const NEWSLETTER = "https://www.linkedin.com/in/ana-vilhete-emba-us-uk-921748103/";
const CTAS = {
  alium: { label: "Hiring?", head: "Hiring in tech, data or healthcare?",
    text: "Alium Consultancy, the staffing business Ana founded in 2019, finds specialist talent for employers in the UK, Europe and the US.",
    link: "Talk to Alium", href: "https://www.aliumc.com/", out: true },
  themis: { label: "Legal advice", head: "Need advice from a solicitor?",
    text: "Themis Crown Advocates, the London law firm Ana co-founded, advises on immigration, employment, commercial and charity law.",
    link: "Contact Themis Crown", href: "https://themiscrown.com/", out: true },
  mentoring: { label: "Mentoring and talks", head: "Want Ana to speak to your students or mentees?",
    text: "Ana mentors students at the University of Birmingham and talks at universities about non-traditional routes into law and business.",
    link: "Ask about mentoring", href: "mailto:enquiries@anavilhete.com?subject=Mentoring%20or%20talk%20enquiry" },
  speaking: { label: "Speaking", head: "Book Ana to speak",
    text: "Ana speaks on entrepreneurship, resilience, Black women in business, building a company as a migrant and leadership.",
    link: "Speaking topics and booking", href: "/speaking/" },
};
function ctaOf(p) {
  if (CTAS[p.cta]) return p.cta;
  const all = p.title + " " + p.keywords.join(" ");
  if (/dyslexi|student|career|mentor|giv(e|ing) back|volunteer/i.test(all)) return "mentoring";
  if (/lawyer|legal|law firm|contract|immigration/i.test(p.title)) return "themis";
  if (/hir(e|ing)|recruit|talent|staffing|clients/i.test(p.title)) return "alium";
  return "speaking";
}
function ctaHtml(p) {
  const key = ctaOf(p), c = CTAS[key];
  const href = c.out ? `${c.href}?utm_source=anavilhete.com&amp;utm_medium=referral&amp;utm_campaign=notes-cta&amp;utm_content=${p.slug}` : c.href;
  return `
      <aside class="post-cta" aria-labelledby="cta-h" data-cta="${key}">
        <span class="label">${c.label}</span>
        <p id="cta-h" class="post-cta-head">${c.head}</p>
        <p>${c.text}</p>
        <p><a class="cta" href="${href}"${c.out ? ' rel="noopener"' : ""} data-cta-link="${key}">${c.link}&nbsp;→</a></p>
        <p class="post-cta-news">Not ready to get in touch? <a href="${NEWSLETTER}" rel="me noopener" data-cta-link="newsletter">Follow Ana on LinkedIn</a> for her newsletter, <i>Empower Personal Growth</i>.</p>
      </aside>`;
}

// Newest first; posts with the same date keep their order in notes.json.
posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

function page(p) {
  const url = `${SITE}/notes/${p.slug}/`;
  const modified = p.updated && /^\d{4}-\d{2}-\d{2}$/.test(p.updated) ? p.updated : p.date;
  const ph = photoOf(p.image), readMins = mins(p), { html, toc } = bodyHtml(p), rel = related(p);
  const seoTitle = (p.seo_title || "").trim() || p.title + " | Ana Vilhete";
  const seoDesc = (p.seo_description || "").trim() || p.description;
  // entities the article is about (connects it to the site's knowledge graph)
  const about = [{ "@id": `${SITE}/#ana` }];
  if (/Alium/.test(p.body)) about.push({ "@id": `${SITE}/#alium` });
  if (/Themis/.test(p.body)) about.push({ "@id": `${SITE}/#themis` });
  const art = { "@type": "BlogPosting", "@id": url + "#post", headline: p.title, description: p.description,
    url, mainEntityOfPage: url, datePublished: p.date, dateModified: modified,
    inLanguage: "en-GB", image: { "@type": "ImageObject", url: SITE + p.image, width: ph.w, height: ph.h, caption: ph.alt },
    keywords: p.keywords, articleSection: "Notes", wordCount: p.words, timeRequired: `PT${readMins}M`,
    author: { "@id": `${SITE}/#ana`, "@type": "Person", name: "Ana Vilhete", url: SITE + "/",
      jobTitle: "Solicitor and founder", sameAs: ["https://www.linkedin.com/in/ana-vilhete-emba-us-uk-921748103/", "https://en.wikipedia.org/wiki/Ana_Vilhete", "https://www.wikidata.org/wiki/Q130639266"] },
    publisher: { "@id": `${SITE}/#ana` }, isPartOf: { "@id": `${SITE}/notes/#blog` }, about,
    speakable: { "@type": "SpeakableSpecification", cssSelector: [".post-lede", ".takeaways"] } };
  if (p.sources.length) art.citation = p.sources.map(s => ({ "@type": "CreativeWork", name: s.title, url: s.url, ...(s.publisher ? { publisher: { "@type": "Organization", name: s.publisher } } : {}) }));
  const crumbs = { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
    { "@type": "ListItem", position: 2, name: "Notes", item: SITE + "/notes/" },
    { "@type": "ListItem", position: 3, name: p.short, item: url }] };
  const graph = [art];
  if (p.faq.length) graph.push({ "@type": "FAQPage", "@id": url + "#faq", mainEntity: p.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
  graph.push(crumbs);
  const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 1).replace(/</g, "\\u003c");

  const updatedNote = modified !== p.date ? ` · Updated <time datetime="${modified}">${longDate(modified)}</time>` : "";
  const takeaways = p.takeaways.length ? `
      <aside class="takeaways" aria-labelledby="tk">
        <span class="label" id="tk">Key takeaways</span>
        <ul>${p.takeaways.map(t => `<li>${md.inline(t)}</li>`).join("")}</ul>
      </aside>` : "";
  const contents = toc.length >= 3 ? `
      <nav class="toc" aria-labelledby="toc-h">
        <span class="label" id="toc-h">In this note</span>
        <ol>${toc.map(t => `<li><a href="#${t.id}">${e(t.text)}</a></li>`).join("")}${p.faq.length ? `<li><a href="#quick-answers">Quick answers</a></li>` : ""}</ol>
      </nav>` : "";
  const faqSection = p.faq.length ? `
      <section class="post-faq" aria-labelledby="quick-answers">
        <span class="label">Questions and answers</span>
        <h2 id="quick-answers">Quick answers</h2>
        ${p.faq.map(f => `<details><summary>${e(f.q)}</summary><p>${e(f.a)}</p></details>`).join("\n        ")}
      </section>` : "";
  const sources = p.sources.length ? `
      <section class="sources" aria-labelledby="sources-h">
        <span class="label" id="sources-h">Sources</span>
        <ol>${p.sources.map(s => `<li><a href="${e(s.url)}" rel="noopener">${e(s.title)}</a>${s.publisher || s.date ? ` <span>${e([s.publisher, s.date].filter(Boolean).join(", "))}</span>` : ""}</li>`).join("")}</ol>
      </section>` : "";
  const share = `
      <div class="share" aria-label="Share this note">
        <span class="label">Share</span>
        <a href="https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}" rel="noopener">LinkedIn</a>
        <a href="https://x.com/intent/post?url=${enc(url)}&amp;text=${enc(p.title)}" rel="noopener">X</a>
        <a href="mailto:?subject=${enc(p.title)}&amp;body=${enc(url)}">Email</a>
      </div>`;
  const author = `
      <aside class="author-box" aria-labelledby="author-h">
        <img src="/images/arms.webp" alt="Ana Vilhete" width="96" height="120" loading="lazy">
        <div>
          <span class="label">About the author</span>
          <p id="author-h" class="author-name"><a href="/about/" rel="author">Ana Vilhete</a></p>
          <p>Solicitor in England and Wales (<a href="https://www.sra.org.uk/consumers/register/person/?sraNumber=7025707" rel="noopener">SRA 7025707</a>), founder and CEO of Alium Consultancy, a tech, data and health staffing business, and co-founder of the law firm Themis Crown Advocates. Born in Luanda, Angola, and based in London, she is an Entrepreneur in Residence at the University of Portsmouth and mentors students at the University of Birmingham.</p>
          <p class="author-links"><a href="/about/">Full biography</a> · <a href="/speaking/">Speaking</a> · <a href="https://www.linkedin.com/in/ana-vilhete-emba-us-uk-921748103/" rel="me noopener">LinkedIn</a> · <a href="${NEWSLETTER}" rel="me noopener" data-cta-link="newsletter">Newsletter</a></p>
        </div>
      </aside>`;
  const more = rel.length ? `
    <section aria-labelledby="more">
      <span class="label">More notes</span>
      <h2 id="more">Keep reading</h2>
      <ul class="cards note-cards">${rel.map(card).join("\n")}</ul>
      <p><a class="cta" href="/notes/">All notes</a></p>
    </section>` : "";
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="base-uri 'self'; object-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(seoTitle)}</title>
<meta name="description" content="${e(seoDesc)}">
<meta name="author" content="Ana Vilhete">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Ana Vilhete">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="${e(p.title)}">
<meta property="og:description" content="${e(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${p.image}">
<meta property="og:image:width" content="${ph.w}">
<meta property="og:image:height" content="${ph.h}">
<meta property="og:image:alt" content="${e(ph.alt)}">
<meta property="article:author" content="${SITE}/">
<meta property="article:published_time" content="${p.date}">
<meta property="article:modified_time" content="${modified}">
<meta property="article:section" content="Notes">
${p.keywords.filter(k => k !== "Ana Vilhete").map(k => `<meta property="article:tag" content="${e(k)}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:creator" content="@AnaVilhete">
<meta name="twitter:title" content="${e(p.title)}">
<meta name="twitter:description" content="${e(seoDesc)}">
<meta name="twitter:image" content="${SITE}${p.image}">
<meta name="twitter:image:alt" content="${e(ph.alt)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="text/plain" title="llms.txt" href="/llms.txt">
<link rel="preload" as="image" href="${p.image}">
${FONTS}
<script type="application/ld+json">
${ld}
</script>
<script src="/assets/consent.js" defer></script>
</head>
<body>
<div class="wrap">
  <header class="top">
    <a href="/">Ana Vilhete</a>
    <nav aria-label="Main"><a href="/about/">About</a> &nbsp; <a href="/notes/">Notes</a> &nbsp; <a href="/press/">Press</a> &nbsp; <a href="/speaking/">Speaking</a> &nbsp; <a href="/work-with-ana/">Work with Ana</a></nav>
  </header>
  <nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/notes/">Notes</a> / ${e(p.short)}</nav>
  <main id="main">
    <article class="post">
      <header class="post-head">
        <span class="label">Notes · ${readMins} min read</span>
        <h1 style="font-size:clamp(36px,5.6vw,64px)">${e(p.title)}</h1>
        <p class="post-standfirst">${e(p.description)}</p>
        <p class="meta">By <a href="/about/" rel="author">Ana Vilhete</a> · <time datetime="${p.date}">${longDate(p.date)}</time>${updatedNote}</p>
      </header>
      <figure class="post-hero"><img src="${p.image}" alt="${e(ph.alt)}" width="${ph.w}" height="${ph.h}" fetchpriority="high"></figure>${takeaways}${contents}
      <div class="post-body">
${html}
      </div>${ctaHtml(p)}${faqSection}${sources}${share}${author}
    </article>${more}
  </main>
  <footer>
    <p><a href="/work-with-ana/">Work with Ana</a><a href="https://www.linkedin.com/in/ana-vilhete-emba-us-uk-921748103/" rel="me noopener">LinkedIn</a><a href="https://www.instagram.com/anavilhete/" rel="me noopener">Instagram</a><a href="https://x.com/AnaVilhete" rel="me noopener">X</a></p>
    <p>© ${new Date().getFullYear()} Ana Vilhete. All rights reserved. · <a href="#" data-cookie-settings>Cookie settings</a> · <a href="/privacy/">Privacy</a></p>
  </footer>
</div>
</body>
</html>
`;
}

// One note card (used on /notes/ and under each note).
function card(o) {
  const ph = photoOf(o.image);
  return `<li><a class="nc-img" href="/notes/${o.slug}/" tabindex="-1" aria-hidden="true"><img src="${o.image}" alt="" width="${ph.w}" height="${ph.h}" loading="lazy"></a><div><span class="label">${e(o.short)}</span><h3><a href="/notes/${o.slug}/">${e(o.title)}</a></h3><p>${e(o.description)}</p><p class="meta"><time datetime="${o.date}">${longDate(o.date)}</time> · ${mins(o)} min read</p></div></li>`;
}

function index() {
  const items = posts.map(card).join("\n");
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "Blog", "@id": `${SITE}/notes/#blog`,
    url: `${SITE}/notes/`, name: "Notes by Ana Vilhete", description: "Straight answers from Ana Vilhete, solicitor and founder of Alium Consultancy, on law, recruitment, building a business and wellbeing.",
    author: { "@id": `${SITE}/#ana` }, publisher: { "@id": `${SITE}/#ana` }, inLanguage: "en-GB", image: `${SITE}/images/lean.webp`,
    blogPost: posts.map(p => ({ "@type": "BlogPosting", "@id": `${SITE}/notes/${p.slug}/#post`, headline: p.title, url: `${SITE}/notes/${p.slug}/`, datePublished: p.date, dateModified: p.updated || p.date, image: SITE + p.image, description: p.description })) }, null, 1).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="base-uri 'self'; object-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Notes by Ana Vilhete: Law, Recruitment and Leadership</title>
<meta name="description" content="Straight answers from Ana Vilhete, solicitor and founder of Alium Consultancy, on AI at work, hiring diverse talent and building a business.">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${SITE}/notes/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ana Vilhete">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="Notes by Ana Vilhete">
<meta property="og:description" content="Straight answers from Ana Vilhete on law, recruitment, building a business and wellbeing.">
<meta property="og:url" content="${SITE}/notes/">
<meta property="og:image" content="${SITE}/images/lean.webp">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:creator" content="@AnaVilhete">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${FONTS}
<script type="application/ld+json">
${ld}
</script>
<script src="/assets/consent.js" defer></script>
</head>
<body>
<div class="wrap">
  <header class="top">
    <a href="/">Ana Vilhete</a>
    <nav aria-label="Main"><a href="/about/">About</a> &nbsp; <a href="/press/">Press</a> &nbsp; <a href="/speaking/">Speaking</a> &nbsp; <a href="/work-with-ana/">Work with Ana</a></nav>
  </header>
  <nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> / Notes</nav>
  <main id="main">
    <h1>Notes</h1>
    <p class="lede">Straight answers to the questions I get asked most: about law, recruitment, building a business, and looking after yourself while you do it.</p>
    <section><ul class="cards note-cards">${items}</ul></section>
  </main>
  <footer><p>© ${new Date().getFullYear()} Ana Vilhete. All rights reserved. · <a href="#" data-cookie-settings>Cookie settings</a> · <a href="/privacy/">Privacy</a></p></footer>
</div>
</body>
</html>
`;
}

// Pages. Remove any note folder that is no longer published (e.g. turned back into a draft).
const notesDir = path.join(dir, "notes");
fs.mkdirSync(notesDir, { recursive: true });
const keep = new Set(posts.map(p => p.slug));
for (const d of fs.readdirSync(notesDir, { withFileTypes: true })) {
  if (d.isDirectory() && !keep.has(d.name) && fs.existsSync(path.join(notesDir, d.name, "index.html"))) {
    fs.rmSync(path.join(notesDir, d.name), { recursive: true, force: true });
    console.log("removed unpublished note", d.name);
  }
}
fs.writeFileSync(path.join(notesDir, "index.html"), index());
for (const p of posts) {
  fs.mkdirSync(path.join(notesDir, p.slug), { recursive: true });
  fs.writeFileSync(path.join(notesDir, p.slug, "index.html"), page(p));
  console.log("built", p.slug, md.words(p.body), "words");
}

// sitemap.xml: replace every /notes/<slug>/ entry with the published list.
const smFile = path.join(dir, "sitemap.xml");
if (fs.existsSync(smFile)) {
  const entries = posts.map(p => `\n  <url>\n    <loc>${SITE}/notes/${p.slug}/</loc>\n    <lastmod>${p.updated || p.date}</lastmod>\n    <image:image><image:loc>${SITE}${p.image}</image:loc></image:image>\n  </url>`).join("");
  const re = /\s*<url>\s*<loc>https:\/\/anavilhete\.com\/notes\/[^<\/]+\/<\/loc>[\s\S]*?<\/url>/g;
  let sm = fs.readFileSync(smFile, "utf8").replace(/\r\n/g, "\n"), first = true;
  if (re.test(sm)) sm = sm.replace(re, () => (first ? (first = false, entries) : ""));
  else sm = sm.replace(/\s*<\/urlset>\s*$/, entries + "\n</urlset>\n");
  fs.writeFileSync(smFile, sm);
}

// llms.txt: replace the lines that link to individual notes with the published list.
const llFile = path.join(dir, "llms.txt");
if (fs.existsSync(llFile)) {
  const lines = fs.readFileSync(llFile, "utf8").split("\n");
  const isNote = l => /\]\(https:\/\/anavilhete\.com\/notes\/[^)\/]+\/\)/.test(l) && l.startsWith("- [");
  let at = lines.findIndex(isNote);
  if (at < 0) at = lines.findIndex(l => l.includes("](https://anavilhete.com/notes/)")) + 1;
  const rest = lines.filter(l => !isNote(l));
  const before = lines.slice(0, at).filter(l => !isNote(l)).length;
  rest.splice(before, 0, ...posts.map(p => `- [${p.title.replace(/[[\]]/g, "")}](${SITE}/notes/${p.slug}/): ${p.description.replace(/\s+/g, " ").trim()}`));
  fs.writeFileSync(llFile, rest.join("\n"));
}

// Drafts must never be published.
fs.rmSync(src);
console.log(`notes: ${posts.length} published, ${all.length - posts.length} not published; notes.json removed from the site`);
