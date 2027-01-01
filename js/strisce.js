// Strisce: legge public.strisce_scommesse (RLS: solo le proprie righe, sola lettura).
// Le righe le scrive la ricerca del mercoledì; la domenica arrivano i gol e l'esito si calcola nel database.
const LEGHE = { I1: "Serie A", E0: "Premier League", SP1: "LaLiga", D1: "Bundesliga", F1: "Ligue 1" };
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
const perche = (m) => `${m.squadra} ${EVENTI[m.evento] || m.evento} da ${m.partite} partite`;

function giocata(r) {
  if (r.mercato === "1X") return `${r.casa} vince o pareggia (1X)`;
  if (r.mercato === "X2") return `${r.ospite} vince o pareggia (X2)`;
  if (r.mercato === "12") return "Niente pareggio (12)";
  return MERCATI[r.mercato] || r.mercato;
}

// prese, giocate concluse e saldo con 1 € a giocata
function conti(righe) {
  const chiuse = righe.filter((r) => r.esito === "presa" || r.esito === "persa");
  const prese = chiuse.filter((r) => r.esito === "presa");
  return { chiuse: chiuse.length, prese: prese.length, saldo: prese.reduce((s, r) => s + Number(r.quota), 0) - chiuse.length };
}
const euro = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${dec(Math.abs(n))} €`;

function rigaGiocata(r) {
  const url = urlSicuro(r.quota_url);
  const quota = `${dec(r.quota)}<small>${esc(r.bookmaker)}</small>`;
  const passata = r.esito === "in_attesa" && Date.now() > new Date(r.inizio).getTime();
  return `<div class="st-giocata">
    <div class="st-cosa">${esc(giocata(r))}<small>${r.motivi.map((m) => esc(perche(m))).join("<br>")}</small></div>
    ${url ? `<a class="st-quota" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${quota}</a>` : `<span class="st-quota">${quota}</span>`}
    <span class="st-esito ${esc(r.esito)}">${passata ? "Da verificare" : ESITI[r.esito]}</span>
  </div>`;
}

function lista(righe) {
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
        <div class="st-squadre">${esc(r.casa)} ${finita ? `<span class="st-ris">${r.gol_casa}-${r.gol_ospite}</span>` : "–"} ${esc(r.ospite)}<small>${esc(LEGHE[r.lega] || r.lega)}</small></div>
        ${rr.map(rigaGiocata).join("")}</div></div>`;
    }).join("")).join("")}</div>`;
}

const tile = (t, v, s) => `<div class="st-tile"><span>${t}</span><strong>${v}</strong><small>${s}</small></div>`;

function disegna(righe) {
  const box = document.getElementById("contenuto");
  if (!righe.length) { box.innerHTML = `<p class="muted">Ancora nessuna ricerca salvata.</p>`; return; }
  const ricerche = [...new Set(righe.map((r) => r.ricerca))].sort().reverse();
  const di = (d) => righe.filter((r) => r.ricerca === d);
  const ultima = di(ricerche[0]), u = conti(ultima), t = conti(righe);
  const aperte = ultima.filter((r) => r.esito === "in_attesa").length;
  box.innerHTML = `<div class="st-tiles">
      ${tile("Questa settimana", u.chiuse ? `${u.prese} su ${u.chiuse}` : ultima.length, u.chiuse ? `indovinate${aperte ? `, ${aperte} in attesa` : ""}` : "giocate in attesa")}
      ${tile("Dall'inizio", t.chiuse ? `${t.prese} su ${t.chiuse}` : "–", t.chiuse ? `indovinate (${Math.round(100 * t.prese / t.chiuse)}%)` : "prima verifica domenica")}
      ${tile("Saldo", t.chiuse ? euro(t.saldo) : "–", "con 1 € a giocata")}
    </div>
    <h3 class="st-titolo">Giocate della settimana</h3>
    <p class="muted st-sotto">Ricerca del ${dataLunga(ricerche[0])}</p>
    ${lista(ultima)}
    ${ricerche.length > 1 ? `<h3 class="st-titolo">Settimane precedenti</h3>` + ricerche.slice(1).map((d) => {
      const c = conti(di(d));
      return `<details class="st-passata"><summary>${dataLunga(d)}<span>${c.prese} su ${c.chiuse} · ${euro(c.saldo)}</span></summary>${lista(di(d))}</details>`;
    }).join("") : ""}`;
}

// Supabase restituisce al massimo 1000 righe per volta
async function leggiTutto() {
  const righe = [];
  for (let da = 0; ; da += 1000) {
    const { data, error } = await db.from("strisce_scommesse")
      .select("id, ricerca, lega, casa, ospite, inizio, mercato, quota, bookmaker, quota_url, motivi, gol_casa, gol_ospite, esito")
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
  try { disegna(await leggiTutto()); }
  catch (e) { console.error(e); document.getElementById("errore").textContent = "Non riesco a leggere le strisce. Ricarica la pagina."; }
})();
