// Pagina candidature: CRUD su Supabase (tabella public.candidature, protetta da RLS)

const STATI = {
  da_inviare: "Da inviare",
  inviata: "Inviata",
  colloquio: "Colloquio",
  offerta: "Offerta",
  rifiutata: "Rifiutata",
  ritirata: "Ritirata",
};

let candidature = [];
let filtro = "tutte";
let inModifica = null; // id della riga in modifica, null = nuova

const $ = (id) => document.getElementById(id);

// Costruisce testo sicuro: nessun innerHTML con dati dell'utente
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  children.forEach((c) => node.append(c));
  return node;
}

function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function fmtData(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/* ---------- Dati ---------- */

async function carica() {
  $("list-error").textContent = "";
  const { data, error } = await db
    .from("candidature")
    .select("*")
    .order("data_candidatura", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    $("list-error").textContent = "Errore nel caricamento: " + error.message;
    return;
  }
  candidature = data;
  render();
}

/* ---------- Render ---------- */

function renderFiltri() {
  const box = $("filters");
  box.replaceChildren();
  const voci = [["tutte", "Tutte"], ...Object.entries(STATI)];
  voci.forEach(([key, label]) => {
    const n = key === "tutte" ? candidature.length : candidature.filter((c) => c.stato === key).length;
    const b = el("button", { type: "button", className: "chip" + (filtro === key ? " active" : "") }, `${label} (${n})`);
    b.addEventListener("click", () => { filtro = key; render(); });
    box.append(b);
  });
}

function render() {
  renderFiltri();
  const righe = filtro === "tutte" ? candidature : candidature.filter((c) => c.stato === filtro);
  const tbody = $("rows");
  tbody.replaceChildren();

  $("empty").hidden = righe.length > 0;
  $("table").hidden = righe.length === 0;

  righe.forEach((c) => {
    const link = safeUrl(c.link_annuncio);
    const aziendaCell = el("td");
    if (link) {
      aziendaCell.append(el("a", { href: link, target: "_blank", rel: "noopener noreferrer", textContent: c.azienda }));
    } else {
      aziendaCell.textContent = c.azienda;
    }

    const badge = el("span", { className: "badge s-" + c.stato, textContent: STATI[c.stato] || c.stato });

    const edit = el("button", { type: "button", className: "ghost sm", textContent: "Modifica" });
    edit.addEventListener("click", () => apriForm(c));
    const del = el("button", { type: "button", className: "ghost sm danger", textContent: "Elimina" });
    del.addEventListener("click", () => elimina(c));

    const tr = el("tr", {},
      el("td", { textContent: fmtData(c.data_candidatura) }),
      aziendaCell,
      el("td", { textContent: c.ruolo }),
      el("td", {}, badge),
      el("td", { textContent: c.fonte || "" }),
      el("td", { className: "cell-actions" }, edit, del),
    );
    if (c.note) tr.title = c.note;
    tbody.append(tr);
  });
}

/* ---------- Form ---------- */

function apriForm(c = null) {
  inModifica = c ? c.id : null;
  $("dlg-title").textContent = c ? "Modifica candidatura" : "Nuova candidatura";
  $("form-error").textContent = "";
  $("f-azienda").value = c?.azienda ?? "";
  $("f-ruolo").value = c?.ruolo ?? "";
  $("f-stato").value = c?.stato ?? "inviata";
  $("f-data").value = c?.data_candidatura ?? new Date().toISOString().slice(0, 10);
  $("f-fonte").value = c?.fonte ?? "";
  $("f-sede").value = c?.sede ?? "";
  $("f-link").value = c?.link_annuncio ?? "";
  $("f-contatto").value = c?.contatto ?? "";
  $("f-note").value = c?.note ?? "";
  $("dlg").showModal();
}

async function salva(e) {
  e.preventDefault();
  $("form-error").textContent = "";

  const azienda = $("f-azienda").value.trim();
  const ruolo = $("f-ruolo").value.trim();
  const link = $("f-link").value.trim();

  if (!azienda || !ruolo) {
    $("form-error").textContent = "Azienda e ruolo sono obbligatori.";
    return;
  }
  if (link && !safeUrl(link)) {
    $("form-error").textContent = "Il link deve iniziare con http:// o https://";
    return;
  }

  const record = {
    azienda,
    ruolo,
    stato: $("f-stato").value,
    data_candidatura: $("f-data").value || new Date().toISOString().slice(0, 10),
    fonte: $("f-fonte").value.trim() || null,
    sede: $("f-sede").value.trim() || null,
    link_annuncio: link || null,
    contatto: $("f-contatto").value.trim() || null,
    note: $("f-note").value.trim() || null,
  };

  $("btn-save").disabled = true;
  const { error } = inModifica
    ? await db.from("candidature").update(record).eq("id", inModifica)
    : await db.from("candidature").insert(record); // user_id = auth.uid() di default
  $("btn-save").disabled = false;

  if (error) {
    $("form-error").textContent = "Salvataggio non riuscito: " + error.message;
    return;
  }
  $("dlg").close();
  await carica();
}

async function elimina(c) {
  if (!confirm(`Eliminare la candidatura a ${c.azienda} (${c.ruolo})? L'azione non si può annullare.`)) return;
  const { error } = await db.from("candidature").delete().eq("id", c.id);
  if (error) {
    $("list-error").textContent = "Eliminazione non riuscita: " + error.message;
    return;
  }
  await carica();
}

/* ---------- Avvio ---------- */

(async () => {
  const session = await requireSession();
  if (!session) return;
  $("user-email").textContent = session.user.email;

  Object.entries(STATI).forEach(([k, v]) => $("f-stato").append(el("option", { value: k, textContent: v })));

  $("logout").addEventListener("click", logout);
  $("btn-new").addEventListener("click", () => apriForm());
  $("btn-cancel").addEventListener("click", () => $("dlg").close());
  $("form").addEventListener("submit", salva);

  document.body.style.visibility = "visible";
  await carica();
})();
