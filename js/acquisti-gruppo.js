// Acquisti di gruppo: sezione CONDIVISA tra tutti gli utenti del sito.
// public.acquisti_gruppo (le proposte) + public.acquisti_adesioni (chi si aggiunge e quanto).
// RLS: tutti gli utenti autenticati leggono tutto; ognuno modifica solo le proprie righe.

let me = null;          // { id, nome }
let acquisti = [];
let adesioni = [];
let filtro = sessionStorage.getItem("ag-filtro") || "aperti";
let inModifica = null;  // id dell'acquisto in modifica nel dialog

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const errore = (msg) => { $("load-error").textContent = msg || ""; };
const num = (n) => Number(n).toLocaleString("it-IT", { maximumFractionDigits: 2 });
const euro = (n) => Number(n).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const UNITA = { kg: "kg", pz: "pz", conf: "conf.", l: "l" };
const oggi = () => new Date().toISOString().slice(0, 10);
const dataIt = (d) => new Date(d + "T12:00:00").toLocaleDateString("it-IT", { day: "numeric", month: "long" });

const scaduto = (a) => a.scadenza && a.scadenza < oggi();
const aperto = (a) => !a.chiuso && !scaduto(a);
const adesioniDi = (a) => adesioni.filter((x) => x.acquisto_id === a.id);
const totale = (a) => Number(a.quantita) + adesioniDi(a).reduce((s, x) => s + Number(x.quantita), 0);

function impostaNome(nome) {
  me.nome = nome || "";
  $("avatar").textContent = (me.nome || "?").trim().charAt(0).toUpperCase();
  $("form-nome").hidden = !!me.nome;
}

function scheda(a) {
  const u = UNITA[a.unita] || a.unita;
  const mio = a.user_id === me.id;
  const ad = adesioniDi(a);
  const miaAd = ad.find((x) => x.user_id === me.id);
  const tot = totale(a);
  const pct = a.obiettivo ? Math.min(100, Math.round((tot / a.obiettivo) * 100)) : null;
  const stato = a.chiuso ? `<span class="tipo-offerta">Ordine chiuso</span>`
    : scaduto(a) ? `<span class="tipo-offerta">Adesioni scadute</span>`
    : a.obiettivo && tot >= a.obiettivo ? `<span class="tipo-offerta t-cashback">Obiettivo raggiunto</span>` : "";

  const meta = [`proposto da <strong>${esc(a.autore)}</strong>`];
  if (a.fornitore) meta.push(esc(a.fornitore));
  if (a.scadenza) meta.push(`adesioni entro il ${dataIt(a.scadenza)}`);

  const righe = [
    `<li><span>${esc(a.autore)} <em>organizza</em></span><strong>${num(a.quantita)} ${u}</strong></li>`,
    ...ad.map((x) => `<li${x.user_id === me.id ? ' class="mia"' : ""}><span>${esc(x.nome)}${x.nota ? ` <em>· ${esc(x.nota)}</em>` : ""}</span><strong>${num(x.quantita)} ${u}</strong></li>`),
  ].join("");

  let azioni = "";
  if (mio) {
    azioni = `
      <button type="button" class="ghost sm" data-az="modifica">Modifica</button>
      <button type="button" class="ghost sm" data-az="chiudi">${a.chiuso ? "Riapri" : "Chiudi ordine"}</button>
      <button type="button" class="ghost sm danger" data-az="elimina">Elimina</button>`;
  } else if (aperto(a)) {
    azioni = `
      <form class="ag-aderisci" data-az="aderisci">
        <label class="sr-only" for="q-${a.id}">Quanto ne vuoi</label>
        <input id="q-${a.id}" type="number" min="0.01" step="any" inputmode="decimal" placeholder="Quanto? (${u})" value="${miaAd ? miaAd.quantita : ""}" required>
        <input type="text" maxlength="300" placeholder="Nota (facoltativa)" value="${esc(miaAd?.nota || "")}">
        <button type="submit" class="sm">${miaAd ? "Aggiorna" : "Partecipo"}</button>
      </form>
      ${miaAd ? `<button type="button" class="ghost sm danger" data-az="ritira">Mi ritiro</button>` : ""}`;
  } else if (miaAd) {
    azioni = `<span class="muted">Partecipi con ${num(miaAd.quantita)} ${u}.</span>`;
  }

  return `
    <article class="tile ag${aperto(a) ? "" : " chiuso"}" data-id="${a.id}">
      <div class="offerta testa"><h3>${esc(a.prodotto)}</h3>${stato}</div>
      <p class="muted ag-meta">${meta.join(" · ")}</p>
      ${a.descrizione ? `<p>${esc(a.descrizione)}</p>` : ""}
      <div class="ag-totale">
        <div><strong>${num(tot)} ${u}</strong>${a.obiettivo ? ` <span class="muted">su ${num(a.obiettivo)} ${u} minimi per l'ingrosso</span>` : ""}
          ${a.prezzo != null ? `<span class="muted"> · circa ${euro(a.prezzo)}/${u}</span>` : ""}</div>
        ${pct != null ? `<div class="ag-barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>` : ""}
      </div>
      <ul class="ag-partecipanti">${righe}</ul>
      ${azioni ? `<div class="ag-azioni">${azioni}</div>` : ""}
    </article>`;
}

function render() {
  document.querySelectorAll("#filtri .chip").forEach((c) => c.classList.toggle("active", c.dataset.f === filtro));
  const visibili = acquisti.filter((a) =>
    filtro === "aperti" ? aperto(a)
    : filtro === "chiusi" ? !aperto(a)
    : a.user_id === me.id || adesioniDi(a).some((x) => x.user_id === me.id));
  const vuoto = { aperti: "Nessun acquisto aperto. Proponine uno tu!", chiusi: "Nessun acquisto chiuso.", miei: "Non hai ancora proposto né aderito a nessun acquisto." }[filtro];
  $("lista").innerHTML = visibili.length ? visibili.map(scheda).join("") : `<p class="muted">${vuoto}</p>`;
}

async function carica() {
  const [g, a] = await Promise.all([
    db.from("acquisti_gruppo").select("*").order("created_at", { ascending: false }),
    db.from("acquisti_adesioni").select("*").order("created_at"),
  ]);
  const err = g.error || a.error;
  if (err) { errore("Non riesco a caricare gli acquisti: " + err.message); $("lista").innerHTML = ""; return; }
  errore();
  acquisti = g.data;
  adesioni = a.data;
  render();
}

// ---- Nome visibile agli altri (salvato nel profilo utente) ----
$("form-nome").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = $("nome").value.trim();
  if (!nome) return;
  const { error } = await db.auth.updateUser({ data: { nome } });
  if (error) { errore("Non sono riuscito a salvare il nome: " + error.message); return; }
  errore();
  impostaNome(nome);
});

function serveNome() {
  if (me.nome) return false;
  errore("Prima scrivi il tuo nome qui sopra, così gli altri sanno chi partecipa.");
  $("nome").focus();
  return true;
}

// ---- Filtri ----
$("filtri").addEventListener("click", (e) => {
  const c = e.target.closest(".chip");
  if (!c) return;
  filtro = c.dataset.f;
  sessionStorage.setItem("ag-filtro", filtro);
  render();
});

// ---- Nuova proposta / modifica ----
// Le etichette riprendono l'unità scelta (kg, pezzi, …)
const NOMI_UNITA = { kg: "kg", pz: "pezzi", conf: "confezioni", l: "litri" };
const NOMI_UNITA_PREZZO = { kg: "kg", pz: "pezzo", conf: "confezione", l: "litro" };
function aggiornaEtichetteUnita() {
  const u = $("a-unita").value;
  const [qta, prezzo] = document.querySelectorAll("#form-acquisto .u-sel");
  qta.textContent = NOMI_UNITA[u];
  prezzo.textContent = NOMI_UNITA_PREZZO[u];
}
$("a-unita").addEventListener("change", aggiornaEtichetteUnita);

const campi = ["prodotto", "descrizione", "quantita", "unita", "obiettivo", "prezzo", "fornitore", "scadenza"];

function apriDialog(a) {
  if (serveNome()) return;
  inModifica = a ? a.id : null;
  $("dlg-titolo").textContent = a ? "Modifica acquisto" : "Proponi un acquisto";
  $("salva").textContent = a ? "Salva" : "Pubblica";
  campi.forEach((k) => { $("a-" + k).value = a ? (a[k] ?? "") : (k === "unita" ? "kg" : ""); });
  aggiornaEtichetteUnita();
  $("dlg-errore").textContent = "";
  $("dlg-acquisto").showModal();
}

$("nuovo").addEventListener("click", () => apriDialog(null));
$("annulla").addEventListener("click", () => $("dlg-acquisto").close());

$("form-acquisto").addEventListener("submit", async (e) => {
  e.preventDefault();
  const v = (k) => $("a-" + k).value.trim();
  const riga = {
    prodotto: v("prodotto"),
    descrizione: v("descrizione") || null,
    quantita: Number(v("quantita")),
    unita: v("unita"),
    obiettivo: v("obiettivo") ? Number(v("obiettivo")) : null,
    prezzo: v("prezzo") ? Number(v("prezzo")) : null,
    fornitore: v("fornitore") || null,
    scadenza: v("scadenza") || null,
  };
  if (!riga.prodotto || !(riga.quantita > 0)) { $("dlg-errore").textContent = "Servono prodotto e quantità."; return; }
  $("salva").disabled = true;
  const { error } = inModifica
    ? await db.from("acquisti_gruppo").update(riga).eq("id", inModifica)
    : await db.from("acquisti_gruppo").insert({ ...riga, autore: me.nome });
  $("salva").disabled = false;
  if (error) { $("dlg-errore").textContent = "Non sono riuscito a salvare: " + error.message; return; }
  $("dlg-acquisto").close();
  if (!inModifica) { filtro = "aperti"; sessionStorage.setItem("ag-filtro", filtro); }
  carica();
});

// ---- Azioni sulle schede ----
$("lista").addEventListener("submit", async (e) => {
  const f = e.target.closest("form.ag-aderisci");
  if (!f) return;
  e.preventDefault();
  if (serveNome()) return;
  const id = Number(f.closest("article").dataset.id);
  const [q, nota] = f.querySelectorAll("input");
  const quantita = Number(q.value);
  if (!(quantita > 0)) return;
  f.querySelector("button").disabled = true;
  const { error } = await db.from("acquisti_adesioni").upsert(
    { acquisto_id: id, user_id: me.id, nome: me.nome, quantita, nota: nota.value.trim() || null },
    { onConflict: "acquisto_id,user_id" });
  if (error) { f.querySelector("button").disabled = false; errore("Non sono riuscito a salvare: " + error.message); return; }
  errore();
  carica();
});

$("lista").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-az]");
  if (!b) return;
  const a = acquisti.find((x) => x.id === Number(b.closest("article").dataset.id));
  if (!a) return;
  let res;
  if (b.dataset.az === "modifica") return apriDialog(a);
  if (b.dataset.az === "chiudi") res = await db.from("acquisti_gruppo").update({ chiuso: !a.chiuso }).eq("id", a.id);
  if (b.dataset.az === "elimina") {
    if (!confirm(`Eliminare "${a.prodotto}" e tutte le adesioni?`)) return;
    res = await db.from("acquisti_gruppo").delete().eq("id", a.id);
  }
  if (b.dataset.az === "ritira") {
    if (!confirm("Ritirarti da questo acquisto?")) return;
    res = await db.from("acquisti_adesioni").delete().eq("acquisto_id", a.id).eq("user_id", me.id);
  }
  if (res?.error) { errore("Operazione non riuscita: " + res.error.message); return; }
  errore();
  carica();
});

// Ricarica quando torni sulla pagina (gli altri potrebbero aver aggiunto la loro parte)
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && me) carica(); });

(async () => {
  const session = await requireSession();
  if (!session) return;
  const { data } = await db.auth.getUser();
  const user = data.user || session.user;
  me = { id: user.id, nome: "" };
  impostaNome(user.user_metadata?.nome);
  document.body.style.visibility = "visible";
  carica();
})();
