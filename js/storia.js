// Linea del tempo delle cause della seconda guerra mondiale
const EVENTI = [
  ["1919", "Trattato di Versailles", "La Germania perde territori e colonie, deve ridurre l’esercito e pagare pesanti riparazioni.", "Lascia un forte desiderio di rivincita."],
  ["1922", "Mussolini al potere", "Dopo la marcia su Roma il re lo incarica di formare il governo. Poi nasce la dittatura fascista.", "Diventa un modello per altri movimenti autoritari."],
  ["1929", "Crisi economica", "Il crollo di Wall Street si diffonde in Europa: fallimenti e disoccupazione di massa.", "In Germania fa crescere il partito nazista."],
  ["1933", "Hitler al potere", "Diventa cancelliere e in pochi mesi instaura la dittatura.", "Avvia il riarmo e contesta Versailles."],
  ["1935", "Guerra d’Etiopia", "L’Italia invade l’Etiopia. La Società delle Nazioni impone sanzioni poco efficaci.", "L’Italia si avvicina alla Germania."],
  ["1936", "Renania, Spagna, Asse", "Hitler rimilitarizza la Renania, scoppia la guerra civile spagnola, nasce l’Asse Roma-Berlino.", "Francia e Regno Unito non fermano Hitler."],
  ["1937", "Il Giappone invade la Cina", "Inizia la guerra totale tra Giappone e Cina.", "Si apre il fronte asiatico."],
  ["1938", "Austria e Monaco", "La Germania annette l’Austria. A Monaco ottiene i Sudeti cecoslovacchi.", "È il culmine dell’appeasement."],
  ["1939", "Scoppia la guerra", "Occupazione di Praga, patto Germania-URSS il 23 agosto, invasione della Polonia il 1° settembre.", "Il 3 settembre Regno Unito e Francia dichiarano guerra."],
];

const el = (id) => document.getElementById(id);
let indice = 0;

const bottoniAnni = EVENTI.map((e, k) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.textContent = e[0];
  b.addEventListener("click", () => mostra(k));
  el("anni").appendChild(b);
  return b;
});

function mostra(k) {
  indice = k;
  const [anno, titolo, testo, effetto] = EVENTI[k];
  el("anno").textContent = anno;
  el("titolo").textContent = titolo;
  el("testo").textContent = testo;
  el("effetto").textContent = "→ " + effetto;
  bottoniAnni.forEach((b, i) => {
    b.classList.toggle("active", i === k);
    b.setAttribute("aria-pressed", i === k);
  });
  el("prima").disabled = k === 0;
  el("dopo").disabled = k === EVENTI.length - 1;
}

el("prima").addEventListener("click", () => mostra(indice - 1));
el("dopo").addEventListener("click", () => mostra(indice + 1));
mostra(0);

const FONTI = [
  "Firma a Versailles, 1919: H. e L. Kirtland, pubblico dominio",
  "I Quattro a Parigi, 1919: E. N. Jackson, US Army, pubblico dominio",
  "Fiume: F. Slocovich, pubblico dominio",
  "Quirinale, 1922: autore ignoto, pubblico dominio",
  "Mussolini e i suoi, 1922: autore ignoto, pubblico dominio",
  "Inflazione, 1923: G. Pahl, Bild 102-00104, Bundesarchiv, CC BY-SA 3.0 DE",
  "Wall Street, 1929: governo USA, pubblico dominio",
  "Chicago, 1931: National Archives USA (541927), pubblico dominio",
  "Tsitsihar, 1931: Osaka Mainichi, pubblico dominio",
  "Società delle Nazioni, 1932: R. Sennecke (BnF), pubblico dominio",
  "Potsdam, 1933: Bild 183-S38324, Bundesarchiv, CC BY-SA 3.0 DE",
  "Reichstag, 1933: autore ignoto, pubblico dominio",
  "Norimberga: G. Pahl, Bild 102-04062A, Bundesarchiv, CC BY-SA 3.0 DE",
  "Norimberga, 1935: C. Russell Collection, NARA, pubblico dominio",
  "Tembien, 1936: Istituto Luce, pubblico dominio",
  "Strasburgo, 1936: Agence Meurisse (BnF), pubblico dominio",
  "Guernica, 1937: Bild 183-H25224, Bundesarchiv, CC BY-SA 3.0 DE",
  "Mussolini a Berlino, 1937: Bild 183-C13771, Bundesarchiv, CC BY-SA 3.0 DE",
  "Shanghai, 1937: Wang Xiaoting, pubblico dominio",
  "Vienna, 1938: Bild 183-1987-0922-500, Bundesarchiv, CC BY-SA 3.0 DE",
  "Monaco, 1938: Bild 183-R69173, Bundesarchiv, CC BY-SA 3.0 DE",
  "Chamberlain, 1938: Ministry of Information, pubblico dominio",
  "Praga, 1939: Australian War Memorial P02188.003, pubblico dominio",
  "Cremlino, 1939: Bild 183-H27337, Bundesarchiv, CC BY-SA 3.0 DE",
  "Confine polacco, 1939: H. Sönnke, pubblico dominio",
  "Varsavia, 1939: Julien Bryan, pubblico dominio",
];
FONTI.forEach((f) => {
  const li = document.createElement("li");
  li.textContent = f;
  el("fonti").appendChild(li);
});

(async () => {
  if (await requireSession()) document.body.style.visibility = "visible";
})();
