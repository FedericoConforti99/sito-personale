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

// titolo: la scommessa, con il nome della squadra quando serve
function ptTitolo(x) {
  const g = (x.giocata || "").replace(" 1T", "");
  const chi = g.startsWith("1") ? x.casa : x.ospite;
  if (g === "12") return "Niente pareggio nel primo tempo (12)";
  if (g === "1X" || g === "X2") return `${g === "1X" ? x.casa : x.ospite} vince o pareggia il primo tempo (${g})`;
  if (g === "1" || g === "2") return `${chi} vince il primo tempo (${g})`;
  if (g === "X") return "Pareggio nel primo tempo (X)";
  if (g) return `${g} primo tempo`;
  const avv = x.nome === x.casa ? x.ospite : x.casa;
  return { avanti_vince: `${x.nome} vince, se è avanti all’intervallo`, avanti_nonperde: `${x.nome} vince o pareggia, se è avanti all’intervallo`,
    sotto_perde: `${avv} vince, se è avanti all’intervallo`, sotto_nonvince: `${avv} vince o pareggia, se è avanti all’intervallo` }[x.evento];
}

function ptRiga(x) {
  const dove = { tutte: "", casa: "in casa ", trasferta: "in trasferta " }[x.ambito];
  const volte = ptTipo(x.evento) === "primo" ? `da ${x.partite} partite` : `nelle ultime ${x.partite} volte`;
  return rigaStriscia({
    titolo: ptTitolo(x),
    sotto: `${esc(x.nome)}: ${dove}${PT_EVENTI[x.evento]}, ${volte}${x.finale ? `<br>Primo tempo finito ${x.finale[0]}-${x.finale[1]}` : ""}`,
    ...quotaStriscia(x, x.giocata ? "quota non trovata" : "solo dal vivo"), ...esitoStriscia(x),
    dettagli: `<p>In media, tra tutte le squadre, succede nel ${pt.medie[x.evento][x.ambito]}% dei casi. ${x.ultima ? `Per ${esc(x.nome)} l’ultima volta che non è andata così è il ${dataLunga(x.ultima)}.` : "Dall’inizio della scorsa stagione è andata sempre così."}</p>
      <p class="st-ultime-t">Ultime ${x.ultime.length} partite contate</p><ul class="st-ultime">${x.ultime.map(([d, c, o, c1, o1, gc, go]) =>
      `<li>${dataBreve(d)}, ${esc(c)}–${esc(o)}: ${c1}-${o1} all’intervallo, ${gc}-${go} finale</li>`).join("")}</ul>`,
  });
}

function disegnaPrimiTempi() {
  const righe = pt.strisce.filter((x) => ptTipo(x.evento) === pTipo && (!pAmbito || x.ambito === pAmbito) && (!pLega || x.lega === pLega));
  const ptLista = perLista(righe).map((x) => (x.finale ? { ...x, gol_casa: x.finale[2], gol_ospite: x.finale[3] } : x));
  document.getElementById("sez-primi-tempi").innerHTML = `<h3 class="st-titolo">Strisce sui primi tempi</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(pt.ricerca)}. ${righe.length === 1 ? "1 striscia" : `${righe.length} strisce`}${pTipo === "primo" ? "" : ". Si possono giocare solo dopo l’intervallo, quindi non c’è una quota prima della partita"}.</p>
    <div class="st-filtri">${scelta("p-tipo", "Tipo", Object.entries(PT_TIPI), pTipo)}${scelta("p-ambito", "Dove", Object.entries(PT_AMBITI), pAmbito)}${scelta("p-lega", "Campionato", vociLeghe(pt.strisce), pLega)}</div>
    ${!righe.length || pTipo === "primo" ? elenchi(ptLista, ptRiga) : lista(ptLista, ptRiga)}`;
  collega("p-tipo", (v) => { pTipo = v; disegnaPrimiTempi(); });
  collega("p-ambito", (v) => { pAmbito = v; disegnaPrimiTempi(); });
  collega("p-lega", (v) => { pLega = v; disegnaPrimiTempi(); });
}

async function caricaPrimiTempi() {
  if (pt) return;
  pt = await leggiUltimo("primitempi");
  disegnaPrimiTempi();
}
