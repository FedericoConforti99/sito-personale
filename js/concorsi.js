// Concorsi a premi: legge public.concorsi e public.dati_personali (RLS: solo il tuo utente).
// I dati personali stanno solo nel database: qui ci sono soltanto i nomi dei campi.
// La pagina non invia mai i moduli: apre il sito del concorso e aiuta a copiare i dati.

const CAMPI = [
  ["nome", "Nome"], ["cognome", "Cognome"], ["email", "Email"], ["telefono", "Telefono"],
  ["indirizzo", "Indirizzo"], ["cap", "CAP"], ["citta", "Città"], ["provincia", "Provincia"],
  ["data_nascita", "Data di nascita"],
];
let concorsi = [], filtro = "da_fare", dati = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlSicuro = (u) => /^https?:\/\//i.test(u || "") ? u : "";

// Data di oggi nel fuso locale (YYYY-MM-DD), ricalcolata a ogni uso: la pagina può restare aperta oltre mezzanotte
function oggi() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const fmtData = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const giorniA = (iso) => Math.round((new Date(iso + "T00:00:00") - new Date(oggi() + "T00:00:00")) / 86400000);

// Nei concorsi giornalieri il segno vale solo per oggi: domani si può rigiocare
const fatto = (c) => c.frequenza === "giornaliera" ? c.partecipato_il === oggi() : !!c.partecipato_il;
const scaduto = (c) => c.scadenza < oggi();
const nonAperto = (c) => !!c.inizio && c.inizio > oggi();

function scadenzaTesto(c) {
  if (nonAperto(c)) return `<span class="muted">Apre il ${fmtData(c.inizio)}, scade il ${fmtData(c.scadenza)}</span>`;
  const g = giorniA(c.scadenza);
  const quando = g === 0 ? "Scade oggi" : g === 1 ? "Scade domani" : `Scade il ${fmtData(c.scadenza)}`;
  return `<span class="${g <= 7 ? "urgente" : "muted"}">${quando}${g > 1 && g <= 7 ? ` (tra ${g} giorni)` : ""}</span>`;
}

function scheda(c) {
  const url = urlSicuro(c.url), regole = urlSicuro(c.regolamento_url);
  const giornaliero = c.frequenza === "giornaliera", si = fatto(c);
  const testo = giornaliero ? (si ? "✓ Giocato oggi" : "Segna giocato oggi") : (si ? "✓ Partecipato" : "Segna partecipato");
  return `
    <article class="tile offerta concorso${si ? " fatto" : ""}">
      <div class="testa">
        ${giornaliero ? `<span class="tipo-offerta frequenza">Ogni giorno</span>` : ""}
        ${c.promotore ? `<span class="negozio">${esc(c.promotore)}</span>` : ""}
      </div>
      <h3>${esc(c.titolo)}</h3>
      <p class="vantaggio">${esc(c.premio)}</p>
      ${c.come_partecipare ? `<p>${esc(c.come_partecipare)}</p>` : ""}
      ${c.requisiti ? `<p class="come"><strong>Requisiti:</strong> ${esc(c.requisiti)}</p>` : ""}
      <div class="piede">
        ${scadenzaTesto(c)}
        ${regole ? `<a class="link-regole" href="${esc(regole)}" target="_blank" rel="noopener">Regolamento</a>` : ""}
      </div>
      <div class="azioni">
        ${url ? `<a class="vai" href="${esc(url)}" target="_blank" rel="noopener">${nonAperto(c) ? "Apri il sito" : "Partecipa"}</a>` : ""}
        ${nonAperto(c) ? "" : `<button type="button" class="ghost segna" data-id="${esc(c.id)}" aria-pressed="${si}">${testo}</button>`}
      </div>
    </article>`;
}

// Concorso scaduto: solo un promemoria, senza dettagli, link o bottoni
function schedaScaduta(c) {
  return `
    <article class="tile offerta concorso scaduto">
      <div class="testa">
        <span class="tipo-offerta bollo-scaduto">Scaduto</span>
        ${c.promotore ? `<span class="negozio">${esc(c.promotore)}</span>` : ""}
      </div>
      <h3>${esc(c.titolo)}</h3>
      <p class="vantaggio">${esc(c.premio)}</p>
      <div class="piede"><span>Scaduto il ${fmtData(c.scadenza)}</span>${c.partecipato_il ? "<span>✓ Avevi partecipato</span>" : ""}</div>
    </article>`;
}

function render() {
  document.querySelectorAll("#filtro button").forEach((b) => {
    const on = b.dataset.f === filtro;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  const validi = concorsi.filter((c) => !scaduto(c));
  // Gli scaduti stanno in fondo, dal più recente
  const passati = concorsi.filter((c) => scaduto(c) && (filtro !== "partecipati" || c.partecipato_il)).reverse();
  const lista = filtro === "tutti" ? validi : validi.filter((c) => fatto(c) === (filtro === "partecipati"));
  const vuoto = { da_fare: "Nessun concorso da fare al momento.", partecipati: "Non hai ancora segnato nessun concorso.", tutti: "Nessun concorso aperto al momento." };
  $("lista").innerHTML = lista.length ? lista.map(scheda).join("") : `<p class="muted vuoto">${vuoto[filtro]}</p>`;
  $("scaduti").hidden = !passati.length;
  $("lista-scaduti").innerHTML = passati.map(schedaScaduta).join("");
}

// ---- I miei dati ----
const valoreDato = (k) => k === "data_nascita" && dati?.[k] ? dati[k].split("-").reverse().join("/") : dati?.[k] || "";

function renderDati() {
  const pieni = CAMPI.filter(([k]) => valoreDato(k));
  $("dati-vista").innerHTML = (pieni.length
    ? `<div class="dati-lista">${pieni.map(([k, nome]) => `
        <button type="button" class="dato" data-campo="${k}">
          <span class="etichetta">${nome}</span><span class="valore">${esc(valoreDato(k))}</span><span class="copia" aria-live="polite">Copia</span>
        </button>`).join("")}</div>`
    : `<p class="muted dati-nota">Non hai ancora inserito i tuoi dati.</p>`)
    + `<button type="button" class="ghost" id="dati-modifica">${pieni.length ? "Modifica" : "Inserisci i dati"}</button>`;
}

function mostraForm(si) {
  $("dati-form").hidden = !si;
  $("dati-vista").hidden = si;
  $("dati-errore").textContent = "";
  if (si) CAMPI.forEach(([k]) => { $("dati-form").elements[k].value = dati?.[k] || ""; });
}

$("dati-vista").addEventListener("click", async (e) => {
  if (e.target.closest("#dati-modifica")) return mostraForm(true);
  const riga = e.target.closest(".dato");
  if (!riga) return;
  const etichetta = riga.querySelector(".copia");
  try {
    await navigator.clipboard.writeText(valoreDato(riga.dataset.campo));
    etichetta.textContent = "Copiato";
  } catch {
    etichetta.textContent = "Non copiato";
  }
  setTimeout(() => { etichetta.textContent = "Copia"; }, 1500);
});

$("dati-annulla").addEventListener("click", () => mostraForm(false));

$("dati-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const riga = { updated_at: new Date().toISOString() };
  CAMPI.forEach(([k]) => { riga[k] = e.target.elements[k].value.trim() || null; });
  $("dati-salva").disabled = true;
  const { data, error } = await db.from("dati_personali").upsert(riga, { onConflict: "user_id" }).select().single();
  $("dati-salva").disabled = false;
  if (error) { $("dati-errore").textContent = "Non riesco a salvare i dati: " + error.message; return; }
  dati = data;
  renderDati();
  mostraForm(false);
});

// ---- Elenco ----
$("filtro").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-f]");
  if (!b) return;
  filtro = b.dataset.f;
  render();
});

$("lista").addEventListener("click", async (e) => {
  const b = e.target.closest(".segna");
  if (!b) return;
  const c = concorsi.find((x) => x.id === b.dataset.id);
  const nuovo = fatto(c) ? null : oggi();
  b.disabled = true;
  const { error } = await db.from("concorsi").update({ partecipato_il: nuovo }).eq("id", c.id);
  $("load-error").textContent = error ? "Non riesco a salvare: " + error.message : "";
  if (!error) c.partecipato_il = nuovo;
  render();
});

(async () => {
  const session = await requireSession();
  if (!session) return;
  document.body.style.visibility = "visible";

  const [elenco, personali] = await Promise.all([
    db.from("concorsi")
      .select("id, titolo, promotore, premio, come_partecipare, requisiti, url, regolamento_url, frequenza, inizio, scadenza, partecipato_il")
      .order("scadenza").order("titolo"),
    db.from("dati_personali").select("*").maybeSingle(),
  ]);

  if (personali.error) {
    $("dati-errore").textContent = "Non riesco a caricare i tuoi dati: " + personali.error.message;
  } else {
    dati = personali.data;
    renderDati();
  }

  if (elenco.error) {
    $("load-error").textContent = "Non riesco a caricare i concorsi: " + elenco.error.message;
    $("lista").innerHTML = "";
    return;
  }
  concorsi = elenco.data;
  render();
})();
