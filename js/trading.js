// Pagina Trading: grafico a candele dei titoli, letti dal Worker Cloudflare (database D1).
// Il sito controlla il login Supabase (requireSession); la password dei dati (APP_TOKEN)
// non è nel codice: si inserisce una volta per scheda e resta in sessionStorage.
const TR_CONFIG = {
  WORKER_URL: "https://trading-candele-api.federico-conforti5.workers.dev",
  AGGIORNA_OGNI_MIN: 10,
};
const TR_TITOLI = ["SPY", "CAT", "COST", "FTNT", "GOOGL", "JPM", "KO", "LLY", "LYB", "NEE", "ON", "PLD", "SLB", "SN", "SNDK", "VLO"];

let trTokenMem = "";
let dati = [];
let rangeCorrente = "1y";
let caricamento = 0;

/* ---------- Password dei dati ---------- */
function leggiToken() {
  try { return sessionStorage.getItem("trading_token") || trTokenMem; } catch (e) { return trTokenMem; }
}
function salvaToken(t) {
  trTokenMem = t;
  try { sessionStorage.setItem("trading_token", t); } catch (e) {}
}
function cancellaToken() {
  trTokenMem = "";
  try { sessionStorage.removeItem("trading_token"); } catch (e) {}
}
function mostraFormToken(msg) {
  document.getElementById("errore-token").textContent = msg || "";
  document.getElementById("form-token").hidden = false;
  document.getElementById("area-grafico").style.display = "none";
  document.getElementById("campo-token").focus();
}
function nascondiFormToken() {
  document.getElementById("form-token").hidden = true;
  document.getElementById("area-grafico").style.display = "";
}

/* ---------- Chiamate al Worker ---------- */
async function api(percorso, parametri) {
  const url = new URL(TR_CONFIG.WORKER_URL + percorso);
  Object.keys(parametri || {}).forEach(function (k) {
    if (parametri[k] !== null && parametri[k] !== undefined) url.searchParams.set(k, parametri[k]);
  });
  const r = await fetch(url.toString(), { headers: { Authorization: "Bearer " + leggiToken() } });
  if (r.status === 401) {
    cancellaToken();
    mostraFormToken("Password non valida.");
    throw new Error("Non autorizzato");
  }
  let corpo = {};
  try { corpo = await r.json(); } catch (e) {}
  if (!r.ok) throw new Error(corpo.error || ("Errore " + r.status));
  return corpo;
}

async function aggiornaDati() {
  let parametri = {};
  let totale = 0;
  for (let i = 0; i < 20; i++) {
    const res = await api("/api/update-daily", parametri);
    totale += res.inserted;
    if (!res.has_more) break;
    parametri = { start: res.next.start, end: res.next.end, feed: res.next.feed, page_token: res.next.page_token };
  }
  try { sessionStorage.setItem("trading_ultimo_agg", String(Date.now())); } catch (e) {}
  return totale;
}

/* ---------- Colori e grafico ---------- */
function colori() {
  const cs = getComputedStyle(document.documentElement);
  const v = function (n) { return cs.getPropertyValue(n).trim(); };
  return { card: v("--card"), muted: v("--muted"), line: v("--line"), soft: v("--soft"), accent: v("--accent"), su: v("--su"), giu: v("--giu"), media2: v("--media2") };
}

const elGrafico = document.getElementById("grafico");
const chart = LightweightCharts.createChart(elGrafico, {
  autoSize: true,
  layout: { background: { type: "solid", color: "#fffcf7" }, textColor: "#857869", fontFamily: "Inter, system-ui, sans-serif" },
  grid: { vertLines: { color: "#efe6d9" }, horzLines: { color: "#efe6d9" } },
  rightPriceScale: { borderColor: "#e7ddcf", scaleMargins: { top: 0.05, bottom: 0.25 } },
  timeScale: { borderColor: "#e7ddcf", rightOffset: 5 },
  crosshair: { mode: 0 },
});
const serieCandele = chart.addCandlestickSeries({ borderVisible: false });
const serieVolume = chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", priceLineVisible: false, lastValueVisible: false });
chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
const serieSma50 = chart.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false });
const serieSma200 = chart.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, visible: false });

function applicaTema() {
  const c = colori();
  chart.applyOptions({
    layout: { background: { type: "solid", color: c.card }, textColor: c.muted },
    grid: { vertLines: { color: c.soft }, horzLines: { color: c.soft } },
    rightPriceScale: { borderColor: c.line },
    timeScale: { borderColor: c.line },
  });
  serieCandele.applyOptions({ upColor: c.su, downColor: c.giu, wickUpColor: c.su, wickDownColor: c.giu });
  serieSma50.applyOptions({ color: c.accent });
  serieSma200.applyOptions({ color: c.media2 });
}

/* ---------- Calcoli ---------- */
function dataDaTs(ts) { return new Date(ts * 1000).toISOString().slice(0, 10); }

function sma(serie, n) {
  const out = [];
  let somma = 0;
  for (let i = 0; i < serie.length; i++) {
    somma += serie[i].close;
    if (i >= n) somma -= serie[i - n].close;
    if (i >= n - 1) out.push({ time: serie[i].time, value: somma / n });
  }
  return out;
}

function incroci(serie) {
  const c = colori();
  const m200 = new Map(sma(serie, 200).map(function (p) { return [p.time, p.value]; }));
  const segni = [];
  let prec = null;
  sma(serie, 50).forEach(function (p) {
    const v = m200.get(p.time);
    if (v === undefined) return;
    const segno = p.value > v ? 1 : -1;
    if (prec !== null && segno !== prec) {
      segni.push(segno > 0
        ? { time: p.time, position: "belowBar", color: c.su, shape: "arrowUp", text: "Acquisto" }
        : { time: p.time, position: "aboveBar", color: c.giu, shape: "arrowDown", text: "Vendita" });
    }
    prec = segno;
  });
  return segni;
}

// Per le strategie: mostraSegnali([{ time: "2024-03-01", lato: "acquisto" }, { time: "2024-06-10", lato: "vendita" }])
function mostraSegnali(lista) {
  const c = colori();
  serieCandele.setMarkers(lista.slice().sort(function (a, b) { return a.time < b.time ? -1 : 1; }).map(function (s) {
    return s.lato === "acquisto"
      ? { time: s.time, position: "belowBar", color: c.su, shape: "arrowUp", text: "Acquisto" }
      : { time: s.time, position: "aboveBar", color: c.giu, shape: "arrowDown", text: "Vendita" };
  }));
}
window.mostraSegnali = mostraSegnali;

/* ---------- Disegno ---------- */
function disegna() {
  const c = colori();
  serieCandele.setData(dati.map(function (d) { return { time: d.time, open: d.open, high: d.high, low: d.low, close: d.close }; }));
  serieVolume.setData(dati.map(function (d) {
    return { time: d.time, value: d.volume, color: (d.close >= d.open ? c.su : c.giu) + "66" };
  }));
  serieSma50.setData(sma(dati, 50));
  serieSma200.setData(sma(dati, 200));
  serieSma50.applyOptions({ visible: document.getElementById("sma50").checked });
  serieSma200.applyOptions({ visible: document.getElementById("sma200").checked });
  serieCandele.setMarkers(document.getElementById("segnali").checked ? incroci(dati) : []);
}

function applicaRange(r) {
  rangeCorrente = r;
  document.querySelectorAll("#periodi button").forEach(function (b) {
    b.classList.toggle("active", b.dataset.r === r);
  });
  if (!dati.length) return;
  if (r === "max") { chart.timeScale().fitContent(); return; }
  const mesi = { "1m": 1, "6m": 6, "1y": 12, "5y": 60 }[r];
  const fine = dati[dati.length - 1].time;
  const da = new Date(fine + "T00:00:00Z");
  da.setUTCMonth(da.getUTCMonth() - mesi);
  try {
    chart.timeScale().setVisibleRange({ from: da.toISOString().slice(0, 10), to: fine });
  } catch (e) {
    chart.timeScale().fitContent();
  }
}

function formatta(n) { return Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

function mostraLegenda(d) {
  const el = document.getElementById("legenda");
  if (!d) { el.textContent = ""; return; }
  const variazione = (d.close - d.open) / d.open * 100;
  const classe = variazione >= 0 ? "su" : "giu";
  el.innerHTML = "<b>" + d.time + "</b> &nbsp; Ap " + formatta(d.open) + " &nbsp; Max " + formatta(d.high) +
    " &nbsp; Min " + formatta(d.low) + " &nbsp; Chiusura <b>" + formatta(d.close) + "</b> &nbsp; " +
    "<span class=\"" + classe + "\">" + (variazione >= 0 ? "+" : "") + formatta(variazione) + "%</span>";
}

chart.subscribeCrosshairMove(function (param) {
  const c = param.time && param.seriesData ? param.seriesData.get(serieCandele) : null;
  if (c) { mostraLegenda({ time: param.time, open: c.open, high: c.high, low: c.low, close: c.close }); }
  else if (dati.length) { mostraLegenda(dati[dati.length - 1]); }
});

/* ---------- Stato e caricamento ---------- */
function stato(testo, errore) {
  const el = document.getElementById("stato");
  el.textContent = testo || "";
  el.classList.toggle("errore", !!errore);
}

async function carica() {
  const ticker = document.getElementById("titolo").value;
  const mio = ++caricamento;
  stato("Carico " + ticker + "…");
  try {
    const res = await api("/api/daily", { ticker: ticker, from: 0, limit: 5000 });
    if (mio !== caricamento) return;
    dati = res.candles.map(function (c) {
      return { time: dataDaTs(c.ts), open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
    });
    if (!dati.length) {
      serieCandele.setData([]);
      stato("Nessun dato per " + ticker + ". Prova \"Aggiorna dati\".", true);
      return;
    }
    disegna();
    applicaRange(rangeCorrente);
    mostraLegenda(dati[dati.length - 1]);
    stato(ticker + ": " + dati.length + " candele, dal " + dati[0].time + " al " + dati[dati.length - 1].time + ".");
  } catch (e) {
    if (e.message !== "Non autorizzato") stato(e.message, true);
  }
}

async function aggiornaERicarica() {
  const bottone = document.getElementById("aggiorna");
  bottone.disabled = true;
  stato("Aggiornamento dati in corso…");
  try {
    const n = await aggiornaDati();
    await carica();
    stato(document.getElementById("stato").textContent + " Aggiornamento completato (" + n + " candele scritte).");
  } catch (e) {
    if (e.message !== "Non autorizzato") stato(e.message, true);
  } finally {
    bottone.disabled = false;
  }
}

/* ---------- Avvio ---------- */
async function avviaDati() {
  if (!leggiToken()) { mostraFormToken(""); return; }
  nascondiFormToken();
  let ultimo = 0;
  try { ultimo = parseInt(sessionStorage.getItem("trading_ultimo_agg") || "0", 10); } catch (e) {}
  const vecchio = Date.now() - ultimo > TR_CONFIG.AGGIORNA_OGNI_MIN * 60000;
  await carica();
  if (vecchio) await aggiornaERicarica();
}

const selTitolo = document.getElementById("titolo");
TR_TITOLI.forEach(function (t) {
  const o = document.createElement("option");
  o.value = t; o.textContent = t;
  selTitolo.appendChild(o);
});
selTitolo.addEventListener("change", carica);
document.querySelectorAll("#periodi button").forEach(function (b) {
  b.addEventListener("click", function () { applicaRange(b.dataset.r); });
});
["sma50", "sma200", "segnali"].forEach(function (id) {
  document.getElementById(id).addEventListener("change", function () { if (dati.length) disegna(); });
});
document.getElementById("aggiorna").addEventListener("click", aggiornaERicarica);
document.getElementById("form-token").addEventListener("submit", function (ev) {
  ev.preventDefault();
  const t = document.getElementById("campo-token").value.trim();
  if (!t) return;
  salvaToken(t);
  document.getElementById("campo-token").value = "";
  try { sessionStorage.removeItem("trading_ultimo_agg"); } catch (e) {}
  avviaDati();
});

applicaTema();
applicaRange(rangeCorrente);

(async function () {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  avviaDati();
})();
