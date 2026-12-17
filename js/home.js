// Home: saluto, avatar e riordino dei riquadri a trascinamento (mouse e touch).
// L'ordine è salvato nei metadati dell'utente (user_metadata.ordine_home), così è uguale su ogni dispositivo.
const griglia = document.getElementById("griglia");
const bottone = document.getElementById("riordina");
const aiuto = document.getElementById("riordino-aiuto");
const chiave = (t) => t.getAttribute("href");
const riquadri = () => [...griglia.querySelectorAll("a.tile")];

function applicaOrdine(ordine) {
  if (!Array.isArray(ordine)) return;
  const pos = new Map(ordine.map((k, i) => [k, i]));
  const tutti = riquadri();
  // Riquadri nuovi (non ancora nell'ordine salvato) restano in fondo, nell'ordine predefinito
  tutti
    .map((t, i) => ({ t, p: pos.has(chiave(t)) ? pos.get(chiave(t)) : 1000 + i }))
    .sort((a, b) => a.p - b.p)
    .forEach(({ t }) => griglia.appendChild(t));
}

(async () => {
  const session = await requireSession();
  if (!session) return;
  const meta = session.user.user_metadata || {};
  if (meta.nome) {
    document.getElementById("saluto").textContent = "Ciao " + meta.nome;
    document.getElementById("avatar").textContent = meta.nome.trim().charAt(0).toUpperCase();
  }
  applicaOrdine(meta.ordine_home);
  document.body.style.visibility = "visible";
})();

// ---- Modalità riordino ----
let attivo = false;
let ordineIniziale = "";

bottone.addEventListener("click", async () => {
  attivo = !attivo;
  griglia.classList.toggle("riordino", attivo);
  bottone.classList.toggle("attivo", attivo);
  bottone.textContent = attivo ? "Fatto" : "Riordina";
  aiuto.hidden = !attivo;
  const ordine = riquadri().map(chiave);
  if (attivo) { ordineIniziale = ordine.join("|"); return; }
  if (ordine.join("|") === ordineIniziale) return;
  bottone.disabled = true;
  const { error } = await db.auth.updateUser({ data: { ordine_home: ordine } });
  bottone.disabled = false;
  if (error) alert("Non sono riuscito a salvare l'ordine. Riprova.");
});

// In modalità riordino i riquadri non aprono la pagina
griglia.addEventListener("click", (e) => { if (attivo) e.preventDefault(); });
griglia.addEventListener("dragstart", (e) => e.preventDefault());

let trascinato = null, presaX = 0, presaY = 0;

function segui(x, y) {
  trascinato.style.transform = "none";
  const r = trascinato.getBoundingClientRect();
  trascinato.style.transform = `translate(${x - presaX - r.left}px, ${y - presaY - r.top}px)`;
}

griglia.addEventListener("pointerdown", (e) => {
  if (!attivo || (e.pointerType === "mouse" && e.button !== 0)) return;
  const t = e.target.closest("a.tile");
  if (!t) return;
  e.preventDefault();
  trascinato = t;
  const r = t.getBoundingClientRect();
  presaX = e.clientX - r.left;
  presaY = e.clientY - r.top;
  t.classList.add("trascina");
  t.setPointerCapture(e.pointerId);
});

griglia.addEventListener("pointermove", (e) => {
  if (!trascinato) return;
  e.preventDefault();
  // Trova il riquadro più vicino al dito e sposta lì quello trascinato
  let migliore = null, distanza = Infinity;
  for (const t of riquadri()) {
    if (t === trascinato) continue;
    const r = t.getBoundingClientRect();
    const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    if (d < distanza) { distanza = d; migliore = t; }
  }
  if (migliore) {
    const r = migliore.getBoundingClientRect();
    const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (dentro) {
      const lista = riquadri();
      if (lista.indexOf(trascinato) < lista.indexOf(migliore)) migliore.after(trascinato);
      else migliore.before(trascinato);
    }
  }
  segui(e.clientX, e.clientY);
});

function rilascia() {
  if (!trascinato) return;
  trascinato.classList.remove("trascina");
  trascinato.style.transform = "";
  trascinato = null;
}
griglia.addEventListener("pointerup", rilascia);
griglia.addEventListener("pointercancel", rilascia);
