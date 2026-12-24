// Idee: elenco e schede di ricerca su public.idee_politiche (RLS: solo il tuo utente).
// Senza hash mostra l'elenco, con #<id> la scheda. Nei testi "[2]" diventa un link alla fonte 2.

const EVIDENZA = {
  forte: "Evidenza forte",
  moderata: "Evidenza moderata",
  mista: "Evidenza mista",
  debole: "Evidenza debole",
  contraria: "Evidenza contraria",
};

let idee = [];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const asList = (a) => (Array.isArray(a) ? a : []);
const errore = (msg) => { $("load-error").textContent = msg || ""; };
const linkSicuro = (url) => (/^https?:\/\//i.test(url || "") ? url : null);

function etichetta(i) {
  if (!i.ricerca_il) return `<span class="evidenza">Da ricercare</span>`;
  return EVIDENZA[i.evidenza] ? `<span class="evidenza e-${i.evidenza}">${EVIDENZA[i.evidenza]}</span>` : "";
}

// Testo con i rimandi [n] trasformati in link alla fonte corrispondente
function conFonti(testo, fonti) {
  return esc(testo).replace(/\[(\d+)\]/g, (tutto, n) => {
    const f = fonti.find((x) => Number(x.n) === Number(n));
    const url = f && linkSicuro(f.url);
    return url ? `<a class="rif" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(f.titolo)}">[${n}]</a>` : tutto;
  });
}

function renderElenco() {
  $("lista").innerHTML = idee.length
    ? idee.map((i) => `<a class="idea-riga" href="#${i.id}"><span class="testo">${esc(i.idea)}</span>${etichetta(i)}</a>`).join("")
    : `<p class="muted">Ancora nessuna idea. Scrivi la prima qui sopra.</p>`;
}

function renderFonte(f) {
  const url = linkSicuro(f.url);
  const titolo = esc(f.titolo || f.url);
  const dettagli = [f.autori, f.ente, f.anno, f.tipo].filter(Boolean).map(esc).join(" · ");
  return `<li><span>[${esc(f.n)}]</span><div>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${titolo}</a>` : titolo}${dettagli ? `<small>${dettagli}</small>` : ""}</div></li>`;
}

function renderScheda(i) {
  const fonti = asList(i.fonti);
  const blocco = (titolo, punti) => punti.length ? `
    <section class="tile">
      <h3>${titolo}</h3>
      ${punti.map((p) => `<div class="punto">${p.titolo ? `<strong>${esc(p.titolo)}</strong>` : ""}<p>${conFonti(p.testo, fonti)}</p></div>`).join("")}
    </section>` : "";

  $("vista-scheda").innerHTML = `
    ${etichetta(i)}
    <h2>${esc(i.idea)}</h2>
    ${i.ricerca_il ? `
      ${i.sintesi ? `<p class="sintesi">${conFonti(i.sintesi, fonti)}</p>` : ""}
      ${blocco("I dati a sostegno", asList(i.punti))}
      ${blocco("Dati contrari o misti", asList(i.contro))}
      ${i.limiti ? blocco("Limiti degli studi", [{ testo: i.limiti }]) : ""}
      ${fonti.length ? `<section class="tile"><h3>Fonti</h3><ol class="fonti">${fonti.map(renderFonte).join("")}</ol></section>` : ""}`
    : `<p class="muted">La ricerca non è ancora stata fatta. Chiedila a Claude nella chat del progetto: la scheda comparirà qui.</p>`}
    <div class="idea-piede">
      <span class="muted">${i.ricerca_il ? "Ricerca del " + new Date(i.ricerca_il + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : ""}</span>
      <button type="button" class="ghost sm danger" id="elimina">Elimina idea</button>
    </div>`;
  $("elimina").addEventListener("click", () => elimina(i));
}

function mostra() {
  const scelta = idee.find((i) => String(i.id) === location.hash.slice(1));
  $("vista-elenco").hidden = !!scelta;
  $("vista-scheda").hidden = !scelta;
  $("indietro").textContent = scelta ? "← Elenco" : "← Home";
  $("indietro").setAttribute("href", scelta ? "#" : "home.html");
  if (scelta) renderScheda(scelta); else renderElenco();
}

async function carica() {
  const { data, error } = await db.from("idee_politiche")
    .select("id, idea, evidenza, sintesi, punti, contro, limiti, fonti, ricerca_il")
    .order("id", { ascending: false });
  if (error) {
    errore("Non riesco a caricare le idee: " + error.message);
    if (!idee.length) $("lista").innerHTML = "";
    return;
  }
  errore();
  idee = data;
  mostra();
}

async function elimina(i) {
  if (!confirm("Eliminare questa idea e la sua scheda?")) return;
  const { error } = await db.from("idee_politiche").delete().eq("id", i.id);
  if (error) { errore("Non sono riuscito a eliminare: " + error.message); return; }
  errore();
  idee = idee.filter((x) => x !== i);
  location.hash = "";
}

$("nuova").addEventListener("submit", async (e) => {
  e.preventDefault();
  const idea = $("idea").value.trim();
  if (!idea) return;
  $("aggiungi").disabled = true;
  const { error } = await db.from("idee_politiche").insert({ idea });
  $("aggiungi").disabled = false;
  if (error) { errore("Non sono riuscito a salvare: " + error.message); return; }
  $("idea").value = "";
  carica();
});

window.addEventListener("hashchange", () => { mostra(); window.scrollTo(0, 0); });
// Ricarica quando torni sulla pagina (es. scheda appena aggiunta)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") carica(); });

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  carica();
})();
