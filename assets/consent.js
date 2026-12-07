/* Cookie consent + Google Tag Manager for anavilhete.com
   - Google Consent Mode defaults to "denied" for everything.
   - Tag Manager (GTM-5RCF5HP7) is NOT loaded until the visitor clicks Accept, so no analytics
     cookies are set without opt-in (UK GDPR / PECR).
   - The choice is remembered in this browser for 6 months; "Cookie settings" links reopen the banner.
   - Not run in the /admin/ editor preview, and never in the prerender build (no scripts run there). */
(function () {
  "use strict";
  var GTM_ID = "GTM-5RCF5HP7";
  var KEY = "av-consent";
  var MAX_AGE = 182 * 24 * 60 * 60 * 1000; // about 6 months

  if (/[?&]preview=(frame|draft)/.test(location.search)) return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag("consent", "default", {
    ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    analytics_storage: "denied", functionality_storage: "denied", personalization_storage: "denied",
    security_storage: "granted"
  });

  function readChoice() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || "null");
      if (o && (o.v === "granted" || o.v === "denied") && Date.now() - o.t < MAX_AGE) return o.v;
    } catch (e) {}
    return null;
  }
  function saveChoice(v) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }

  var gtmLoaded = false;
  function loadGtm() {
    if (gtmLoaded) return;
    gtmLoaded = true;
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_ID;
    document.head.appendChild(s);
  }
  function grant() {
    gtag("consent", "update", { analytics_storage: "granted" });
    loadGtm();
  }
  function deny() {
    gtag("consent", "update", { analytics_storage: "denied" });
    // Remove Google Analytics cookies set before the visitor changed their mind.
    var host = location.hostname, parts = host.split("."), domains = ["", host, "." + host];
    if (parts.length > 2) domains.push("." + parts.slice(-2).join("."));
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (/^(_ga|_gid|_gat)/.test(name)) domains.forEach(function (d) {
        document.cookie = name + "=; Max-Age=0; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  var CSS =
    ".avc{position:fixed;left:16px;right:16px;bottom:16px;z-index:94;max-width:560px;margin:0 auto;" +
    "background:#ECE8E2;color:#1C1815;border:1px solid rgba(28,24,21,.22);box-shadow:0 12px 32px -12px rgba(28,24,21,.35);" +
    "padding:18px 20px;font:15px/1.5 'Hanken Grotesk','Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased}" +
    ".avc[hidden]{display:none}" +
    ".avc h2{font:500 12px/1 'DM Mono',ui-monospace,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:#9A1C51;margin:0 0 10px}" +
    ".avc p{margin:0 0 14px;max-width:none}.avc a{color:#9A1C51}" +
    ".avc .avc-row{display:flex;gap:10px;flex-wrap:wrap}" +
    ".avc button{flex:1 1 140px;min-height:44px;padding:10px 18px;border:1px solid #1C1815;border-radius:999px;cursor:pointer;" +
    "font:600 14px/1 'Hanken Grotesk','Helvetica Neue',Arial,sans-serif;background:transparent;color:#1C1815}" +
    ".avc button.avc-yes{background:#1C1815;color:#ECE8E2}" +
    ".avc button:focus-visible{outline:2px solid #9A1C51;outline-offset:2px}";

  var banner = null;
  function build() {
    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    banner = document.createElement("div");
    banner.className = "avc";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Cookie choices");
    banner.hidden = true;
    banner.innerHTML =
      "<h2>Cookies</h2>" +
      "<p>May we use Google Analytics cookies to see how people find and use this site? " +
      "Nothing is set unless you accept, and you can change your mind any time with “Cookie settings” at the bottom of the page. <a href=\"/privacy/\">Privacy notice</a></p>" +
      "<div class=\"avc-row\"><button type=\"button\" class=\"avc-no\">Reject</button>" +
      "<button type=\"button\" class=\"avc-yes\">Accept</button></div>";
    banner.querySelector(".avc-yes").addEventListener("click", function () { saveChoice("granted"); grant(); hide(); });
    banner.querySelector(".avc-no").addEventListener("click", function () { saveChoice("denied"); deny(); hide(); });
    document.body.appendChild(banner);
  }
  function show() { if (!banner) build(); banner.hidden = false; }
  function hide() { if (banner) banner.hidden = true; }

  window.avConsent = { open: show };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-cookie-settings]");
    if (a) { e.preventDefault(); show(); }
  });

  var choice = readChoice();
  if (choice === "granted") grant();
  function start() { if (!choice) show(); }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
