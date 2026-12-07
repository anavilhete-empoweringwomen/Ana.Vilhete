/* Article text -> HTML for anavilhete.com notes. Shared by the /admin/ editor preview and the
   deploy build (.github/scripts/build_notes.mjs), so both always agree.

   Writing format (blank line between blocks):
     ## Heading               a section heading        ### Smaller heading
     - item                   a bullet list (one item per line)
     1. item                  a numbered list
     > text                   a pull quote
     ! text                   small print (for example a helpline or disclaimer)
     anything else            a paragraph
   Inside text: **bold**, *italic*, [link text](https://example.com)            */
(function (root) {
  "use strict";
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function attr(s) { return esc(s).replace(/"/g, "&quot;"); }
  function inline(s) {
    var links = [];
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, t, u) {
      links.push({ t: t, u: u });
      return "\u0000" + (links.length - 1) + "\u0000";
    });
    s = esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return s.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      var l = links[+i], ext = /^https?:\/\//i.test(l.u);
      if (!/^(https?:\/\/|mailto:|\/|#)/i.test(l.u)) return inline(l.t);
      return '<a href="' + attr(l.u) + '"' + (ext ? ' rel="noopener"' : "") + ">" + inline(l.t) + "</a>";
    });
  }
  function toHtml(text) {
    var blocks = String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/), out = [];
    blocks.forEach(function (b) {
      var lines = b.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) return;
      var m;
      if (lines.length === 1 && (m = lines[0].match(/^(#{2,3})\s+(.+)$/))) {
        var tag = m[1].length === 2 ? "h2" : "h3";
        out.push("<" + tag + ">" + inline(m[2]) + "</" + tag + ">");
      } else if (lines.every(function (l) { return /^[-*]\s+/.test(l); })) {
        out.push("<ul>\n" + lines.map(function (l) { return "<li>" + inline(l.replace(/^[-*]\s+/, "")) + "</li>"; }).join("\n") + "\n</ul>");
      } else if (lines.every(function (l) { return /^\d+[.)]\s+/.test(l); })) {
        out.push("<ol>\n" + lines.map(function (l) { return "<li>" + inline(l.replace(/^\d+[.)]\s+/, "")) + "</li>"; }).join("\n") + "\n</ol>");
      } else if (lines.every(function (l) { return /^>\s?/.test(l); })) {
        out.push("<blockquote>" + inline(lines.map(function (l) { return l.replace(/^>\s?/, ""); }).join(" ")) + "</blockquote>");
      } else if (lines.every(function (l) { return /^!\s/.test(l); })) {
        out.push('<p class="note">' + inline(lines.map(function (l) { return l.replace(/^!\s+/, ""); }).join(" ")) + "</p>");
      } else {
        out.push("<p>" + inline(lines.join(" ")) + "</p>");
      }
    });
    return out.join("\n\n");
  }
  function slugify(s) {
    return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "");
  }
  function words(text) { return toHtml(text).replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length; }
  var api = { toHtml: toHtml, inline: inline, slugify: slugify, words: words, esc: esc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.notesMd = api;
})(typeof window !== "undefined" ? window : this);
