// Calcolatore di mutuo. I calcoli avvengono nel browser e i valori inseriti restano
// in localStorage. Le offerte arrivano da public.mutui_tassi (RLS: solo il tuo utente).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";
const num = (n, dec = 0) => Number(n).toLocaleString("it-IT", { useGrouping: "always", minimumFractionDigits: dec, maximumFractionDigits: dec });
const euro = (n) => `${num(Math.round(n))} €`;
const perc = (n) => `${num(n, 2)}%`;
const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

const MEMORIA = "mutuo.valori";
const PREDEFINITI = {
  prezzo: 200000, anticipo: 20, anticipoIn: "perc", venditore: "privato", uso: "prima", classeAB: false,
  anni: "25", tipo: "fisso", tan: null, tanScelto: false,
  reddito: null, altreRate: null, risparmi: null, soglia: "33", under36: false,
  rendita: null, agenzia: 3, notaio: 3500, banca: 1300,
};
const TESTI = ["prezzo", "anticipo", "tan", "reddito", "altreRate", "risparmi", "rendita", "agenzia", "notaio", "banca"];
const MENU = ["anticipoIn", "venditore", "uso", "anni", "tipo", "soglia"];
const SPUNTE = ["classeAB", "under36"];
const LTV_MAX = 80; // oltre questa quota le banche chiedono garanzie in più

let v = { ...PREDEFINITI, ...leggiMemoria() };
let offerte = [];

function leggiMemoria() {
  try { return JSON.parse(localStorage.getItem(MEMORIA)) || {}; } catch { return {}; }
}
function salva() {
  try { localStorage.setItem(MEMORIA, JSON.stringify(v)); } catch { /* navigazione privata: pazienza */ }
}

/* ---------- Numeri scritti all'italiana ---------- */
const èPercentuale = (id) => id === "tan" || id === "agenzia" || (id === "anticipo" && v.anticipoIn === "perc");

// "200.000" = duecentomila, "3,35" e "3.35" = tre virgola trentacinque
function leggiNumero(testo, percentuale) {
  let t = testo.replace(/[\s€%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (!percentuale && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function scriviNumero(id) {
  const n = v[id];
  $(id).value = n == null ? "" : id === "tan" ? num(n, 2)
    : Number(n).toLocaleString("it-IT", { useGrouping: "always", maximumFractionDigits: 2 });
}

/* ---------- Calcoli ---------- */
// Rata costante (ammortamento alla francese)
function rataMensile(capitale, tan, anni) {
  const n = anni * 12, i = tan / 1200;
  return i ? capitale * i / (1 - (1 + i) ** -n) : capitale / n;
}
function capitaleDaRata(rata, tan, anni) {
  const n = anni * 12, i = tan / 1200;
  return i ? rata * (1 - (1 + i) ** -n) / i : rata * n;
}

// Imposte sulla casa. Da privato si pagano sul valore catastale: senza rendita uso il
// prezzo, che dà la cifra massima. Da costruttore c'è l'IVA sul prezzo.
function imposteCasa(prezzo, rendita) {
  const prima = v.uso === "prima";
  if (v.venditore === "costruttore") return prezzo * (prima ? 0.04 : 0.10) + 600;
  const base = rendita ? rendita * (prima ? 115.5 : 126) : prezzo;
  return Math.max(1000, base * (prima ? 0.02 : 0.09)) + 100;
}
const aliquotaMutuo = () => v.uso === "prima" ? 0.0025 : 0.02;

function spese(prezzo, mutuo, rendita = v.rendita) {
  const s = {
    imposte: imposteCasa(prezzo, rendita),
    agenzia: prezzo * (v.agenzia || 0) / 100 * 1.22,
    notaio: v.notaio || 0,
    banca: mutuo > 0 ? v.banca || 0 : 0,
    impostaMutuo: mutuo * aliquotaMutuo(),
  };
  s.totale = s.imposte + s.agenzia + s.notaio + s.banca + s.impostaMutuo;
  return s;
}

// Prezzo più alto per cui i risparmi coprono anticipo e spese, restando nel mutuo
// massimo e nell'80% del prezzo. Cerca per bisezione.
function prezzoMassimo(mutuoMax, risparmi) {
  const fattibile = (p) => {
    const senzaMutuo = p + spese(p, 0, null).totale;
    if (senzaMutuo <= risparmi) return true;
    const mutuo = (senzaMutuo + (v.banca || 0) - risparmi) / (1 - aliquotaMutuo());
    return mutuo <= Math.min(mutuoMax, p * LTV_MAX / 100);
  };
  let giu = 0, su = (mutuoMax + risparmi) * 1.01;
  for (let k = 0; k < 60; k++) {
    const m = (giu + su) / 2;
    if (fattibile(m)) giu = m; else su = m;
  }
  return Math.floor(giu / 1000) * 1000;
}

function situazione() {
  const prezzo = v.prezzo || 0;
  const anticipo = Math.min(prezzo, v.anticipoIn === "perc" ? prezzo * (v.anticipo || 0) / 100 : v.anticipo || 0);
  const mutuo = prezzo - anticipo;
  return { prezzo, anticipo, mutuo, ltv: prezzo ? mutuo / prezzo * 100 : 0, anni: Number(v.anni) };
}

/* ---------- Offerte ---------- */
const quota = (s) => Math.round(s.ltv * 10) / 10;
const elenco = (m) => m.length > 1 ? `${m.slice(0, -1).join(", ")} e ${m.at(-1)}` : m.join("");
// Cosa manca perché l'offerta valga per te. Vuoto = adatta.
function motivi(o, s) {
  const m = [];
  if (quota(s) > o.ltv_max) m.push(`un anticipo di almeno il ${100 - o.ltv_max}% (${euro(s.prezzo * (100 - o.ltv_max) / 100)})`);
  if (o.solo_under36 && !v.under36) m.push("avere meno di 36 anni");
  if (o.solo_classe_ab && !v.classeAB) m.push("una casa in classe A o B");
  return m;
}

// Tutte le offerte: prima quelle adatte, poi quelle a cui manca meno; a parità, dalla
// meno cara (rate più spese iniziali).
// Se l'anticipo non basta, i conti usano il mutuo massimo che quella offerta concede.
function calcolaOfferte(s) {
  return offerte
    // Quelle per anticipi bassi non servono a chi ne ha uno più alto
    .filter((o) => o.ltv_min === 0 || quota(s) > o.ltv_min - 1)
    .map((o) => {
      const mutuo = Math.min(s.mutuo, s.prezzo * o.ltv_max / 100);
      const rata = rataMensile(mutuo, o.tan, s.anni);
      return { ...o, rata, mutuo, extra: rata * s.anni * 12 + Number(o.spese_iniziali || 0) - mutuo, manca: motivi(o, s) };
    })
    .sort((a, b) => a.manca.length - b.manca.length || a.extra / a.mutuo - b.extra / b.mutuo);
}
const èTipo = (o, tipo) => tipo === "fisso" ? o.tipo === "fisso" : o.tipo !== "fisso";

function rigaOfferta(o, migliore, s) {
  const url = urlSicuro(o.url);
  const ridotto = o.mutuo < s.mutuo - 1;
  return `
    <div class="mu-offerta${migliore ? " migliore" : ""}${o.manca.length ? " non-adatta" : ""}">
      <div class="nome">
        <strong>${esc(o.banca)}</strong>${migliore ? `<span class="mu-badge">La meno cara per te</span>` : ""}
        ${o.manca.length ? `<p class="serve">Serve ${elenco(o.manca)}</p>` : ""}
        <p>${esc(o.prodotto)}${o.condizioni ? `. ${esc(o.condizioni)}` : ""}</p>
        <p>Simulazione: ${esc(o.simulazione)}. ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(o.fonte)}</a>` : esc(o.fonte)}</p>
      </div>
      <div class="dato"><span>TAN / TAEG</span><strong>${perc(o.tan)}</strong><span>${o.taeg == null ? "TAEG n.d." : perc(o.taeg)}</span></div>
      <div class="dato"><span>Rata</span><strong>${euro(o.rata)}</strong>${ridotto ? `<span>su ${euro(o.mutuo)}</span>` : ""}</div>
      <div class="dato"><span>Interessi e spese</span><strong>${euro(o.extra)}</strong></div>
      <div class="azione"><button type="button" class="ghost sm" data-id="${o.id}" aria-label="Usa il tasso di ${esc(o.banca)}, ${esc(o.prodotto)}">Usa questo tasso</button></div>
    </div>`;
}

function renderOfferte(s, lista) {
  if (!offerte.length) return;
  if (v.uso === "seconda" || !s.mutuo) {
    $("offerte-intro").textContent = !s.prezzo ? "Inserisci il prezzo della casa per vedere le offerte."
      : s.mutuo ? "Le offerte raccolte valgono solo per la prima casa. Per la seconda casa i tassi sono di solito più alti."
      : "Con questo anticipo non ti serve un mutuo.";
    $("offerte-lista").innerHTML = "";
    return;
  }
  const data = offerte.map((o) => o.verificato_il).sort()[0];
  $("offerte-intro").textContent = `Tassi letti sui siti di confronto il ${fmtData(data)}. Sono indicativi: rata e costo sono ricalcolati sul tuo mutuo, ma la banca può proporti un tasso diverso.`;
  const avviso = quota(s) > LTV_MAX
    ? `<p class="mu-casa">Il tuo anticipo è di ${euro(s.anticipo)}, il ${num(100 - s.ltv, 0)}% del prezzo. La maggior parte delle offerte chiede almeno il ${100 - LTV_MAX}%, cioè ${euro(s.prezzo * (100 - LTV_MAX) / 100)}. <button type="button" class="mu-link" id="anticipo20">Prova con il ${100 - LTV_MAX}%</button></p>` : "";
  const blocco = (tipo, titolo, nota) => {
    const righe = lista.filter((o) => èTipo(o, tipo));
    return `<h3>${titolo}</h3>${nota}<div class="mu-elenco">${righe.map((o, i) => rigaOfferta(o, i === 0 && !o.manca.length, s)).join("")}</div>`;
  };
  $("offerte-lista").innerHTML = avviso + blocco("fisso", "Tasso fisso", "")
    + blocco("variabile", "Tasso variabile", `<p class="muted">Rata e costo valgono solo se il tasso resta quello di oggi.</p>`);
}

/* ---------- Risultati ---------- */
const riga = (nome, valore, classe = "") => `<li${classe ? ` class="${classe}"` : ""}><span>${nome}</span><strong>${valore}</strong></li>`;

function riquadroRata(s, rata) {
  const n = s.anni * 12;
  const variabile = v.tipo === "variabile";
  return `
    <section class="tile">
      <h3>Rata mensile</h3>
      <p class="mu-rata">${euro(rata)}</p>
      <ul class="mu-righe">
        ${riga("Mutuo che ti serve", euro(s.mutuo))}
        ${riga("Quota del prezzo finanziata", `${num(s.ltv, 0)}%`)}
        ${riga("Interessi totali", euro(rata * n - s.mutuo))}
        ${riga(`Totale restituito in ${s.anni} anni`, euro(rata * n))}
        ${variabile ? riga("Rata se il tasso sale di 1 punto", euro(rataMensile(s.mutuo, v.tan + 1, s.anni)))
          + riga("Rata se il tasso sale di 2 punti", euro(rataMensile(s.mutuo, v.tan + 2, s.anni))) : ""}
      </ul>
      ${s.ltv > LTV_MAX + 0.05 ? `<p class="mu-esito">Oltre l'80% del prezzo le banche chiedono garanzie in più, per esempio il Fondo prima casa Consap (mutui fino a 250.000 €), e i tassi cambiano.</p>` : ""}
    </section>`;
}

function riquadroReddito(rata) {
  const soglia = Number(v.soglia) / 100, altre = v.altreRate || 0;
  const serve = (rata + altre) / soglia;
  if (!v.reddito) {
    return `<section class="tile"><h3>Te lo puoi permettere?</h3>
      <p>Per questa rata serve un reddito netto di circa <strong>${euro(serve)}</strong> al mese. Inserisci il tuo per vedere fino a quanto puoi arrivare.</p></section>`;
  }
  const quota = (rata + altre) / v.reddito * 100;
  const rataMax = Math.max(0, v.reddito * soglia - altre);
  const mutuoMax = capitaleDaRata(rataMax, v.tan, Number(v.anni));
  const conRisparmi = v.risparmi != null;
  const prezzoMax = conRisparmi ? prezzoMassimo(mutuoMax, v.risparmi) : mutuoMax / (LTV_MAX / 100);
  const ok = quota <= Number(v.soglia) + 0.05;
  return `
    <section class="tile">
      <h3>Te lo puoi permettere?</h3>
      <p class="mu-esito ${ok ? "ok" : "no"}">Le rate prendono il <strong>${num(quota, 0)}%</strong> del tuo reddito: ${ok ? "sei entro" : "superi"} il limite del ${v.soglia}%.${ok ? "" : ` Servirebbero circa ${euro(serve)} netti al mese.`}</p>
      <ul class="mu-righe">
        ${riga("Rata massima per te", euro(rataMax))}
        ${riga("Mutuo massimo", euro(Math.floor(mutuoMax / 1000) * 1000))}
        ${riga("Prezzo massimo della casa", euro(Math.floor(prezzoMax / 1000) * 1000), "totale")}
      </ul>
      <p class="mu-nota">${conRisparmi ? "Il prezzo massimo tiene conto dei tuoi risparmi, delle spese di acquisto e di un mutuo fino all'80%."
        : "Prezzo con un mutuo all'80%, senza contare se hai i soldi per anticipo e spese: aggiungi i risparmi per una stima più precisa."}</p>
    </section>`;
}

function riquadroSpese(s) {
  const c = spese(s.prezzo, s.mutuo);
  const daPrivatoSenzaRendita = v.venditore === "privato" && !v.rendita;
  const totale = s.anticipo + c.totale;
  const manca = v.risparmi != null ? totale - v.risparmi : 0;
  return `
    <section class="tile">
      <h3>Soldi da avere subito</h3>
      <ul class="mu-righe">
        ${riga("Anticipo", euro(s.anticipo))}
        ${riga(v.venditore === "costruttore" ? "IVA e imposte sulla casa" : `Imposte sulla casa${daPrivatoSenzaRendita ? " (al massimo)" : ""}`, euro(c.imposte))}
        ${s.mutuo ? riga("Imposta sul mutuo", euro(c.impostaMutuo)) + riga("Istruttoria e perizia", euro(c.banca)) : ""}
        ${riga("Notaio", euro(c.notaio))}
        ${c.agenzia ? riga("Agenzia, IVA inclusa", euro(c.agenzia)) : ""}
        ${riga("Totale", euro(totale), "totale")}
      </ul>
      ${manca > 0 ? `<p class="mu-esito no">Con i tuoi risparmi mancano circa ${euro(manca)}.</p>` : ""}
      <p class="mu-nota">${daPrivatoSenzaRendita ? "Da un privato le imposte si calcolano sul valore catastale, di solito più basso del prezzo: con la rendita la stima scende. " : ""}${v.venditore === "costruttore" ? "Se il prezzo comprende già l'IVA, il totale è più basso. " : ""}Notaio, agenzia e banca sono stime modificabili.</p>
    </section>`;
}

function riquadroPiano(s, rata, aperto) {
  let residuo = s.mutuo, righe = "";
  for (let a = 1; a <= s.anni; a++) {
    let interessi = 0;
    for (let m = 0; m < 12; m++) {
      const q = residuo * v.tan / 1200;
      interessi += q;
      residuo -= rata - q;
    }
    righe += `<tr><td>${a}</td><td>${euro(interessi)}</td><td>${euro(rata * 12 - interessi)}</td><td>${euro(Math.max(0, residuo))}</td></tr>`;
  }
  return `
    <details class="tile" id="piano"${aperto ? " open" : ""}>
      <summary>Piano anno per anno</summary>
      <div class="mu-piano" tabindex="0"><table>
        <thead><tr><th>Anno</th><th>Interessi</th><th>Capitale</th><th>Da restituire</th></tr></thead>
        <tbody>${righe}</tbody>
      </table></div>
    </details>`;
}

function render() {
  const s = situazione();
  const lista = calcolaOfferte(s);
  // Finché non scegli tu un tasso, uso quello dell'offerta meno cara del tipo scelto
  if (!v.tanScelto) {
    const delTipo = v.uso === "prima" && s.mutuo ? lista.filter((o) => èTipo(o, v.tipo)) : [];
    // Se nessuna è adatta, ne prendo almeno una pensata per questo anticipo
    const migliore = delTipo.find((o) => !o.manca.length) || delTipo.find((o) => o.mutuo >= s.mutuo - 1) || delTipo[0];
    v.tan = migliore ? Number(migliore.tan) : null;
    scriviNumero("tan");
    $("tan-nota").textContent = !migliore ? "Le offerte raccolte valgono solo per la prima casa: scrivi tu il tasso."
      : migliore.manca.length ? `Tasso indicativo di ${migliore.banca}: serve però ${elenco(migliore.manca)}.`
      : `Tasso di ${migliore.banca}, la meno cara per te tra le offerte qui sotto.`;
  } else {
    $("tan-nota").innerHTML = `Tasso scelto da te. <button type="button" class="mu-link" id="tan-auto">Usa quello dell'offerta migliore</button>`;
  }

  const aperto = $("piano")?.open;
  if (!s.prezzo) {
    $("risultati").innerHTML = `<section class="tile"><p>Inserisci il prezzo della casa.</p></section>`;
  } else if (!s.mutuo) {
    $("risultati").innerHTML = `<section class="tile"><p>Con questo anticipo non ti serve un mutuo.</p></section>` + riquadroSpese(s);
  } else if (v.tan == null) {
    $("risultati").innerHTML = `<section class="tile"><h3>Mutuo che ti serve</h3><p class="mu-rata">${euro(s.mutuo)}</p><p>Scrivi il tasso per vedere la rata.</p></section>` + riquadroSpese(s);
  } else {
    const rata = rataMensile(s.mutuo, v.tan, s.anni);
    $("risultati").innerHTML = riquadroRata(s, rata) + riquadroReddito(rata) + riquadroSpese(s) + riquadroPiano(s, rata, aperto);
  }
  renderOfferte(s, lista);
}

function riempiModulo() {
  TESTI.forEach(scriviNumero);
  MENU.forEach((id) => { $(id).value = v[id]; });
  SPUNTE.forEach((id) => { $(id).checked = v[id]; });
}
function aggiorna() { salva(); render(); }

/* ---------- Eventi ---------- */
$("modulo").addEventListener("submit", (e) => e.preventDefault());
TESTI.forEach((id) => {
  $(id).addEventListener("input", () => {
    v[id] = leggiNumero($(id).value, èPercentuale(id));
    if (id === "tan") v.tanScelto = true;
    aggiorna();
  });
  $(id).addEventListener("change", () => scriviNumero(id));
});
MENU.forEach((id) => $(id).addEventListener("change", () => {
  if (id === "anticipoIn" && v.prezzo) {
    const { anticipo, prezzo } = situazione();
    v.anticipo = $(id).value === "perc" ? Math.round(anticipo / prezzo * 10000) / 100 : Math.round(anticipo);
  }
  v[id] = $(id).value;
  if (id === "tipo") v.tanScelto = false;
  if (id === "anticipoIn") scriviNumero("anticipo");
  aggiorna();
}));
SPUNTE.forEach((id) => $(id).addEventListener("change", () => { v[id] = $(id).checked; aggiorna(); }));

$("tan-nota").addEventListener("click", (e) => {
  if (e.target.id !== "tan-auto") return;
  v.tanScelto = false;
  aggiorna();
});
// Toglie solo gli importi personali: casa, tasso e offerte non cambiano
$("svuota").addEventListener("click", () => {
  ["reddito", "altreRate", "risparmi"].forEach((id) => { v[id] = null; scriviNumero(id); });
  aggiorna();
});
$("offerte-lista").addEventListener("click", (e) => {
  if (e.target.id === "anticipo20") {
    v.anticipoIn = "perc";
    v.anticipo = 100 - LTV_MAX;
    riempiModulo();
    aggiorna();
    return;
  }
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  const o = offerte.find((x) => x.id === Number(b.dataset.id));
  v.tan = Number(o.tan);
  v.tanScelto = true;
  v.tipo = o.tipo === "fisso" ? "fisso" : "variabile";
  riempiModulo();
  aggiorna();
  $("risultati").scrollIntoView({ behavior: "smooth", block: "start" });
});

// Arrivo da una casa della lista (?casa=id): prendo prezzo e venditore dalla scheda
async function caricaCasa(id) {
  const { data, error } = await db.from("case_vendita").select("titolo, prezzo, prezzo_tipo, venditore").eq("id", id).maybeSingle();
  if (error || !data?.prezzo) {
    $("load-error").textContent = "Non riesco a leggere il prezzo di questa casa: scrivilo tu.";
    return;
  }
  const { anticipo, prezzo } = situazione();
  if (v.anticipoIn === "euro" && prezzo) { v.anticipo = Math.round(anticipo / prezzo * 10000) / 100; v.anticipoIn = "perc"; }
  v.prezzo = Number(data.prezzo);
  v.venditore = data.venditore === "privato" ? "privato" : "costruttore";
  v.agenzia = 0; // case vendute senza agenzia
  v.rendita = null;
  const parziale = { da: " Il prezzo è quello di partenza.", stima: " Il prezzo è una stima." }[data.prezzo_tipo] || "";
  $("casa").textContent = `Calcolo per: ${data.titolo}.${parziale}`;
  $("casa").hidden = false;
  salva();
  // Ricaricando la pagina restano le modifiche fatte a mano
  history.replaceState(null, "", "mutuo.html");
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  const casa = Number(new URLSearchParams(location.search).get("casa"));
  const [risposta] = await Promise.all([
    db.from("mutui_tassi").select("id, banca, prodotto, tipo, tan, taeg, spese_iniziali, ltv_min, ltv_max, solo_under36, solo_classe_ab, condizioni, simulazione, fonte, url, verificato_il"),
    casa ? caricaCasa(casa) : null,
  ]);
  if (risposta.error) $("load-error").textContent = "Non riesco a caricare le offerte: " + risposta.error.message;
  offerte = risposta.data || [];
  if (!offerte.length) $("offerte-intro").textContent = "Nessuna offerta disponibile.";
  riempiModulo();
  render();
})();
