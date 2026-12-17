// Offerte casa: legge public.offerte_casa su Supabase (RLS: solo il tuo utente).
// Mostra solo le offerte non scadute (scadenza vuota o da oggi in poi).

const TIPI = { cashback: "Cashback", spendi_e_riprendi: "Spendi e riprendi", sconto: "Sconto", buono: "Buono", altro: "Offerta" };
const FILTRI = ["tutte", "cashback", "spendi_e_riprendi", "altro"];
const salvato = location.hash.slice(1);
let offerte = [], filtro = FILTRI.includes(salvato) ? salvato : "tutte";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Data di oggi nel fuso locale, formato YYYY-MM-DD
const d = new Date();
const oggi = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const giorniA = (iso) => Math.round((new Date(iso + "T00:00:00") - new Date(oggi + "T00:00:00")) / 86400000);
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";

function scadenzaTesto(o) {
  if (!o.scadenza) return `<span class="muted">Senza scadenza</span>`;
  const g = giorniA(o.scadenza);
  const quando = g === 0 ? "scade oggi" : g === 1 ? "scade domani" : `scade il ${fmtData(o.scadenza)}`;
  return `<span class="${g <= 7 ? "urgente" : "muted"}">${quando}${g > 1 && g <= 7 ? ` (tra ${g} giorni)` : ""}</span>`;
}

function render() {
  document.querySelectorAll("#filtro button").forEach((b) => {
    const on = b.dataset.f === filtro;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  const lista = filtro === "tutte" ? offerte
    : filtro === "altro" ? offerte.filter((o) => !["cashback", "spendi_e_riprendi"].includes(o.tipo))
    : offerte.filter((o) => o.tipo === filtro);
  $("lista").innerHTML = lista.length
    ? lista.map((o) => {
      const url = urlSicuro(o.url);
      return `
      <article class="tile offerta">
        <div class="testa">
          <span class="tipo-offerta t-${esc(o.tipo)}">${esc(TIPI[o.tipo] || "Offerta")}</span>
          ${o.negozio ? `<span class="negozio">${esc(o.negozio)}</span>` : ""}
        </div>
        <h3>${esc(o.titolo)}</h3>
        ${o.vantaggio ? `<p class="vantaggio">${esc(o.vantaggio)}</p>` : ""}
        ${o.descrizione ? `<p>${esc(o.descrizione)}</p>` : ""}
        ${o.come_ottenerla ? `<p class="come"><strong>Come ottenerla:</strong> ${esc(o.come_ottenerla)}</p>` : ""}
        <div class="piede">
          ${scadenzaTesto(o)}
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">Vai all'offerta →</a>` : ""}
        </div>
      </article>`;
    }).join("")
    : `<p class="muted vuoto">Nessuna offerta valida${filtro === "tutte" ? "" : " di questo tipo"} al momento.</p>`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;
  document.body.style.visibility = "visible";

  const { data, error } = await db.from("offerte_casa")
    .select("id, titolo, negozio, tipo, vantaggio, descrizione, come_ottenerla, url, scadenza")
    .or(`scadenza.is.null,scadenza.gte.${oggi}`)
    .order("scadenza", { ascending: true, nullsFirst: false });
  if (error) {
    $("load-error").textContent = "Non riesco a caricare le offerte: " + error.message;
    $("lista").innerHTML = "";
    return;
  }
  offerte = data;
  render();
})();

$("filtro").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-f]");
  if (!b) return;
  filtro = b.dataset.f;
  history.replaceState(null, "", "#" + filtro);
  render();
});
$("logout").addEventListener("click", logout);
