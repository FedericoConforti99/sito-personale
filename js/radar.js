// Radar Candidature: legge e aggiorna la tabella public.offerte su Supabase (RLS: solo il tuo utente)

const STATI = [
  ["da_valutare", "Da valutare"], ["candidato", "Candidatura inviata"], ["colloquio", "Colloquio"],
  ["offerta", "Offerta ricevuta"], ["scartata", "Scartata"],
];
const GIORNI = 14;
const RAL_MIN = 35000;

const aperte = new Set();
let rows = [], filtro = "da_valutare", paese = "tutti", periodo = "14g", pending = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const asList = (a) => (Array.isArray(a) ? a : []);

// Accetta solo link http/https
function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === "http:" || x.protocol === "https:" ? x.href : ""; }
  catch { return ""; }
}

function pubMs(r) { const t = Date.parse(r.pubblicata_iso || ""); return isNaN(t) ? null : t; }
function isNew(r) { const t = Date.parse(r.trovata || ""); return !isNaN(t) && Date.now() - t < 3 * 864e5; }

// Offerte mostrate: non chiuse, RAL massima >= soglia (se nota), oppure estere senza RAL
function idonea(r) {
  if (r.chiusa === true) return false;
  if (typeof r.ral_max_eur === "number") return r.ral_max_eur >= RAL_MIN;
  return r.paese !== "Italia";
}
function inPeriodo(r) {
  const t = pubMs(r);
  if (periodo === "tutte") return t === null || Date.now() - t <= GIORNI * 864e5;
  if (periodo === "nodata") return t === null;
  return t !== null && Date.now() - t <= GIORNI * 864e5;
}

/* ---------- Render ---------- */

function renderFilters() {
  $("filters").innerHTML = [["tutte", "Tutte"], ...STATI]
    .map(([k, v]) => `<button type="button" data-f="${k}" aria-pressed="${filtro === k}">${v}</button>`).join("");
}
function renderPeriod(list) {
  const n14 = list.filter((r) => { const t = pubMs(r); return t !== null && Date.now() - t <= GIORNI * 864e5; }).length;
  const nnd = list.filter((r) => pubMs(r) === null).length;
  const opts = [["14g", "Ultime 2 settimane", n14], ["nodata", "Data non indicata", nnd], ["tutte", "Tutte le date", n14 + nnd]];
  $("period").innerHTML = opts.map(([k, v, n]) => `<button type="button" data-per="${k}" aria-pressed="${periodo === k}">${v} <span class="n">${n}</span></button>`).join("");
}
function renderCountries(list) {
  const ps = [...new Set(list.map((r) => r.paese).filter(Boolean))].sort();
  $("countries").innerHTML = ps.length > 1
    ? [["tutti", "Tutti i paesi"], ...ps.map((p) => [p, p])]
        .map(([k, v]) => `<button type="button" data-p="${esc(k)}" aria-pressed="${paese === k}">${esc(v)} ${k === "tutti" ? "" : `<span class="n">${list.filter((r) => r.paese === k).length}</span>`}</button>`).join("")
    : "";
}
function renderTally(list) {
  const c = (s) => list.filter((r) => r.stato === s).length;
  $("tally").innerHTML = `<span><b>${list.length}</b> offerte</span>` +
    STATI.filter(([k]) => c(k)).map(([k, v]) => `<span><b>${c(k)}</b> ${v.toLowerCase()}</span>`).join("");
}

function card(r) {
  const url = safeUrl(r.url);
  const ral = r.ral ? `<span class="ral">${esc(r.ral)}</span>` : `<span class="na">non indicata</span>`;
  const list = (t, a) => { a = asList(a); return a.length ? `<div><h3>${t}</h3><ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""; };
  const conf = pending === r.id
    ? `<div class="confirm">Hai inviato la candidatura?
        <button type="button" data-yes="${esc(r.id)}">Sì, segna come inviata</button>
        <button type="button" data-no="${esc(r.id)}">Non ancora</button></div>` : "";
  const visto = r.visto
    ? `<dt>Visto</dt><dd class="${r.visto.startsWith("Sponsor offerto") ? "ok" : "ko"}">${esc(r.visto)}</dd>` : "";
  const t = pubMs(r);
  const pub = t !== null
    ? `${esc(r.pubblicata || r.pubblicata_iso)} <span class="age">(${Math.max(0, Math.round((Date.now() - t) / 864e5))} gg fa)</span>`
    : `<span class="na">non indicata</span>`;
  const fit = ["alta", "media", "bassa"].includes(r.fit) ? r.fit : "";

  const eta = t !== null ? `${Math.max(0, Math.round((Date.now() - t) / 864e5))} gg fa` : "";
  const riassunto = [esc(r.sede), r.ral ? `<span class="ral">${esc(r.ral)}</span>` : "", eta].filter(Boolean).join(" · ");
  const open = aperte.has(r.id);

  return `<article class="card ${r.stato === "scartata" ? "dim" : ""} ${open ? "open" : ""}">
    <button type="button" class="toggle" data-toggle="${esc(r.id)}" aria-expanded="${open}">
      <span class="top">
        <span style="min-width:0">
          <span class="role">${esc(r.ruolo)}</span>
          <span class="company">${esc(r.azienda)}${isNew(r) ? `<span class="pill-new">Nuova</span>` : ""}</span>
          ${riassunto ? `<span class="summary">${riassunto}</span>` : ""}
        </span>
        <span class="fit ${fit}"><strong>${esc(r.punteggio)}</strong><small>${esc(r.fit)}</small></span>
      </span>
      <span class="more">${open ? "Mostra meno" : "Mostra dettagli"}<span class="chev" aria-hidden="true"></span></span>
    </button>
    ${open ? `<div class="details">
    <dl>
      <dt>Sede</dt><dd>${esc(r.sede)}</dd>
      <dt>Contratto</dt><dd>${esc(r.contratto)}</dd>
      <dt>RAL</dt><dd>${ral}</dd>
      ${visto}
      <dt>Pubblicata</dt><dd>${pub}</dd>
      <dt>Fonte</dt><dd>${esc(r.fonte)}</dd>
    </dl>
    <div class="lists">${list("Punti a favore", r.pro)}${list("Da considerare", r.gap)}</div>
    ${r.nota ? `<p class="note">${esc(r.nota)}</p>` : ""}
    </div>` : ""}
    <div class="actions">
      ${url ? `<a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-apply="${esc(r.id)}">Candidati</a>
      <a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vedi annuncio ↗</a>` : ""}

      <label class="btn ghost sel"><span>${esc(STATI.find(([k]) => k === r.stato)?.[1] || r.stato)}</span>
        <select data-stato="${esc(r.id)}" aria-label="Stato candidatura">
          ${STATI.map(([k, v]) => `<option value="${k}" ${k === r.stato ? "selected" : ""}>${v}</option>`).join("")}
        </select></label>
      ${conf}
    </div>
  </article>`;
}

function render() {
  const idonee = rows.filter(idonea);
  renderFilters(); renderCountries(idonee); renderPeriod(idonee); renderTally(idonee);

  const nascoste = rows.length - idonee.length;
  $("nascoste").textContent = nascoste
    ? `${nascoste} offerte non mostrate: RAL sotto i 35.000 €, offerte italiane senza RAL oppure annunci che non accettano più candidature.` : "";

  const grid = $("grid");
  const vis = idonee.filter((r) => (filtro === "tutte" || r.stato === filtro) && (paese === "tutti" || r.paese === paese) && inPeriodo(r));
  if (!idonee.length) { grid.innerHTML = `<div class="empty">Nessuna offerta ancora.</div>`; return; }
  if (!vis.length) { grid.innerHTML = `<div class="empty">Nessuna offerta con questi filtri. ${periodo === "14g" ? "Prova «Data non indicata» o «Tutte le date»." : ""}</div>`; return; }
  grid.innerHTML = vis.map(card).join("");
}

/* ---------- Dati ---------- */

async function carica() {
  $("load-error").textContent = "";
  const { data, error } = await db.from("offerte").select("*")
    .order("punteggio", { ascending: false, nullsFirst: false })
    .order("pubblicata_iso", { ascending: false, nullsFirst: false });
  if (error) { $("load-error").textContent = "Errore nel caricamento: " + error.message; $("grid").innerHTML = ""; return; }
  rows = data;
  render();
}

async function setStato(id, stato) {
  const r = rows.find((x) => x.id === id);
  if (!r || r.stato === stato) return;
  const { error } = await db.from("offerte").update({ stato }).eq("id", id);
  if (error) { $("load-error").textContent = "Non sono riuscito a salvare lo stato: " + error.message; render(); return; }
  r.stato = stato;
  render();
}

/* ---------- Eventi ---------- */

document.addEventListener("click", (e) => {
  const tg = e.target.closest("[data-toggle]");
  if (tg) { const id = rows.find((x) => String(x.id) === tg.dataset.toggle)?.id; if (id !== undefined) { aperte.has(id) ? aperte.delete(id) : aperte.add(id); render(); } return; }
  const f = e.target.closest("[data-f]"); if (f) { filtro = f.dataset.f; render(); return; }
  const p = e.target.closest("[data-p]"); if (p) { paese = p.dataset.p; render(); return; }
  const per = e.target.closest("[data-per]"); if (per) { periodo = per.dataset.per; render(); return; }
  const a = e.target.closest("[data-apply]"); if (a) { pending = a.dataset.apply; setTimeout(render, 50); return; }
  const y = e.target.closest("[data-yes]"); if (y) { pending = null; setStato(y.dataset.yes, "candidato"); return; }
  const n = e.target.closest("[data-no]"); if (n) { pending = null; render(); }
});
document.addEventListener("change", (e) => {
  const s = e.target.closest("[data-stato]"); if (s) setStato(s.dataset.stato, s.value);
});

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;
  $("logout").addEventListener("click", logout);
  document.body.style.visibility = "visible";
  renderFilters();
  await carica();
})();
