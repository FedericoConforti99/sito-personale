// Strisce: legge public.strisce_giocate (RLS: solo le proprie righe, sola lettura).
// Le righe le scrive la ricerca del mercoledì; la domenica arrivano i gol e l'esito si calcola nel database.
const LEGHE = {
  I1: "Serie A", I2: "Serie B", E0: "Premier League", E1: "Championship", E2: "League One", E3: "League Two", EC: "National League",
  SC0: "Scozia, Premiership", SC1: "Scozia, Championship", SC2: "Scozia, League One", SC3: "Scozia, League Two",
  SP1: "LaLiga", SP2: "LaLiga 2", D1: "Bundesliga", D2: "2. Bundesliga", F1: "Ligue 1", F2: "Ligue 2",
  N1: "Olanda", B1: "Belgio", P1: "Portogallo", T1: "Turchia", G1: "Grecia", AUT: "Austria", SWZ: "Svizzera", DNK: "Danimarca",
  NOR: "Norvegia", SWE: "Svezia", IRL: "Irlanda", JPN: "Giappone", MEX: "Messico", ARG: "Argentina", BRA: "Brasile",
};
const nomeLega = (l) => LEGHE[l] || l;
const eMulti = (m) => /^mg\d\d$/.test(m);
const intervallo = (m) => `${m[2]}-${m[3]}`;
const TIPI = { esito: "Esito (1X, 12, X2)", gol: "Gol (over, under, gol)", multigol: "Multigol" };
const tipo = (m) => (eMulti(m) ? "multigol" : ["1X", "12", "X2"].includes(m) ? "esito" : "gol");
const MERCATI = {
  over15: "Over 1,5", under15: "Under 1,5", over25: "Over 2,5", under25: "Under 2,5",
  over35: "Over 3,5", under35: "Under 3,5", gg: "Gol (segnano entrambe)", ng: "No gol",
};
const EVENTI = {
  vittoria: "non vince", pareggio: "non pareggia", sconfitta: "non perde",
  over15: "non fa Over 1,5", under15: "non fa Under 1,5", over25: "non fa Over 2,5", under25: "non fa Under 2,5",
  over35: "non fa Over 3,5", under35: "non fa Under 3,5", gg: "non fa Gol", ng: "non fa No gol",
};
const ESITI = { in_attesa: "Da giocare", presa: "✓ Presa", persa: "✗ Persa", annullata: "Annullata" };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => (/^https:\/\//i.test(u || "") ? u : "");
const dec = (n) => Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TZ = "Europe/Rome";
const giorno = (iso) => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const ora = (iso) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dataLunga = (d) => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const perche = (m) => `${m.squadra} ${eMulti(m.evento) ? `resta sempre tra ${m.evento[2]} e ${m.evento[3]} gol totali` : EVENTI[m.evento] || m.evento} da ${m.partite} partite`;
const COSA = {
  vittoria: "ha vinto", pareggio: "ha pareggiato", sconfitta: "ha perso", gg: "hanno segnato entrambe", ng: "non hanno segnato entrambe",
  over15: "c'è stato Over 1,5", under15: "c'è stato Under 1,5", over25: "c'è stato Over 2,5", under25: "c'è stato Under 2,5",
  over35: "c'è stato Over 3,5", under35: "c'è stato Under 3,5",
};
const cosa = (e) => (eMulti(e) ? `il totale dei gol è uscito dall'intervallo ${intervallo(e)},` : COSA[e] || e);

function giocata(r) {
  if (r.mercato === "1X") return `${r.casa} vince o pareggia (1X)`;
  if (r.mercato === "X2") return `${r.ospite} vince o pareggia (X2)`;
  if (r.mercato === "12") return "Niente pareggio (12)";
  if (eMulti(r.mercato)) return `Multigol ${intervallo(r.mercato)}`;
  return MERCATI[r.mercato] || r.mercato;
}

// prese, giocate concluse e saldo con 1 € a giocata: solo quelle con una quota
function conti(righe) {
  const chiuse = righe.filter((r) => r.quota !== null).filter((r) => r.esito === "presa" || r.esito === "persa");
  const prese = chiuse.filter((r) => r.esito === "presa");
  return { chiuse: chiuse.length, prese: prese.length, saldo: prese.reduce((s, r) => s + Number(r.quota), 0) - chiuse.length };
}
const euro = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${dec(Math.abs(n))} €`;

// Dettagli delle strisce: file statici con soli risultati di campionato, uno per ricerca
const dettagli = {};
async function caricaDettagli(ricerca) {
  if (dettagli[ricerca]) return;
  try {
    const r = await fetch(`dati/strisce-${ricerca}.json`);
    dettagli[ricerca] = r.ok ? await r.json() : {};
  } catch (_) { dettagli[ricerca] = {}; }
}

const dataBreve = (d) => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "short" });
const partitaTesto = ([d, c, o, gc, go]) => `${dataBreve(d)}, ${esc(c)} ${gc}-${go} ${esc(o)}`;

function dettaglioMotivo(r, m) {
  const d = (dettagli[r.ricerca] || {})[`${r.lega}|${m.squadra}|${m.evento}`];
  if (!d) return "";
  const a = d.avversaria;
  return `<div class="st-motivo"><p><strong>${esc(perche(m))}.</strong>
    ${d.volte ? `In stagione ${esc(cosa(m.evento))} ${d.volte} ${d.volte === 1 ? "volta" : "volte"} su ${d.giocate}. L'ultima: ${partitaTesto(d.ultima_partita)}.` : `In questa stagione non è mai successo, in ${d.giocate} partite.`}</p>
    <p>Avversaria: nelle ${a.giocate} partite di ${esc(a.squadra)} la stessa scommessa sarebbe passata ${a.prese} volte (${Math.round(100 * a.prese / a.giocate)}%).</p>
    <p class="st-ultime-t">Ultime ${d.ultime.length} di ${esc(m.squadra)}</p>
    <ul class="st-ultime">${d.ultime.map((p) => `<li>${partitaTesto(p)}</li>`).join("")}</ul></div>`;
}

function dettaglioQuota(r) {
  if (r.quota === null) return "<p>Nessuna quota trovata: questa striscia non entra nei conti.</p>";
  const quando = new Date(r.quota_rilevata_il).toLocaleString("it-IT", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return `<p>Quota ${dec(r.quota)} su ${esc(r.bookmaker)}, vista il ${quando}. Per andare in pari dovrebbe passare almeno ${Math.ceil(100 / r.quota)} volte su 100.</p>`;
}

// riga comune a tutte le schede: cosa si punta, perché, quota a destra, esito e dettagli
function rigaStriscia({ titolo, sotto, quota, fonte, url, classe, esito, dettagli }) {
  const q = `${quota}<small>${esc(fonte)}</small>`, u = urlSicuro(url);
  return `<div class="st-giocata">
    <div class="st-cosa">${esc(titolo)}<small>${sotto}</small></div>
    ${u ? `<a class="st-quota" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${q}</a>` : `<span class="st-quota">${q}</span>`}
    ${esito ? `<span class="st-esito ${esc(classe || "")}">${esito}</span>` : "<span></span>"}
    ${dettagli ? `<details class="st-dett"><summary>Dettagli</summary>${dettagli}</details>` : ""}
  </div>`;
}
const attesa = (inizio) => (Date.now() > new Date(inizio).getTime() + 2 * 3600e3 ? "Da verificare" : "Da giocare");

function rigaGiocata(r) {
  const fonte = urlSicuro(r.risultato_url), c = r.quota !== null;
  return rigaStriscia({
    titolo: giocata(r), sotto: r.motivi.map((m) => esc(perche(m))).join("<br>"),
    quota: c ? dec(r.quota) : "–", fonte: c ? r.bookmaker : "quota non trovata", url: c ? r.quota_url : "",
    classe: r.esito, esito: r.esito === "in_attesa" ? attesa(r.inizio) : ESITI[r.esito],
    dettagli: r.motivi.map((m) => dettaglioMotivo(r, m)).join("") + dettaglioQuota(r) +
      (fonte ? `<p><a href="${esc(fonte)}" target="_blank" rel="noopener noreferrer">Fonte del risultato</a></p>` : ""),
  });
}

// strisce con quota e senza, in due elenchi con la stessa forma
function elenchi(righe, riga) {
  const con = righe.filter((r) => r.quota !== null), senza = righe.filter((r) => r.quota === null);
  if (!righe.length) return `<p class="muted">Nessuna striscia per questa scelta.</p>`;
  if (!con.length) return lista(senza, riga);
  return lista(con, riga) +
    (senza.length ? `<h3 class="st-titolo">Quota non trovata</h3><p class="muted st-sotto">${senza.length === 1 ? "1 striscia, fuori" : `${senza.length} strisce, fuori`} dal saldo</p>${lista(senza, riga)}` : "");
}

function lista(righe, riga = rigaGiocata) {
  const giorni = new Map();
  for (const r of righe) {
    const g = giorno(r.inizio), p = `${r.lega}|${r.casa}|${r.ospite}`;
    if (!giorni.has(g)) giorni.set(g, new Map());
    const partite = giorni.get(g);
    if (!partite.has(p)) partite.set(p, []);
    partite.get(p).push(r);
  }
  return `<div class="st-lista">${[...giorni].map(([g, partite]) => `<h4 class="st-giorno">${esc(g.charAt(0).toUpperCase() + g.slice(1))}</h4>` +
    [...partite.values()].map((rr) => {
      const r = rr[0], finita = r.gol_casa !== null && r.gol_ospite !== null;
      return `<div class="st-partita"><span class="st-ora">${ora(r.inizio)}</span><div>
        <div class="st-squadre">${esc(r.casa)} ${finita ? `<span class="st-ris">${r.gol_casa}-${r.gol_ospite}</span>` : "–"} ${esc(r.ospite)}<small>${esc(nomeLega(r.lega))}</small></div>
        ${rr.map(riga).join("")}</div></div>`;
    }).join("")).join("")}</div>`;
}

const tile = (t, v, s) => `<div class="st-tile"><span>${t}</span><strong>${v}</strong><small>${s}</small></div>`;

let tutte = [], fLega = "", fTipo = "";

// riepilogo per tipo di giocata e per campionato, su tutto lo storico
function riepilogo(righe) {
  const tab = (titolo, chiavi, nome, di) => {
    const r = chiavi.map((k) => [nome(k), conti(righe.filter((x) => di(x) === k))]).filter(([, c]) => c.chiuse);
    return r.length ? `<div class="table-wrap"><table class="st-tab"><thead><tr><th>${titolo}</th><th>Prese</th><th>Saldo</th></tr></thead><tbody>${r.map(([n, c]) =>
      `<tr><td>${esc(n)}</td><td>${c.prese} su ${c.chiuse}</td><td>${euro(c.saldo)}</td></tr>`).join("")}</tbody></table></div>` : "";
  };
  const t = tab("Tipo di scommessa", Object.keys(TIPI), (k) => TIPI[k], (x) => tipo(x.mercato)) +
    tab("Campionato", Object.keys(LEGHE), nomeLega, (x) => x.lega);
  return t ? `<h3 class="st-titolo">Com'è andata finora</h3><div class="st-tabelle">${t}</div>` : "";
}

function disegna() {
  const box = document.getElementById("contenuto");
  if (!tutte.length) { box.innerHTML = `<p class="muted">Ancora nessuna ricerca salvata.</p>`; return; }
  const ricerche = [...new Set(tutte.map((r) => r.ricerca))].sort().reverse();
  const di = (d) => tutte.filter((r) => r.ricerca === d);
  const ultima = di(ricerche[0]), u = conti(ultima), t = conti(tutte);
  const conQuota = ultima.filter((r) => r.quota !== null);
  const aperte = conQuota.filter((r) => r.esito === "in_attesa").length;
  const leghe = Object.keys(LEGHE).filter((l) => ultima.some((r) => r.lega === l));
  const mostra = ultima.filter((r) => (!fLega || r.lega === fLega) && (!fTipo || tipo(r.mercato) === fTipo));
  const opz = (v, n, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(n)}</option>`;
  box.innerHTML = `<div class="st-tiles">
      ${tile("Questa settimana", u.chiuse ? `${u.prese} su ${u.chiuse}` : conQuota.length, u.chiuse ? `indovinate${aperte ? `, ${aperte} in attesa` : ""}` : "scommesse in attesa")}
      ${tile("Dall'inizio", t.chiuse ? `${t.prese} su ${t.chiuse}` : "–", t.chiuse ? `indovinate (${Math.round(100 * t.prese / t.chiuse)}%)` : "prima verifica domenica")}
      ${tile("Saldo", t.chiuse ? euro(t.saldo) : "–", "con 1 € a scommessa")}
    </div>
    <h3 class="st-titolo">Esiti e gol della settimana</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(ricerche[0])}, ${leghe.length} campionati con partite e strisce</p>
    <div class="st-filtri">
      <label>Campionato<select id="f-lega">${opz("", "Tutti", fLega)}${leghe.map((l) => opz(l, nomeLega(l), fLega)).join("")}</select></label>
      <label>Tipo di scommessa<select id="f-tipo">${opz("", "Tutte", fTipo)}${Object.entries(TIPI).map(([k, n]) => opz(k, n, fTipo)).join("")}</select></label>
    </div>
    ${elenchi(mostra, rigaGiocata)}
    ${riepilogo(tutte)}
    ${ricerche.length > 1 ? `<h3 class="st-titolo">Settimane precedenti</h3>` + ricerche.slice(1).map((d) => {
      const c = conti(di(d));
      return `<details class="st-passata" data-ricerca="${esc(d)}"><summary>${dataLunga(d)}<span>${c.prese} su ${c.chiuse} · ${euro(c.saldo)}</span></summary><div></div></details>`;
    }).join("") : ""}`;
  document.getElementById("f-lega").onchange = (e) => { fLega = e.target.value; disegna(); document.getElementById("f-lega").focus(); };
  document.getElementById("f-tipo").onchange = (e) => { fTipo = e.target.value; disegna(); document.getElementById("f-tipo").focus(); };
  // le settimane passate si disegnano solo quando si aprono
  box.querySelectorAll("details[data-ricerca]").forEach((el) => el.addEventListener("toggle", async () => {
    if (!el.open || el.dataset.pronta) return;
    el.dataset.pronta = "1";
    await caricaDettagli(el.dataset.ricerca);
    el.lastElementChild.innerHTML = lista(di(el.dataset.ricerca));
  }));
}

// Supabase restituisce al massimo 1000 righe per volta
async function leggiTutto() {
  const righe = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await db.from("strisce_giocate")
      .select("id, ricerca, lega, casa, ospite, inizio, mercato, quota, bookmaker, quota_url, quota_rilevata_il, motivi, risultato_url, gol_casa, gol_ospite, esito")
      .order("inizio").order("id").range(da, da + 999);
    if (error) throw error;
    righe.push(...data);
    if (data.length < 1000) return righe;
  }
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  try {
    tutte = await leggiTutto();
    if (tutte.length) await caricaDettagli(tutte.reduce((m, r) => (r.ricerca > m ? r.ricerca : m), ""));
    disegna();
  }
  catch (e) { console.error(e); document.getElementById("errore").textContent = "Non riesco a leggere le strisce. Ricarica la pagina."; }
})();
