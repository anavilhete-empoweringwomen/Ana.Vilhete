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
    keywords: p.keywords || [], faq: (p.faq || []).filter(f => (f.q || "").trim() && (f.a || "").trim()) });
}
// Newest first; posts with the same date keep their order in notes.json.
posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

function page(p) {
  const url = `${SITE}/notes/${p.slug}/`;
  const modified = p.updated && /^\d{4}-\d{2}-\d{2}$/.test(p.updated) ? p.updated : p.date;
  const art = { "@type": "BlogPosting", "@id": url + "#post", headline: p.title, description: p.description,
    url, mainEntityOfPage: url, datePublished: p.date, dateModified: modified,
    inLanguage: "en-GB", image: SITE + p.image, keywords: p.keywords,
    author: { "@id": `${SITE}/#ana`, "@type": "Person", name: "Ana Vilhete", url: SITE + "/" },
    publisher: { "@id": `${SITE}/#ana` }, isPartOf: { "@id": `${SITE}/notes/#blog` } };
  const crumbs = { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
    { "@type": "ListItem", position: 2, name: "Notes", item: SITE + "/notes/" },
    { "@type": "ListItem", position: 3, name: p.short, item: url }] };
  const graph = [art];
  if (p.faq.length) graph.push({ "@type": "FAQPage", mainEntity: p.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
  graph.push(crumbs);
  const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 1).replace(/</g, "\\u003c");
  const faqHtml = p.faq.map(f => `<details><summary>${e(f.q)}</summary><p>${e(f.a)}</p></details>`).join("\n");
  const others = posts.filter(o => o !== p).map(o => `<li><h3><a href="/notes/${o.slug}/">${e(o.title)}</a></h3></li>`).join("\n");
  const faqSection = p.faq.length ? `
      <section aria-label="Quick answers" style="padding:40px 0 0;border:0">
        <span class="label">Quick answers</span>
        ${faqHtml}
      </section>` : "";
  const more = others ? `
    <section aria-labelledby="more">
      <span class="label">More notes</span>
      <h2 id="more">Keep reading</h2>
      <ul class="cards">${others}</ul>
    </section>` : "";
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="base-uri 'self'; object-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e((p.seo_title || "").trim() || p.title + " | Ana Vilhete")}</title>
<meta name="description" content="${e((p.seo_description || "").trim() || p.description)}">
<meta name="author" content="Ana Vilhete">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:title" content="${e(p.title)}">
<meta property="og:description" content="${e(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${p.image}">
<meta property="article:author" content="${SITE}/">
<meta property="article:published_time" content="${p.date}">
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
    <nav aria-label="Main"><a href="/about/">About</a> &nbsp; <a href="/notes/">Notes</a> &nbsp; <a href="/press/">Press</a> &nbsp; <a href="/speaking/">Speaking</a> &nbsp; <a href="/#contact">Contact</a></nav>
  </header>
  <nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/notes/">Notes</a> / ${e(p.short)}</nav>
  <main id="main">
    <article class="post">
      <h1 style="font-size:clamp(36px,5.6vw,64px)">${e(p.title)}</h1>
      <p class="meta">By <a href="/about/" rel="author">Ana Vilhete</a> · <time datetime="${p.date}">${longDate(p.date)}</time></p>
${md.toHtml(p.body)}${faqSection}
      <p style="margin-top:36px" class="note">Ana Vilhete is a solicitor, the founder and CEO of Alium Consultancy and co-founder of Themis Crown Advocates. <a href="/about/">More about Ana</a> · <a href="mailto:enquiries@anavilhete.com">Speaking and press enquiries</a></p>
    </article>${more}
  </main>
  <footer>
    <p><a href="https://www.linkedin.com/in/ana-vilhete-emba-us-uk-921748103/" rel="me noopener">LinkedIn</a><a href="https://www.instagram.com/anavilhete/" rel="me noopener">Instagram</a><a href="https://x.com/AnaVilhete" rel="me noopener">X</a></p>
    <p>© ${new Date().getFullYear()} Ana Vilhete. All rights reserved. · <a href="#" data-cookie-settings>Cookie settings</a> · <a href="/privacy/">Privacy</a></p>
  </footer>
</div>
</body>
</html>
`;
}

function index() {
  const items = posts.map(p => `<li><span class="label">${e(p.short)}</span><h3><a href="/notes/${p.slug}/">${e(p.title)}</a></h3><p>${e(p.description)}</p></li>`).join("\n");
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "Blog", "@id": `${SITE}/notes/#blog`,
    url: `${SITE}/notes/`, name: "Notes by Ana Vilhete", author: { "@id": `${SITE}/#ana` }, inLanguage: "en-GB",
    blogPost: posts.map(p => ({ "@type": "BlogPosting", headline: p.title, url: `${SITE}/notes/${p.slug}/`, datePublished: p.date })) }, null, 1).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="base-uri 'self'; object-src 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Notes by Ana Vilhete: Law, Recruitment and Leadership</title>
<meta name="description" content="Straight answers from Ana Vilhete, solicitor and founder of Alium Consultancy, on AI at work, hiring diverse talent and building a business.">
<link rel="canonical" href="${SITE}/notes/">
<meta property="og:title" content="Notes by Ana Vilhete">
<meta property="og:url" content="${SITE}/notes/">
<meta property="og:image" content="${SITE}/images/lean.webp">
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
    <nav aria-label="Main"><a href="/about/">About</a> &nbsp; <a href="/press/">Press</a> &nbsp; <a href="/speaking/">Speaking</a> &nbsp; <a href="/#contact">Contact</a></nav>
  </header>
  <nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> / Notes</nav>
  <main id="main">
    <h1>Notes</h1>
    <p class="lede">Straight answers to the questions I get asked most: about law, recruitment, building a business, and looking after yourself while you do it.</p>
    <section><ul class="cards">${items}</ul></section>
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
  const entries = posts.map(p => `\n  <url>\n    <loc>${SITE}/notes/${p.slug}/</loc>\n    <lastmod>${p.updated || p.date}</lastmod>\n  </url>`).join("");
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
  rest.splice(before, 0, ...posts.map(p => `- [${p.title.replace(/[[\]]/g, "")}](${SITE}/notes/${p.slug}/)`));
  fs.writeFileSync(llFile, rest.join("\n"));
}

// Drafts must never be published.
fs.rmSync(src);
console.log(`notes: ${posts.length} published, ${all.length - posts.length} not published; notes.json removed from the site`);
