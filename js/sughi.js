// Sughi di stagione: legge la tabella public.sughi su Supabase (RLS: solo il tuo utente)

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio",
  "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const meseOra = new Date().getMonth() + 1;

let sughi = [], filtro = "stagione";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const diStagione = (s) => Array.isArray(s.mesi) && s.mesi.includes(meseOra);

function render() {
  const lista = filtro === "stagione" ? sughi.filter(diStagione)
    : filtro === "congelare" ? sughi.filter((s) => s.congelare) : sughi;
  $("lista").innerHTML = lista.length
    ? lista.map((s) => `
      <a class="tile link sugo" href="sugo.html?id=${encodeURIComponent(s.id)}">
        <span class="verdura">${esc(s.verdura)}${s.congelare ? " · ❄️ si congela" : ""}</span>
        <h3>${esc(s.nome)}</h3>
        <p>${esc(s.descrizione)}</p>
        <p class="meta">${s.tempo_min ? `${s.tempo_min} min` : ""}${s.pasta ? ` · ${esc(s.pasta)}` : ""}</p>
      </a>`).join("")
    : `<p class="muted">Nessun sugo ${filtro === "stagione" ? `per ${MESI[meseOra - 1]}` : filtro === "congelare" ? "da congelare" : "salvato"} per ora.</p>`;

  document.querySelectorAll("#filtro button").forEach((b) => {
    const on = b.dataset.f === filtro;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;
  $("sottotitolo").textContent = `Un sugo per ogni verdura di ${MESI[meseOra - 1]}. Tocca un sugo per ingredienti e ricetta.`;
  document.body.style.visibility = "visible";

  const { data, error } = await db.from("sughi").select("id, nome, verdura, mesi, descrizione, pasta, tempo_min, congelare").order("verdura");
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
  render();
});
$("logout").addEventListener("click", logout);
