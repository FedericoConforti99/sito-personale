// Cartellini e arbitri: file statici dati/cartellini-<data>.json, solo statistiche pubbliche di campionato.
// Usa le funzioni di strisce.js (esc, nomeLega, giorno, ora, dataBreve, dec).
const SEZIONI = { "esiti-gol": "contenuto", "primi-tempi": "sez-primi-tempi", cartellini: "sez-cartellini", arbitri: "sez-arbitri" };
let cart = null, cLega = "", cCosa = "gialli", aLega = "";
const COSE = { gialli: "Gialli nella partita", gialli_squadra: "Gialli della squadra", rossi: "Nessun rosso" };

const dec1 = (n) => (n === null ? "–" : Number(n).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const rossiTesto = (n) => (n === 0 ? "nessun rosso" : n === 1 ? "1 rosso" : `${n} rossi`);

function testoStriscia(x) {
  if (x.cosa === "rossi") return x.verso === "massimo" ? `Nessun rosso da ${x.partite} partite` : `Almeno un rosso da ${x.partite} partite`;
  const di = x.cosa === "gialli_squadra" ? " della squadra" : "";
  const gialli = x.linea === 1 ? "giallo" : "gialli";
  return `${x.verso === "almeno" ? "Almeno" : "Al massimo"} ${x.linea} ${gialli}${di} da ${x.partite} partite`;
}

// la scommessa che la striscia continui: sui cartellini non c'è ancora una fonte con le quote
function scommessaCart(x) {
  if (x.cosa === "rossi") return x.verso === "massimo" ? "Nessun cartellino rosso" : "Almeno un cartellino rosso";
  return `${x.verso === "almeno" ? `Over ${x.linea - 1},5` : `Under ${x.linea},5`} gialli${x.cosa === "gialli_squadra" ? ` di ${x.nome}` : ""}`;
}

const ultimeCart = (uu) => `<p class="st-ultime-t">Ultime ${uu.length} partite</p><ul class="st-ultime">${uu.map(([d, c, o, gc, go, rc, ro]) =>
  `<li>${dataBreve(d)}, ${esc(c)}–${esc(o)}: ${gc + go} gialli (${gc}+${go})${rc + ro ? `, ${rossiTesto(rc + ro)}` : ""}</li>`).join("")}</ul>`;

// porta una striscia alla forma usata da lista(): partita, quota e ordine per orario
const perLista = (righe) => righe.map((x) => ({ ...x, ...x.partita, quota: x.quota ? x.quota.quota : null, fonteQuota: x.quota, gol_casa: null, gol_ospite: null }))
  .sort((a, b) => a.inizio.localeCompare(b.inizio) || a.casa.localeCompare(b.casa));
const ESITI_STRISCIA = { continua: ["presa", ESITI.presa], interrotta: ["persa", ESITI.persa], non_vale: ["", "Non capitato"] };
function esitoStriscia(x) {
  const [classe, esito] = ESITI_STRISCIA[x.esito] || ["", attesa(x.inizio)];
  return { classe, esito };
}
const quotaStriscia = (x, manca = "quota non trovata") => ({ quota: x.quota === null ? "–" : dec(x.quota), fonte: x.quota === null ? manca : x.fonteQuota.bookmaker, url: x.quota === null ? "" : x.fonteQuota.url });

function rigaCart(x) {
  const chi = x.chi === "arbitro" ? `Arbitra ${x.nome}` : x.nome;
  const f = x.finale;
  return rigaStriscia({
    titolo: scommessaCart(x),
    sotto: `${esc(chi)}: ${testoStriscia(x).replace(/^./, (c) => c.toLowerCase())}${f ? `<br>Partita finita con ${f[0] + f[1]} gialli e ${rossiTesto(f[2] + f[3])}` : ""}`,
    ...quotaStriscia(x), ...esitoStriscia(x), dettagli: ultimeCart(x.ultime),
  });
}

const rigaArbitro = (a) => rigaStriscia({
  titolo: `Arbitra ${a.nome}`, sotto: a.note ? `${rossiTesto(a.rossi).replace(/^./, (c) => c.toUpperCase())} nelle ultime ${a.note} partite` : "Nessuna partita precedente trovata",
  quota: dec1(a.gialli), fonte: "gialli a partita", dettagli: a.note ? ultimeCart(a.ultime) : "",
});

const scelta = (id, nome, voci, sel) => `<label>${nome}<select id="${id}">${voci.map(([v, n]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
const vociLeghe = (righe) => [["", "Tutti"], ...Object.keys(LEGHE).filter((l) => righe.some((r) => r.lega === l)).map((l) => [l, nomeLega(l)])];
function collega(id, fn) {
  document.getElementById(id).onchange = (e) => { fn(e.target.value); document.getElementById(id).focus(); };
}

function disegnaCartellini() {
  const box = document.getElementById("sez-cartellini");
  const tutte = cart.strisce.filter((x) => x.chi === "squadra");
  const righe = tutte.filter((x) => x.cosa === cCosa && (!cLega || x.lega === cLega));
  const squadre = cart.squadre.filter((s) => !cLega || s.lega === cLega).slice(0, cLega ? 30 : 20);
  box.innerHTML = `<h3 class="st-titolo">Strisce di cartellini</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(cart.ricerca)}. Solo squadre con una partita in arrivo.</p>
    <div class="st-filtri">${scelta("c-cosa", "Cartellini", Object.entries(COSE), cCosa)}${scelta("c-lega", "Campionato", vociLeghe(cart.squadre), cLega)}</div>
    ${elenchi(perLista(righe), rigaCart)}
    <h3 class="st-titolo">Medie per squadra</h3>
    <p class="muted st-sotto">${cLega ? esc(nomeLega(cLega)) : "Le 20 squadre con più gialli a partita, in tutti i campionati"}, stagione in corso</p>
    <div class="table-wrap" style="margin-top:12px"><table class="st-tab"><thead><tr><th>Squadra</th><th>Gialli in partita</th><th>Suoi gialli</th><th>Suoi rossi</th></tr></thead><tbody>${squadre.map((s) =>
      `<tr><td>${esc(s.nome)}${cLega ? "" : ` <small class="muted">${esc(nomeLega(s.lega))}</small>`}</td><td>${dec(s.totale)}</td><td>${dec(s.gialli)}</td><td>${s.rossi} in ${s.partite}</td></tr>`).join("")}</tbody></table></div>`;
  collega("c-cosa", (v) => { cCosa = v; disegnaCartellini(); });
  collega("c-lega", (v) => { cLega = v; disegnaCartellini(); });
}

function disegnaArbitri() {
  const box = document.getElementById("sez-arbitri");
  const strisce = cart.strisce.filter((x) => x.chi === "arbitro");
  const di = (a) => strisce.filter((x) => x.nome === a.nome && x.lega === a.lega && x.partita.casa === a.partita.casa);
  const scelti = cart.arbitri.filter((a) => !aLega || a.lega === aLega);
  const con = scelti.flatMap(di), senza = scelti.filter((a) => !di(a).length);
  box.innerHTML = `<h3 class="st-titolo">Arbitri con una striscia</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(cart.ricerca)}</p>
    <div class="st-filtri">${scelta("a-lega", "Campionato", vociLeghe(cart.arbitri), aLega)}</div>
    ${elenchi(perLista(con), rigaCart)}
    ${senza.length ? `<h3 class="st-titolo">Altri arbitri designati</h3><p class="muted st-sotto">Senza strisce, con la media delle ultime 10 partite arbitrate</p>${lista(perLista(senza), rigaArbitro)}` : ""}`;
  collega("a-lega", (v) => { aLega = v; disegnaArbitri(); });
}

async function leggiUltimo(tipo) {
  const leggi = async (f) => {
    const r = await fetch(`dati/${f}`, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r.json();
  };
  const date = await leggi(`${tipo}-indice.json`);
  return leggi(`${tipo}-${date[0]}.json`);
}

async function caricaCartellini() {
  if (cart) return;
  cart = await leggiUltimo("cartellini");
  disegnaCartellini();
  disegnaArbitri();
}

async function vaiA() {
  const nome = SEZIONI[location.hash.slice(1)] ? location.hash.slice(1) : "esiti-gol";
  for (const [k, id] of Object.entries(SEZIONI)) document.getElementById(id).hidden = k !== nome;
  document.querySelectorAll("#schede a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${nome}`));
  window.scrollTo(0, 0);
  if (nome === "esiti-gol") return;
  try { await (nome === "primi-tempi" ? caricaPrimiTempi() : caricaCartellini()); } catch (e) {
    console.error(e);
    document.getElementById("errore").textContent = "Non riesco a leggere i dati. Ricarica la pagina.";
  }
}
window.addEventListener("hashchange", vaiA);
window.addEventListener("DOMContentLoaded", vaiA);
