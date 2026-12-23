// Calcolo del supermercato più economico, usato da spesa.html e sugo.html
// Tabelle ingredienti_spesa e prezzi_spesa su Supabase (RLS: solo il tuo utente)

const Spesa = {
  oggi() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  },
  euro: (n) => Number(n).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €",
  giorno: (iso) => { const [, m, g] = iso.split("-"); return `${Number(g)}/${Number(m)}`; },
  linkSicuro: (u) => (/^https:\/\//.test(u || "") ? u : null),

  async carica(chiavi) {
    let qi = db.from("ingredienti_spesa").select("chiave, nome, reparto, unita");
    let qp = db.from("prezzi_spesa").select("chiave, negozio, prodotto, formato, prezzo, prezzo_unita, inizio, scadenza, carta, nota, fonte, rilevato_il");
    if (chiavi) { qi = qi.in("chiave", chiavi); qp = qp.in("chiave", chiavi); }
    const [i, p] = await Promise.all([qi, qp]);
    if (i.error || p.error) throw i.error || p.error;
    return i.data.map((ing) => ({
      ...ing,
      prezzi: p.data.filter((x) => x.chiave === ing.chiave).sort((a, b) => a.prezzo_unita - b.prezzo_unita),
    }));
  },

  valido: (p, giorno) => (!p.inizio || p.inizio <= giorno) && (!p.scadenza || p.scadenza >= giorno),

  // Prezzi validi nel giorno scelto, dal più basso (uno per negozio)
  validi(ing, giorno) {
    const visti = new Set();
    return ing.prezzi.filter((p) => Spesa.valido(p, giorno) && !visti.has(p.negozio) && visti.add(p.negozio));
  },

  // Offerta che parte dopo il giorno scelto e costa meno del prezzo migliore di adesso
  prossima(ing, giorno) {
    const ora = Spesa.validi(ing, giorno)[0];
    return ing.prezzi.find((p) => p.inizio > giorno && (!ora || Number(p.prezzo_unita) < Number(ora.prezzo_unita))) || null;
  },

  unitario: (p, ing) => `${Spesa.euro(p.prezzo_unita)}/${ing.unita}`,
  dettaglio(p) {
    return [
      p.prodotto,
      p.prezzo ? `${p.formato} a ${Spesa.euro(p.prezzo)}` : p.formato,
      p.carta && `con ${p.carta}`,
      p.scadenza ? `fino al ${Spesa.giorno(p.scadenza)}` : "prezzo di scaffale",
      p.nota,
    ].filter(Boolean).join(" · ");
  },
};
