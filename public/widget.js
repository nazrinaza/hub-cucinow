/*
 * (ASCII only on purpose: non-ASCII text is written as \u escapes so it shows correctly
 *  however the file is served. Edit freely, then keep it ASCII.)
 * CuciNow "WhatsApp us" popup for cucinow.co. Styled with cucinow.co's own tokens
 * (Aptos/Inter, brand yellow #f5b800, ink #25282d, green #1d6b52, paper #fffdf8).
 *
 *   <script src="https://hub.cucinow.co/widget.js" defer></script>
 *
 * - Shows a floating WhatsApp button (add data-button="none" to the script tag to hide it).
 * - Any link to wa.me / api.whatsapp.com on the page opens this popup instead,
 *   and so does any element with the attribute data-cucinow-wa, or window.CuciNowWA.open().
 * - The visitor leaves name, WhatsApp number and message; the hub creates the lead and
 *   WhatsApps them from 011-1242 8593. If this script fails to load, the old links still work.
 */
(function () {
  if (window.CuciNowWA) return;
  var script = document.currentScript;
  var HUB = script ? new URL(script.src).origin : "https://hub.cucinow.co";
  var showButton = !script || script.getAttribute("data-button") !== "none";

  // Same values as cucinow.co's :root.
  var css = "\
:host{all:initial;--brand:#f5b800;--brand-bright:#ffc400;--ink:#25282d;--ink-soft:#4c5159;--paper:#fffdf8;--line:#dedbd2;--muted:#747a82;--green:#1d6b52;--field:#f8f6ef;--field-line:#d8d3c7}\
*{box-sizing:border-box;font-family:'Aptos','Inter','Segoe UI',ui-sans-serif,system-ui,sans-serif}\
.fab{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;background:var(--green);color:#fff;padding:13px 20px;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 20px 60px #1c1e2233,0 4px 12px #1c1e2226;transition:transform .2s,background .2s}\
.fab:hover{background:#185a45;transform:translateY(-2px)}\
.fab svg{width:22px;height:22px}\
.backdrop{position:fixed;inset:0;z-index:2147483001;background:#25282d59;display:flex;align-items:flex-end;justify-content:flex-end;padding:16px}\
@media (max-width:480px){.backdrop{justify-content:center;padding:0}}\
.panel{width:100%;max-width:370px;max-height:calc(100vh - 32px);overflow:auto;border:1px solid var(--line);border-radius:22px;background:var(--paper);color:var(--ink);box-shadow:0 20px 60px #1c1e2240}\
@media (max-width:480px){.panel{max-width:none;border-radius:22px 22px 0 0}}\
.head{display:flex;align-items:center;gap:10px;background:var(--green);color:#fff;padding:16px 18px;border-radius:21px 21px 0 0}\
.head b{font-size:16px;font-weight:800}.head small{display:block;font-size:12px;opacity:.85;margin-top:2px}\
.x{margin-left:auto;border:0;background:transparent;color:#fff;font-size:24px;line-height:1;cursor:pointer;padding:4px;border-radius:8px}\
.x:hover{background:#ffffff26}\
form,.done{padding:18px}\
p.lead{margin:0 0 14px;font-size:14px;line-height:1.45;color:var(--ink-soft)}\
label{display:grid;gap:6px;margin:0 0 12px;font-size:11px;font-weight:800;letter-spacing:.02em;color:var(--ink-soft);text-transform:uppercase}\
input,textarea{display:block;width:100%;border:1px solid var(--field-line);border-radius:9px;padding:11px 12px;font-size:15px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--ink);background:var(--field);outline:none}\
input::placeholder,textarea::placeholder{color:#a3a7ad}\
input:focus,textarea:focus{border-color:var(--brand);box-shadow:0 0 0 3px #f5b80033}\
textarea{min-height:96px;resize:vertical}\
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}\
.send{display:flex;width:100%;min-height:52px;align-items:center;justify-content:center;border:1px solid var(--brand);border-radius:14px;background:var(--brand);color:var(--ink);padding:12px 24px;font-size:15px;font-weight:800;cursor:pointer;transition:all .2s}\
.send:hover{background:var(--brand-bright);border-color:var(--brand-bright)}.send:disabled{opacity:.6;cursor:default}\
.err{margin:0 0 12px;padding:10px 12px;border-radius:9px;background:#fce8e6;color:#8a271f;font-size:13px}\
.note{margin:12px 0 0;font-size:11px;line-height:1.4;color:var(--muted)}\
.done{text-align:center}.done .big{font-size:40px}.done h3{margin:6px 0 8px;font-size:18px;font-weight:800}.done p{margin:0 0 16px;font-size:14px;line-height:1.45;color:var(--ink-soft)}";

  var WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z"/></svg>';
  var HEAD_ICON = WA_ICON.replace("<svg", '<svg width="28" height="28"');
  var SEND_LABEL = "Send to WhatsApp";

  var host = document.createElement("div");
  host.setAttribute("data-cucinow-widget", "");
  var root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<style>" + css + "</style>";
  var lastFocus = null;
  var panelEl = null;

  if (showButton) {
    var fab = document.createElement("button");
    fab.className = "fab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Chat with CuciNow on WhatsApp");
    fab.innerHTML = WA_ICON + "<span>WhatsApp us</span>";
    fab.addEventListener("click", function () { open(); });
    root.appendChild(fab);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function close() {
    if (!panelEl) return;
    panelEl.remove();
    panelEl = null;
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  function head(title, subtitle) {
    return '<div class="head">' + HEAD_ICON +
      '<div><b id="cn-title">' + title + "</b>" + (subtitle ? "<small>" + subtitle + "</small>" : "") + "</div>" +
      '<button class="x" type="button" aria-label="Close">\u00d7</button></div>';
  }

  function open() {
    if (panelEl) return;
    lastFocus = document.activeElement;
    panelEl = document.createElement("div");
    panelEl.className = "backdrop";
    panelEl.innerHTML =
      '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="cn-title">' +
      head("WhatsApp CuciNow", "We usually reply within minutes") +
      "<form novalidate>" +
      '<p class="lead">Leave us a message and we\'ll reply straight to your WhatsApp.</p>' +
      '<p class="err" role="alert" hidden></p>' +
      '<label>Name<input name="name" autocomplete="name" maxlength="80" placeholder="Your name" required></label>' +
      '<label>WhatsApp number<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" maxlength="30" required></label>' +
      '<label>Message<textarea name="message" maxlength="1000" placeholder="e.g. Quote for cleaning a 2,000 sq ft office in Shah Alam" required></textarea></label>' +
      '<div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<button class="send" type="submit">' + SEND_LABEL + "</button>" +
      '<p class="note">By sending, you agree that CuciNow may contact you on WhatsApp.</p>' +
      "</form></div>";
    root.appendChild(panelEl);

    panelEl.addEventListener("click", function (e) { if (e.target === panelEl) close(); });
    panelEl.querySelector(".x").addEventListener("click", close);
    document.addEventListener("keydown", onKey, true);

    var form = panelEl.querySelector("form");
    var err = panelEl.querySelector(".err");
    var btn = panelEl.querySelector(".send");
    form.elements.name.focus();

    function showErr(m) {
      err.textContent = m;
      err.hidden = false;
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = {
        name: form.elements.name.value.trim(),
        phone: form.elements.phone.value.trim(),
        message: form.elements.message.value.trim(),
        website: form.elements.website.value,
        page: location.pathname,
      };
      if (!data.name || !data.phone || !data.message) {
        showErr("Please fill in your name, WhatsApp number and message.");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Sending\u2026";
      err.hidden = true;

      fetch(HUB + "/api/public/whatsapp-enquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, b: b }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.b.message || "Sorry, your message couldn't be sent. Please try again.");
          var sentNow = res.b.whatsapp === "queued";
          panelEl.querySelector(".panel").innerHTML =
            head("WhatsApp CuciNow") +
            '<div class="done"><div class="big">\u2705</div><h3>Thank you, ' + esc(data.name) + "!</h3><p>" +
            (sentNow
              ? "We've sent a WhatsApp message to <b>" + esc(data.phone) + "</b>. Please check your WhatsApp."
              : "Our team will WhatsApp you at <b>" + esc(data.phone) + "</b> shortly.") +
            '</p><button class="send" type="button">Close</button></div>';
          panelEl.querySelectorAll(".x, .done .send").forEach(function (b) { b.addEventListener("click", close); });
        })
        .catch(function (e2) {
          btn.disabled = false;
          btn.textContent = SEND_LABEL;
          showErr(e2.message === "Failed to fetch" ? "Connection problem. Please try again." : e2.message);
        });
    });
  }

  // Existing WhatsApp links and [data-cucinow-wa] elements open the popup instead.
  document.addEventListener(
    "click",
    function (e) {
      var el = e.target && e.target.closest ? e.target.closest("a[href], [data-cucinow-wa]") : null;
      if (!el) return;
      var href = el.getAttribute("href") || "";
      if (el.hasAttribute("data-cucinow-wa") || /^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(href)) {
        e.preventDefault();
        open();
      }
    },
    true,
  );

  function mount() { document.body.appendChild(host); }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);

  window.CuciNowWA = { open: open, close: close };
})();
