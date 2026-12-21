// Edge Function "calcio-dati": scarica i CSV pubblici di football-data.co.uk
// (risultati della stagione in corso + prossime partite dei top 5 campionati)
// e li restituisce come JSON. Non scrive nulla: è la pagina, con la sessione
// dell'utente, a salvare le righe nella tabella calcio_partite (RLS).
// Richiede un JWT valido (verify_jwt attivo) di un utente loggato: la chiave
// anonima non basta.

const LEGHE = ["I1", "E0", "SP1", "D1", "F1"];
const BASE = "https://www.football-data.co.uk";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

function stagioneCorrente(oggi = new Date()): string {
  const y = oggi.getUTCFullYear() % 100;
  const inizio = oggi.getUTCMonth() >= 6 ? y : y - 1; // da luglio parte la nuova stagione
  const p = (n: number) => String((n + 100) % 100).padStart(2, "0");
  return p(inizio) + p(inizio + 1);
}

function righeCsv(testo: string): string[][] {
  const out: string[][] = [];
  for (const riga of testo.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!riga.trim()) continue;
    const campi: string[] = [];
    let cur = "", q = false;
    for (let i = 0; i < riga.length; i++) {
      const c = riga[i];
      if (c === '"') { if (q && riga[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === "," && !q) { campi.push(cur); cur = ""; }
      else cur += c;
    }
    campi.push(cur);
    out.push(campi);
  }
  return out;
}

function data(d: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec((d || "").trim());
  if (!m) return null;
  const anno = m[3].length === 2 ? "20" + m[3] : m[3];
  return `${anno}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function num(v: string | undefined): number | null {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function converti(righe: string[][], stagione: string, soloLeghe: Set<string>) {
  if (righe.length < 2) return [];
  const h = righe[0].map((x) => x.trim());
  const ix = (...nomi: string[]) => { for (const n of nomi) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const col = {
    div: ix("Div"), data: ix("Date"), ora: ix("Time"), casa: ix("HomeTeam"), ospite: ix("AwayTeam"),
    gc: ix("FTHG"), go: ix("FTAG"), gcpt: ix("HTHG"), gopt: ix("HTAG"), arb: ix("Referee"),
    xgc: ix("HxG"), xgo: ix("AxG"),
    tc: ix("HS"), to: ix("AS"), tpc: ix("HST"), tpo: ix("AST"), fc: ix("HF"), fo: ix("AF"),
    cc: ix("HC"), co: ix("AC"), yc: ix("HY"), yo: ix("AY"), rc: ix("HR"), ro: ix("AR"),
    q1: ix("AvgH", "B365H"), qx: ix("AvgD", "B365D"), q2: ix("AvgA", "B365A"),
    qo: ix("Avg>2.5", "B365>2.5"), qu: ix("Avg<2.5", "B365<2.5"),
  };
  const g = (r: string[], i: number) => (i >= 0 ? r[i] : undefined);
  const out = [];
  for (const r of righe.slice(1)) {
    const lega = (g(r, col.div) || "").trim();
    if (!soloLeghe.has(lega)) continue;
    const d = data(g(r, col.data) || "");
    const casa = (g(r, col.casa) || "").trim(), ospite = (g(r, col.ospite) || "").trim();
    if (!d || !casa || !ospite) continue;
    const gc = num(g(r, col.gc)), go = num(g(r, col.go));
    out.push({
      lega, stagione, data: d, ora: (g(r, col.ora) || "").trim() || null, casa, ospite,
      giocata: gc !== null && go !== null,
      gol_casa: gc, gol_ospite: go, gol_casa_pt: num(g(r, col.gcpt)), gol_ospite_pt: num(g(r, col.gopt)),
      xg_casa: num(g(r, col.xgc)), xg_ospite: num(g(r, col.xgo)),
      tiri_casa: num(g(r, col.tc)), tiri_ospite: num(g(r, col.to)),
      tiri_porta_casa: num(g(r, col.tpc)), tiri_porta_ospite: num(g(r, col.tpo)),
      falli_casa: num(g(r, col.fc)), falli_ospite: num(g(r, col.fo)),
      corner_casa: num(g(r, col.cc)), corner_ospite: num(g(r, col.co)),
      gialli_casa: num(g(r, col.yc)), gialli_ospite: num(g(r, col.yo)),
      rossi_casa: num(g(r, col.rc)), rossi_ospite: num(g(r, col.ro)),
      arbitro: (g(r, col.arb) || "").trim() || null,
      quota_1: num(g(r, col.q1)), quota_x: num(g(r, col.qx)), quota_2: num(g(r, col.q2)),
      quota_over25: num(g(r, col.qo)), quota_under25: num(g(r, col.qu)),
    });
  }
  return out;
}

async function scarica(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (sito personale)" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.slice(3); // BOM UTF-8
  const t = new TextDecoder("utf-8").decode(b);
  return t.includes("\uFFFD") ? new TextDecoder("latin1").decode(b) : t;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  // la firma del token la controlla già Supabase (verify_jwt): qui guardiamo solo il ruolo
  let ruolo = "";
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    ruolo = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))).role || "";
  } catch (_) { /* token non leggibile */ }
  if (ruolo !== "authenticated") {
    return new Response(JSON.stringify({ error: "Serve l'accesso" }), { status: 401, headers: { ...CORS, "Content-Type": "application/json" } });
  }
  const stagione = stagioneCorrente();
  const partite: unknown[] = [];
  const errori: string[] = [];
  await Promise.all(LEGHE.map(async (lega) => {
    try {
      partite.push(...converti(righeCsv(await scarica(`${BASE}/mmz4281/${stagione}/${lega}.csv`)), stagione, new Set([lega])));
    } catch (e) { errori.push(String(e)); }
  }));
  try {
    const prossime = converti(righeCsv(await scarica(`${BASE}/fixtures.csv`)), stagione, new Set(LEGHE));
    // le prossime partite non hanno risultato: le teniamo solo se non già giocate
    const giocate = new Set((partite as { lega: string; data: string; casa: string; ospite: string }[])
      .map((p) => `${p.lega}|${p.data}|${p.casa}|${p.ospite}`));
    for (const p of prossime) if (!giocate.has(`${p.lega}|${p.data}|${p.casa}|${p.ospite}`)) partite.push({ ...p, giocata: false });
  } catch (e) { errori.push(String(e)); }
  return new Response(JSON.stringify({ stagione, partite, errori }), {
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
