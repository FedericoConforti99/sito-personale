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
  return data.session;
}

async function logout() {
  await db.auth.signOut();
  window.location.replace("index.html");
}
