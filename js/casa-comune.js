// Funzioni condivise dai calcolatori della sezione casa (mutuo.js e rendimento.js).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n, dec = 0) => Number(n).toLocaleString("it-IT", { useGrouping: "always", minimumFractionDigits: dec, maximumFractionDigits: dec });
const euro = (n) => `${num(Math.round(n))} €`;
const perc = (n) => `${num(n, 2)}%`;
const riga = (nome, valore, classe = "") => `<li${classe ? ` class="${classe}"` : ""}><span>${nome}</span><strong>${valore}</strong></li>`;

// "200.000" = duecentomila, "3,35" e "3.35" = tre virgola trentacinque
function leggiNumero(testo, percentuale) {
  let t = testo.replace(/[\s€%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (!percentuale && /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// Rata costante (ammortamento alla francese)
function rataMensile(capitale, tan, anni) {
  const n = anni * 12, i = tan / 1200;
  return i ? capitale * i / (1 - (1 + i) ** -n) : capitale / n;
}
function capitaleDaRata(rata, tan, anni) {
  const n = anni * 12, i = tan / 1200;
  return i ? rata * (1 - (1 + i) ** -n) / i : rata * n;
}

// Imposte sulla casa. Da privato si pagano sul valore catastale: senza rendita uso il
// prezzo, che dà la cifra massima. Da costruttore c'è l'IVA sul prezzo.
function imposteCasa(dati, prezzo) {
  const prima = dati.uso === "prima";
  if (dati.venditore === "costruttore") return prezzo * (prima ? 0.04 : 0.10) + 600;
  const base = dati.rendita ? dati.rendita * (prima ? 115.5 : 126) : prezzo;
  return Math.max(1000, base * (prima ? 0.02 : 0.09)) + 100;
}
const aliquotaMutuo = (dati) => dati.uso === "prima" ? 0.0025 : 0.02;

// dati: uso, venditore, rendita, agenzia (%), notaio, banca
function speseAcquisto(dati, prezzo, mutuo) {
  const s = {
    imposte: imposteCasa(dati, prezzo),
    agenzia: prezzo * (dati.agenzia || 0) / 100 * 1.22,
    notaio: dati.notaio || 0,
    banca: mutuo > 0 ? dati.banca || 0 : 0,
    impostaMutuo: mutuo * aliquotaMutuo(dati),
  };
  s.totale = s.imposte + s.agenzia + s.notaio + s.banca + s.impostaMutuo;
  return s;
}
