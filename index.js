// Client JavaScript de l'API gratuite de Jour Tempo (https://jourtempo.fr/api/).
// Couleur Tempo d'aujourd'hui et de demain (RTE), jours EJP (EDF) et jours PP (RTE), sans clé ni compte.
// Les réponses restent en mémoire jusqu'à l'heure « perime_apres » donnée par l'API.
// Condition de réutilisation des données : citer la source (champ « attribution »).

export const BASE_URL = "https://jourtempo.fr/api/v1/";
const cache = new Map();

async function lire(fichier, { rafraichir = false, fetchImpl = globalThis.fetch } = {}) {
  const enMemoire = cache.get(fichier);
  if (!rafraichir && enMemoire && (!enMemoire.perime || Date.now() < enMemoire.perime)) return enMemoire.donnees;
  const reponse = await fetchImpl(BASE_URL + fichier, { headers: { Accept: "application/json" } });
  if (!reponse.ok) throw new Error(`Jour Tempo : ${fichier} a répondu ${reponse.status}`);
  const donnees = await reponse.json();
  const perime = donnees.perime_apres ? Date.parse(donnees.perime_apres) : NaN;
  cache.set(fichier, { donnees, perime: Number.isNaN(perime) ? null : perime });
  return donnees;
}

/** Réponse complète de tempo.json (aujourd'hui, demain, saison, calendrier). */
export const tempo = (options) => lire("tempo.json", options);
/** Réponse complète de ejp.json. */
export const ejp = (options) => lire("ejp.json", options);
/** Réponse complète de pp.json (jours de pointe PP, RTE). */
export const pp = (options) => lire("pp.json", options);

/** Couleur du jour : "bleu", "blanc" ou "rouge". */
export async function couleurAujourdhui(options) { return (await tempo(options)).aujourdhui.code; }
/** Couleur de demain : "bleu", "blanc", "rouge", ou "inconnu" avant l'annonce de RTE. */
export async function couleurDemain(options) { return (await tempo(options)).demain.code; }
/** Jours restants de la couleur donnée dans la saison en cours. */
export async function joursRestants(couleur = "rouge", options) {
  return Number((await tempo(options)).saison.compteurs[couleur].restants);
}
/** true si demain est un jour EJP, false sinon, null si pas encore publié ou hors saison. */
export async function ejpDemain(options) {
  return ({ ejp: true, normal: false })[(await ejp(options)).demain.code] ?? null;
}
/** true si demain est un jour de pointe PP, false sinon, null si pas encore publié. */
export async function ppDemain(options) {
  return ({ pp: true, "non-pp": false, "non-eligible": false })[(await pp(options)).demain.code] ?? null;
}
/** Mention de source à afficher avec les données. */
export async function attribution(fichier = "tempo.json", options) { return (await lire(fichier, options)).attribution; }

/** Vide la mémoire (tests). */
export function viderCache() { cache.clear(); }
