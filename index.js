// Client JavaScript de l'API gratuite de Jour Tempo (https://jourtempo.fr/api/).
// Couleur Tempo d'aujourd'hui et de demain (RTE), jours EJP (EDF) et jours PP (RTE), sans clé ni compte.
// Les réponses restent en mémoire 15 minutes. « Aujourd'hui » et « demain » suivent le jour de la facture, à l'heure de
// Paris : Tempo va de 6 h à 6 h, la pointe d'un jour EJP de 7 h à 1 h.
// Condition de réutilisation des données : citer la source (champ « attribution »).

export const BASE_URL = "https://jourtempo.fr/api/v1/";
const MEMOIRE_MS = 15 * 60000; // la couleur de demain tombe en cours de matinée, un jour EJP peut changer le soir
const COULEURS = ["bleu", "blanc", "rouge"];
const cache = new Map();

/** Date (AAAA-MM-JJ) du jour en cours sur la facture quand il commence à `debut` heures, plus `decalage` jours. */
function jourFacture(debut, decalage, maintenant) {
  const paris = maintenant.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }); // « 2026-12-07 03:00:00 »
  const d = new Date(`${paris.replace(" ", "T")}Z`);
  d.setUTCHours(d.getUTCHours() - debut + 24 * decalage);
  return d.toISOString().slice(0, 10);
}
const bloc = (donnees, jour) => [donnees.aujourdhui, donnees.demain].find((b) => b?.date === jour);
const valable = (donnees, maintenant) => !(maintenant.getTime() >= Date.parse(donnees.perime_apres));

async function lire(fichier, { rafraichir = false, fetchImpl = globalThis.fetch, maintenant = new Date() } = {}) {
  const enMemoire = cache.get(fichier);
  if (!rafraichir && enMemoire && maintenant.getTime() < enMemoire.perime) return enMemoire.donnees;
  const reponse = await fetchImpl(BASE_URL + fichier, { headers: { Accept: "application/json" } });
  if (!reponse.ok) throw new Error(`Jour Tempo : ${fichier} a répondu ${reponse.status}`);
  const donnees = await reponse.json();
  const limite = Date.parse(donnees.perime_apres);
  const perime = maintenant.getTime() + MEMOIRE_MS;
  cache.set(fichier, { donnees, perime: Number.isNaN(limite) ? perime : Math.min(perime, limite) });
  return donnees;
}

/** Réponse complète de tempo.json (aujourd'hui, demain, saison, calendrier). */
export const tempo = (options) => lire("tempo.json", options);
/** Réponse complète de ejp.json. */
export const ejp = (options) => lire("ejp.json", options);
/** Réponse complète de pp.json (jours de pointe PP, RTE). */
export const pp = (options) => lire("pp.json", options);

async function couleur(decalage, options = {}) {
  const maintenant = options.maintenant ?? new Date();
  const donnees = await tempo({ ...options, maintenant });
  if (!valable(donnees, maintenant)) return "inconnu";
  const jour = jourFacture(6, decalage, maintenant);
  const code = bloc(donnees, jour)?.code ?? donnees.calendrier?.[jour];
  return COULEURS.includes(code) ? code : "inconnu";
}
/** Couleur facturée en ce moment (de 6 h à 6 h) : "bleu", "blanc", "rouge", ou "inconnu" si la source est en panne. */
export const couleurAujourdhui = (options) => couleur(0, options);
/** Couleur du jour Tempo suivant : "bleu", "blanc", "rouge", ou "inconnu" avant l'annonce de RTE. */
export const couleurDemain = (options) => couleur(1, options);
/** Jours restants de la couleur donnée dans la saison en cours. */
export async function joursRestants(couleur = "rouge", options) {
  return Number((await tempo(options)).saison.compteurs[couleur].restants);
}
async function ejpJour(decalage, options = {}) {
  const maintenant = options.maintenant ?? new Date();
  const donnees = await ejp({ ...options, maintenant });
  if (!valable(donnees, maintenant)) return null;
  const jour = jourFacture(1, decalage, maintenant);
  const b = bloc(donnees, jour);
  if (b) return ({ ejp: true, normal: false })[b.code] ?? null;
  return donnees.jours?.[jour]?.ejp ?? null;
}
/** true si aujourd'hui (jusqu'à 1 h du matin) est un jour EJP, false sinon, null si pas publié ou hors saison. */
export const ejpAujourdhui = (options) => ejpJour(0, options);
/** true si demain est un jour EJP, false sinon, null si pas encore publié ou hors saison. */
export const ejpDemain = (options) => ejpJour(1, options);
/** true si demain est un jour de pointe PP, false sinon, null si pas encore publié. */
export async function ppDemain(options) {
  return ({ pp: true, "non-pp": false, "non-eligible": false })[(await pp(options)).demain.code] ?? null;
}
/** Mention de source à afficher avec les données. */
export async function attribution(fichier = "tempo.json", options) { return (await lire(fichier, options)).attribution; }

/** Vide la mémoire (tests). */
export function viderCache() { cache.clear(); }
