// Bandi comunali: legge public.bandi_comunali su Supabase (RLS: solo il tuo utente).
// Mostra solo i bandi non scaduti, dal più vicino alla scadenza.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";
const d = new Date();
const oggi = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const fmtEuro = (n) => Number(n).toLocaleString("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function scheda(b) {
  const giorni = Math.round((new Date(b.scadenza + "T00:00:00") - new Date(oggi + "T00:00:00")) / 86400000);
  const url = urlSicuro(b.url), ufficiale = urlSicuro(b.url_ufficiale);
  return `
    <article class="tile offerta">
      <div class="testa">
        <span class="tipo-offerta">${esc(b.comune)}${b.provincia ? ` (${esc(b.provincia)})` : ""}</span>
        <span class="negozio">CIG ${esc(b.cig)}</span>
      </div>
      <h3>${esc(b.titolo)}</h3>
      ${b.importo ? `<p class="vantaggio">${fmtEuro(b.importo)}</p>` : ""}
      ${b.ente ? `<p class="come">Ente: ${esc(b.ente)}</p>` : ""}
      ${b.note ? `<p class="come">${esc(b.note)}</p>` : ""}
      <p class="${giorni <= 10 ? "urgente" : "muted"}">Scade il ${fmtData(b.scadenza)}${b.ora ? `, ore ${esc(b.ora)}` : ""}</p>
      <div class="piede">
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">Scheda →</a>` : ""}
        ${ufficiale ? `<a href="${esc(ufficiale)}" target="_blank" rel="noopener">Fonte ufficiale →</a>` : ""}
      </div>
    </article>`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";
  const { data, error } = await db.from("bandi_comunali")
    .select("titolo, comune, provincia, ente, cig, importo, scadenza, ora, url, url_ufficiale, note")
    .gte("scadenza", oggi)
    .order("scadenza", { ascending: true });
  if (error) {
    $("load-error").textContent = "Non riesco a caricare i bandi: " + error.message;
    $("lista").innerHTML = "";
    return;
  }
  $("lista").innerHTML = data.length ? data.map(scheda).join("") : `<p class="muted vuoto">Nessun bando aperto al momento.</p>`;
})();
