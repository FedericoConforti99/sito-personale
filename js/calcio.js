// Pagina Calcio: legge la tabella public.calcio_partite (RLS: solo il tuo utente).
// I dati arrivano dalla Edge Function "calcio-dati" (CSV pubblici di football-data.co.uk)
// e vengono salvati nella tabella con la sessione dell'utente.
// Il modello statistico è in js/calcio-modello.js.

const M = window.CalcioModello;
const LEGHE = [
  { id: "I1", nome: "Serie A" },
  { id: "E0", nome: "Premier League" },
  { id: "SP1", nome: "LaLiga" },
  { id: "D1", nome: "Bundesliga" },
  { id: "F1", nome: "Ligue 1" },
];
const AGGIORNA_DOPO_ORE = 12;
const PROVA = { id: "under", dal: "2026-12-21" };  // strategia in prova e da quando si registra
let giocateProva = [];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (p) => (p === null || p === undefined || isNaN(p) ? "–" : Math.round(p * 100) + "%");
const dec = (x, n = 2) => (x === null || x === undefined || isNaN(x) ? "–" : Number(x).toFixed(n).replace(".", ","));
const oggi = () => new Date().toISOString().slice(0, 10);

let utente = null;
let tutte = [];            // tutte le righe della stagione
let lega = localStorage.getItem("calcio.lega") || "I1";
const cacheModelli = {};   // lega -> modello stimato
const cacheStorico = {};
const cachePassate = {};   // lega -> previsioni "di allora" delle partite giocate   // lega -> come sono andate le alternative nelle partite incerte

function stagioneCorrente(d = new Date()) {
  const y = d.getUTCFullYear() % 100;
  const inizio = d.getUTCMonth() >= 6 ? y : y - 1;
  const p = (n) => String((n + 100) % 100).padStart(2, "0");
  return p(inizio) + p(inizio + 1);
}

function dataBreve(iso) {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
}

const partiteLega = (l = lega) => tutte.filter((p) => p.lega === l);
function modello(l = lega) {
  if (!cacheModelli[l]) cacheModelli[l] = M.stima(partiteLega(l), oggi());
  return cacheModelli[l];
}
function storico(l = lega) {
  if (!cacheStorico[l]) cacheStorico[l] = M.storicoIncerte(partiteLega(l), 40);
  return cacheStorico[l];
}
function nomeLega(id) { return (LEGHE.find((x) => x.id === id) || {}).nome || id; }

/* ---------------- Dati ---------------- */

async function leggiTabella() {
  const righe = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await db.from("calcio_partite").select("*")
      .eq("stagione", stagioneCorrente()).order("data").range(da, da + 999);
    if (error) throw error;
    righe.push(...data);
    if (data.length < 1000) break;
  }
  tutte = righe.map((r) => ({ ...r,
    xg_casa: r.xg_casa === null ? null : Number(r.xg_casa), xg_ospite: r.xg_ospite === null ? null : Number(r.xg_ospite),
    quota_1: r.quota_1 && Number(r.quota_1), quota_x: r.quota_x && Number(r.quota_x), quota_2: r.quota_2 && Number(r.quota_2),
    quota_over25: r.quota_over25 && Number(r.quota_over25), quota_under25: r.quota_under25 && Number(r.quota_under25) }));
  Object.keys(cacheModelli).forEach((k) => delete cacheModelli[k]);
  Object.keys(cacheStorico).forEach((k) => delete cacheStorico[k]);
  Object.keys(cachePassate).forEach((k) => delete cachePassate[k]);
}

function ultimoAggiornamento() {
  let max = null;
  tutte.forEach((p) => { if (!max || p.aggiornato_il > max) max = p.aggiornato_il; });
  return max ? new Date(max) : null;
}

async function aggiornaDati() {
  const bottone = $("aggiorna");
  bottone.disabled = true;
  $("stato").textContent = "Scarico i risultati più recenti…";
  try {
    const { data, error } = await db.functions.invoke("calcio-dati");
    if (error) throw error;
    const adesso = new Date().toISOString();
    const visti = new Set();
    const righe = (data.partite || []).filter((p) => {
      const k = `${p.lega}|${p.data}|${p.casa}|${p.ospite}`;
      if (visti.has(k)) return false;
      visti.add(k); return true;
    }).map((p) => ({ ...p, user_id: utente.id, aggiornato_il: adesso }));
    for (let i = 0; i < righe.length; i += 500) {
      const { error: e2 } = await db.from("calcio_partite")
        .upsert(righe.slice(i, i + 500), { onConflict: "user_id,lega,data,casa,ospite" });
      if (e2) throw e2;
    }
    await leggiTabella();
    try { await registraProva(); } catch (e) { /* la prova non blocca l'aggiornamento */ }
    if (data.errori && data.errori.length) $("errore").textContent = "Alcuni file non sono arrivati: " + data.errori.join("; ");
  } catch (e) {
    $("errore").textContent = "Aggiornamento non riuscito: " + (e.message || e);
  } finally {
    bottone.disabled = false;
    mostraStato();
  }
}

// Strategia in prova: blocca le giocate delle partite non ancora iniziate, con
// probabilità e quota di adesso. Le righe già salvate non cambiano più.
function oraInglese() {
  return new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
}
async function registraProva() {
  const st = M.STRATEGIE.find((x) => x.id === PROVA.id);
  const oggiS = oggi(), ora = oraInglese();
  const righe = [];
  LEGHE.forEach((l) => {
    if (!partiteLega(l.id).some((p) => p.giocata)) return;
    const mod = modello(l.id);
    partiteLega(l.id).forEach((p) => {
      if (p.giocata || p.data < PROVA.dal || p.data < oggiS) return;
      if (p.data === oggiS && p.ora && p.ora <= ora) return; // già iniziata (orari inglesi)
      const pr = M.prevedi(mod, p.casa, p.ospite);
      const g = st.regola(M.giocate(pr, p), { pr, partita: p });
      if (g) righe.push({ strategia: st.id, lega: l.id, data: p.data, casa: p.casa, ospite: p.ospite,
        giocata: g.chiave, nome: g.nome, p: Math.round(g.p * 10000) / 10000, quota: g.quota, user_id: utente.id });
    });
  });
  if (righe.length) {
    await db.from("calcio_prova").upsert(righe, { onConflict: "user_id,strategia,lega,data,casa,ospite", ignoreDuplicates: true });
  }
  const { data } = await db.from("calcio_prova").select("*").eq("strategia", PROVA.id).order("data");
  giocateProva = (data || []).map((r) => ({ ...r, p: Number(r.p), quota: Number(r.quota) }));
}

function boxProva() {
  const st = M.STRATEGIE.find((x) => x.id === PROVA.id);
  const chiusi = [], attesa = [];
  giocateProva.forEach((r) => {
    const p = tutte.find((x) => x.lega === r.lega && x.data === r.data && x.casa === r.casa && x.ospite === r.ospite);
    if (p && p.giocata) {
      const g = M.giocate({ uno: 0, x: 0, due: 0, unoX: 0, xDue: 0, unoDue: 0, over: {}, under: {}, gg: 0, segnaCasa: 0, segnaOspite: 0 }, p).find((x) => x.chiave === r.giocata);
      chiusi.push({ r, p, ok: g.esito(p.gol_casa, p.gol_ospite) });
    } else attesa.push({ r });
  });
  const prese = chiusi.filter((c) => c.ok).length;
  const profitto = chiusi.reduce((s, c) => s + (c.ok ? c.r.quota - 1 : -1), 0);
  // come sarebbe andata nella stagione fino a oggi (tutti e 5 i campionati, previsioni "di allora")
  let simN = 0, simW = 0, simP = 0;
  const perG = {};
  LEGHE.forEach((l) => {
    const v = M.valutaStrategia(passate(l.id), st.regola);
    simN += v.giocate; simW += v.vinte; simP += v.profitto;
    v.scelte.forEach((c) => { if (c.g) (perG[c.s.giornata] = perG[c.s.giornata] || []).push({ ...c, lega: l.id }); });
  });
  let cumulato = 0;
  const righeG = Object.keys(perG).map(Number).sort((a, b) => a - b).map((g) => {
    const cs = perG[g];
    const prese_ = cs.filter((c) => c.ok).length;
    const guad = cs.reduce((s, c) => s + (c.ok ? c.g.quota - 1 : -1), 0);
    cumulato += guad;
    return { g, cs, prese_, guad, cum: cumulato };
  });
  const passateHtml = righeG.length ? `
    <h4 class="cl-sotto">Le giornate passate, simulate (1 € a giocata)</h4>
    <div class="table-wrap"><table class="cl-tab">
      <thead><tr><th>Giornata</th><th class="n">Giocate</th><th class="n">Prese</th><th class="n">Guadagno</th><th class="n">Totale</th></tr></thead>
      <tbody>${righeG.map((r) => `<tr><td>${r.g}</td><td class="n">${r.cs.length}</td><td class="n">${r.prese_}</td><td class="n ${r.guad >= 0 ? "pos" : "neg"}">${euro(r.guad)}</td><td class="n"><b>${euro(r.cum)}</b></td></tr>`).join("")}</tbody>
    </table></div>
    ${righeG.slice().reverse().map((r) => `<details class="cl-strat-g"><summary><b>Giornata ${r.g}</b><span>${r.prese_}/${r.cs.length} prese · ${euro(r.guad)}</span></summary>
      <div class="cl-lista">${r.cs.map((c) => { const p = c.s.partita; return `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(p.data))}</span>
        <span class="cl-match">${esc(p.casa)} <b class="cl-ris">${p.gol_casa}-${p.gol_ospite}</b> ${esc(p.ospite)}<small>${esc(nomeLega(c.lega))} · Under 2,5 · modello ${pct(c.g.p)} · quota ${dec(c.g.quota)}</small></span>
        <i class="cl-esito ${c.ok ? "si" : "no"}">${c.ok ? `✓ ${euro(c.g.quota - 1)}` : "✗ −1,00 €"}</i></div>`; }).join("")}</div></details>`).join("")}` : "";
  const riga = (x) => `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(x.r.data))}</span>
    <span class="cl-match">${esc(x.r.casa)} ${x.p ? `<b class="cl-ris">${x.p.gol_casa}-${x.p.gol_ospite}</b>` : "–"} ${esc(x.r.ospite)}
    <small>${esc(nomeLega(x.r.lega))} · Under 2,5 · modello ${pct(x.r.p)} · quota ${dec(x.r.quota)}</small></span>
    ${x.p ? `<i class="cl-esito ${x.ok ? "si" : "no"}">${x.ok ? "✓ presa" : "✗ persa"}</i>` : `<i class="cl-esito attesa">in attesa</i>`}</div>`;
  return `<div class="cl-prova">
    <h3>Strategia in prova: Under 2,5 di valore</h3>
    <p>Gioca Under 2,5 quando la quota è al massimo 3 e paga almeno il 5% in più della quota equa del modello. Vale per tutti e 5 i campionati. Le giocate si bloccano, con la quota di quel momento, ogni volta che apri questa pagina prima della partita.</p>
    <div class="cl-tiles">
      ${tile("Da oggi: prese", chiusi.length ? `${prese}/${chiusi.length}` : "–", chiusi.length ? pct(prese / chiusi.length) : `registrazione dal ${esc(dataBreve(PROVA.dal))}`)}
      ${tile("Da oggi: rendimento", chiusi.length ? segnoRend(profitto / chiusi.length) : "–", chiusi.length ? `${(profitto >= 0 ? "+" : "") + dec(profitto)} su ${chiusi.length} € puntati` : "nessuna partita conclusa")}
      ${tile("In attesa", attesa.length, "giocate bloccate, partita da giocare")}
      ${tile("Stagione simulata", simN ? segnoRend(simP / simN) : "–", `${simW}/${simN} prese, calcolate dopo`)}
    </div>
    ${chiusi.length || attesa.length ? `<div class="cl-lista">${[...attesa, ...chiusi.reverse()].map(riga).join("")}</div>` : `<p class="muted cl-piccolo">Ancora nessuna giocata registrata: compaiono quando il calendario delle prossime partite è disponibile e una partita rispetta la regola.</p>`}
    ${passateHtml}
    <p class="muted cl-piccolo">Le giornate passate sono calcolate dopo, con le previsioni che il modello avrebbe fatto quel giorno e la quota media dei bookmaker: servono a capire l'andamento, ma conta soprattutto il riquadro "Da oggi": sono partite nuove, mai usate per scegliere la regola. Se dopo un centinaio di giocate il rendimento resta positivo, il vantaggio è probabilmente reale.</p>
  </div>`;
}

function mostraStato() {
  const u = ultimoAggiornamento();
  const gioc = partiteLega().filter((p) => p.giocata);
  const ultima = gioc.length ? gioc[gioc.length - 1].data : null;
  $("stato").textContent = u
    ? `Partite fino al ${ultima ? dataBreve(ultima) : "–"} · dati controllati ${u.toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
    : "Nessun dato ancora.";
}

/* ---------------- Pezzi di interfaccia ---------------- */

function barra1x2(uno, x, due, casa, ospite) {
  const seg = (cls, p, nome) => `<span class="cl-seg ${cls}" style="flex-grow:${Math.max(p, 0.001)}" title="${esc(nome)}: ${pct(p)}"></span>`;
  return `<div class="cl-1x2">
    <div class="cl-1x2-barra" role="img" aria-label="${esc(casa)} ${pct(uno)}, pareggio ${pct(x)}, ${esc(ospite)} ${pct(due)}">
      ${seg("c", uno, casa)}${seg("x", x, "Pareggio")}${seg("o", due, ospite)}
    </div>
    <div class="cl-1x2-etichette"><span><i class="cl-pallino c"></i>1 · ${pct(uno)}</span><span><i class="cl-pallino x"></i>X · ${pct(x)}</span><span><i class="cl-pallino o"></i>2 · ${pct(due)}</span></div>
  </div>`;
}

function forma(r, n = 5) {
  if (!r) return "";
  return `<span class="cl-forma">${r.forma.slice(-n).map((f) =>
    `<b class="f-${f.esito}" title="${esc(dataBreve(f.data))}: ${f.dove === "casa" ? "in casa" : "fuori"} con ${esc(f.avv)} ${f.f}-${f.s}">${f.esito}</b>`).join("")}</span>`;
}

function tile(etichetta, valore, nota) {
  return `<div class="cl-tile"><span>${esc(etichetta)}</span><strong>${valore}</strong>${nota ? `<small>${nota}</small>` : ""}</div>`;
}

const linkSquadra = (nome) => `<a href="#squadra/${encodeURIComponent(nome)}">${esc(nome)}</a>`;

/* ---------------- Sezione Campionato ---------------- */

function renderCampionato() {
  const partite = partiteLega();
  const s = M.statLega(partite);
  const cl = M.classifica(partite);
  if (!s.partite) { $("sez-campionato").innerHTML = `<p class="muted">Nessuna partita giocata per ora.</p>`; return; }

  const perPartita = (r, campo, n) => (r[n] ? r[campo] / r[n] : null);
  const top = (titolo, valore, fmt, asc) => {
    const ord = cl.filter((r) => valore(r) !== null).sort((a, b) => (asc ? valore(a) - valore(b) : valore(b) - valore(a))).slice(0, 5);
    return `<div class="cl-top"><h4>${esc(titolo)}</h4><ol>${ord.map((r) => `<li>${linkSquadra(r.nome)}<span>${fmt(valore(r))}</span></li>`).join("")}</ol></div>`;
  };

  const v = M.verifica(partite, 40);

  $("sez-campionato").innerHTML = `
    <div class="cl-tiles">
      ${tile("Partite giocate", s.partite)}
      ${tile("Gol a partita", dec(s.golPartita), s.xgPartita !== null ? `xG ${dec(s.xgPartita)}` : "")}
      ${tile("Over 2,5", pct(s.over25), `Over 1,5 ${pct(s.over15)} · Over 3,5 ${pct(s.over35)}`)}
      ${tile("Gol di entrambe", pct(s.gg), `0-0 nel ${pct(s.zeroZero)} delle partite`)}
      ${tile("Corner a partita", dec(s.corner, 1))}
      ${tile("Gialli a partita", dec(s.gialli, 1), s.rossi !== null ? `Rossi ${dec(s.rossi, 2)}` : "")}
    </div>

    <h3 class="cl-titolo">Esiti finora</h3>
    ${barra1x2(s.uno, s.x, s.due, "Vince chi gioca in casa", "Vince chi gioca fuori")}
    <p class="muted cl-piccolo">1 = vittoria in casa, X = pareggio, 2 = vittoria fuori. In casa si segnano in media ${dec(s.golCasa)} gol, fuori ${dec(s.golOspite)}.</p>

    <h3 class="cl-titolo">Classifica</h3>
    <div class="table-wrap"><table class="cl-tab">
      <thead><tr><th>#</th><th>Squadra</th><th class="n">Pt</th><th class="n">G</th><th class="n">V</th><th class="n">N</th><th class="n">P</th><th class="n">Gol</th><th class="n">DR</th><th class="n" title="xG fatti meno xG subiti, per partita">xG ±</th><th>Ultime 5</th></tr></thead>
      <tbody>${cl.map((r, i) => `<tr>
        <td>${i + 1}</td><td class="cl-nome">${linkSquadra(r.nome)}</td><td class="n"><b>${r.pt}</b></td>
        <td class="n">${r.g}</td><td class="n">${r.v}</td><td class="n">${r.n}</td><td class="n">${r.p}</td>
        <td class="n">${r.gf}:${r.gs}</td><td class="n">${r.gf - r.gs > 0 ? "+" : ""}${r.gf - r.gs}</td>
        <td class="n">${r.nxg ? ((r.xg - r.xga) / r.nxg > 0 ? "+" : "") + dec((r.xg - r.xga) / r.nxg) : "–"}</td>
        <td>${forma(r)}</td></tr>`).join("")}</tbody>
    </table></div>

    <h3 class="cl-titolo">Tendenze delle squadre</h3>
    <div class="cl-tops">
      ${top("Più gol fatti a partita", (r) => r.gf / r.g, (x) => dec(x))}
      ${top("Meno gol subiti a partita", (r) => r.gs / r.g, (x) => dec(x), true)}
      ${top("Più xG creati a partita", (r) => perPartita(r, "xg", "nxg"), (x) => dec(x))}
      ${top("Partite con Over 2,5", (r) => r.over25 / r.g, pct)}
      ${top("Partite con gol di entrambe", (r) => r.gg / r.g, pct)}
      ${top("Porta inviolata", (r) => r.cleanSheet / r.g, pct)}
      ${top("Più corner a partita", (r) => perPartita(r, "corner", "nCorner"), (x) => dec(x, 1))}
      ${top("Più gialli a partita", (r) => perPartita(r, "gialli", "nGialli"), (x) => dec(x, 1))}
    </div>

    <h3 class="cl-titolo">Quanto è affidabile il modello</h3>
    ${v.n ? `<p class="cl-piccolo">Ho rifatto le previsioni delle ultime <b>${v.n}</b> partite usando, per ciascuna, solo i risultati precedenti a quel giorno.</p>
    <div class="table-wrap"><table class="cl-tab">
      <thead><tr><th></th><th class="n">Modello</th><th class="n">Bookmaker</th></tr></thead>
      <tbody>
        <tr><td>Esito 1X2 più probabile azzeccato</td><td class="n">${pct(v.esitoModello)}</td><td class="n">${pct(v.esitoBook)}</td></tr>
        <tr><td>Over/Under 2,5 azzeccato</td><td class="n">${pct(v.ouModello)}</td><td class="n">${pct(v.ouBook)}</td></tr>
        <tr><td title="Errore medio delle probabilità 1X2: più basso è meglio">Errore delle probabilità (Brier, più basso è meglio)</td><td class="n">${dec(v.brierModello, 3)}</td><td class="n">${dec(v.brierBook, 3)}</td></tr>
      </tbody></table></div>
    <p class="muted cl-piccolo">I bookmaker conoscono anche infortuni, formazioni e mercato: se il modello è vicino a loro sta lavorando bene.</p>`
    : `<p class="muted">Servono più partite giocate per misurarlo.</p>`}
  `;
}

/* ---------------- Sezione Prossime partite ---------------- */

function prossime(l = lega) {
  const limite = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
  return partiteLega(l).filter((p) => !p.giocata && p.data >= limite)
    .sort((a, b) => (a.data + (a.ora || "")).localeCompare(b.data + (b.ora || "")));
}

function renderProssime() {
  const lista = prossime();
  const mod = modello();
  const st = storico();
  if (!lista.length) {
    $("sez-prossime").innerHTML = `<p class="muted">Nessuna partita in calendario nei dati per ora: il calendario arriva pochi giorni prima di ogni giornata. Intanto puoi usare il <a href="#confronto">confronto libero</a>.</p>`;
    return;
  }
  let giorno = "";
  const righe = lista.map((p) => {
    const pr = M.prevedi(mod, p.casa, p.ospite);
    const esiti = [["1", pr.uno], ["X", pr.x], ["2", pr.due]].sort((a, b) => b[1] - a[1]);
    const intesta = p.data !== giorno ? `<h4 class="cl-giorno">${esc(dataBreve(p.data))}${p.data < oggi() ? ` <small>risultato in arrivo</small>` : ""}</h4>` : "";
    giorno = p.data;
    const inc = M.incerta(pr);
    const alt = inc ? M.alternative(pr, p.casa, p.ospite, st) : [];
    return `${intesta}<a class="cl-riga${inc ? " incerta" : ""}" href="#partita/${p.id}">
      <span class="cl-ora">${esc(p.ora || "")}</span>
      <span class="cl-match"><b>${esc(p.casa)}</b> – <b>${esc(p.ospite)}</b>${inc ? ` <i class="cl-badge-incerta">Incerta</i>` : ""}
        <small>Più probabile: ${esiti[0][0]} (${pct(esiti[0][1])}) · ${pr.esatti[0].casa}-${pr.esatti[0].ospite} · Over 2,5 ${pct(pr.over[2.5])} · Gol entrambe ${pct(pr.gg)}</small>
        ${alt.length ? `<small class="cl-alt-riga">Alternative: ${alt.map((a) => `${esc(a.nome)} ${pct(a.p)}`).join(" · ")}</small>` : ""}</span>
      <span class="cl-mini">${barra1x2(pr.uno, pr.x, pr.due, p.casa, p.ospite)}</span>
    </a>`;
  }).join("");
  const nInc = lista.filter((p) => M.incerta(M.prevedi(mod, p.casa, p.ospite))).length;
  $("sez-prossime").innerHTML = (nInc ? `<p class="muted cl-piccolo">${nInc === 1 ? "Una partita è segnata come incerta" : nInc + " partite sono segnate come incerte"}: l'esito 1X2 è difficile da prevedere, quindi trovi delle giocate alternative più probabili.</p>` : "")
    + `<div class="cl-lista">${righe}</div>`;
}

/* ---------------- Giornate precedenti ---------------- */

function passate(l = lega) {
  if (!cachePassate[l]) cachePassate[l] = M.storicoPrevisioni(partiteLega(l), 10);
  return cachePassate[l];
}

// confronto tra previsione e risultato di una partita giocata
function verdetto(s) {
  const p = s.partita, pr = s.pr;
  const vero = p.gol_casa > p.gol_ospite ? 0 : p.gol_casa === p.gol_ospite ? 1 : 2;
  const pm = [pr.uno, pr.x, pr.due];
  const fav = pm.indexOf(Math.max(...pm));
  const es = pr.esatti[0];
  return {
    fav, pFav: pm[fav], vero,
    esito: fav === vero,
    esatto: es.casa === p.gol_casa && es.ospite === p.gol_ospite,
    ou: (pr.over[2.5] > 0.5) === (p.gol_casa + p.gol_ospite > 2.5),
    gg: (pr.gg > 0.5) === (p.gol_casa > 0 && p.gol_ospite > 0),
  };
}

function renderGiornate(arg) {
  const tutteP = passate();
  if (!tutteP.length) { $("sez-giornate").innerHTML = `<p class="muted">Nessuna partita giocata per ora.</p>`; return; }
  const numeri = [...new Set(tutteP.map((s) => s.giornata))].sort((a, b) => a - b);
  let g = parseInt(arg, 10);
  if (!numeri.includes(g)) g = numeri[numeri.length - 1];
  const idx = numeri.indexOf(g);
  const lista = tutteP.filter((s) => s.giornata === g);
  const conPrev = lista.filter((s) => s.pr);
  const v = conPrev.map(verdetto);
  const conta = (k) => v.filter((x) => x[k]).length;

  // riepilogo di tutta la stagione (stesse regole)
  const tuttiV = tutteP.filter((s) => s.pr).map(verdetto);
  const tot = (k) => tuttiV.filter((x) => x[k]).length;

  const nomeEsito = (i, p) => (i === 0 ? `vince ${p.casa}` : i === 2 ? `vince ${p.ospite}` : "pareggio");
  const segno = (ok, testo) => `<i class="cl-esito ${ok ? "si" : "no"}">${ok ? "✓" : "✗"} ${testo}</i>`;

  const righe = lista.map((s) => {
    const p = s.partita;
    const ris = `<span class="cl-match">${esc(p.casa)} <b class="cl-ris">${p.gol_casa}-${p.gol_ospite}</b> ${esc(p.ospite)}`;
    if (!s.pr) {
      return `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(p.data))}</span>${ris}<small>Nessuna previsione: era la prima giornata, non c'erano ancora partite da cui stimare le squadre.</small></span><span></span></div>`;
    }
    const x = verdetto(s);
    const es = s.pr.esatti[0];
    return `<div class="cl-riga statica cl-passata">
      <span class="cl-ora">${esc(dataBreve(p.data))}</span>
      ${ris}${s.incerta ? ` <i class="cl-badge-incerta">Incerta</i>` : ""}
        <small>Previsto: ${esc(nomeEsito(x.fav, p))} (${pct(x.pFav)}) · risultato più probabile ${es.casa}-${es.ospite} · Over 2,5 ${pct(s.pr.over[2.5])}${p.xg_casa !== null ? ` · xG reali ${dec(p.xg_casa)}-${dec(p.xg_ospite)}` : ""}</small>
        <span class="cl-esiti">${segno(x.esito, "esito")}${segno(x.esatto, "risultato esatto")}${segno(x.ou, "Over/Under 2,5")}${segno(x.gg, "GG/NG")}</span></span>
      <span class="cl-mini">${barra1x2(s.pr.uno, s.pr.x, s.pr.due, p.casa, p.ospite)}</span>
    </div>`;
  }).join("");

  $("sez-giornate").innerHTML = `
    <p class="cl-piccolo">Per ogni partita già giocata vedi la previsione che il modello avrebbe fatto quel giorno, usando solo le partite precedenti, e il risultato vero.</p>
    <div class="cl-nav-giornata">
      <a class="ghost-link${idx > 0 ? "" : " off"}" href="#giornate/${numeri[Math.max(0, idx - 1)]}" aria-label="Giornata precedente">←</a>
      <select id="sel-giornata" aria-label="Giornata">${numeri.map((n) => `<option value="${n}"${n === g ? " selected" : ""}>Giornata ${n}</option>`).join("")}</select>
      <a class="ghost-link${idx < numeri.length - 1 ? "" : " off"}" href="#giornate/${numeri[Math.min(numeri.length - 1, idx + 1)]}" aria-label="Giornata successiva">→</a>
    </div>
    ${conPrev.length ? `<div class="cl-tiles">
      ${tile("Esito indovinato", `${conta("esito")}/${v.length}`, `Stagione: ${tot("esito")}/${tuttiV.length} · ${pct(tot("esito") / tuttiV.length)}`)}
      ${tile("Risultato esatto", `${conta("esatto")}/${v.length}`, `Stagione: ${tot("esatto")}/${tuttiV.length} · ${pct(tot("esatto") / tuttiV.length)}`)}
      ${tile("Over/Under 2,5", `${conta("ou")}/${v.length}`, `Stagione: ${tot("ou")}/${tuttiV.length} · ${pct(tot("ou") / tuttiV.length)}`)}
      ${tile("GG/NG", `${conta("gg")}/${v.length}`, `Stagione: ${tot("gg")}/${tuttiV.length} · ${pct(tot("gg") / tuttiV.length)}`)}
    </div>` : ""}
    ${lista.some((s) => s.pochiDati) ? `<p class="muted cl-piccolo">Nelle prime giornate le stime si basano su poche partite e sono meno affidabili.</p>` : ""}
    <div class="cl-lista">${righe}</div>`;
  $("sel-giornata").addEventListener("change", (e) => { location.hash = "giornate/" + e.target.value; });
}

/* ---------------- Strategie ---------------- */

function leggiSoglie() {
  const d = JSON.parse(localStorage.getItem("calcio.soglie") || "null") || { s1: 60, s2: 75 };
  if (d.s1t === undefined || d.s1t === null || d.s1t === "") d.s1t = d.s1;
  return d;
}

function regolaPersonale() {
  const { s1, s2, s1t } = leggiSoglie();
  return M.regolaSoglie(s1 / 100, s2 === "" || s2 === null ? null : s2 / 100, s1t / 100);
}

function segnoRend(r) {
  if (r === null || r === undefined) return "–";
  const v = Math.round(r * 1000) / 10;
  return (v > 0 ? "+" : "") + String(v).replace(".", ",") + "%";
}

const euro = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + dec(Math.abs(x)) + " €";

function renderStrategie(arg) {
  const storicoP = passate();
  if (!storicoP.some((s) => s.pr)) { $("sez-strategie").innerHTML = `<p class="muted">Servono più partite giocate.</p>`; return; }
  const soglie = leggiSoglie();
  const alt = soglie.s2 === "" || soglie.s2 === null ? ", altrimenti niente" : Number(soglie.s2) === 0 ? ", altrimenti la giocata più probabile" : `, altrimenti un'altra giocata sopra il ${soglie.s2}%`;
  const esitoTxt = Number(soglie.s1t) === Number(soglie.s1) ? `esito sopra il ${soglie.s1}%` : `vittoria in casa sopra il ${soglie.s1}% o fuori sopra il ${soglie.s1t}%`;
  const pers = { id: "tua", nome: `La tua: ${esitoTxt}${alt}`, regola: regolaPersonale() };
  const tutte_ = [pers, ...M.STRATEGIE];
  const scelta = tutte_.find((x) => x.id === arg) || pers;
  const risultati = tutte_.map((st) => ({ st, v: M.valutaStrategia(storicoP, st.regola) }));
  const vSc = risultati.find((r) => r.st === scelta).v;

  const tab = risultati.map(({ st, v }) => `<tr class="${st === scelta ? "sel" : ""}">
    <td><a href="#strategie/${st.id}">${esc(st.nome)}</a></td>
    <td class="n">${v.giocate}</td><td class="n"><b>${v.vinte}</b></td><td class="n">${v.giocate ? pct(v.vinte / v.giocate) : "–"}</td>
    <td class="n muted att">${v.giocate ? dec(v.attese, 0) : "–"}</td>
    <td class="n">${v.conQuota ? segnoRend(v.rendimento) + (v.tuttoConQuota ? "" : ` <small class="muted">(${v.conQuota})</small>`) : "–"}</td></tr>`).join("");

  // dettaglio per giornata della strategia scelta
  const perG = {};
  vSc.scelte.forEach((c) => { (perG[c.s.giornata] = perG[c.s.giornata] || []).push(c); });
  const giornate = Object.keys(perG).map(Number).sort((a, b) => b - a);
  const dettaglio = giornate.map((g) => {
    const cs = perG[g];
    const gioc = cs.filter((c) => c.g);
    const ok = gioc.filter((c) => c.ok).length;
    const conQ = gioc.filter((c) => c.g.quota);
    const guad = conQ.reduce((s, c) => s + (c.ok ? c.g.quota - 1 : -1), 0);
    return `<details class="cl-strat-g"><summary><b>Giornata ${g}</b><span>${gioc.length ? `${ok}/${gioc.length} indovinate${conQ.length ? ` · ${euro(guad)}` : ""}` : "nessuna giocata"}</span></summary>
      <div class="cl-lista">${cs.map((c) => {
        const p = c.s.partita;
        return `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(p.data))}</span>
          <span class="cl-match">${esc(p.casa)} <b class="cl-ris">${p.gol_casa}-${p.gol_ospite}</b> ${esc(p.ospite)}
          <small>${c.g ? `Giocata: <b>${esc(c.g.nome)}</b> · ${pct(c.g.p)}${c.g.quota ? ` · quota ${dec(c.g.quota)}` : ""}` : "Saltata: nessuna giocata supera le soglie"}</small></span>
          ${c.g ? `<i class="cl-esito ${c.ok ? "si" : "no"}">${c.ok ? "✓ presa" : "✗ persa"}</i>` : `<span></span>`}</div>`;
      }).join("")}</div></details>`;
  }).join("");

  // cosa giocherebbe sulle prossime partite
  const mod = modello();
  const pross = prossime().map((p) => {
    const pr = M.prevedi(mod, p.casa, p.ospite);
    const g = scelta.regola(M.giocate(pr, p), { pr, partita: p });
    return `<a class="cl-riga" href="#partita/${p.id}"><span class="cl-ora">${esc(dataBreve(p.data))}</span>
      <span class="cl-match"><b>${esc(p.casa)}</b> – <b>${esc(p.ospite)}</b><small>${g ? `Giocata: <b>${esc(g.nome)}</b> · ${pct(g.p)} · quota equa ${dec(1 / g.p)}` : "Nessuna giocata"}</small></span><span></span></a>`;
  }).join("");

  $("sez-strategie").innerHTML = boxProva() + `
    <p class="cl-piccolo">Ogni strategia sceglie al massimo una giocata per partita, usando la previsione che il modello avrebbe fatto quel giorno con le sole partite precedenti. Poi la confronto con il risultato vero. Si parte dalla giornata 2.</p>

    <form class="cl-tua" id="form-soglie">
      <h3>La tua strategia</h3>
      <div class="cl-soglie">
        <label>Gioca la vittoria in casa se supera<span><input type="number" id="s1" min="34" max="95" step="1" value="${esc(soglie.s1)}"> %</span></label>
        <label>Gioca la vittoria fuori se supera<span><input type="number" id="s1t" min="34" max="95" step="1" value="${esc(soglie.s1t)}"> %</span></label>
        <label>Altrimenti un'altra giocata se supera<span><input type="number" id="s2" min="0" max="99" step="1" value="${esc(soglie.s2 ?? "")}" placeholder="niente"> %</span></label>
        <button type="submit" class="primary-sm">Calcola</button>
      </div>
      <p class="muted cl-piccolo">Le altre giocate sono doppia chance (1X, X2, 12), Over/Under 1,5, 2,5 e 3,5, GG/NG e "segna la squadra". Nell'ultimo campo metti 0 per prendere sempre la giocata più probabile, oppure lascialo vuoto per saltare la partita.</p>
    </form>

    <h3 class="cl-titolo">Confronto tra strategie</h3>
    <div class="table-wrap"><table class="cl-tab cl-strat">
      <thead><tr><th>Strategia</th><th class="n">Giocate</th><th class="n">Prese</th><th class="n">%</th><th class="n att" title="Quante ne avrebbe prese secondo le probabilità del modello">Attese</th><th class="n" title="Guadagno o perdita per ogni euro puntato, solo sulle giocate con quota vera (1X2 e Over/Under 2,5)">Rendimento</th></tr></thead>
      <tbody>${tab}</tbody></table></div>
    <p class="muted cl-piccolo">"Attese" è quante giocate avrebbe dovuto prendere secondo il modello: se le prese sono vicine, le probabilità sono ben tarate. Il rendimento usa la quota media dei bookmaker ed è calcolato solo sulle giocate 1X2 e Over/Under 2,5 (tra parentesi quante sono, se non tutte). Con poche partite può dipendere molto dal caso.</p>

    <h3 class="cl-titolo">${esc(scelta.nome)}</h3>
    <div class="cl-tiles">
      ${tile("Prese", `${vSc.vinte}/${vSc.giocate}`, vSc.giocate ? pct(vSc.vinte / vSc.giocate) : "")}
      ${tile("Saltate", vSc.saltate)}
      ${tile("Rendimento", segnoRend(vSc.rendimento), vSc.conQuota ? `su ${vSc.conQuota} giocate con quota` : "nessuna giocata con quota")}
    </div>
    ${pross ? `<h3 class="cl-titolo">Cosa giocherebbe nelle prossime partite</h3><div class="cl-lista">${pross}</div>` : ""}
    <h3 class="cl-titolo">Giornata per giornata</h3>
    ${dettaglio}`;

  $("form-soglie").addEventListener("submit", (e) => {
    e.preventDefault();
    const a = Math.min(95, Math.max(34, parseInt($("s1").value, 10) || 60));
    const t = Math.min(95, Math.max(34, parseInt($("s1t").value, 10) || a));
    const bRaw = $("s2").value.trim();
    const bNum = parseInt(bRaw, 10);
    const b = bRaw === "" || isNaN(bNum) ? "" : Math.min(99, Math.max(0, bNum));
    localStorage.setItem("calcio.soglie", JSON.stringify({ s1: a, s1t: t, s2: b }));
    if (location.hash === "#strategie/tua") renderStrategie("tua"); else location.hash = "strategie/tua";
  });
}

/* ---------------- Dettaglio previsione ---------------- */

function htmlPrevisione(casa, ospite, partita) {
  const mod = modello();
  const pr = M.prevedi(mod, casa, ospite);
  const cl = M.classifica(partiteLega());
  const rc = cl.find((r) => r.nome === casa), ro = cl.find((r) => r.nome === ospite);
  const posC = cl.indexOf(rc) + 1, posO = cl.indexOf(ro) + 1;
  const imp = partita ? M.implicite(partita.quota_1, partita.quota_x, partita.quota_2) : null;
  const ou = partita ? M.impliciteOU(partita.quota_over25, partita.quota_under25) : null;

  const conBook = !!(imp || ou);
  const riga = (nome, p, book, colBook = conBook) => `<tr><td>${nome}</td><td class="n"><b>${pct(p)}</b></td>${colBook ? `<td class="n">${book !== undefined && book !== null ? pct(book) : "–"}</td>` : ""}<td class="n muted">${p > 0.005 ? dec(1 / p) : "–"}</td></tr>`;
  const testa = (colBook) => `<thead><tr><th></th><th class="n">Modello</th>${colBook ? `<th class="n" title="Probabilità implicita nella quota media dei bookmaker">Book</th>` : ""}<th class="n" title="La quota che corrisponde alla probabilità del modello">Quota equa</th></tr></thead>`;

  const precedenti = partiteLega().filter((p) => p.giocata && ((p.casa === casa && p.ospite === ospite) || (p.casa === ospite && p.ospite === casa)));

  const confr = (nome, fC, fO) => `<tr><td class="n">${fC}</td><th>${nome}</th><td class="n">${fO}</td></tr>`;
  const perP = (r, a, n) => (r && r[n] ? r[a] / r[n] : null);
  const rec = (d) => (d ? `${d.v}V ${d.n}N ${d.p}P · ${d.gf}:${d.gs}` : "–");

  return `
    <div class="cl-testa">
      <div class="cl-squadre"><span>${linkSquadra(casa)}</span><em>–</em><span>${linkSquadra(ospite)}</span></div>
      <p class="muted">${partita ? esc(dataBreve(partita.data)) + (partita.ora ? " · " + esc(partita.ora) : "") + " · " : ""}${esc(nomeLega(lega))}${posC && posO ? ` · ${posC}ª contro ${posO}ª in classifica` : ""}</p>
      <p class="cl-attesi">Gol attesi <b>${dec(pr.golCasa)}</b> – <b>${dec(pr.golOspite)}</b></p>
    </div>
    ${barra1x2(pr.uno, pr.x, pr.due, casa, ospite)}
    ${boxIncerta(pr, casa, ospite)}

    <div class="cl-due-col">
      <div>
        <h3 class="cl-titolo">Esito e gol</h3>
        <div class="table-wrap"><table class="cl-tab">${testa(conBook)}<tbody>
          ${riga(`1 · vince ${esc(casa)}`, pr.uno, imp && imp.uno)}
          ${riga("X · pareggio", pr.x, imp && imp.x)}
          ${riga(`2 · vince ${esc(ospite)}`, pr.due, imp && imp.due)}
          ${riga("1X", pr.unoX)}${riga("X2", pr.xDue)}${riga("12", pr.unoDue)}
          ${riga("Over 1,5", pr.over[1.5])}
          ${riga("Over 2,5", pr.over[2.5], ou && ou.over)}
          ${riga("Under 2,5", pr.under[2.5], ou && ou.under)}
          ${riga("Over 3,5", pr.over[3.5])}
          ${riga("Gol di entrambe (GG)", pr.gg)}
          ${riga("Almeno una non segna (NG)", 1 - pr.gg)}
        </tbody></table></div>
      </div>
      <div>
        <h3 class="cl-titolo">Chi segna e primo tempo</h3>
        <div class="table-wrap"><table class="cl-tab">${testa(false)}<tbody>
          ${riga(`Segna ${esc(casa)}`, pr.segnaCasa, null, false)}
          ${riga(`Segna ${esc(ospite)}`, pr.segnaOspite, null, false)}
          ${riga(`Primo gol ${esc(casa)}`, pr.primoGolCasa, null, false)}
          ${riga(`Primo gol ${esc(ospite)}`, pr.primoGolOspite, null, false)}
          ${riga("Nessun gol (0-0)", pr.nessunGol, null, false)}
          ${riga("1° tempo: 1", pr.pt.uno, null, false)}
          ${riga("1° tempo: X", pr.pt.x, null, false)}
          ${riga("1° tempo: 2", pr.pt.due, null, false)}
          ${riga("1° tempo: almeno un gol", pr.pt.over05, null, false)}
        </tbody></table></div>
      </div>
    </div>

    <h3 class="cl-titolo">Risultati esatti più probabili</h3>
    <div class="cl-esatti">${pr.esatti.map((e) => `<span><b>${e.casa}-${e.ospite}</b>${pct(e.p)}</span>`).join("")}</div>

    <h3 class="cl-titolo">Corner, cartellini e tiri</h3>
    <div class="cl-tiles">
      ${pr.corner ? tile("Corner attesi", dec(pr.corner.totale, 1), `${dec(pr.corner.casa, 1)} – ${dec(pr.corner.ospite, 1)} · Over 8,5 ${pct(pr.corner.over[8.5])} · Over 9,5 ${pct(pr.corner.over[9.5])} · Over 10,5 ${pct(pr.corner.over[10.5])}`) : ""}
      ${pr.gialli ? tile("Gialli attesi", dec(pr.gialli.totale, 1), `${dec(pr.gialli.casa, 1)} – ${dec(pr.gialli.ospite, 1)} · Over 3,5 ${pct(pr.gialli.over[3.5])} · Over 4,5 ${pct(pr.gialli.over[4.5])}`) : ""}
      ${pr.tiriPorta ? tile("Tiri in porta attesi", `${dec(pr.tiriPorta.casa, 1)} – ${dec(pr.tiriPorta.ospite, 1)}`) : ""}
    </div>

    <h3 class="cl-titolo">Le due squadre in questa stagione</h3>
    <div class="table-wrap"><table class="cl-tab cl-confr">
      <thead><tr><th class="n">${esc(casa)}</th><th></th><th class="n">${esc(ospite)}</th></tr></thead>
      <tbody>
        ${confr("Posizione · punti", rc ? `${posC}ª · ${rc.pt}` : "–", ro ? `${posO}ª · ${ro.pt}` : "–")}
        ${confr("Ultime 5", forma(rc), forma(ro))}
        ${confr("In casa / fuori", rec(rc && rc.casa), rec(ro && ro.trasf))}
        ${confr("Gol fatti a partita", dec(perP(rc, "gf", "g")), dec(perP(ro, "gf", "g")))}
        ${confr("Gol subiti a partita", dec(perP(rc, "gs", "g")), dec(perP(ro, "gs", "g")))}
        ${confr("xG fatti a partita", dec(perP(rc, "xg", "nxg")), dec(perP(ro, "xg", "nxg")))}
        ${confr("xG subiti a partita", dec(perP(rc, "xga", "nxg")), dec(perP(ro, "xga", "nxg")))}
        ${confr("Over 2,5", pct(perP(rc, "over25", "g")), pct(perP(ro, "over25", "g")))}
        ${confr("Gol di entrambe", pct(perP(rc, "gg", "g")), pct(perP(ro, "gg", "g")))}
        ${confr("Porta inviolata", pct(perP(rc, "cleanSheet", "g")), pct(perP(ro, "cleanSheet", "g")))}
        ${confr("Corner a partita", dec(perP(rc, "corner", "nCorner"), 1), dec(perP(ro, "corner", "nCorner"), 1))}
        ${confr("Gialli a partita", dec(perP(rc, "gialli", "nGialli"), 1), dec(perP(ro, "gialli", "nGialli"), 1))}
      </tbody></table></div>

    ${precedenti.length ? `<h3 class="cl-titolo">Già affrontate quest'anno</h3>
      <div class="cl-lista">${precedenti.map((p) => `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(p.data))}</span><span class="cl-match">${esc(p.casa)} <b>${p.gol_casa}-${p.gol_ospite}</b> ${esc(p.ospite)}${p.xg_casa !== null ? `<small>xG ${dec(p.xg_casa)} – ${dec(p.xg_ospite)}</small>` : ""}</span></div>`).join("")}</div>` : ""}
    ${partita && partita.arbitro ? `<p class="muted cl-piccolo">Arbitro: ${esc(partita.arbitro)}</p>` : ""}
  `;
}

function boxIncerta(pr, casa, ospite) {
  if (!M.incerta(pr)) return "";
  const st = storico();
  const alt = M.alternative(pr, casa, ospite, st);
  const f = M.favorita(pr);
  const intro = `La favorita${f.lato === 2 ? ", che gioca fuori casa," : ""} ha solo il ${pct(f.p)}: l'esito 1X2 è poco affidabile.`
    + (st.partite ? ` Nelle ${st.partite} partite incerte di ${esc(nomeLega(lega))} finora il modello ha indovinato la vincente ${st.esitoIndovinato} volte (${pct(st.esitoIndovinato / st.partite)}).` : "");
  return `<div class="cl-incerta">
    <h3>Partita incerta: alternative</h3>
    <p>${intro}</p>
    ${alt.length ? `<div class="table-wrap"><table class="cl-tab">
      <thead><tr><th>Giocata</th><th class="n">Modello</th><th class="n" title="La quota che corrisponde alla probabilità del modello: conviene solo se il bookmaker paga di più">Quota equa</th><th class="n" title="Quante volte si è verificata nelle partite incerte già giocate di questo campionato">Finora nelle incerte</th></tr></thead>
      <tbody>${alt.map((a) => `<tr><td>${esc(a.nome)}</td><td class="n"><b>${pct(a.p)}</b></td><td class="n muted">${dec(1 / a.p)}</td><td class="n">${a.storico ? `${a.storico.ok}/${a.storico.n} · ${pct(a.storico.freq)}` : "–"}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="muted cl-piccolo">Sono le giocate con almeno il 60% secondo il modello che, nelle partite incerte già giocate, si sono verificate almeno quanto previsto. Hanno quote basse: convengono solo se il bookmaker paga più della quota equa.</p>`
    : `<p class="muted">Nessuna alternativa supera il 60% di probabilità: meglio lasciar perdere questa partita.</p>`}
  </div>`;
}

function renderPartita(id) {
  const p = tutte.find((x) => String(x.id) === String(id));
  if (!p) { $("sez-partita").innerHTML = `<p class="muted">Partita non trovata.</p>`; return; }
  if (p.lega !== lega) { lega = p.lega; renderLeghe(); }
  $("sez-partita").innerHTML = `<p><a class="back" href="#prossime">← Prossime partite</a></p>` + htmlPrevisione(p.casa, p.ospite, p);
}

/* ---------------- Confronto libero ---------------- */

function renderConfronto() {
  const squadre = M.classifica(partiteLega()).map((r) => r.nome).sort((a, b) => a.localeCompare(b));
  const selC = $("conf-casa"), selO = $("conf-ospite");
  const prima = selC.dataset.lega === lega;
  if (!prima) {
    const opz = squadre.map((s) => `<option>${esc(s)}</option>`).join("");
    selC.innerHTML = opz; selO.innerHTML = opz;
    selC.dataset.lega = lega;
    const salv = JSON.parse(sessionStorage.getItem("calcio.confronto." + lega) || "null");
    selC.value = salv && squadre.includes(salv[0]) ? salv[0] : squadre[0] || "";
    selO.value = salv && squadre.includes(salv[1]) ? salv[1] : squadre[1] || "";
  }
  if (!squadre.length) { $("conf-esito").innerHTML = `<p class="muted">Nessuna squadra nei dati.</p>`; return; }
  if (selC.value === selO.value) { $("conf-esito").innerHTML = `<p class="muted">Scegli due squadre diverse.</p>`; return; }
  sessionStorage.setItem("calcio.confronto." + lega, JSON.stringify([selC.value, selO.value]));
  $("conf-esito").innerHTML = htmlPrevisione(selC.value, selO.value, null);
}

/* ---------------- Scheda squadra ---------------- */

function renderSquadra(nome) {
  let partite = partiteLega();
  if (!partite.some((p) => p.casa === nome || p.ospite === nome)) {
    const altra = tutte.find((p) => p.casa === nome || p.ospite === nome);
    if (altra) { lega = altra.lega; renderLeghe(); partite = partiteLega(); }
  }
  const cl = M.classifica(partite);
  const r = cl.find((x) => x.nome === nome);
  if (!r) { $("sez-squadra").innerHTML = `<p class="muted">Squadra non trovata.</p>`; return; }
  const pos = cl.indexOf(r) + 1;
  const perP = (a, n) => (r[n] ? r[a] / r[n] : null);
  const dir = (d) => `<td class="n">${d.g}</td><td class="n">${d.v}</td><td class="n">${d.n}</td><td class="n">${d.p}</td><td class="n">${d.gf}:${d.gs}</td><td class="n">${d.g ? dec((d.v * 3 + d.n) / d.g) : "–"}</td>`;
  const prossimeSq = prossime().filter((p) => p.casa === nome || p.ospite === nome);

  $("sez-squadra").innerHTML = `
    <p><a class="back" href="#campionato">← Classifica</a></p>
    <div class="cl-testa"><div class="cl-squadre"><span>${esc(nome)}</span></div>
      <p class="muted">${esc(nomeLega(lega))} · ${pos}ª con ${r.pt} punti · ${forma(r, 10)}</p></div>
    ${prossimeSq.length ? `<div class="cl-lista">${prossimeSq.map((p) => `<a class="cl-riga" href="#partita/${p.id}"><span class="cl-ora">${esc(dataBreve(p.data))}</span><span class="cl-match">Prossima: <b>${esc(p.casa)}</b> – <b>${esc(p.ospite)}</b><small>Apri la previsione</small></span></a>`).join("")}</div>` : ""}
    <div class="cl-tiles">
      ${tile("Gol fatti a partita", dec(r.gf / r.g), r.nxg ? `xG ${dec(perP("xg", "nxg"))}` : "")}
      ${tile("Gol subiti a partita", dec(r.gs / r.g), r.nxg ? `xG subiti ${dec(perP("xga", "nxg"))}` : "")}
      ${tile("Over 2,5", pct(r.over25 / r.g), `Gol di entrambe ${pct(r.gg / r.g)}`)}
      ${tile("Porta inviolata", pct(r.cleanSheet / r.g), `Senza segnare ${pct(r.aSecco / r.g)}`)}
      ${tile("Segna nel 1° tempo", pct(r.segnaPt / r.g))}
      ${tile("Corner a partita", dec(perP("corner", "nCorner"), 1), `Concessi ${dec(perP("cornerSubiti", "nCorner"), 1)}`)}
      ${tile("Tiri a partita", dec(perP("tiri", "nTiri"), 1), `In porta ${dec(perP("tiriPorta", "nTiri"), 1)}`)}
      ${tile("Gialli a partita", dec(perP("gialli", "nGialli"), 1))}
    </div>
    <h3 class="cl-titolo">In casa e fuori</h3>
    <div class="table-wrap"><table class="cl-tab">
      <thead><tr><th></th><th class="n">G</th><th class="n">V</th><th class="n">N</th><th class="n">P</th><th class="n">Gol</th><th class="n">Punti a partita</th></tr></thead>
      <tbody><tr><td>In casa</td>${dir(r.casa)}</tr><tr><td>Fuori</td>${dir(r.trasf)}</tr></tbody>
    </table></div>
    <h3 class="cl-titolo">Tutte le partite</h3>
    <div class="cl-lista">${partite.filter((p) => p.giocata && (p.casa === nome || p.ospite === nome)).reverse().map((p) => {
      const f = p.casa === nome ? p.gol_casa : p.gol_ospite, s = p.casa === nome ? p.gol_ospite : p.gol_casa;
      const e = f > s ? "V" : f === s ? "N" : "P";
      return `<div class="cl-riga statica"><span class="cl-ora">${esc(dataBreve(p.data))}</span>
        <span class="cl-match">${p.casa === nome ? "In casa con" : "Fuori con"} ${linkSquadra(p.casa === nome ? p.ospite : p.casa)}
        <small>${p.xg_casa !== null ? `xG ${dec(p.casa === nome ? p.xg_casa : p.xg_ospite)} – ${dec(p.casa === nome ? p.xg_ospite : p.xg_casa)}` : ""}${p.corner_casa !== null ? ` · corner ${p.casa === nome ? p.corner_casa : p.corner_ospite}-${p.casa === nome ? p.corner_ospite : p.corner_casa}` : ""}</small></span>
        <span class="cl-forma"><b class="f-${e}">${f}-${s}</b></span></div>`;
    }).join("")}</div>
  `;
}

/* ---------------- Navigazione ---------------- */

function renderLeghe() {
  localStorage.setItem("calcio.lega", lega);
  $("leghe").innerHTML = LEGHE.map((l) =>
    `<button type="button" class="chip${l.id === lega ? " active" : ""}" data-l="${l.id}" aria-pressed="${l.id === lega}">${esc(l.nome)}</button>`).join("");
}

function render() {
  const [sez, arg] = (location.hash.slice(1) || "campionato").split("/");
  const sezione = ["campionato", "prossime", "giornate", "strategie", "confronto", "partita", "squadra"].includes(sez) ? sez : "campionato";
  document.querySelectorAll(".cl-sez").forEach((s) => { s.hidden = s.id !== "sez-" + sezione; });
  const scheda = sezione === "partita" ? "prossime" : sezione === "squadra" ? "campionato" : sezione;
  document.querySelectorAll("#schede a").forEach((a) => a.classList.toggle("active", a.dataset.s === scheda));
  if (sezione === "campionato") renderCampionato();
  else if (sezione === "prossime") renderProssime();
  else if (sezione === "giornate") renderGiornate(arg);
  else if (sezione === "strategie") renderStrategie(arg);
  else if (sezione === "confronto") renderConfronto();
  else if (sezione === "partita") renderPartita(arg);
  else if (sezione === "squadra") renderSquadra(decodeURIComponent(arg || ""));
  mostraStato();
}

$("leghe").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-l]");
  if (!b) return;
  lega = b.dataset.l;
  renderLeghe();
  const sez = (location.hash.slice(1) || "campionato").split("/")[0];
  if (sez === "partita" || sez === "squadra") location.hash = sez === "partita" ? "prossime" : "campionato";
  else render();
});
$("conf-casa").addEventListener("change", renderConfronto);
$("conf-ospite").addEventListener("change", renderConfronto);
$("aggiorna").addEventListener("click", async () => { $("errore").textContent = ""; await aggiornaDati(); render(); });
window.addEventListener("hashchange", (e) => {
  // si torna in cima solo cambiando sezione; dentro la stessa (strategie, giornate…) la pagina resta dov'è
  const sez = (u) => ((u || "").split("#")[1] || "campionato").split("/")[0];
  const stessa = sez(e.oldURL) === sez(e.newURL) && !["partita", "squadra"].includes(sez(e.newURL));
  const y = window.scrollY;
  render();
  window.scrollTo(0, stessa ? y : 0);
});

(async () => {
  const sessione = await requireSession();
  if (!sessione) return;
  utente = sessione.user;
  if (!LEGHE.some((l) => l.id === lega)) lega = "I1";
  renderLeghe();
  document.body.style.visibility = "visible";
  try {
    await leggiTabella();
    await registraProva();
  } catch (e) {
    $("errore").textContent = "Non riesco a leggere i dati: " + (e.message || e);
  }
  render();
  const u = ultimoAggiornamento();
  if (!u || Date.now() - u.getTime() > AGGIORNA_DOPO_ORE * 3600000) {
    await aggiornaDati();
    render();
  }
})();
