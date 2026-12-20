// Inglese: quiz su congiuntivo e periodi ipotetici + regole.
// Dati statici in public.inglese_frasi e public.inglese_regole (RLS: solo il tuo utente).
// Il client aggiorna solo i progressi (giuste, errori, ultima_giusta, ultima_il).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const errore = (msg) => { $("load-error").textContent = msg || ""; };
const mescola = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const ARGOMENTI = [
  { id: "misto", titolo: "Quiz misto", sotto: "10 frasi a caso su tutti gli argomenti" },
  { id: "congiuntivo", titolo: "Congiuntivo", sotto: "Subjunctive, were, wish, it's time, would rather" },
  { id: "zero", titolo: "Zero conditional", sotto: "Verità generali: if + presente, presente" },
  { id: "first", titolo: "First conditional", sotto: "Futuro reale, unless, when / as soon as" },
  { id: "second", titolo: "Second conditional", sotto: "Ipotesi irreali nel presente" },
  { id: "third", titolo: "Third conditional", sotto: "Ipotesi irreali nel passato" },
  { id: "mixed", titolo: "Mixed conditionals", sotto: "Passato → presente e presente → passato" },
  { id: "inversione", titolo: "Inversione", sotto: "Had I known, Should you need, Were I…" },
  { id: "errori", titolo: "Ripassa gli errori", sotto: "Le frasi che hai sbagliato l'ultima volta" },
];
const nomeArg = (id) => (ARGOMENTI.find((a) => a.id === id) || {}).titolo || id;

let frasi = [];
let regole = {};
let regoleLista = [];

// ---------------- Navigazione (hash) ----------------
function vista(nome) {
  document.querySelectorAll(".en-vista").forEach((s) => { s.hidden = s.id !== "vista-" + nome; });
  const menu = nome === "menu";
  $("indietro").textContent = menu ? "← Lingue" : "← Inglese";
  $("indietro").href = menu ? "lingue.html" : "#";
  $("sottotitolo").hidden = !menu;
  window.scrollTo(0, 0);
}
function instrada() {
  const [pagina, param] = location.hash.slice(1).split("/");
  if (pagina === "quiz" && ARGOMENTI.some((a) => a.id === param)) { $("titolo").textContent = nomeArg(param); vista("quiz"); avviaQuiz(param); }
  else if (pagina === "regole") {
    $("titolo").textContent = "Le regole"; vista("regole");
    if (param) { const el = $("regola-" + param); if (el) el.scrollIntoView({ block: "start" }); }
  }
  else { $("titolo").textContent = "Inglese"; vista("menu"); renderMenu(); }
}
window.addEventListener("hashchange", instrada);

// ---------------- Menu ----------------
function renderMenu() {
  const nErrori = frasi.filter((f) => f.ultima_giusta === false).length;
  $("menu-quiz").innerHTML = ARGOMENTI.map((a) => {
    const n = a.id === "misto" ? frasi.length : a.id === "errori" ? nErrori : frasi.filter((f) => f.argomento === a.id).length;
    if (a.id === "errori" && !n) return `<div class="en-voce" aria-disabled="true"><span><strong>${a.titolo}</strong><small>Nessun errore da ripassare 🎉</small></span></div>`;
    const conta = a.id === "errori" ? `<span class="en-conta">${n}</span>` : "";
    return `<a class="en-voce" href="#quiz/${a.id}"><span><strong>${a.titolo}${conta}</strong><small>${esc(a.sotto)}${a.id !== "errori" ? ` · ${n} frasi` : ""}</small></span><span class="en-freccia">›</span></a>`;
  }).join("");
}

// ---------------- Quiz ----------------
let domande = [], i = 0, punti = 0, risposto = false, argCorrente = "";

function scegli(arg) {
  let pool = arg === "misto" ? frasi : arg === "errori" ? frasi.filter((f) => f.ultima_giusta === false) : frasi.filter((f) => f.argomento === arg);
  // Prima le frasi mai viste o sbagliate di recente, poi le altre (in ordine casuale)
  const peso = (f) => (f.ultima_giusta === false ? 0 : f.ultima_il ? 2 : 1) + Math.random() * 1.5;
  return pool.map((f) => [peso(f), f]).sort((a, b) => a[0] - b[0]).slice(0, 10).map((x) => x[1]);
}

function avviaQuiz(arg) {
  argCorrente = arg;
  domande = mescola(scegli(arg)).map((f) => {
    const opzioni = mescola([{ testo: f.giusta, giusta: true }, ...(f.sbagliate || []).map((s) => ({ ...s, giusta: false }))]);
    return { f, opzioni };
  });
  i = 0; punti = 0;
  mostra();
}

const conBuco = (frase, riempi, cls = "") =>
  esc(frase).replace("___", `<span class="en-buco ${cls}">${riempi ? esc(riempi) : "&nbsp;"}</span>`);

function boxRegola(r) {
  if (!r) return "";
  return `<div class="en-regola-box">
    <h4>📘 ${esc(r.titolo)}</h4>
    <p><strong>Quando:</strong> ${esc(r.quando)}</p>
    <p><strong>Struttura:</strong> ${esc(r.struttura)}</p>
    ${r.attenzione ? `<p><strong>Attenzione:</strong> ${esc(r.attenzione)}</p>` : ""}
    <p><a class="vai-quiz" href="#regole/${esc(r.chiave)}">Apri nelle regole ›</a></p>
  </div>`;
}

function mostra() {
  risposto = false;
  const box = $("quiz");
  if (!domande.length) {
    box.innerHTML = `<div class="en-fine"><p class="muted">Nessuna frase da ripassare qui.</p><div class="en-fine-bottoni"><a href="#">Torna al menu</a></div></div>`;
    return;
  }
  if (i >= domande.length) {
    const tot = domande.length;
    box.innerHTML = `<div class="en-fine"><p class="en-grande">${punti}/${tot}</p>
      <p class="muted">${punti === tot ? "Perfetto! 🎉" : punti >= tot * 0.7 ? "Ottimo lavoro." : "Rileggi le regole e riprova."}</p>
      <div class="en-fine-bottoni">
        <button type="button" class="primary-sm" data-azione="ricomincia">Altre 10 frasi</button>
        <a href="#">Menu</a>
      </div></div>`;
    renderMenu();
    return;
  }
  const { f, opzioni } = domande[i];
  box.innerHTML = `
    <div class="en-testa"><span class="muted">Frase ${i + 1} di ${domande.length}${argCorrente === "misto" || argCorrente === "errori" ? " · " + esc(nomeArg(f.argomento)) : ""}</span><span class="muted">Punti: ${punti}</span></div>
    <p class="muted" style="margin:0;text-align:center">Completa la frase:</p>
    <p class="en-frase">${conBuco(f.frase)}</p>
    <div class="en-opzioni">${opzioni.map((o, k) => `<button type="button" class="en-opzione" data-k="${k}">${esc(o.testo)}</button>`).join("")}</div>
    <div id="esito"></div>`;
}

async function salvaProgresso(f, giusta) {
  f.ultima_giusta = giusta;
  f.ultima_il = new Date().toISOString();
  if (giusta) f.giuste++; else f.errori++;
  const { error } = await db.from("inglese_frasi")
    .update({ giuste: f.giuste, errori: f.errori, ultima_giusta: giusta, ultima_il: f.ultima_il })
    .eq("id", f.id);
  if (error) errore("Non riesco a salvare il progresso: " + error.message);
}

$("quiz").addEventListener("click", (e) => {
  if (e.target.closest('[data-azione="ricomincia"]')) { avviaQuiz(argCorrente); return; }
  if (e.target.closest('[data-azione="avanti"]')) { i++; mostra(); return; }
  const b = e.target.closest(".en-opzione");
  if (!b || risposto) return;
  risposto = true;
  const { f, opzioni } = domande[i];
  const scelta = opzioni[Number(b.dataset.k)];
  if (scelta.giusta) punti++;
  $("quiz").querySelectorAll(".en-opzione").forEach((x, j) => {
    x.disabled = true;
    if (opzioni[j].giusta) x.classList.add("ok");
    else if (opzioni[j] === scelta) x.classList.add("no");
  });
  $("quiz").querySelector(".en-frase").innerHTML = conBuco(f.frase, f.giusta, "ok");
  const r = regole[f.regola];
  const avanti = `<button type="button" class="en-avanti" data-azione="avanti">${i + 1 < domande.length ? "Avanti" : "Risultato"}</button>`;
  $("esito").innerHTML = scelta.giusta
    ? `<div class="en-esito giusto">
        <p class="titolo-esito">✓ Giusto!</p>
        ${f.traduzione ? `<p class="muted">${esc(f.traduzione)}</p>` : ""}
        <p class="muted">Regola: ${esc(r ? r.titolo : "")} — ${esc(r ? r.struttura : "")}</p>
      </div>${avanti}`
    : `<div class="en-esito sbagliato" role="alert">
        <p class="titolo-esito">✗ Sbagliato: «${esc(scelta.testo)}» non va bene.</p>
        <p><strong>Perché:</strong> ${esc(scelta.perche || "")}</p>
        <p><strong>Risposta giusta:</strong> «${esc(f.giusta)}»${f.traduzione ? ` · <span class="muted">${esc(f.traduzione)}</span>` : ""}</p>
        ${boxRegola(r)}
      </div>${avanti}`;
  salvaProgresso(f, scelta.giusta);
});

// ---------------- Regole ----------------
function renderRegole() {
  const gruppi = ARGOMENTI.filter((a) => a.id !== "misto" && a.id !== "errori");
  $("lista-regole").innerHTML = gruppi.map((a) => {
    const rr = regoleLista.filter((r) => r.argomento === a.id);
    if (!rr.length) return "";
    return `<h3 class="en-sez-regole">${esc(a.titolo)}</h3><div class="en-regole">${rr.map((r) => `
      <div class="tile en-regola" id="regola-${esc(r.chiave)}">
        <h4>${esc(r.titolo)}</h4>
        <p><span class="etichetta">Quando si usa</span>${esc(r.quando)}</p>
        <p class="struttura"><span class="etichetta">Struttura</span>${esc(r.struttura)}</p>
        <p><span class="etichetta">Esempi</span>${esc(r.esempi).replace(/ · /g, "<br>")}</p>
        ${r.attenzione ? `<p class="attenzione"><span class="etichetta">Attenzione</span>${esc(r.attenzione)}</p>` : ""}
      </div>`).join("")}</div>
      <p style="margin:10px 0 0"><a class="vai-quiz" href="#quiz/${a.id}">Fai il quiz: ${esc(a.titolo)} ›</a></p>`;
  }).join("");
}

// ---------------- Avvio ----------------
async function carica() {
  const [rf, rr] = await Promise.all([
    db.from("inglese_frasi").select("id, argomento, regola, frase, giusta, sbagliate, traduzione, ordine, giuste, errori, ultima_giusta, ultima_il").order("ordine"),
    db.from("inglese_regole").select("chiave, argomento, titolo, quando, struttura, esempi, attenzione, ordine").order("ordine"),
  ]);
  if (rf.error || rr.error) { errore("Non riesco a caricare i quiz: " + (rf.error || rr.error).message); return; }
  errore();
  frasi = rf.data;
  regoleLista = rr.data;
  regole = Object.fromEntries(regoleLista.map((r) => [r.chiave, r]));
  renderRegole();
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  await carica();
  instrada();
})();
