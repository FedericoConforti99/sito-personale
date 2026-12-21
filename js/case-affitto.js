// Case in affitto convenzionato: legge public.case_affitto su Supabase (RLS: solo il tuo utente).
// Scadute e "non_disponibile" restano nel database ma sono nascoste.

const TIPI = { convenzionato: "Canone convenzionato", concordato: "Canone concordato", calmierato: "Canone calmierato" };
let case_ = [];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";
const num = (n) => Number(n).toLocaleString("it-IT", { useGrouping: "always" });
const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

// Data di oggi nel fuso locale, formato YYYY-MM-DD
const d = new Date();
const oggi = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const scaduta = (c) => Boolean(c.scadenza && c.scadenza < oggi);
const nascosta = (c) => c.stato === "non_disponibile" || scaduta(c);

function canoneTesto(c) {
  if (!c.canone) return c.canone_mq_anno ? `${num(c.canone_mq_anno)} €/m² all'anno` : "Canone da chiedere";
  const prima = { da: "da ", stima: "circa " }[c.canone_tipo] || "";
  return `${prima}${num(c.canone)} € al mese`;
}

function misureTesto(c) {
  const p = [];
  if (c.locali) p.push(c.locali_max > c.locali ? `da ${c.locali} a ${c.locali_max} locali` : c.locali === 1 ? "Monolocale" : `${c.locali} locali`);
  if (c.mq) p.push(c.mq_max > c.mq ? `da ${num(c.mq)} a ${num(c.mq_max)} m²` : `${num(c.mq)} m²`);
  if (c.alloggi) p.push(c.alloggi === 1 ? "1 alloggio" : `${c.alloggi} alloggi`);
  return p.join(" · ");
}

function scadenzaTesto(c) {
  if (!c.scadenza) return "Scadenza non indicata";
  if (scaduta(c)) return `Scaduta il ${fmtData(c.scadenza)}`;
  return c.scadenza === oggi ? "Domande entro oggi" : `Domande entro il ${fmtData(c.scadenza)}`;
}

function scheda(c) {
  const url = urlSicuro(c.url);
  const via = c.stato === "non_disponibile";
  const luogo = [c.indirizzo, c.zona, c.comune].filter(Boolean).join(", ");
  const misure = misureTesto(c);
  return `
    <article class="tile offerta casa${nascosta(c) ? " via" : ""}">
      <div class="testa">
        <span class="tipo-offerta t-${esc(c.tipo)}">${esc(TIPI[c.tipo])}</span>
        <span class="negozio">${esc(c.gestore || c.fonte)}</span>
      </div>
      <h3>${esc(c.titolo)}</h3>
      <p class="prezzo">${canoneTesto(c)}</p>
      ${c.spese ? `<p>Spese: ${esc(c.spese)}</p>` : ""}
      ${misure ? `<p class="misure">${misure}</p>` : ""}
      <p>${esc(luogo)}</p>
      <p class="anno"><strong>${scadenzaTesto(c)}</strong></p>
      ${c.requisiti ? `<p><strong>Requisiti:</strong> ${esc(c.requisiti)}</p>` : ""}
      ${c.come_candidarsi ? `<p><strong>Come candidarsi:</strong> ${esc(c.come_candidarsi)}</p>` : ""}
      ${c.note ? `<p>${esc(c.note)}</p>` : ""}
      ${c.attenzione ? `<p class="attenzione"><strong>Da verificare:</strong> ${esc(c.attenzione)}</p>` : ""}
      <p class="date">${c.pubblicato_il ? `Annuncio del ${fmtData(c.pubblicato_il)} · ` : ""}Controllato il ${fmtData(c.verificato_il)}</p>
      <div class="piede">
        <button type="button" class="ghost sm" data-id="${c.id}">${via ? "Rimetti in lista" : "Non più disponibile"}</button>
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vedi annuncio →</a>` : ""}
      </div>
    </article>`;
}

const ORDINI = {
  // Senza scadenza, canone o superficie: in fondo
  scadenza: (a, b) => (a.scadenza || "9999").localeCompare(b.scadenza || "9999"),
  canone: (a, b) => (a.canone ?? 1e9) - (b.canone ?? 1e9),
  mq: (a, b) => (b.mq_max ?? b.mq ?? 0) - (a.mq_max ?? a.mq ?? 0),
};

function render() {
  const tipo = $("f-tipo").value, max = Number($("f-canone").value), locali = Number($("f-locali").value);
  const lista = case_.filter((c) =>
    ($("f-nascoste").checked || !nascosta(c))
    && (!tipo || c.tipo === tipo)
    && (!max || (c.canone && c.canone <= max))
    && (!locali || (c.locali && c.locali <= locali && (c.locali_max ?? c.locali) >= locali))
  ).sort(ORDINI[$("f-ordine").value]);
  $("conteggio").textContent = lista.length === 1 ? "1 annuncio" : `${lista.length} annunci`;
  $("lista").innerHTML = lista.length ? lista.map(scheda).join("")
    : `<p class="muted vuoto">${case_.some((c) => !nascosta(c)) ? "Nessuna casa con questi filtri." : "Nessun annuncio aperto in elenco."}</p>`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";

  const { data, error } = await db.from("case_affitto")
    .select("id, titolo, comune, zona, indirizzo, tipo, canone, canone_tipo, canone_mq_anno, spese, mq, mq_max, locali, locali_max, alloggi, gestore, requisiti, come_candidarsi, fonte, url, note, attenzione, pubblicato_il, scadenza, verificato_il, stato");
  if (error) {
    $("load-error").textContent = "Non riesco a caricare le case: " + error.message;
    $("lista").innerHTML = "";
    return;
  }
  case_ = data;
  render();
})();

["f-tipo", "f-canone", "f-locali", "f-ordine", "f-nascoste"].forEach((id) => $(id).addEventListener("change", render));

$("lista").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  const c = case_.find((x) => x.id === Number(b.dataset.id));
  const stato = c.stato === "online" ? "non_disponibile" : "online";
  b.disabled = true;
  const { error } = await db.from("case_affitto").update({ stato }).eq("id", c.id);
  if (error) {
    b.disabled = false;
    $("load-error").textContent = "Non sono riuscito a salvare: " + error.message;
    return;
  }
  $("load-error").textContent = "";
  c.stato = stato;
  render();
});
