// Case in vendita: legge public.case_vendita su Supabase (RLS: solo il tuo utente).
// Quelle con stato "non_disponibile" restano nel database ma sono nascoste.

const VENDITORI = { privato: "Privato", costruttore: "Costruttore", cooperativa: "Cooperativa" };
const salvato = location.hash.slice(1);
let case_ = [], filtro = salvato in VENDITORI ? salvato : "tutte";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";
const num = (n) => Number(n).toLocaleString("it-IT", { useGrouping: "always" });
const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });

function prezzoTesto(c) {
  if (!c.prezzo) return c.prezzo_mq ? `${num(c.prezzo_mq)} €/m²` : "Prezzo da chiedere";
  const prima = { da: "da ", stima: "circa " }[c.prezzo_tipo] || "";
  return `${prima}${num(c.prezzo)} €`;
}

function misureTesto(c) {
  const p = [];
  if (c.locali) p.push(c.locali === 1 ? "Monolocale" : `${c.locali} locali`);
  if (c.mq) p.push(`${num(c.mq)} m²`);
  const alMq = c.prezzo_mq || (c.prezzo && c.mq ? Math.round(c.prezzo / c.mq / 10) * 10 : null);
  if (alMq && c.prezzo) p.push(`${num(alMq)} €/m²`);
  return p.join(" · ");
}

function scheda(c) {
  const url = urlSicuro(c.url);
  const via = c.stato === "non_disponibile";
  const luogo = [c.indirizzo, c.zona, c.comune].filter(Boolean).join(", ");
  const misure = misureTesto(c);
  return `
    <article class="tile offerta casa${via ? " via" : ""}">
      <div class="testa">
        <span class="tipo-offerta t-${esc(c.venditore)}">${esc(VENDITORI[c.venditore])}</span>
        <span class="negozio">${esc(c.fonte)}</span>
      </div>
      <h3>${esc(c.titolo)}</h3>
      <p class="prezzo">${prezzoTesto(c)}</p>
      ${c.prezzo && !via ? `<p class="mutuo"><a href="mutuo.html?casa=${c.id}">Calcola il mutuo →</a> · <a href="rendimento.html?casa=${c.id}">Rendimento →</a></p>` : ""}
      ${misure ? `<p class="misure">${misure}</p>` : ""}
      <p class="anno">Anno di costruzione: <strong>${esc(c.anno_testo || c.anno_costruzione || "n.d.")}</strong></p>
      <p>${esc(luogo)}</p>
      ${c.note ? `<p>${esc(c.note)}</p>` : ""}
      ${c.attenzione ? `<p class="attenzione"><strong>Da verificare:</strong> ${esc(c.attenzione)}</p>` : ""}
      <p class="date">${c.annuncio_del ? `Annuncio del ${fmtData(c.annuncio_del)} · ` : ""}Controllato il ${fmtData(c.verificato_il)}</p>
      <div class="piede">
        <button type="button" class="ghost sm" data-id="${c.id}">${via ? "Rimetti in lista" : "Non più disponibile"}</button>
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Vedi annuncio →</a>` : ""}
      </div>
    </article>`;
}

const ORDINI = {
  // Senza prezzo o superficie: in fondo
  prezzo: (a, b) => (a.prezzo ?? Infinity) - (b.prezzo ?? Infinity) || (a.prezzo_mq ?? 0) - (b.prezzo_mq ?? 0),
  mq: (a, b) => (b.mq ?? 0) - (a.mq ?? 0),
  recenti: (a, b) => (b.annuncio_del || "").localeCompare(a.annuncio_del || ""),
};

function render() {
  document.querySelectorAll("#filtro button").forEach((b) => {
    const on = b.dataset.f === filtro;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  const dove = $("f-dove").value, max = Number($("f-prezzo").value), min = Number($("f-mq").value);
  const lista = case_.filter((c) =>
    ($("f-nascoste").checked || c.stato !== "non_disponibile")
    && (filtro === "tutte" || c.venditore === filtro)
    && (!dove || (c.comune === "Milano") === (dove === "milano"))
    && (!max || (c.prezzo && c.prezzo <= max))
    && (!min || (c.mq && c.mq >= min))
  ).sort(ORDINI[$("f-ordine").value]);
  $("conteggio").textContent = lista.length === 1 ? "1 casa" : `${lista.length} case`;
  $("lista").innerHTML = lista.length ? lista.map(scheda).join("")
    : `<p class="muted vuoto">Nessuna casa con questi filtri.</p>`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";

  const { data, error } = await db.from("case_vendita")
    .select("id, titolo, comune, zona, indirizzo, prezzo, prezzo_tipo, prezzo_mq, mq, locali, anno_costruzione, anno_testo, venditore, fonte, url, note, attenzione, annuncio_del, verificato_il, stato");
  if (error) {
    $("load-error").textContent = "Non riesco a caricare le case: " + error.message;
    $("lista").innerHTML = "";
    return;
  }
  case_ = data;
  render();
})();

$("filtro").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-f]");
  if (!b) return;
  filtro = b.dataset.f;
  history.replaceState(null, "", "#" + filtro);
  render();
});
["f-dove", "f-prezzo", "f-mq", "f-ordine", "f-nascoste"].forEach((id) => $(id).addEventListener("change", render));

$("lista").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  const c = case_.find((x) => x.id === Number(b.dataset.id));
  const stato = c.stato === "online" ? "non_disponibile" : "online";
  b.disabled = true;
  const { error } = await db.from("case_vendita").update({ stato }).eq("id", c.id);
  if (error) {
    b.disabled = false;
    $("load-error").textContent = "Non sono riuscito a salvare: " + error.message;
    return;
  }
  $("load-error").textContent = "";
  c.stato = stato;
  render();
});
