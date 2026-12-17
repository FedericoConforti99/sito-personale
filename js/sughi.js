// Sughi di stagione: legge la tabella public.sughi su Supabase (RLS: solo il tuo utente)

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio",
  "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const meseOra = new Date().getMonth() + 1;

const FILTRI = ["tutti", "stagione", "congelare", "secondi"];
// Il filtro scelto si ricorda (nell'indirizzo e nella sessione), così tornando dal dettaglio resta selezionato
const salvato = location.hash.slice(1) || sessionStorage.getItem("sughi.filtro");
let sughi = [], filtro = FILTRI.includes(salvato) ? salvato : "tutti";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const diStagione = (s) => Array.isArray(s.mesi) && s.mesi.includes(meseOra);

function renderChips() {
  document.querySelectorAll("#filtro button").forEach((b) => {
    const on = b.dataset.f === filtro;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
}

function render() {
  renderChips();
  const lista = filtro === "stagione" ? sughi.filter(diStagione)
    : filtro === "congelare" ? sughi.filter((s) => s.congelare)
    : filtro === "secondi" ? sughi.filter((s) => s.tipo === "secondo") : sughi;
  $("lista").innerHTML = lista.length
    ? lista.map((s) => `
      <a class="riga" href="sugo.html?id=${encodeURIComponent(s.id)}">
        <span class="nome">${esc(s.nome)}${s.tipo === "secondo" ? ` <span class="tipo">secondo</span>` : ""}${s.congelare ? ` <span title="Si congela">❄️</span>` : ""}</span>
        <span class="tag">${esc(s.verdura)}</span>
        <span class="tempo">${s.tempo_min ? `${s.tempo_min} min` : ""}</span>
      </a>`).join("")
    : `<p class="muted">Nessun sugo ${filtro === "stagione" ? `per ${MESI[meseOra - 1]}` : filtro === "congelare" ? "da congelare" : filtro === "secondi" ? "tra i secondi" : "salvato"} per ora.</p>`;
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;
  $("sottotitolo").textContent = `Sughi e secondi con le verdure di ${MESI[meseOra - 1]}. Tocca una ricetta per ingredienti e procedimento.`;
  renderChips();
  document.body.style.visibility = "visible";

  const { data, error } = await db.from("sughi").select("id, nome, verdura, mesi, descrizione, pasta, tempo_min, congelare, tipo").order("verdura");
  if (error) {
    $("load-error").textContent = "Non riesco a caricare i sughi: " + error.message;
    $("lista").innerHTML = "";
    return;
  }
  sughi = data;
  render();
})();

$("filtro").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-f]");
  if (!b) return;
  filtro = b.dataset.f;
  sessionStorage.setItem("sughi.filtro", filtro);
  history.replaceState(null, "", "#" + filtro);
  render();
});
$("logout").addEventListener("click", logout);
