// "Gioca con amici": prende il link di invito dal server delle partite, che riconosce il login del sito.
const PARTITE = window.PARTITE_URL || "https://gioco-partite.federico-conforti5.workers.dev";
const am = (id) => document.getElementById("am-" + id);

async function chiediInvito(azione) {
  const { data } = await db.auth.getSession();
  if (!data.session) return window.location.replace("index.html");
  am("errore").textContent = "";
  const bottoni = document.querySelectorAll("#amici button");
  bottoni.forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch(PARTITE + "/inviti", {
      method: "POST",
      headers: { authorization: "Bearer " + data.session.access_token, "content-type": "application/json" },
      body: JSON.stringify({ azione }),
    });
    if (!r.ok) throw new Error(r.status);
    const { link } = await r.json();
    am("link").value = link;
    am("entra").href = link;
    am("prendi").hidden = true;
    am("pronto").hidden = false;
    return true;
  } catch {
    am("errore").textContent = "Il server delle partite non risponde. Riprova tra poco.";
  } finally {
    bottoni.forEach((b) => { b.disabled = false; });
  }
}

am("prendi").onclick = () => chiediInvito("mio");
am("copia").onclick = async () => {
  try { await navigator.clipboard.writeText(am("link").value); } catch { am("link").select(); document.execCommand("copy"); }
  am("copia").textContent = "Copiato";
  setTimeout(() => { am("copia").textContent = "Copia il link"; }, 2000);
};
// annullare fa uscire chi sta giocando: serve un secondo clic
let sicuro = 0;
am("annulla").onclick = async () => {
  if (!sicuro) {
    am("annulla").textContent = "Conferma: chi sta giocando esce";
    sicuro = setTimeout(() => { sicuro = 0; am("annulla").textContent = "Annulla e crea un link nuovo"; }, 5000);
    return;
  }
  clearTimeout(sicuro); sicuro = 0;
  const ok = await chiediInvito("annulla");
  am("annulla").textContent = "Annulla e crea un link nuovo";
  if (ok) am("errore").textContent = "Il vecchio link non vale più. Manda quello nuovo agli amici.";
};
