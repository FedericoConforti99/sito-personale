// Modello statistico per la pagina Calcio.
// Funzioni pure (nessun accesso al DOM né al database), usate da js/calcio.js.
//
// Idea: ogni squadra ha una forza in attacco e una in difesa, stimate dalle
// partite giocate in questa stagione (gol reali mescolati con gli xG, le partite
// recenti pesano di più). I gol attesi di una partita sono
//   media del campionato × attacco di chi segna × difesa di chi subisce
// e da lì una distribuzione di Poisson (con la correzione di Dixon-Coles per
// i punteggi bassi) dà la probabilità di ogni risultato esatto.
(function (global) {
  "use strict";

  const EMIVITA_GIORNI = 120;  // una partita di 120 giorni fa pesa la metà
  const PRIOR_PARTITE = 4;     // "partite virtuali" nella media: frena le stime con pochi dati
  const PESO_XG = 0.6;         // quanto contano gli xG rispetto ai gol veri
  const RHO = -0.08;           // correzione Dixon-Coles per 0-0, 1-0, 0-1, 1-1
  const MAX_GOL = 10;

  function giorni(a, b) { return (new Date(a) - new Date(b)) / 86400000; }

  function peso(dataPartita, riferimento) {
    const d = Math.max(0, giorni(riferimento, dataPartita));
    return Math.pow(0.5, d / EMIVITA_GIORNI);
  }

  // gol "misti": gol reali e xG, quando ci sono
  function golMisto(gol, xg) {
    if (xg === null || xg === undefined || isNaN(xg)) return gol;
    return PESO_XG * Number(xg) + (1 - PESO_XG) * gol;
  }

  function media(arr) { return arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0; }

  // Stima la forza delle squadre dalle partite giocate (prima di "riferimento")
  function stima(partite, riferimento) {
    const rif = riferimento || new Date().toISOString().slice(0, 10);
    const gioc = partite.filter((p) => p.giocata && p.data < rif);
    const squadre = new Set();
    gioc.forEach((p) => { squadre.add(p.casa); squadre.add(p.ospite); });

    const righe = gioc.map((p) => ({
      casa: p.casa, ospite: p.ospite, w: peso(p.data, rif),
      gc: golMisto(p.gol_casa, p.xg_casa), go: golMisto(p.gol_ospite, p.xg_ospite),
      cc: p.corner_casa, co: p.corner_ospite,
      yc: p.gialli_casa, yo: p.gialli_ospite,
      tc: p.tiri_porta_casa, to: p.tiri_porta_ospite,
    }));

    function mediaPesata(campo) {
      let s = 0, w = 0;
      righe.forEach((r) => { if (r[campo] !== null && r[campo] !== undefined) { s += r.w * r[campo]; w += r.w; } });
      return w ? s / w : null;
    }

    const lega = {
      golCasa: mediaPesata("gc") || 1.45, golOspite: mediaPesata("go") || 1.15,
      cornerCasa: mediaPesata("cc"), cornerOspite: mediaPesata("co"),
      gialliCasa: mediaPesata("yc"), gialliOspite: mediaPesata("yo"),
      tiriCasa: mediaPesata("tc"), tiriOspite: mediaPesata("to"),
    };

    // forza "fatto/subito" per una coppia di colonne, con aggiustamento per l'avversario
    function forze(campoC, campoO, mediaC, mediaO, iterazioni) {
      const att = {}, dif = {};
      squadre.forEach((t) => { att[t] = 1; dif[t] = 1; });
      if (mediaC === null || mediaO === null) return { att, dif };
      const m = (mediaC + mediaO) / 2;
      for (let it = 0; it < iterazioni; it++) {
        const nA = {}, dA = {}, nD = {}, dD = {};
        squadre.forEach((t) => { nA[t] = PRIOR_PARTITE * m; dA[t] = PRIOR_PARTITE * m; nD[t] = PRIOR_PARTITE * m; dD[t] = PRIOR_PARTITE * m; });
        righe.forEach((r) => {
          if (r[campoC] === null || r[campoC] === undefined || r[campoO] === null || r[campoO] === undefined) return;
          // attacco di casa contro difesa ospite
          nA[r.casa] += r.w * r[campoC]; dA[r.casa] += r.w * mediaC * dif[r.ospite];
          nA[r.ospite] += r.w * r[campoO]; dA[r.ospite] += r.w * mediaO * dif[r.casa];
          nD[r.ospite] += r.w * r[campoC]; dD[r.ospite] += r.w * mediaC * att[r.casa];
          nD[r.casa] += r.w * r[campoO]; dD[r.casa] += r.w * mediaO * att[r.ospite];
        });
        squadre.forEach((t) => { att[t] = nA[t] / dA[t]; dif[t] = nD[t] / dD[t]; });
      }
      return { att, dif };
    }

    return {
      riferimento: rif,
      partite: gioc.length,
      lega,
      gol: forze("gc", "go", lega.golCasa, lega.golOspite, 4),
      corner: forze("cc", "co", lega.cornerCasa, lega.cornerOspite, 1),
      gialli: forze("yc", "yo", lega.gialliCasa, lega.gialliOspite, 1),
      tiri: forze("tc", "to", lega.tiriCasa, lega.tiriOspite, 2),
    };
  }

  function poisson(k, l) {
    let p = Math.exp(-l);
    for (let i = 1; i <= k; i++) p *= l / i;
    return p;
  }

  function tau(i, j, lc, lo) {
    if (i === 0 && j === 0) return 1 - lc * lo * RHO;
    if (i === 0 && j === 1) return 1 + lc * RHO;
    if (i === 1 && j === 0) return 1 + lo * RHO;
    if (i === 1 && j === 1) return 1 - RHO;
    return 1;
  }

  function matrice(lc, lo, dixonColes) {
    const m = [];
    let tot = 0;
    for (let i = 0; i <= MAX_GOL; i++) {
      m.push([]);
      for (let j = 0; j <= MAX_GOL; j++) {
        const p = poisson(i, lc) * poisson(j, lo) * (dixonColes ? tau(i, j, lc, lo) : 1);
        m[i].push(p); tot += p;
      }
    }
    for (let i = 0; i <= MAX_GOL; i++) for (let j = 0; j <= MAX_GOL; j++) m[i][j] /= tot;
    return m;
  }

  function somma(m, cond) {
    let s = 0;
    for (let i = 0; i < m.length; i++) for (let j = 0; j < m.length; j++) if (cond(i, j)) s += m[i][j];
    return s;
  }

  // P(totale > soglia) con un totale di Poisson di media l
  function overPoisson(l, soglia) {
    let s = 0;
    for (let k = 0; k <= Math.floor(soglia); k++) s += poisson(k, l);
    return 1 - s;
  }

  function prevedi(modello, casa, ospite) {
    const L = modello.lega;
    const g = modello.gol, c = modello.corner, y = modello.gialli, t = modello.tiri;
    const f = (o, k, s) => (o[k] && o[k][s] !== undefined ? o[k][s] : 1);
    const lc = L.golCasa * f(g, "att", casa) * f(g, "dif", ospite);
    const lo = L.golOspite * f(g, "att", ospite) * f(g, "dif", casa);
    const m = matrice(lc, lo, true);
    const pt = matrice(lc * 0.45, lo * 0.45, false); // primo tempo: ~45% dei gol

    const esatti = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) esatti.push({ casa: i, ospite: j, p: m[i][j] });
    esatti.sort((a, b) => b.p - a.p);

    const p00 = m[0][0];
    const out = {
      golCasa: lc, golOspite: lo,
      uno: somma(m, (i, j) => i > j), x: somma(m, (i, j) => i === j), due: somma(m, (i, j) => i < j),
      over: {}, under: {},
      gg: somma(m, (i, j) => i > 0 && j > 0),
      portaInviolataCasa: somma(m, (i, j) => j === 0), portaInviolataOspite: somma(m, (i, j) => i === 0),
      segnaCasa: 1 - somma(m, (i) => i === 0), segnaOspite: 1 - somma(m, (i, j) => j === 0),
      primoGolCasa: (1 - p00) * lc / (lc + lo), primoGolOspite: (1 - p00) * lo / (lc + lo), nessunGol: p00,
      pt: { uno: somma(pt, (i, j) => i > j), x: somma(pt, (i, j) => i === j), due: somma(pt, (i, j) => i < j), over05: 1 - pt[0][0], over15: somma(pt, (i, j) => i + j > 1) },
      esatti: esatti.slice(0, 6),
    };
    out.unoX = out.uno + out.x; out.xDue = out.x + out.due; out.unoDue = out.uno + out.due;
    [0.5, 1.5, 2.5, 3.5, 4.5].forEach((s) => { out.over[s] = somma(m, (i, j) => i + j > s); out.under[s] = 1 - out.over[s]; });

    if (L.cornerCasa !== null) {
      const cc = L.cornerCasa * f(c, "att", casa) * f(c, "dif", ospite);
      const co = L.cornerOspite * f(c, "att", ospite) * f(c, "dif", casa);
      out.corner = { casa: cc, ospite: co, totale: cc + co, over: {} };
      [7.5, 8.5, 9.5, 10.5, 11.5].forEach((s) => { out.corner.over[s] = overPoisson(cc + co, s); });
    }
    if (L.gialliCasa !== null) {
      const yc = L.gialliCasa * f(y, "att", casa) * f(y, "dif", ospite);
      const yo = L.gialliOspite * f(y, "att", ospite) * f(y, "dif", casa);
      out.gialli = { casa: yc, ospite: yo, totale: yc + yo, over: {} };
      [2.5, 3.5, 4.5, 5.5].forEach((s) => { out.gialli.over[s] = overPoisson(yc + yo, s); });
    }
    if (L.tiriCasa !== null) {
      out.tiriPorta = { casa: L.tiriCasa * f(t, "att", casa) * f(t, "dif", ospite), ospite: L.tiriOspite * f(t, "att", ospite) * f(t, "dif", casa) };
    }
    return out;
  }

  // Probabilità implicite delle quote (tolto il margine del bookmaker)
  function implicite(q1, qx, q2) {
    if (!q1 || !qx || !q2) return null;
    const a = 1 / q1, b = 1 / qx, c = 1 / q2, s = a + b + c;
    return { uno: a / s, x: b / s, due: c / s };
  }
  function impliciteOU(qo, qu) {
    if (!qo || !qu) return null;
    const a = 1 / qo, b = 1 / qu;
    return { over: a / (a + b), under: b / (a + b) };
  }

  // Classifica e statistiche di squadra dalle partite giocate
  function classifica(partite) {
    const t = {};
    const nuova = (nome) => ({ nome, g: 0, v: 0, n: 0, p: 0, gf: 0, gs: 0, pt: 0, xg: 0, xga: 0, nxg: 0, forma: [],
      casa: { g: 0, v: 0, n: 0, p: 0, gf: 0, gs: 0 }, trasf: { g: 0, v: 0, n: 0, p: 0, gf: 0, gs: 0 },
      over25: 0, gg: 0, cleanSheet: 0, aSecco: 0, segnaPt: 0, corner: 0, cornerSubiti: 0, nCorner: 0, gialli: 0, nGialli: 0,
      tiri: 0, tiriPorta: 0, nTiri: 0 });
    const gioc = partite.filter((p) => p.giocata).sort((a, b) => (a.data < b.data ? -1 : 1));
    gioc.forEach((p) => {
      [[p.casa, "casa", p.gol_casa, p.gol_ospite, p.xg_casa, p.xg_ospite, p.corner_casa, p.corner_ospite, p.gialli_casa, p.tiri_casa, p.tiri_porta_casa, p.gol_casa_pt],
       [p.ospite, "trasf", p.gol_ospite, p.gol_casa, p.xg_ospite, p.xg_casa, p.corner_ospite, p.corner_casa, p.gialli_ospite, p.tiri_ospite, p.tiri_porta_ospite, p.gol_ospite_pt]]
        .forEach(([nome, dove, f, s, xf, xs, cf, cs, gi, ti, tp, fpt]) => {
          const r = t[nome] || (t[nome] = nuova(nome));
          const esito = f > s ? "V" : f === s ? "N" : "P";
          r.g++; r.gf += f; r.gs += s;
          r[esito.toLowerCase()]++; r.pt += esito === "V" ? 3 : esito === "N" ? 1 : 0;
          const d = r[dove]; d.g++; d.gf += f; d.gs += s; d[esito.toLowerCase()]++;
          if (xf !== null && xf !== undefined) { r.xg += Number(xf); r.xga += Number(xs); r.nxg++; }
          if (f + s > 2.5) r.over25++;
          if (f > 0 && s > 0) r.gg++;
          if (s === 0) r.cleanSheet++;
          if (f === 0) r.aSecco++;
          if (fpt > 0) r.segnaPt++;
          if (cf !== null && cf !== undefined) { r.corner += cf; r.cornerSubiti += cs; r.nCorner++; }
          if (gi !== null && gi !== undefined) { r.gialli += gi; r.nGialli++; }
          if (ti !== null && ti !== undefined) { r.tiri += ti; r.tiriPorta += tp || 0; r.nTiri++; }
          r.forma.push({ esito, data: p.data, avv: dove === "casa" ? p.ospite : p.casa, dove, f, s, id: p.id });
        });
    });
    return Object.values(t).sort((a, b) =>
      b.pt - a.pt || (b.gf - b.gs) - (a.gf - a.gs) || b.gf - a.gf || a.nome.localeCompare(b.nome));
  }

  function statLega(partite) {
    const g = partite.filter((p) => p.giocata);
    const n = g.length;
    const pct = (f) => (n ? g.filter(f).length / n : 0);
    const avg = (f) => { const v = g.map(f).filter((x) => x !== null && x !== undefined && !isNaN(x)); return v.length ? media(v) : null; };
    return {
      partite: n,
      golPartita: avg((p) => p.gol_casa + p.gol_ospite),
      golCasa: avg((p) => p.gol_casa), golOspite: avg((p) => p.gol_ospite),
      xgPartita: avg((p) => (p.xg_casa === null ? null : Number(p.xg_casa) + Number(p.xg_ospite))),
      uno: pct((p) => p.gol_casa > p.gol_ospite), x: pct((p) => p.gol_casa === p.gol_ospite), due: pct((p) => p.gol_casa < p.gol_ospite),
      over15: pct((p) => p.gol_casa + p.gol_ospite > 1.5), over25: pct((p) => p.gol_casa + p.gol_ospite > 2.5), over35: pct((p) => p.gol_casa + p.gol_ospite > 3.5),
      gg: pct((p) => p.gol_casa > 0 && p.gol_ospite > 0), zeroZero: pct((p) => p.gol_casa + p.gol_ospite === 0),
      golPt: avg((p) => (p.gol_casa_pt === null ? null : p.gol_casa_pt + p.gol_ospite_pt)),
      corner: avg((p) => (p.corner_casa === null ? null : p.corner_casa + p.corner_ospite)),
      gialli: avg((p) => (p.gialli_casa === null ? null : p.gialli_casa + p.gialli_ospite)),
      rossi: avg((p) => (p.rossi_casa === null ? null : p.rossi_casa + p.rossi_ospite)),
      tiri: avg((p) => (p.tiri_casa === null ? null : p.tiri_casa + p.tiri_ospite)),
    };
  }

  // Prova onesta del modello: ogni partita viene prevista usando solo le partite
  // giocate PRIMA di quel giorno, poi si confronta con il risultato vero.
  function verifica(partite, minimoPartite) {
    const gioc = partite.filter((p) => p.giocata).sort((a, b) => (a.data < b.data ? -1 : 1));
    const giorniDiversi = [...new Set(gioc.map((p) => p.data))];
    let n = 0, okMod = 0, okBook = 0, nBook = 0, brierMod = 0, brierBook = 0, okOU = 0, okOUBook = 0, nOUBook = 0;
    giorniDiversi.forEach((giorno) => {
      const prima = gioc.filter((p) => p.data < giorno);
      if (prima.length < (minimoPartite || 40)) return;
      const mod = stima(prima, giorno);
      gioc.filter((p) => p.data === giorno).forEach((p) => {
        const pr = prevedi(mod, p.casa, p.ospite);
        const vero = p.gol_casa > p.gol_ospite ? 0 : p.gol_casa === p.gol_ospite ? 1 : 2;
        const pm = [pr.uno, pr.x, pr.due];
        n++;
        if (pm.indexOf(Math.max(...pm)) === vero) okMod++;
        brierMod += pm.reduce((s, q, k) => s + Math.pow(q - (k === vero ? 1 : 0), 2), 0);
        if ((pr.over[2.5] > 0.5) === (p.gol_casa + p.gol_ospite > 2.5)) okOU++;
        const imp = implicite(p.quota_1, p.quota_x, p.quota_2);
        if (imp) {
          const pb = [imp.uno, imp.x, imp.due];
          nBook++;
          if (pb.indexOf(Math.max(...pb)) === vero) okBook++;
          brierBook += pb.reduce((s, q, k) => s + Math.pow(q - (k === vero ? 1 : 0), 2), 0);
        }
        const ou = impliciteOU(p.quota_over25, p.quota_under25);
        if (ou) { nOUBook++; if ((ou.over > 0.5) === (p.gol_casa + p.gol_ospite > 2.5)) okOUBook++; }
      });
    });
    return {
      n, esitoModello: n ? okMod / n : null, esitoBook: nBook ? okBook / nBook : null,
      brierModello: n ? brierMod / n : null, brierBook: nBook ? brierBook / nBook : null,
      ouModello: n ? okOU / n : null, ouBook: nOUBook ? okOUBook / nOUBook : null,
    };
  }

  /* ---------- Partite incerte e giocate alternative ---------- */

  // Una partita è "incerta" quando la favorita del modello ha meno del 45%,
  // oppure gioca fuori casa con meno del 55%: su questa stagione di Serie A
  // in questi casi l'esito 1X2 è stato indovinato meno di una volta su due.
  function favorita(pr) {
    const pm = [pr.uno, pr.x, pr.due];
    let f = pm.indexOf(Math.max(...pm));
    if (f === 1) f = pr.uno >= pr.due ? 0 : 2;
    return { lato: f, p: pm[f] };
  }
  function incerta(pr) {
    const f = favorita(pr);
    return f.p < 0.45 || (f.lato === 2 && f.p < 0.55);
  }

  // Giocate alternative: probabilità del modello e come si verifica il risultato
  function mercati(pr, casa, ospite) {
    const f = favorita(pr).lato;
    const sfav = f === 0 ? ospite : casa;
    return [
      { chiave: "dc", nome: f === 0 ? `1X (${casa} non perde)` : `X2 (${ospite} non perde)`, p: f === 0 ? pr.unoX : pr.xDue,
        esito: (gc, go) => (f === 0 ? gc >= go : go >= gc) },
      { chiave: "over15", nome: "Over 1,5", p: pr.over[1.5], esito: (gc, go) => gc + go >= 2 },
      { chiave: "under35", nome: "Under 3,5", p: pr.under[3.5], esito: (gc, go) => gc + go <= 3 },
      { chiave: "segnaSfav", nome: `Segna ${sfav}`, p: f === 0 ? pr.segnaOspite : pr.segnaCasa, esito: (gc, go) => (f === 0 ? go > 0 : gc > 0) },
      { chiave: "gg", nome: "Gol di entrambe (GG)", p: pr.gg, esito: (gc, go) => gc > 0 && go > 0 },
      { chiave: "ng", nome: "Almeno una non segna (NG)", p: 1 - pr.gg, esito: (gc, go) => gc === 0 || go === 0 },
      { chiave: "over25", nome: "Over 2,5", p: pr.over[2.5], esito: (gc, go) => gc + go >= 3 },
      { chiave: "under25", nome: "Under 2,5", p: pr.under[2.5], esito: (gc, go) => gc + go <= 2 },
    ];
  }

  // Quante volte ogni giocata si è verificata nelle partite incerte già giocate,
  // usando per ciascuna solo le informazioni disponibili prima di quel giorno.
  function storicoIncerte(partite, minimoPartite) {
    const gioc = partite.filter((p) => p.giocata).sort((a, b) => (a.data < b.data ? -1 : 1));
    const out = { partite: 0, esitoIndovinato: 0, mercati: {} };
    [...new Set(gioc.map((p) => p.data))].forEach((giorno) => {
      const prima = gioc.filter((p) => p.data < giorno);
      if (prima.length < (minimoPartite || 40)) return;
      const mod = stima(prima, giorno);
      gioc.filter((p) => p.data === giorno).forEach((p) => {
        const pr = prevedi(mod, p.casa, p.ospite);
        if (!incerta(pr)) return;
        out.partite++;
        const f = favorita(pr).lato;
        if ((f === 0 && p.gol_casa > p.gol_ospite) || (f === 2 && p.gol_ospite > p.gol_casa)) out.esitoIndovinato++;
        mercati(pr, p.casa, p.ospite).forEach((m) => {
          const s = out.mercati[m.chiave] || (out.mercati[m.chiave] = { ok: 0, n: 0, pSomma: 0 });
          s.n++; s.pSomma += m.p;
          if (m.esito(p.gol_casa, p.gol_ospite)) s.ok++;
        });
      });
    });
    return out;
  }

  // Le alternative consigliate per una partita incerta: probabili secondo il modello
  // (almeno il 60%) e che nelle partite incerte di questo campionato hanno funzionato
  // almeno quanto il modello si aspettava. Ordinate per probabilità, al massimo 3.
  function alternative(pr, casa, ospite, storico) {
    return mercati(pr, casa, ospite)
      .map((m) => {
        const s = storico && storico.mercati[m.chiave];
        return { ...m, storico: s && s.n ? { ok: s.ok, n: s.n, freq: s.ok / s.n, attesa: s.pSomma / s.n } : null };
      })
      .filter((m) => m.p >= 0.6 && (!m.storico || m.storico.n < 10 || m.storico.freq >= m.storico.attesa - 0.05))
      .sort((a, b) => b.p - a.p)
      .slice(0, 3);
  }

  // Le previsioni "di allora" di ogni partita giocata: per ciascun giorno il modello
  // usa solo le partite giocate prima. Con meno di minimoPartite precedenti non si prevede.
  // La giornata è stimata contando le partite già giocate dalle due squadre.
  function storicoPrevisioni(partite, minimoPartite) {
    const gioc = partite.filter((p) => p.giocata).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    const contate = {};
    const out = [];
    let giorno = null, mod = null;
    gioc.forEach((p, i) => {
      contate[p.casa] = (contate[p.casa] || 0) + 1;
      contate[p.ospite] = (contate[p.ospite] || 0) + 1;
      const giornata = Math.max(contate[p.casa], contate[p.ospite]);
      if (p.data !== giorno) {
        giorno = p.data;
        const prima = gioc.filter((x) => x.data < giorno);
        mod = prima.length >= (minimoPartite || 10) ? stima(prima, giorno) : null;
        mod && (mod.pochi = prima.length < 40);
      }
      const pr = mod ? prevedi(mod, p.casa, p.ospite) : null;
      out.push({ partita: p, giornata, pr, pochiDati: !!(mod && mod.pochi), incerta: pr ? incerta(pr) : false });
    });
    return out;
  }

  /* ---------- Strategie ---------- */

  // Tutte le giocate che una strategia può scegliere per una partita.
  // quota: quota media dei bookmaker quando la fonte la dà (1X2 e Over/Under 2,5).
  function giocate(pr, p) {
    const q = (x) => (x ? Number(x) : null);
    return [
      { chiave: "1", gruppo: "esito", nome: `1 · vince ${p.casa}`, p: pr.uno, quota: q(p.quota_1), esito: (a, b) => a > b },
      { chiave: "X", gruppo: "esito", nome: "X · pareggio", p: pr.x, quota: q(p.quota_x), esito: (a, b) => a === b },
      { chiave: "2", gruppo: "esito", nome: `2 · vince ${p.ospite}`, p: pr.due, quota: q(p.quota_2), esito: (a, b) => a < b },
      { chiave: "1X", gruppo: "doppia", nome: "1X", p: pr.unoX, esito: (a, b) => a >= b },
      { chiave: "X2", gruppo: "doppia", nome: "X2", p: pr.xDue, esito: (a, b) => a <= b },
      { chiave: "12", gruppo: "doppia", nome: "12", p: pr.unoDue, esito: (a, b) => a !== b },
      { chiave: "O15", gruppo: "gol", nome: "Over 1,5", p: pr.over[1.5], esito: (a, b) => a + b >= 2 },
      { chiave: "U35", gruppo: "gol", nome: "Under 3,5", p: pr.under[3.5], esito: (a, b) => a + b <= 3 },
      { chiave: "O25", gruppo: "gol", nome: "Over 2,5", p: pr.over[2.5], quota: q(p.quota_over25), esito: (a, b) => a + b >= 3 },
      { chiave: "U25", gruppo: "gol", nome: "Under 2,5", p: pr.under[2.5], quota: q(p.quota_under25), esito: (a, b) => a + b <= 2 },
      { chiave: "GG", gruppo: "gol", nome: "GG", p: pr.gg, esito: (a, b) => a > 0 && b > 0 },
      { chiave: "NG", gruppo: "gol", nome: "NG", p: 1 - pr.gg, esito: (a, b) => a === 0 || b === 0 },
      { chiave: "SC", gruppo: "segna", nome: `Segna ${p.casa}`, p: pr.segnaCasa, esito: (a) => a > 0 },
      { chiave: "SO", gruppo: "segna", nome: `Segna ${p.ospite}`, p: pr.segnaOspite, esito: (a, b) => b > 0 },
    ];
  }

  const migliore = (lista) => lista.reduce((m, g) => (!m || g.p > m.p ? g : m), null);

  // Strategie pronte. Ognuna, data la lista di giocate di una partita, ne sceglie una o nessuna.
  // regola "soglie": esito 1X2 più probabile se ≥ s1, altrimenti la giocata più probabile
  // tra le altre se ≥ s2, altrimenti niente.
  // s1t (facoltativa): soglia diversa quando la favorita gioca fuori casa.
  function regolaSoglie(s1, s2, s1t) {
    return (gs) => {
      const e = migliore(gs.filter((g) => g.gruppo === "esito"));
      const soglia = e.chiave === "2" && s1t !== null && s1t !== undefined ? s1t : s1;
      if (e.p >= soglia) return e;
      if (s2 === null || s2 === undefined) return null;
      const a = migliore(gs.filter((g) => g.gruppo !== "esito"));
      return a && a.p >= s2 ? a : null;
    };
  }
  const STRATEGIE = [
    { id: "under", inProva: true, migliore: true, nome: "Under 2,5 di valore: quota fino a 3 e almeno il 5% sopra la quota equa",
      regola: (gs) => { const u = gs.find((g) => g.chiave === "U25"); return u && u.quota && u.quota <= 3 && u.p * u.quota >= 1.05 ? u : null; } },
    { id: "sempre", nome: "Sempre l'esito 1X2 più probabile", regola: (gs) => migliore(gs.filter((g) => g.gruppo === "esito")) },
    { id: "e60", nome: "Solo esiti 1X2 sopra il 60%", regola: regolaSoglie(0.6, null) },
    { id: "e60a75", nome: "Esito sopra il 60%, altrimenti un'altra giocata sopra il 75%", regola: regolaSoglie(0.6, 0.75) },
    { id: "e50a70", nome: "Esito sopra il 50%, altrimenti un'altra giocata sopra il 70%", regola: regolaSoglie(0.5, 0.7) },
    { id: "c55t70", nome: "Vittoria in casa sopra il 55% o fuori sopra il 70%, altrimenti la giocata più probabile", regola: regolaSoglie(0.55, 0, 0.7) },
    { id: "max", nome: "La giocata più probabile in assoluto", regola: (gs) => migliore(gs) },
    { id: "dc", nome: "Sempre la doppia chance della favorita", regola: (gs) => { const e = migliore(gs.filter((g) => g.gruppo === "esito")); return gs.find((g) => g.chiave === (e.chiave === "2" ? "X2" : "1X")); } },
    { id: "o15", nome: "Sempre Over 1,5", regola: (gs) => gs.find((g) => g.chiave === "O15") },
    { id: "ou25", nome: "Over o Under 2,5, il più probabile", regola: (gs) => migliore(gs.filter((g) => g.chiave === "O25" || g.chiave === "U25")) },
    { id: "valore", nome: "Valore: 1X2 dove la quota paga più del 10% sopra quella equa", regola: (gs) => migliore(gs.filter((g) => g.gruppo === "esito" && g.quota && g.p * g.quota >= 1.1)) },
  ];

  // Applica una regola alle previsioni "di allora" (da storicoPrevisioni).
  // Il rendimento si calcola solo sulle giocate che hanno una quota vera dei bookmaker.
  function valutaStrategia(storico, regola) {
    const scelte = [];
    let giocate_ = 0, vinte = 0, conQuota = 0, profitto = 0, pSomma = 0;
    storico.forEach((s) => {
      if (!s.pr) return;
      const p = s.partita;
      const g = regola(giocate(s.pr, p), s);
      if (!g) { scelte.push({ s, g: null }); return; }
      const ok = g.esito(p.gol_casa, p.gol_ospite);
      giocate_++; pSomma += g.p;
      if (ok) vinte++;
      if (g.quota) { conQuota++; profitto += ok ? g.quota - 1 : -1; }
      scelte.push({ s, g, ok });
    });
    return { scelte, giocate: giocate_, vinte, saltate: scelte.length - giocate_, attese: pSomma,
      conQuota, profitto, rendimento: conQuota ? profitto / conQuota : null, tuttoConQuota: conQuota === giocate_ && giocate_ > 0 };
  }

  global.CalcioModello = { stima, prevedi, implicite, impliciteOU, classifica, statLega, verifica, incerta, favorita, mercati, storicoIncerte, alternative, storicoPrevisioni, giocate, regolaSoglie, STRATEGIE, valutaStrategia };
})(typeof window !== "undefined" ? window : globalThis);
