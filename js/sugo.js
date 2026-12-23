// Dettaglio di un sugo: legge una riga di public.sughi (RLS: solo il tuo utente)

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const asList = (a) => (Array.isArray(a) ? a : []);

function render(s) {
  document.title = s.nome;
  const info = [
    s.tempo_min && `<span><b>${s.tempo_min}</b> min</span>`,
    s.porzioni && `<span><b>${s.porzioni}</b> porzioni</span>`,
    s.difficolta && `<span>${esc(s.difficolta)}</span>`,
    s.pasta && `<span>${esc(s.pasta)}</span>`,
  ].filter(Boolean).join("");
  const mesi = asList(s.mesi).map((m) => MESI[m - 1]).filter(Boolean).join(", ");

  $("ricetta").innerHTML = `
    <span class="verdura">${esc(s.verdura)}${mesi ? ` · di stagione: ${esc(mesi)}` : ""}</span>
    <h2>${esc(s.nome)}</h2>
    ${s.descrizione ? `<p class="lead">${esc(s.descrizione)}</p>` : ""}
    <div class="info">${info}</div>

    <section class="tile">
      <h3>Ingredienti</h3>
      <ul class="ingredienti">${asList(s.ingredienti).map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
    </section>

    <section class="tile sp-reparto" id="dove-comprare" hidden></section>

    <section class="tile">
      <h3>Ricetta</h3>
      <ol class="passi">${asList(s.procedimento).map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
    </section>

    ${s.conservazione ? `<p class="consiglio congela"><b>❄️ Come congelarlo:</b> ${esc(s.conservazione)}</p>` : ""}
    ${s.consiglio ? `<p class="consiglio"><b>Consiglio:</b> ${esc(s.consiglio)}</p>` : ""}`;
}

// Dove comprare gli ingredienti al prezzo più basso, con una stima del costo della ricetta
async function renderSpesa(s) {
  const voci = asList(s.spesa);
  if (!voci.length) return;
  const box = $("dove-comprare");
  let ingredienti;
  try {
    ingredienti = await Spesa.carica(voci.map((v) => v.k));
  } catch (e) {
    box.innerHTML = `<h3>Dove comprare</h3><p>Non riesco a caricare i prezzi.</p>`;
    box.hidden = false;
    return;
  }
  const oggi = Spesa.oggi();
  let totale = 0;
  const righe = [], senza = [];
  voci.forEach((v) => {
    const ing = ingredienti.find((i) => i.chiave === v.k);
    if (!ing) return;
    const p = Spesa.validi(ing, oggi)[0];
    const poi = Spesa.prossima(ing, oggi);
    const notaPoi = poi ? `<div class="sp-det sp-poi">Dal ${Spesa.giorno(poi.inizio)}: ${esc(poi.negozio)} ${esc(Spesa.unitario(poi, ing))}</div>` : "";
    if (!p) { senza.push(ing.nome); if (poi) righe.push(`<li><div class="sp-testa"><b>${esc(ing.nome)}</b></div>${notaPoi}</li>`); return; }
    totale += v.q * p.prezzo_unita;
    righe.push(`<li>
      <div class="sp-testa"><b>${esc(ing.nome)}</b><span class="sp-negozio">${esc(p.negozio)}</span><span class="sp-prezzo">${esc(Spesa.unitario(p, ing))}</span></div>
      <div class="sp-det">${esc(Spesa.dettaglio(p))}</div>${notaPoi}</li>`);
  });
  box.innerHTML = `<h3>Dove comprare al prezzo più basso</h3>
    <ul>${righe.join("")}</ul>
    <p class="sp-totale">${totale ? `${senza.length ? "Costo parziale" : "Costo stimato"} delle quantità usate: <b>circa ${esc(Spesa.euro(totale))}</b>${s.porzioni && !senza.length ? ` (${esc(Spesa.euro(totale / s.porzioni))} a porzione)` : ""}. ` : ""}Esclusi aromi, vino e piccoli ingredienti${senza.length ? `, e senza un prezzo valido oggi: ${esc(senza.join(", "))}` : ""}. <a href="spesa.html">Tutti i prezzi</a></p>`;
  box.hidden = false;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";

  const id = new URLSearchParams(location.search).get("id");
  if (!id) { $("ricetta").innerHTML = `<p class="muted">Nessun sugo selezionato. <a class="back" href="sughi.html">Torna alla lista</a></p>`; return; }

  const { data, error } = await db.from("sughi").select("*").eq("id", id).maybeSingle();
  if (error || !data) {
    $("load-error").textContent = error ? "Non riesco a caricare la ricetta: " + error.message : "Sugo non trovato.";
    $("ricetta").innerHTML = "";
    return;
  }
  render(data);
  renderSpesa(data);
})();

