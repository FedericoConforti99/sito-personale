// Logica condivisa di autenticazione (Supabase Auth)
const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG;

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Da chiamare in cima a ogni pagina riservata: se non c'è sessione, torna al login.
async function requireSession() {
  const { data } = await db.auth.getSession();
  if (!data.session) {
    window.location.replace("index.html");
    return null;
  }
  mostraIniziale(data.session.user);
  return data.session;
}

// Mette l'iniziale del nome (dai metadati dell'account) nei cerchi .avatar
function mostraIniziale(user) {
  const nome = (user.user_metadata?.nome || user.email || "").trim();
  const iniziale = nome.charAt(0).toUpperCase();
  document.querySelectorAll(".avatar").forEach((el) => { el.textContent = iniziale; });
}

// Testi personali salvati nella tabella testi_app (RLS: solo i propri).
// Riempie gli elementi con data-testo="chiave" e restituisce { chiave: valore }.
async function caricaTesti() {
  const { data, error } = await db.from("testi_app").select("chiave, valore");
  const testi = {};
  if (!error) (data || []).forEach((r) => { testi[r.chiave] = r.valore; });
  document.querySelectorAll("[data-testo]").forEach((el) => {
    el.textContent = testi[el.dataset.testo] || "";
  });
  return testi;
}

async function logout() {
  await db.auth.signOut();
  window.location.replace("index.html");
}
