// Cose da fare: lista su public.cose_da_fare (RLS: solo il tuo utente).
// Tocca una voce per segnarla fatta (barrata) o riattivarla; × per eliminarla.

let voci = [];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const errore = (msg) => { $("load-error").textContent = msg || ""; };

// Da fare in cima (le più recenti prima), poi le fatte (le ultime fatte prima)
function ordina() {
  voci.sort((a, b) =>
    a.fatta !== b.fatta ? (a.fatta ? 1 : -1)
    : a.fatta ? String(b.fatta_il).localeCompare(String(a.fatta_il))
    : b.id - a.id);
}

function render() {
  ordina();
  const daFare = voci.filter((v) => !v.fatta).length;
  const fatte = voci.length - daFare;
  $("lista").innerHTML = voci.length
    ? voci.map((v) => `
      <li class="todo${v.fatta ? " fatta" : ""}" data-id="${v.id}">
        <button type="button" class="todo-toggle" aria-pressed="${v.fatta}">
          <span class="todo-check" aria-hidden="true">${v.fatta ? "✓" : ""}</span>
          <span class="todo-testo">${esc(v.testo)}</span>
        </button>
        <button type="button" class="todo-elimina" aria-label="Elimina: ${esc(v.testo)}">×</button>
      </li>`).join("")
    : `<li class="muted todo-vuoto">Niente da fare. Aggiungi una voce qui sopra.</li>`;
  $("pulisci").hidden = fatte === 0;
  $("pulisci").textContent = `Elimina le voci fatte (${fatte})`;
}

async function carica() {
  const { data, error } = await db.from("cose_da_fare").select("id, testo, fatta, fatta_il");
  if (error) { errore("Non riesco a caricare la lista: " + error.message); $("lista").innerHTML = ""; return; }
  errore();
  voci = data;
  render();
}

$("nuova").addEventListener("submit", async (e) => {
  e.preventDefault();
  const testo = $("testo").value.trim();
  if (!testo) return;
  $("aggiungi").disabled = true;
  const { data, error } = await db.from("cose_da_fare").insert({ testo }).select("id, testo, fatta, fatta_il").single();
  $("aggiungi").disabled = false;
  if (error) { errore("Non sono riuscito a salvare: " + error.message); return; }
  errore();
  voci.push(data);
  $("testo").value = "";
  $("testo").focus();
  render();
});

$("lista").addEventListener("click", async (e) => {
  const li = e.target.closest("li.todo");
  if (!li) return;
  const v = voci.find((x) => x.id === Number(li.dataset.id));
  if (!v) return;

  if (e.target.closest(".todo-elimina")) {
    const prima = voci;
    voci = voci.filter((x) => x !== v);
    render();
    const { error } = await db.from("cose_da_fare").delete().eq("id", v.id);
    if (error) { voci = prima; render(); errore("Non sono riuscito a eliminare: " + error.message); }
    return;
  }

  if (e.target.closest(".todo-toggle")) {
    const vecchio = { fatta: v.fatta, fatta_il: v.fatta_il };
    v.fatta = !v.fatta;
    v.fatta_il = v.fatta ? new Date().toISOString() : null;
    render();
    const { error } = await db.from("cose_da_fare").update({ fatta: v.fatta, fatta_il: v.fatta_il }).eq("id", v.id);
    if (error) { Object.assign(v, vecchio); render(); errore("Non sono riuscito a salvare: " + error.message); }
  }
});

$("pulisci").addEventListener("click", async () => {
  const fatte = voci.filter((v) => v.fatta);
  if (!fatte.length || !confirm(`Eliminare ${fatte.length} ${fatte.length === 1 ? "voce fatta" : "voci fatte"}?`)) return;
  const { error } = await db.from("cose_da_fare").delete().in("id", fatte.map((v) => v.id));
  if (error) { errore("Non sono riuscito a eliminare: " + error.message); return; }
  voci = voci.filter((v) => !v.fatta);
  render();
});

// Ricarica quando torni sulla pagina (es. modifiche fatte dall'altro dispositivo)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") carica(); });

$("logout").addEventListener("click", logout);

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;
  document.body.style.visibility = "visible";
  carica();
})();
