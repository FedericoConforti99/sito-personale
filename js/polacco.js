// Polacco: flashcard con ripetizione dilazionata + 3 giochi.
// Dati in public.polacco_parole e public.polacco_regole (RLS: solo il tuo utente).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const errore = (msg) => { $("load-error").textContent = msg || ""; };
const mescola = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pesca = (a, n) => mescola(a).slice(0, n);

let parole = [];
let regole = {};          // chiave -> regola
let regoleLista = [];

// ---------- Date (giorno locale) ----------
const oggi = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const traGiorni = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

// ---------- Pronuncia (sintesi vocale del browser) ----------
let vocePl = null;
function trovaVoce() {
  if (!("speechSynthesis" in window)) return;
  vocePl = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith("pl")) || null;
}
if ("speechSynthesis" in window) { trovaVoce(); speechSynthesis.onvoiceschanged = trovaVoce; }
function pronuncia(testo) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(testo);
  u.lang = "pl-PL";
  if (vocePl) u.voice = vocePl;
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
const bottoneAscolta = (pl) => ("speechSynthesis" in window)
  ? `<button type="button" class="pl-ascolta" data-parla="${esc(pl)}" aria-label="Ascolta ${esc(pl)}">🔊</button>` : "";
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-parla]");
  if (b) { e.stopPropagation(); pronuncia(b.dataset.parla); }
});

const regolaTesto = (p) => (p.regola && regole[p.regola]) ? regole[p.regola].titolo : "";

// ---------- Menu e sezioni (polacco.html#flashcard, #coppie, ...) ----------
const SEZIONI = { flashcard: "Flashcard", coppie: "Coppie", gemelli: "Gemelli", desinenze: "Desinenze", parole: "Tutte le parole" };
function apriSezione() {
  const sez = location.hash.slice(1);
  const valida = sez in SEZIONI;
  $("menu").hidden = valida;
  document.querySelectorAll(".pl-sez").forEach((s) => { s.hidden = s.id !== "sez-" + sez; });
  $("titolo").textContent = valida ? SEZIONI[sez] : "Polacco";
  $("sottotitolo").hidden = valida;
  $("indietro").textContent = valida ? "← Polacco" : "← Lingue";
  $("indietro").href = valida ? "polacco.html" : "lingue.html";
  document.title = valida ? SEZIONI[sez] + " · Polacco" : "Polacco";
  if (sez === "parole") renderElenco();
  if (sez === "flashcard") renderFlash();
  if (!valida) renderBadge();
  window.scrollTo(0, 0);
}
let dalMenu = false;   // true se la sezione è stata aperta dal menu di questa pagina
window.addEventListener("hashchange", (e) => {
  dalMenu = !new URL(e.oldURL).hash;
  apriSezione();
});
// "← Polacco" torna al menu: con history.back() se ci si arriva dal menu, così il tasto indietro resta coerente
$("indietro").addEventListener("click", (e) => {
  if (!location.hash) return;
  e.preventDefault();
  if (dalMenu) history.back();
  else { history.replaceState(null, "", location.pathname); apriSezione(); }
});
function renderBadge() {
  if (!parole.length) return;
  const n = mazzo.length;
  $("menu-badge").textContent = n ? n : "✓";
  $("menu-badge").title = n ? `${n} carte da studiare oggi` : "Ripasso di oggi fatto";
}

// =====================================================================
// 1. FLASHCARD (Leitner: livello 0..5)
// =====================================================================
const INTERVALLI = [0, 1, 3, 7, 14, 30];   // giorni per livello raggiunto
const NUOVE_AL_GIORNO = 10;
let mazzo = [];
let girata = false;

function nuoveStudiateOggi() {
  return parole.filter((p) => p.introdotta === oggi()).length;
}

function preparaMazzo() {
  const g = oggi();
  const scadute = parole.filter((p) => p.prossima && p.prossima <= g);
  const quanteNuove = Math.max(0, NUOVE_AL_GIORNO - nuoveStudiateOggi());
  const nuove = parole.filter((p) => !p.prossima).sort((a, b) => a.ordine - b.ordine).slice(0, quanteNuove);
  // Mescola le nuove con le scadute, così le regole si alternano
  mazzo = mescola(scadute).concat(mescola(nuove));
  girata = false;
}

function renderStats() {
  const g = oggi();
  const scadute = parole.filter((p) => p.prossima && p.prossima <= g).length;
  const mai = parole.filter((p) => !p.prossima).length;
  const imparate = parole.filter((p) => p.livello >= 3).length;
  $("stats").innerHTML = `<span><strong>${scadute}</strong> da ripassare</span><span><strong>${mai}</strong> mai viste</span><span><strong>${imparate}</strong>/${parole.length} imparate</span>`;
}

function renderFlash() {
  renderStats();
  const box = $("flash");
  if (!mazzo.length) {
    const mai = parole.filter((p) => !p.prossima).length;
    box.innerHTML = `<div class="pl-fine">
      <p class="pl-grande">Fatto per oggi 🎉</p>
      <p class="muted">Torna domani per il prossimo ripasso.${mai ? ` Ti restano ${mai} parole nuove.` : ""}</p>
      ${mai ? `<button type="button" class="ghost sm" id="altre-nuove">Studia altre 10 parole nuove</button>` : ""}
      <p class="muted">Intanto puoi allenarti con i giochi qui sopra.</p></div>`;
    return;
  }
  const p = mazzo[0];
  const nuova = !p.prossima;
  box.innerHTML = `
    <div class="pl-card-testa"><span class="pl-badge">${nuova ? "Nuova" : "Ripasso"}</span><span class="muted">${mazzo.length} nel mazzo</span></div>
    <p class="pl-parola">${esc(p.pl)} ${bottoneAscolta(p.pl)}</p>
    ${girata ? `
      <p class="pl-traduzione">${esc(p.it)}</p>
      ${regolaTesto(p) ? `<p class="pl-regola-tag">${esc(regolaTesto(p))}</p>` : ""}
      ${p.nota ? `<p class="muted pl-nota">${esc(p.nota)}</p>` : ""}
      <div class="pl-risposte">
        <button type="button" class="ghost" id="no">Non la sapevo</button>
        <button type="button" id="si">La sapevo</button>
      </div>`
    : `<p class="muted">Pensa alla parola italiana gemella, poi girala.</p>
       <button type="button" id="gira">Gira la carta</button>`}`;
}

async function rispondi(sapevo) {
  const p = mazzo.shift();
  const prima = { livello: p.livello, prossima: p.prossima, giuste: p.giuste, sbagliate: p.sbagliate, studiata_il: p.studiata_il, introdotta: p.introdotta };
  if (!p.prossima && !p.introdotta) p.introdotta = oggi();
  if (sapevo) {
    p.livello = Math.min(p.livello + 1, 5);
    p.prossima = traGiorni(INTERVALLI[p.livello]);
    p.giuste++;
  } else {
    p.livello = 0;
    p.prossima = oggi();
    p.sbagliate++;
    mazzo.push(p);                          // la rivedi in questa sessione
  }
  p.studiata_il = new Date().toISOString();
  girata = false;
  renderFlash();
  const { error } = await db.from("polacco_parole")
    .update({ livello: p.livello, prossima: p.prossima, giuste: p.giuste, sbagliate: p.sbagliate, studiata_il: p.studiata_il, introdotta: p.introdotta })
    .eq("id", p.id);
  if (error) { Object.assign(p, prima); errore("Non sono riuscito a salvare il progresso: " + error.message); }
  else errore();
}

$("flash").addEventListener("click", (e) => {
  if (e.target.id === "gira") { girata = true; renderFlash(); if (mazzo[0]) pronuncia(mazzo[0].pl); }
  else if (e.target.id === "si") rispondi(true);
  else if (e.target.id === "no") rispondi(false);
  else if (e.target.id === "altre-nuove") {
    mazzo = mescola(parole.filter((p) => !p.prossima).sort((a, b) => a.ordine - b.ordine).slice(0, NUOVE_AL_GIORNO));
    renderFlash();
  }
});

// =====================================================================
// 2. GIOCO COPPIE (memoria): abbina polacco e italiano
// =====================================================================
let coppie = [];
let selPl = null;
let erroriCoppie = 0;

function nuoveCoppie() {
  // Preferisci le parole già viste nelle flashcard, poi completa con le altre
  const viste = parole.filter((p) => p.prossima);
  const base = viste.length >= 6 ? viste : parole;
  coppie = pesca(base, 6);
  selPl = null;
  erroriCoppie = 0;
  const sx = mescola(coppie), dx = mescola(coppie);
  $("coppie").innerHTML = `
    <div class="pl-col">${sx.map((p) => `<button type="button" class="pl-tessera" data-lato="pl" data-id="${p.id}">${esc(p.pl)}</button>`).join("")}</div>
    <div class="pl-col">${dx.map((p) => `<button type="button" class="pl-tessera" data-lato="it" data-id="${p.id}">${esc(p.it)}</button>`).join("")}</div>`;
  $("coppie-esito").textContent = "";
}

$("coppie").addEventListener("click", (e) => {
  const b = e.target.closest(".pl-tessera");
  if (!b || b.disabled) return;
  if (b.dataset.lato === "pl") {
    document.querySelectorAll('.pl-tessera[data-lato="pl"]').forEach((x) => x.classList.remove("sel"));
    b.classList.add("sel");
    selPl = b;
    pronuncia(b.textContent);
    return;
  }
  if (!selPl) { $("coppie-esito").textContent = "Prima tocca una parola polacca a sinistra."; return; }
  if (b.dataset.id === selPl.dataset.id) {
    [b, selPl].forEach((x) => { x.classList.remove("sel"); x.classList.add("ok"); x.disabled = true; });
    selPl = null;
    const rimaste = document.querySelectorAll('.pl-tessera[data-lato="pl"]:not(:disabled)').length;
    $("coppie-esito").textContent = rimaste ? "" : (erroriCoppie ? `Finito con ${erroriCoppie} ${erroriCoppie === 1 ? "errore" : "errori"}.` : "Perfetto, nessun errore! 🎉");
  } else {
    erroriCoppie++;
    b.classList.add("no");
    setTimeout(() => b.classList.remove("no"), 500);
  }
});
$("coppie-nuova").addEventListener("click", nuoveCoppie);

// =====================================================================
// Motore quiz a 10 domande (usato da Gemelli e Desinenze)
// =====================================================================
function quiz(contenitore, creaDomande) {
  let domande = [], i = 0, punti = 0, risposto = false;
  const avvia = () => { domande = creaDomande(); i = 0; punti = 0; mostra(); };
  function mostra() {
    risposto = false;
    if (i >= domande.length) {
      contenitore.innerHTML = `<div class="pl-fine"><p class="pl-grande">${punti}/${domande.length}</p>
        <p class="muted">${punti === domande.length ? "Perfetto! 🎉" : punti >= 7 ? "Ottimo lavoro." : "Riprova, migliora ogni volta."}</p>
        <button type="button" class="primary-sm" data-azione="ricomincia">Gioca ancora</button></div>`;
      return;
    }
    const d = domande[i];
    contenitore.innerHTML = `
      <div class="pl-card-testa"><span class="muted">Domanda ${i + 1} di ${domande.length}</span><span class="muted">Punti: ${punti}</span></div>
      <p class="muted pl-consegna">${d.consegna}</p>
      <p class="pl-parola">${d.domanda}</p>
      <div class="pl-opzioni">${d.opzioni.map((o, k) => `<button type="button" class="pl-opzione" data-k="${k}">${esc(o)}</button>`).join("")}</div>
      <div class="pl-spiega" hidden></div>`;
  }
  contenitore.addEventListener("click", (e) => {
    if (e.target.closest('[data-azione="ricomincia"]')) { avvia(); return; }
    if (e.target.closest('[data-azione="avanti"]')) { i++; mostra(); return; }
    const b = e.target.closest(".pl-opzione");
    if (!b || risposto) return;
    risposto = true;
    const d = domande[i];
    const k = Number(b.dataset.k);
    const giusta = k === d.giusta;
    if (giusta) punti++;
    contenitore.querySelectorAll(".pl-opzione").forEach((x, j) => {
      x.disabled = true;
      if (j === d.giusta) x.classList.add("ok");
      else if (j === k) x.classList.add("no");
    });
    const sp = contenitore.querySelector(".pl-spiega");
    sp.hidden = false;
    sp.innerHTML = `<p><strong>${giusta ? "Giusto!" : "Sbagliato."}</strong> ${d.spiega}</p>
      <button type="button" class="primary-sm" data-azione="avanti">${i + 1 < domande.length ? "Avanti" : "Risultato"}</button>`;
    if (d.parla) pronuncia(d.parla);
  });
  return avvia;
}

// =====================================================================
// 3. GIOCO GEMELLI (associazione): trova la gemella nell'altra lingua
// =====================================================================
function distrattori(p, campo, n) {
  // Prima parole con la stessa regola (si somigliano di più), poi le altre
  const stessa = mescola(parole.filter((x) => x.id !== p.id && x.regola === p.regola && p.regola));
  const altre = mescola(parole.filter((x) => x.id !== p.id && x.regola !== p.regola));
  const out = [];
  for (const x of stessa.concat(altre)) {
    if (out.length >= n) break;
    if (x[campo] !== p[campo] && !out.includes(x[campo])) out.push(x[campo]);
  }
  return out;
}

const avviaGemelli = quiz($("gemelli"), () => pesca(parole, 10).map((p) => {
  const versoIt = Math.random() < 0.5;    // polacco → italiano oppure italiano → polacco
  const campo = versoIt ? "it" : "pl";
  const opzioni = mescola([p[campo], ...distrattori(p, campo, 3)]);
  return {
    consegna: versoIt ? "Qual è la gemella italiana di" : "Come si dice in polacco",
    domanda: versoIt ? `${esc(p.pl)} ${bottoneAscolta(p.pl)}` : esc(p.it),
    opzioni,
    giusta: opzioni.indexOf(p[campo]),
    spiega: `<em>${esc(p.pl)}</em> = <em>${esc(p.it)}</em>${regolaTesto(p) ? ` · ${esc(regolaTesto(p))}` : ""}${p.nota ? `<br><span class="muted">${esc(p.nota)}</span>` : ""}`,
    parla: p.pl,
  };
}));

// =====================================================================
// 4. GIOCO DESINENZE (regole dei suoni): completa la parola
// =====================================================================
const INIZI = ["w", "k", "ch", "v", "c"];

function pezzo(p) {
  const r = regole[p.regola];
  if (!r) return null;
  const alternative = r.pl.split("|");
  const trovato = alternative.find((a) => r.tipo === "fine" ? p.pl.endsWith(a) : p.pl.startsWith(a));
  return trovato ? { r, seg: trovato } : null;
}

const avviaDesinenze = quiz($("desinenze"), () => {
  const adatte = parole.filter((p) => pezzo(p));
  return pesca(adatte, 10).map((p) => {
    const { r, seg } = pezzo(p);
    let altri;
    if (r.tipo === "fine") {
      const pool = regoleLista.filter((x) => x.tipo === "fine" && x.chiave !== r.chiave).flatMap((x) => x.pl.split("|"));
      altri = pesca([...new Set(pool)].filter((s) => s !== seg), 3);
    } else {
      altri = pesca(INIZI.filter((s) => s !== seg), 3);
    }
    const opzioni = mescola([seg, ...altri]).map((s) => r.tipo === "fine" ? "-" + s : s + "-");
    const base = r.tipo === "fine" ? p.pl.slice(0, -seg.length) : p.pl.slice(seg.length);
    const buco = '<span class="pl-buco">?</span>';
    return {
      consegna: `In italiano è <strong>${esc(p.it)}</strong>. Completa la parola polacca:`,
      domanda: r.tipo === "fine" ? `${esc(base)}${buco}` : `${buco}${esc(base)}`,
      opzioni,
      giusta: opzioni.indexOf(r.tipo === "fine" ? "-" + seg : seg + "-"),
      spiega: `<em>${esc(p.pl)}</em> ${bottoneAscolta(p.pl)}<br>${esc(r.titolo)}: ${esc(r.spiegazione || "")}`,
      parla: null,
    };
  });
});

function renderRegole() {
  $("regole").innerHTML = regoleLista.map((r) => {
    const es = parole.filter((p) => p.regola === r.chiave).slice(0, 4).map((p) => `${esc(p.it)} → <strong>${esc(p.pl)}</strong>`).join(" · ");
    return `<div class="tile pl-regola"><h4>${esc(r.titolo)}</h4><p class="muted">${esc(r.spiegazione || "")}</p><p class="pl-esempi">${es}</p></div>`;
  }).join("") + `<div class="tile pl-regola"><h4>Come si legge</h4><p class="muted">
    <strong>c</strong> = z di "zio" · <strong>cz</strong> = c di "ciao" · <strong>sz</strong> = sc di "scena" ·
    <strong>w</strong> = v · <strong>y</strong> = una i cupa · <strong>ch</strong> = h aspirata ·
    <strong>j</strong> = i di "ieri" · l'accento cade quasi sempre sulla penultima sillaba.</p></div>`;
}

// =====================================================================
// Elenco di tutte le parole
// =====================================================================
function renderElenco() {
  const gruppi = regoleLista.map((r) => ({ titolo: r.titolo, voci: parole.filter((p) => p.regola === r.chiave) }));
  const senza = parole.filter((p) => !p.regola);
  if (senza.length) gruppi.push({ titolo: "Altre", voci: senza });
  $("elenco").innerHTML = gruppi.filter((g) => g.voci.length).map((g) => `
    <h3 class="pl-gruppo">${esc(g.titolo)}</h3>
    <div class="pl-lista">${g.voci.map((p) => `
      <div class="pl-riga">
        <span class="pl-r-pl">${esc(p.pl)} ${bottoneAscolta(p.pl)}</span>
        <span class="pl-r-it">${esc(p.it)}</span>
        <span class="pl-livello" title="Livello ${p.livello} su 5" aria-label="Livello ${p.livello} su 5">${[1, 2, 3, 4, 5].map((n) => `<i class="${p.prossima && p.livello >= n ? "on" : ""}"></i>`).join("")}</span>
      </div>`).join("")}</div>`).join("");
}

// =====================================================================
async function carica() {
  const [rp, rr] = await Promise.all([
    db.from("polacco_parole").select("id, pl, it, regola, nota, ordine, livello, prossima, giuste, sbagliate, studiata_il, introdotta").order("ordine"),
    db.from("polacco_regole").select("chiave, tipo, pl, it, titolo, spiegazione, ordine").order("ordine"),
  ]);
  if (rp.error || rr.error) { errore("Non riesco a caricare le parole: " + (rp.error || rr.error).message); $("flash").innerHTML = ""; return; }
  errore();
  parole = rp.data;
  regoleLista = rr.data;
  regole = Object.fromEntries(regoleLista.map((r) => [r.chiave, r]));
  preparaMazzo();
  renderFlash();
  nuoveCoppie();
  avviaGemelli();
  avviaDesinenze();
  renderRegole();
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  await carica();
  apriSezione();
})();
