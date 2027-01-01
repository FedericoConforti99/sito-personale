// Cartellini e arbitri: file statici dati/cartellini-<data>.json, solo statistiche pubbliche di campionato.
// Usa le funzioni di strisce.js (esc, nomeLega, giorno, ora, dataBreve, dec).
const SEZIONI = { giocate: "contenuto", "primi-tempi": "sez-primi-tempi", cartellini: "sez-cartellini", arbitri: "sez-arbitri" };
let cart = null, cLega = "", cCosa = "gialli", aLega = "";
const COSE = { gialli: "Gialli nella partita", gialli_squadra: "Gialli della squadra", rossi: "Nessun rosso" };

const dec1 = (n) => (n === null ? "–" : Number(n).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const quando = (p) => `${giorno(p.inizio)}, ${ora(p.inizio)}`;
const rossiTesto = (n) => (n === 0 ? "nessun rosso" : n === 1 ? "1 rosso" : `${n} rossi`);

function testoStriscia(x) {
  if (x.cosa === "rossi") return x.verso === "massimo" ? `Nessun rosso da ${x.partite} partite` : `Almeno un rosso da ${x.partite} partite`;
  const di = x.cosa === "gialli_squadra" ? " della squadra" : "";
  const gialli = x.linea === 1 ? "giallo" : "gialli";
  return `${x.verso === "almeno" ? "Almeno" : "Al massimo"} ${x.linea} ${gialli}${di} da ${x.partite} partite`;
}

// la giocata che la striscia continui: sui cartellini non c'è ancora una fonte con le quote
function giocataCart(x) {
  const rosso = x.cosa === "rossi";
  const cosa = rosso ? (x.verso === "massimo" ? "nessun rosso" : "almeno un rosso")
    : `${x.verso === "almeno" ? `Over ${x.linea - 1},5` : `Under ${x.linea},5`} gialli${x.cosa === "gialli_squadra" ? ` ${esc(x.nome)}` : ""}`;
  return `Giocata: ${cosa}, ${x.quota ? `quota ${dec(x.quota.quota)} (${esc(x.quota.bookmaker)})` : "quota non trovata"}`;
}

function esitoCart(x) {
  if (!x.esito) return `<span class="st-esito">${Date.now() > new Date(x.partita.inizio).getTime() + 2 * 3600e3 ? "Da verificare" : "Da giocare"}</span>`;
  const [gc, go, rc, ro] = x.finale;
  return `<span class="st-esito ${x.esito === "continua" ? "presa" : "persa"}">${x.esito === "continua" ? "✓ Continua" : "✗ Interrotta"} (${gc + go} gialli, ${rossiTesto(rc + ro)})</span>`;
}

const ultimeCart = (uu) => `<details class="st-dett"><summary>Ultime ${uu.length} partite</summary><ul class="st-ultime">${uu.map(([d, c, o, gc, go, rc, ro]) =>
  `<li>${dataBreve(d)}, ${esc(c)}–${esc(o)}: ${gc + go} gialli (${gc}+${go})${rc + ro ? `, ${rossiTesto(rc + ro)}` : ""}</li>`).join("")}</ul></details>`;

const scelta = (id, nome, voci, sel) => `<label>${nome}<select id="${id}">${voci.map(([v, n]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
const vociLeghe = (righe) => [["", "Tutti"], ...Object.keys(LEGHE).filter((l) => righe.some((r) => r.lega === l)).map((l) => [l, nomeLega(l)])];
function collega(id, fn) {
  document.getElementById(id).onchange = (e) => { fn(e.target.value); document.getElementById(id).focus(); };
}

function disegnaCartellini() {
  const box = document.getElementById("sez-cartellini");
  const tutte = cart.strisce.filter((x) => x.chi === "squadra");
  const righe = tutte.filter((x) => x.cosa === cCosa && (!cLega || x.lega === cLega)).sort((a, b) => b.partite - a.partite);
  const squadre = cart.squadre.filter((s) => !cLega || s.lega === cLega).slice(0, cLega ? 30 : 20);
  box.innerHTML = `<h3 class="st-titolo">Strisce di cartellini</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(cart.ricerca)}. Solo squadre con una partita in arrivo.</p>
    <div class="st-filtri">${scelta("c-cosa", "Cartellini", Object.entries(COSE), cCosa)}${scelta("c-lega", "Campionato", vociLeghe(cart.squadre), cLega)}</div>
    ${righe.length ? `<div class="st-lista">${righe.map((x) => `<div class="ca-riga"><div class="ca-testa"><div><strong>${esc(x.nome)}: ${testoStriscia(x).replace(/^./, (c) => c.toLowerCase())}</strong>
      <small>${esc(x.partita.casa)} – ${esc(x.partita.ospite)}, ${quando(x.partita)} · ${esc(nomeLega(x.lega))}</small></div>${esitoCart(x)}</div><p class="muted st-sotto">${giocataCart(x)}</p>${ultimeCart(x.ultime)}</div>`).join("")}</div>`
      : `<p class="muted">Nessuna striscia per questa scelta.</p>`}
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
  const righe = cart.arbitri.filter((a) => !aLega || a.lega === aLega).map((a) => ({ ...a, s: di(a) }));
  const riga = (a) => `<div class="ca-riga"><div class="ca-testa"><div><strong>${esc(a.nome)}</strong>
      <small>Arbitra ${esc(a.partita.casa)} – ${esc(a.partita.ospite)}, ${quando(a.partita)} · ${esc(nomeLega(a.lega))}</small></div>
      <div class="ca-num">${dec1(a.gialli)}<small>gialli a partita</small></div></div>
      ${a.s.length ? `<ul class="st-strisce">${a.s.map((x) => `<li>${testoStriscia(x)} ${x.esito ? esitoCart(x) : ""}<br><span class="muted">${giocataCart(x)}</span></li>`).join("")}</ul>` : ""}
      ${a.note ? ultimeCart(a.ultime) : `<p class="muted st-sotto">Nessuna partita precedente trovata.</p>`}</div>`;
  const con = righe.filter((a) => a.s.length).sort((a, b) => Math.max(...b.s.map((x) => x.partite)) - Math.max(...a.s.map((x) => x.partite)));
  const senza = righe.filter((a) => !a.s.length);
  box.innerHTML = `<h3 class="st-titolo">Arbitri con una striscia</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(cart.ricerca)}. La media riguarda le ultime 10 partite arbitrate.</p>
    <div class="st-filtri">${scelta("a-lega", "Campionato", vociLeghe(cart.arbitri), aLega)}</div>
    ${con.length ? `<div class="st-lista">${con.map(riga).join("")}</div>` : `<p class="muted">Nessuna striscia per questa scelta.</p>`}
    ${senza.length ? `<h3 class="st-titolo">Altri arbitri designati</h3><p class="muted st-sotto">Da chi ammonisce di più</p><div class="st-lista">${senza.map(riga).join("")}</div>` : ""}`;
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
  const nome = SEZIONI[location.hash.slice(1)] ? location.hash.slice(1) : "giocate";
  for (const [k, id] of Object.entries(SEZIONI)) document.getElementById(id).hidden = k !== nome;
  document.querySelectorAll("#schede a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${nome}`));
  window.scrollTo(0, 0);
  if (nome === "giocate") return;
  try { await (nome === "primi-tempi" ? caricaPrimiTempi() : caricaCartellini()); } catch (e) {
    console.error(e);
    document.getElementById("errore").textContent = "Non riesco a leggere i dati. Ricarica la pagina.";
  }
}
window.addEventListener("hashchange", vaiA);
window.addEventListener("DOMContentLoaded", vaiA);
