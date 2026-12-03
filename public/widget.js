/*
 * (ASCII only on purpose: non-ASCII text is written as \u escapes so it shows correctly
 *  however the file is served.)
 * CuciNow "WhatsApp us" popup for cucinow.co.
 *
 *   <script src="https://hub.cucinow.co/widget.js" defer></script>
 *
 * - Shows a floating WhatsApp button (add data-button="none" to the script tag to hide it).
 * - Any link to wa.me/601112428593 or api.whatsapp.com on the page opens this popup instead,
 *   and so does any element with the attribute data-cucinow-wa, or window.CuciNowWA.open().
 * - The visitor leaves name, WhatsApp number and question; the hub creates the lead and
 *   WhatsApps them from 011-1242 8593. If this script fails to load, the old links still work.
 */
(function () {
  if (window.CuciNowWA) return;
  var script = document.currentScript;
  var HUB = script ? new URL(script.src).origin : "https://hub.cucinow.co";
  var showButton = !script || script.getAttribute("data-button") !== "none";

  var css = "\
:host{all:initial}\
*{box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}\
.fab{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;background:#128C7E;color:#fff;padding:12px 18px;font-size:15px;font-weight:600;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.2)}\
.fab:hover{background:#0f7a6e}\
.fab svg{width:22px;height:22px}\
.backdrop{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.35);display:flex;align-items:flex-end;justify-content:flex-end;padding:16px}\
@media (max-width:480px){.backdrop{align-items:flex-end;justify-content:center;padding:0}}\
.panel{width:100%;max-width:360px;max-height:calc(100vh - 32px);overflow:auto;border-radius:18px;background:#fff;color:#4f200d;box-shadow:0 12px 40px rgba(0,0,0,.25)}\
@media (max-width:480px){.panel{max-width:none;border-radius:18px 18px 0 0}}\
.head{display:flex;align-items:center;gap:10px;background:#075E54;color:#fff;padding:14px 16px;border-radius:18px 18px 0 0}\
.head b{font-size:16px}.head small{display:block;font-size:12px;opacity:.9}\
.x{margin-left:auto;border:0;background:transparent;color:#fff;font-size:22px;line-height:1;cursor:pointer;padding:4px}\
form,.done{padding:16px}\
p.lead{margin:0 0 12px;font-size:14px;color:#7a5443}\
label{display:block;margin:0 0 10px;font-size:13px;font-weight:600}\
input,textarea{display:block;width:100%;margin-top:4px;border:1px solid rgba(79,32,13,.25);border-radius:10px;padding:10px 12px;font-size:15px;color:#4f200d;background:#fff;outline:none}\
input:focus,textarea:focus{border-color:#ff9a00;box-shadow:0 0 0 3px rgba(255,154,0,.25)}\
textarea{min-height:90px;resize:vertical}\
.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}\
.send{width:100%;border:0;border-radius:10px;background:#ff9a00;color:#4f200d;padding:12px;font-size:15px;font-weight:700;cursor:pointer}\
.send:hover{background:#e88b00}.send:disabled{opacity:.6;cursor:default}\
.err{margin:0 0 10px;color:#b91c1c;font-size:13px}\
.note{margin:10px 0 0;font-size:11px;color:#7a5443}\
.done{text-align:center}.done .big{font-size:40px}.done h3{margin:6px 0;font-size:17px}.done p{margin:0 0 14px;font-size:14px;color:#7a5443}";

  var WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z"/></svg>';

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
    fab.setAttribute("aria-label", "WhatsApp CuciNow");
    fab.innerHTML = WA_ICON + "<span>WhatsApp</span>";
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

  function open() {
    if (panelEl) return;
    lastFocus = document.activeElement;
    panelEl = document.createElement("div");
    panelEl.className = "backdrop";
    panelEl.innerHTML =
      '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="cn-title">' +
      '<div class="head">' + WA_ICON.replace("<svg", '<svg width="28" height="28"') +
      '<div><b id="cn-title">WhatsApp CuciNow</b><small>Biasanya membalas dalam beberapa minit \u00b7 Usually replies in minutes</small></div>' +
      '<button class="x" type="button" aria-label="Tutup / Close">\u00d7</button></div>' +
      '<form novalidate>' +
      '<p class="lead">Tinggalkan mesej, kami akan balas terus ke WhatsApp anda.<br>Leave a message and we\'ll reply on your WhatsApp.</p>' +
      '<p class="err" role="alert" hidden></p>' +
      '<label>Nama \u00b7 Name<input name="name" autocomplete="name" maxlength="80" required></label>' +
      '<label>No. WhatsApp \u00b7 WhatsApp number<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" maxlength="30" required></label>' +
      '<label>Mesej \u00b7 Message<textarea name="message" maxlength="1000" placeholder="Cth: Nak sebut harga cuci pejabat 2,000 kaki persegi di Shah Alam" required></textarea></label>' +
      '<div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<button class="send" type="submit">Hantar ke WhatsApp \u00b7 Send</button>' +
      '<p class="note">Dengan menghantar, anda bersetuju CuciNow menghubungi anda melalui WhatsApp.</p>' +
      "</form></div>";
    root.appendChild(panelEl);

    panelEl.addEventListener("click", function (e) { if (e.target === panelEl) close(); });
    panelEl.querySelector(".x").addEventListener("click", close);
    document.addEventListener("keydown", onKey, true);

    var form = panelEl.querySelector("form");
    var err = panelEl.querySelector(".err");
    var btn = panelEl.querySelector(".send");
    form.elements.name.focus();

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
        showErr("Sila isi nama, nombor WhatsApp dan mesej. \u00b7 Please fill in all fields.");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Menghantar\u2026 \u00b7 Sending\u2026";
      err.hidden = true;

      fetch(HUB + "/api/public/whatsapp-enquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, b: b }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.b.message || "Maaf, mesej tidak dapat dihantar. Cuba lagi. \u00b7 Sorry, please try again.");
          var sentNow = res.b.whatsapp === "queued";
          panelEl.querySelector(".panel").innerHTML =
            '<div class="head">' + WA_ICON.replace("<svg", '<svg width="28" height="28"') +
            '<div><b>WhatsApp CuciNow</b></div><button class="x" type="button" aria-label="Tutup / Close">\u00d7</button></div>' +
            '<div class="done"><div class="big">\u2705</div><h3>Terima kasih, ' + esc(data.name) + "!</h3><p>" +
            (sentNow
              ? "Kami telah WhatsApp anda di <b>" + esc(data.phone) + "</b>. Sila semak WhatsApp anda.<br>We've messaged you on WhatsApp."
              : "Pasukan kami akan WhatsApp anda di <b>" + esc(data.phone) + "</b> sebentar lagi.<br>Our team will WhatsApp you shortly.") +
            '</p><button class="send" type="button">Tutup \u00b7 Close</button></div>';
          panelEl.querySelectorAll(".x, .done .send").forEach(function (b) { b.addEventListener("click", close); });
        })
        .catch(function (e2) {
          btn.disabled = false;
          btn.textContent = "Hantar ke WhatsApp \u00b7 Send";
          showErr(e2.message === "Failed to fetch" ? "Tiada sambungan. Cuba lagi. \u00b7 Connection problem, please try again." : e2.message);
        });
    });

    function showErr(m) {
      err.textContent = m;
      err.hidden = false;
    }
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
