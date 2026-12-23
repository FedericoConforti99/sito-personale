// Calcolatore di rendimento da affitto. I calcoli avvengono nel browser e i valori
// inseriti restano in localStorage. Rata e spese di acquisto: vedi casa-comune.js.

const MEMORIA = "rendimento.valori";
// IMU di Milano 2026. Concordato: 0,73% ridotto del 25% per legge.
const CONTRATTI = {
  libero: { cedolare: 21, imu: 1.04 },
  concordato: { cedolare: 10, imu: 0.5475 },
};
// Senza rendita catastale stimo la base IMU come metà del prezzo
const QUOTA_BASE_IMU = 0.5;
const PREDEFINITI = {
  prezzo: 200000, affitto: 1000, contratto: "libero", margine: 0,
  anticipo: 20, anticipoIn: "perc", anni: "25", tan: 3.5,
  ...CONTRATTI.libero, vuoto: 1, rendita: null, manutenzione: 0.5, condominio: 500, assicurazione: 200,
  venditore: "privato", uso: "seconda", agenzia: 3, notaio: 3500, banca: 1300,
};
const TESTI = ["prezzo", "affitto", "margine", "anticipo", "tan", "cedolare", "vuoto", "imu", "rendita", "manutenzione", "condominio", "assicurazione", "agenzia", "notaio", "banca"];
const MENU = ["contratto", "anticipoIn", "anni", "venditore", "uso"];
const DECIMALI = ["tan", "cedolare", "vuoto", "imu", "manutenzione", "agenzia"];
const DA_MUTUO = ["prezzo", "anticipo", "anticipoIn", "anni", "venditore", "uso", "rendita", "agenzia", "notaio", "banca"];

let v = { ...PREDEFINITI, ...leggiMemoria(MEMORIA) };

function leggiMemoria(chiave) {
  try { return JSON.parse(localStorage.getItem(chiave)) || {}; } catch { return {}; }
}
function salva() {
  try { localStorage.setItem(MEMORIA, JSON.stringify(v)); } catch { /* navigazione privata: pazienza */ }
}

const èDecimale = (id) => DECIMALI.includes(id) || (id === "anticipo" && v.anticipoIn === "perc");
function scriviNumero(id) {
  $(id).value = v[id] == null ? "" : Number(v[id]).toLocaleString("it-IT", { useGrouping: "always", maximumFractionDigits: 4 });
}

/* ---------- Calcoli ---------- */
const mesiAffittati = () => 12 - Math.min(12, v.vuoto || 0);
// Quanto resta di ogni euro di affitto mensile in un anno, tolti mesi vuoti e cedolare
const resaAffitto = () => mesiAffittati() * (1 - Math.min(100, v.cedolare || 0) / 100);

function anticipoPer(prezzo) {
  return Math.min(prezzo, v.anticipoIn === "perc" ? prezzo * (v.anticipo || 0) / 100 : v.anticipo || 0);
}
// Tutto ciò che si paga in un anno a prescindere dall'affitto, tranne la cedolare
function costi(prezzo) {
  const mutuo = prezzo - anticipoPer(prezzo);
  const baseImu = v.rendita ? v.rendita * 1.05 * 160 : prezzo * QUOTA_BASE_IMU;
  const c = {
    mutuo,
    rata: rataMensile(mutuo, v.tan, Number(v.anni)) * 12,
    imu: baseImu * (v.imu || 0) / 100,
    manutenzione: prezzo * (v.manutenzione || 0) / 100,
    condominio: v.condominio || 0,
    assicurazione: v.assicurazione || 0,
  };
  c.gestione = c.imu + c.manutenzione + c.condominio + c.assicurazione;
  c.totale = c.gestione + c.rata;
  return c;
}
const nettoMensile = (prezzo, affitto) => (affitto * resaAffitto() - costi(prezzo).totale) / 12;

// Affitto che copre tutti i costi e lascia il margine voluto. null = impossibile.
function affittoMinimo(prezzo) {
  const resa = resaAffitto();
  return resa > 0 ? (costi(prezzo).totale + (v.margine || 0) * 12) / resa : null;
}
// Prezzo più alto che lascia il margine voluto. I costi crescono col prezzo: bisezione.
// null = nessun prezzo va bene; Infinity = il prezzo non incide sui conti.
function prezzoMassimo(affitto) {
  const basta = (p) => nettoMensile(p, affitto) >= (v.margine || 0);
  if (!basta(0)) return null;
  let giu = 0, su = 1e8;
  if (basta(su)) return Infinity;
  for (let k = 0; k < 60; k++) {
    const m = (giu + su) / 2;
    if (basta(m)) giu = m; else su = m;
  }
  return giu;
}
// Arrotondo sempre dalla parte sicura: prezzo in giù, affitto in su
const prezzoTondo = (p) => euro(Math.floor((p + 0.01) / 1000) * 1000);
const affittoTondo = (a) => euro(Math.ceil((a - 0.001) / 10) * 10);

/* ---------- Risultati ---------- */
const messaggio = (t) => `<section class="tile"><p>${t}</p></section>`;

function riquadroCifre() {
  const max = v.affitto ? prezzoMassimo(v.affitto) : undefined;
  const min = v.prezzo ? affittoMinimo(v.prezzo) : undefined;
  const scopo = v.margine ? `pagare tutto e tenerti ${euro(v.margine)} al mese` : "coprire rata, tasse e spese";
  const compra = max === undefined ? ["—", "Scrivi l'affitto per saperlo."]
    : max === null || max < 1000 ? ["—", `Con ${euro(v.affitto)} di affitto nessun prezzo permette di ${scopo}.`]
    : max === Infinity ? ["—", "Con questi dati il prezzo non incide sui conti."]
    : [prezzoTondo(max), `se affitti a ${euro(v.affitto)} al mese`];
  const affitta = min === undefined ? ["—", "Scrivi il prezzo per saperlo."]
    : min === null ? ["—", "Con questi mesi vuoti e tasse l'affitto non rende nulla."]
    : [affittoTondo(min), `al mese, se compri a ${euro(v.prezzo)}`];
  const righe = v.prezzo && min != null ? [0.8, 0.9, 1, 1.1, 1.2].map((q) => {
    const p = q === 1 ? v.prezzo : Math.round(v.prezzo * q / 1000) * 1000;
    return `<tr${q === 1 ? ` class="attuale"` : ""}><td>${euro(p)}</td><td>${euro(costi(p).rata / 12)}</td><td>${affittoTondo(affittoMinimo(p))}</td></tr>`;
  }).join("") : "";
  return `
    <section class="tile">
      <h3>A quanto comprare, a quanto affittare</h3>
      <p>Le cifre per ${scopo}.</p>
      <div class="re-cifre">
        <div><p class="re-nome">Compra al massimo a</p><p class="mu-rata" id="prezzo-massimo">${compra[0]}</p><p>${compra[1]}</p></div>
        <div><p class="re-nome">Affitta almeno a</p><p class="mu-rata" id="affitto-minimo">${affitta[0]}</p><p>${affitta[1]}</p></div>
      </div>
      ${righe ? `<div class="re-tabella" tabindex="0"><table>
        <thead><tr><th>Se compri a</th><th>Rata</th><th>Affitto minimo</th></tr></thead>
        <tbody>${righe}</tbody></table></div>` : ""}
    </section>`;
}

function riquadroNetto() {
  const c = costi(v.prezzo), incasso = v.affitto * mesiAffittati();
  const cedolare = incasso * Math.min(100, v.cedolare || 0) / 100;
  const netto = nettoMensile(v.prezzo, v.affitto);
  const mese = (n) => `−${euro(n / 12)}`;
  const segno = Math.round(netto) < 0 ? "−" : "";
  return `
    <section class="tile">
      <h3>Quanto ti resta in tasca al mese</h3>
      <p class="mu-rata" id="netto">${segno}${euro(Math.abs(netto))}</p>
      <ul class="mu-righe">
        ${riga(v.vuoto ? "Affitto, contando i mesi vuoti" : "Affitto", euro(incasso / 12))}
        ${riga("Rata del mutuo", mese(c.rata))}
        ${riga(`Cedolare secca ${num(v.cedolare || 0, v.cedolare % 1 ? 2 : 0)}%`, mese(cedolare))}
        ${riga(`IMU${v.rendita ? "" : " (stima)"}`, mese(c.imu))}
        ${riga("Manutenzione", mese(c.manutenzione))}
        ${riga("Condominio e assicurazione", mese(c.condominio + c.assicurazione))}
        ${riga("Netto al mese", segno + euro(Math.abs(netto)), "totale")}
      </ul>
      <p class="mu-nota">È una media sull'anno.${v.rendita ? "" : " Senza la rendita catastale calcolo l'IMU su metà del prezzo: con la rendita il conto è preciso."}</p>
    </section>`;
}

function riquadroRendimento() {
  const c = costi(v.prezzo), s = speseAcquisto(v, v.prezzo, c.mutuo);
  const subito = anticipoPer(v.prezzo) + s.totale;
  const senzaMutuo = v.affitto * resaAffitto() - c.gestione;
  const n = Number(v.anni) * 12;
  // Debito rimasto dopo 12 rate: valore attuale di quelle che restano
  const capitale = c.mutuo - capitaleDaRata(c.rata / 12, v.tan, (n - 12) / 12);
  return `
    <section class="tile">
      <h3>Rendimento</h3>
      <ul class="mu-righe">
        ${riga("Lordo (affitto annuo sul prezzo)", perc(v.affitto * 12 / v.prezzo * 100))}
        ${riga("Netto, senza contare il mutuo", perc(senzaMutuo / (v.prezzo + s.totale) * 100))}
        ${c.mutuo ? riga("Debito che estingui il primo anno", euro(capitale)) : ""}
        ${riga("Anticipo", euro(anticipoPer(v.prezzo)))}
        ${riga(`Imposte, notaio, agenzia e banca${v.venditore === "privato" && !v.rendita ? " (al massimo)" : ""}`, euro(s.totale))}
        ${riga("Soldi da avere subito", euro(subito), "totale")}
      </ul>
      <p class="mu-nota">Il netto toglie tasse, spese e mesi vuoti, e conta anche le spese di acquisto. Le spese di acquisto non entrano nel netto al mese, perché si pagano una volta sola.</p>
    </section>`;
}

function render() {
  $("contratto-nota").textContent = v.contratto === "concordato"
    ? "L'affitto non può superare il tetto degli accordi del comune. Cedolare al 10%: la manovra 2027 la porta al 5% per i contratti firmati nel 2027 (1% se l'inquilino ha meno di 36 anni), ma al 23 dicembre 2026 manca il voto del Senato. Se passa, scrivi 5."
    : "Cedolare al 21%. Cambiando contratto si aggiornano cedolare e IMU.";
  if (v.tan == null) { $("risultati").innerHTML = messaggio("Scrivi il tasso del mutuo."); return; }
  $("risultati").innerHTML = riquadroCifre()
    + (v.prezzo && v.affitto ? riquadroNetto() + riquadroRendimento() : messaggio("Scrivi prezzo e affitto per vedere quanto ti resta al mese."));
}
function riempiModulo() {
  TESTI.forEach(scriviNumero);
  MENU.forEach((id) => { $(id).value = v[id]; });
}
function aggiorna() { salva(); render(); }

/* ---------- Eventi ---------- */
$("modulo").addEventListener("submit", (e) => e.preventDefault());
TESTI.forEach((id) => {
  $(id).addEventListener("input", () => { v[id] = leggiNumero($(id).value, èDecimale(id)); aggiorna(); });
  $(id).addEventListener("change", () => scriviNumero(id));
});
MENU.forEach((id) => $(id).addEventListener("change", () => {
  if (id === "anticipoIn" && v.prezzo) {
    const anticipo = anticipoPer(v.prezzo);
    v.anticipo = $(id).value === "perc" ? Math.round(anticipo / v.prezzo * 10000) / 100 : Math.round(anticipo);
  }
  v[id] = $(id).value;
  if (id === "contratto") Object.assign(v, CONTRATTI[v.contratto]);
  riempiModulo();
  aggiorna();
}));
$("ripristina").addEventListener("click", () => {
  v = { ...PREDEFINITI };
  $("casa").hidden = true;
  riempiModulo();
  aggiorna();
});

// Arrivo dal calcolatore di mutuo (?da=mutuo): riprendo casa, anticipo, tasso e spese
function prendiDalMutuo() {
  const m = leggiMemoria("mutuo.valori");
  DA_MUTUO.forEach((id) => { if (id in m) v[id] = m[id]; });
  if (m.tan != null) v.tan = m.tan;
  $("casa").textContent = "Ho ripreso casa e mutuo dal calcolatore di mutuo. "
    + (v.uso === "prima" ? "Lì hai scelto prima casa: se la compri solo per affittarla, imposte e tasso sono più alti. Controlla il tasso e le agevolazioni nelle spese di acquisto." : "Controlla l'affitto.");
  $("casa").hidden = false;
}

// Arrivo da una casa della lista (?casa=id): prendo prezzo e venditore dalla scheda
async function caricaCasa(id) {
  const { data, error } = await db.from("case_vendita").select("titolo, prezzo, prezzo_tipo, venditore").eq("id", id).maybeSingle();
  if (error || !data?.prezzo) {
    $("load-error").textContent = "Non riesco a leggere il prezzo di questa casa: scrivilo tu.";
    return;
  }
  v.prezzo = Number(data.prezzo);
  v.venditore = data.venditore === "privato" ? "privato" : "costruttore";
  v.agenzia = 0; // case vendute senza agenzia
  v.rendita = null;
  const parziale = { da: " Il prezzo è quello di partenza.", stima: " Il prezzo è una stima." }[data.prezzo_tipo] || "";
  $("casa").textContent = `Calcolo per: ${data.titolo}.${parziale} L'affitto è da scrivere: controlla quanto chiedono in zona.`;
  $("casa").hidden = false;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  const parametri = new URLSearchParams(location.search);
  const casa = Number(parametri.get("casa"));
  if (casa) await caricaCasa(casa);
  else if (parametri.get("da") === "mutuo") prendiDalMutuo();
  // Ricaricando la pagina restano le modifiche fatte a mano
  if (location.search) history.replaceState(null, "", "rendimento.html");
  salva();
  riempiModulo();
  render();
})();
