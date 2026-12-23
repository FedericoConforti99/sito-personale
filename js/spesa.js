// Supermercato più economico per ogni ingrediente delle ricette, nel giorno scelto

const REPARTI = ["Verdura e frutta", "Carne", "Pesce", "Frigo", "Dispensa"];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let ingredienti = [];

function rigaIngrediente(ing, giorno) {
  const [migliore, ...altri] = Spesa.validi(ing, giorno);
  const poi = Spesa.prossima(ing, giorno);
  const fonte = Spesa.linkSicuro(migliore.fonte);
  return `
    <li>
      <div class="sp-testa"><b>${esc(ing.nome)}</b><span class="sp-negozio">${esc(migliore.negozio)}</span><span class="sp-prezzo">${esc(Spesa.unitario(migliore, ing))}</span></div>
      <div class="sp-det">${esc(Spesa.dettaglio(migliore))}${fonte ? ` · <a href="${esc(fonte)}" target="_blank" rel="noopener">fonte</a>` : ""}</div>
      ${altri.length ? `<div class="sp-det">Altrove: ${altri.slice(0, 3).map((p) => `${esc(p.negozio)} ${esc(Spesa.unitario(p, ing))}`).join(", ")}</div>` : ""}
      ${poi ? `<div class="sp-det sp-poi">Dal ${Spesa.giorno(poi.inizio)} costa meno: ${esc(poi.negozio)} ${esc(Spesa.unitario(poi, ing))}</div>` : ""}
    </li>`;
}

function render() {
  const giorno = $("giorno").value || Spesa.oggi();
  const conPrezzo = ingredienti.filter((i) => Spesa.validi(i, giorno).length);
  const senza = ingredienti.filter((i) => !Spesa.validi(i, giorno).length);

  const negozi = new Map();
  conPrezzo.forEach((i) => {
    const n = Spesa.validi(i, giorno)[0].negozio;
    negozi.set(n, [...(negozi.get(n) || []), i.nome]);
  });
  const classifica = [...negozi].sort((a, b) => b[1].length - a[1].length);

  $("contenuto").innerHTML = `
    ${classifica.length ? `<section class="tile sp-riepilogo">
      <h3>Cosa prendere e dove</h3>
      <ul>${classifica.map(([n, voci]) => `<li><b>${esc(n)}</b> (${voci.length}): ${esc(voci.join(", "))}</li>`).join("")}</ul>
    </section>` : ""}
    ${REPARTI.map((r) => {
      const voci = conPrezzo.filter((i) => i.reparto === r).sort((a, b) => a.nome.localeCompare(b.nome, "it"));
      return voci.length ? `<section class="tile sp-reparto"><h3>${esc(r)}</h3><ul>${voci.map((i) => rigaIngrediente(i, giorno)).join("")}</ul></section>` : "";
    }).join("")}
    ${senza.length ? `<section class="tile sp-reparto"><h3>Senza un prezzo valido in questo giorno</h3><ul>${senza.map((i) => {
      const poi = Spesa.prossima(i, giorno);
      return `<li><b>${esc(i.nome)}</b>${poi ? `<div class="sp-det sp-poi">Dal ${Spesa.giorno(poi.inizio)}: ${esc(poi.negozio)} ${esc(Spesa.unitario(poi, i))}</div>` : ""}</li>`;
    }).join("")}</ul></section>` : ""}`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("giorno").value = Spesa.oggi();
  document.body.style.visibility = "visible";
  try {
    ingredienti = await Spesa.carica();
  } catch (e) {
    $("load-error").textContent = "Non riesco a caricare i prezzi: " + e.message;
    $("contenuto").innerHTML = "";
    return;
  }
  const date = ingredienti.flatMap((i) => i.prezzi.map((p) => p.rilevato_il)).sort();
  if (date.length) $("sottotitolo").textContent = `Il prezzo più basso trovato online per ogni ingrediente delle ricette. Prezzi rilevati il ${Spesa.giorno(date[date.length - 1])}: possono variare da negozio a negozio.`;
  render();
})();

$("giorno").addEventListener("change", render);
