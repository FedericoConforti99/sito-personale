// Strisce sui primi tempi: file statici dati/primitempi-<data>.json. Usa le funzioni di strisce.js e cartellini.js.
let pt = null, pTipo = "primo", pAmbito = "", pLega = "";
const PT_EVENTI = {
  vince1t: "vince sempre il primo tempo",
  nonperde1t: "non perde mai il primo tempo",
  perde1t: "perde sempre il primo tempo",
  nonvince1t: "non vince mai il primo tempo",
  pari1t: "sempre in parità all’intervallo",
  nonpari1t: "mai in parità all’intervallo",
  over15_1t: "almeno 2 gol nel primo tempo",
  over05_1t: "almeno un gol nel primo tempo",
  under05_1t: "nessun gol nel primo tempo",
  under15_1t: "al massimo un gol nel primo tempo",
  avanti_vince: "se è avanti all’intervallo, vince sempre",
  avanti_nonperde: "se è avanti all’intervallo, non perde mai",
  sotto_perde: "se è sotto all’intervallo, perde sempre",
  sotto_nonvince: "se è sotto all’intervallo, non vince mai",
};
const PT_TIPI = { primo: "Solo primo tempo", avanti: "Quando è avanti all’intervallo", sotto: "Quando è sotto all’intervallo" };
const PT_AMBITI = { "": "Tutti", tutte: "In casa e fuori", casa: "Solo in casa", trasferta: "Solo in trasferta" };
const ptTipo = (ev) => (ev.startsWith("avanti") ? "avanti" : ev.startsWith("sotto") ? "sotto" : "primo");

function ptEsito(x) {
  if (!x.esito) return `<span class="st-esito">${Date.now() > new Date(x.partita.inizio).getTime() + 2 * 3600e3 ? "Da verificare" : "Da giocare"}</span>`;
  const [c1, o1, c, o] = x.finale;
  const testo = { continua: "✓ Continua", interrotta: "✗ Interrotta", non_vale: "Situazione non capitata" }[x.esito];
  return `<span class="st-esito ${{ continua: "presa", interrotta: "persa" }[x.esito] || ""}">${testo} (${c1}-${o1}, finale ${c}-${o})</span>`;
}

function ptRiga(x) {
  const dove = { tutte: "", casa: "In casa ", trasferta: "In trasferta " }[x.ambito];
  const testo = `${dove}${PT_EVENTI[x.evento]}`.replace(/^./, (c) => c.toUpperCase());
  const volte = ptTipo(x.evento) === "primo" ? `da ${x.partite} partite` : `nelle ultime ${x.partite} volte`;
  const giocata = !x.giocata ? "Nessuna quota prima della partita: si può giocare solo dopo l’intervallo"
    : `Giocata: ${esc(x.giocata.replace(" 1T", ""))} primo tempo, ${x.quota ? `<a href="${esc(urlSicuro(x.quota.url) || "#")}" target="_blank" rel="noopener noreferrer"><strong>quota ${dec(x.quota.quota)}</strong> (${esc(x.quota.bookmaker)})</a>` : "quota non trovata"}`;
  return `<div class="ca-riga"><div class="ca-testa"><div><strong>${esc(x.nome)}</strong>
    <small>${esc(x.partita.casa)} – ${esc(x.partita.ospite)}, ${quando(x.partita)} · ${esc(nomeLega(x.lega))}</small></div>${ptEsito(x)}</div>
    <ul class="st-strisce"><li>${testo}, ${volte}</li><li class="muted">${giocata}. In media succede nel ${pt.medie[x.evento][x.ambito]}% dei casi.</li></ul>
    <details class="st-dett"><summary>Ultime ${x.ultime.length} partite contate</summary><ul class="st-ultime">${x.ultime.map(([d, c, o, c1, o1, gc, go]) =>
      `<li>${dataBreve(d)}, ${esc(c)}–${esc(o)}: ${c1}-${o1} all’intervallo, ${gc}-${go} finale</li>`).join("")}</ul>
      <p class="muted">${x.ultima ? `Ultima volta che non è andata così: ${dataLunga(x.ultima)}.` : "Dall’inizio della scorsa stagione è andata sempre così."}</p></details></div>`;
}

function disegnaPrimiTempi() {
  const righe = pt.strisce.filter((x) => ptTipo(x.evento) === pTipo && (!pAmbito || x.ambito === pAmbito) && (!pLega || x.lega === pLega));
  document.getElementById("sez-primi-tempi").innerHTML = `<h3 class="st-titolo">Strisce sui primi tempi</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(pt.ricerca)}. ${righe.length === 1 ? "1 striscia" : `${righe.length} strisce`}, dalla più lunga.</p>
    <div class="st-filtri">${scelta("p-tipo", "Tipo", Object.entries(PT_TIPI), pTipo)}${scelta("p-ambito", "Dove", Object.entries(PT_AMBITI), pAmbito)}${scelta("p-lega", "Campionato", vociLeghe(pt.strisce), pLega)}</div>
    ${righe.length ? `<div class="st-lista">${righe.map(ptRiga).join("")}</div>` : `<p class="muted">Nessuna striscia per questa scelta.</p>`}`;
  collega("p-tipo", (v) => { pTipo = v; disegnaPrimiTempi(); });
  collega("p-ambito", (v) => { pAmbito = v; disegnaPrimiTempi(); });
  collega("p-lega", (v) => { pLega = v; disegnaPrimiTempi(); });
}

async function caricaPrimiTempi() {
  if (pt) return;
  pt = await leggiUltimo("primitempi");
  disegnaPrimiTempi();
}
