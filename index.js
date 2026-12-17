// Client JavaScript de l'API gratuite de Jour Tempo (https://jourtempo.fr/api/).
// Couleur Tempo d'aujourd'hui et de demain (RTE), jours EJP (EDF) et jours PP (RTE), sans clé ni compte.
// Les réponses restent en mémoire 15 minutes. Panne ou donnée périmée : "inconnu" ou null, sans exception. « Aujourd'hui » et « demain » suivent le jour de la facture, à l'heure de
// Paris : Tempo va de 6 h à 6 h, la pointe d'un jour EJP de 7 h à 1 h.
// Condition de réutilisation des données : citer la source (champ « attribution »).

export const BASE_URL = "https://jourtempo.fr/api/v1/";
const MEMOIRE_MS = 15 * 60000; // la couleur de demain tombe en cours de matinée, un jour EJP peut changer le soir
const PAUSE_MS = 60000; // jamais plus d'une lecture par minute et par fichier, même en panne
const DELAI_MS = 15000; // délai maximal d'une lecture
const COULEURS = ["bleu", "blanc", "rouge"];
const cache = new Map(); // fichier -> { donnees, relire, echec }

/** Source injoignable ou réponse illisible, sans réponse précédente en mémoire. */
export class JourTempoErreur extends Error {}

/** Date (AAAA-MM-JJ) du jour en cours sur la facture quand il commence à `debut` heures, plus `decalage` jours. */
function jourFacture(debut, decalage, maintenant) {
  const paris = maintenant.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }); // « 2026-12-07 03:00:00 »
  const d = new Date(`${paris.replace(" ", "T")}Z`);
  d.setUTCHours(d.getUTCHours() - debut + 24 * decalage);
  return d.toISOString().slice(0, 10);
}
const bloc = (donnees, jour) => [donnees.aujourdhui, donnees.demain].find((b) => b?.date === jour);
// Valable seulement si perime_apres est une date complète avec son fuseau, pas encore passée.
const AVEC_FUSEAU = /(Z|[+-]\d\d:\d\d)$/;
const valable = (donnees, maintenant) =>
  typeof donnees?.perime_apres === "string" && AVEC_FUSEAU.test(donnees.perime_apres) &&
  maintenant.getTime() < Date.parse(donnees.perime_apres);
// L'heure de la décision est lue APRÈS la réponse du réseau (sauf heure imposée par les tests).
const heure = (options) => options?.maintenant ?? new Date();

async function telecharger(fichier, fetchImpl) {
  const arret = new AbortController();
  const minuteur = setTimeout(() => arret.abort(), DELAI_MS);
  try {
    const reponse = await fetchImpl(BASE_URL + fichier, { headers: { Accept: "application/json" }, signal: arret.signal });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    const donnees = await reponse.json();
    if (donnees === null || typeof donnees !== "object" || Array.isArray(donnees)) throw new Error("réponse inattendue");
    return donnees;
  } finally {
    clearTimeout(minuteur);
  }
}

async function lire(fichier, { rafraichir = false, fetchImpl = globalThis.fetch, maintenant } = {}) {
  const avant = (maintenant ?? new Date()).getTime();
  const enMemoire = cache.get(fichier);
  if (!rafraichir && enMemoire) {
    if (enMemoire.donnees && avant < enMemoire.relire) return enMemoire.donnees;
    const depuisEchec = avant - (enMemoire.echec ?? -Infinity);
    if (depuisEchec >= 0 && depuisEchec < PAUSE_MS) {
      if (enMemoire.donnees) return enMemoire.donnees;
      throw new JourTempoErreur(`Jour Tempo : ${fichier} injoignable, nouvel essai dans une minute`);
    }
  }
  if (!enMemoire?.enCours) {
    // Un seul téléchargement à la fois par fichier : les appels simultanés attendent le même.
    const entree = cache.get(fichier) ?? { donnees: null, relire: 0, echec: null };
    entree.enCours = telecharger(fichier, fetchImpl).finally(() => { entree.enCours = null; });
    cache.set(fichier, entree);
  }
  const entree = cache.get(fichier);
  try {
    const donnees = await entree.enCours;
    const apres = (maintenant ?? new Date()).getTime();
    const limite = Date.parse(donnees.perime_apres);
    const relire = Number.isNaN(limite) ? apres + MEMOIRE_MS : Math.min(apres + MEMOIRE_MS, limite);
    Object.assign(entree, { donnees, relire: Math.max(relire, apres + PAUSE_MS), echec: null });
    return donnees;
  } catch (erreur) {
    entree.echec = (maintenant ?? new Date()).getTime();
    if (entree.donnees) return entree.donnees;
    throw new JourTempoErreur(`Jour Tempo : ${fichier} illisible (${erreur.message})`, { cause: erreur });
  }
}

/** Réponse encore valable, ou null (panne, réponse périmée ou sans date de validité). */
async function valide(fichier, options) {
  let donnees;
  try {
    donnees = await lire(fichier, options);
  } catch (erreur) {
    if (erreur instanceof JourTempoErreur) return null;
    throw erreur;
  }
  return valable(donnees, heure(options)) ? donnees : null;
}

/** Réponse complète de tempo.json (aujourd'hui, demain, saison, calendrier). */
export const tempo = (options) => lire("tempo.json", options);
/** Réponse complète de ejp.json. */
export const ejp = (options) => lire("ejp.json", options);
/** Réponse complète de pp.json (jours de pointe PP, RTE). */
export const pp = (options) => lire("pp.json", options);

async function couleur(decalage, options = {}) {
  const donnees = await valide("tempo.json", options);
  if (!donnees) return "inconnu";
  const jour = jourFacture(6, decalage, heure(options));
  let code = donnees.calendrier?.[jour];
  if (!COULEURS.includes(code)) code = bloc(donnees, jour)?.code;
  return COULEURS.includes(code) ? code : "inconnu";
}
/** Couleur facturée en ce moment (de 6 h à 6 h) : "bleu", "blanc", "rouge", ou "inconnu" (panne, donnée périmée). */
export const couleurAujourdhui = (options) => couleur(0, options);
/** Couleur du jour Tempo suivant : "bleu", "blanc", "rouge", ou "inconnu" avant l'annonce de RTE (ou en panne). */
export const couleurDemain = (options) => couleur(1, options);
/** Jours restants de la couleur donnée dans la saison en cours, null si inconnu. */
export async function joursRestants(couleur = "rouge", options) {
  const restants = (await valide("tempo.json", options))?.saison?.compteurs?.[couleur]?.restants;
  return Number.isInteger(restants) && restants >= 0 ? restants : null;
}
async function ejpJour(decalage, options = {}) {
  const donnees = await valide("ejp.json", options);
  if (!donnees) return null;
  const jour = jourFacture(1, decalage, heure(options));
  const etat = donnees.jours?.[jour]?.ejp;
  if (typeof etat === "boolean") return etat;
  const code = bloc(donnees, jour)?.code;
  return code === "ejp" ? true : code === "normal" ? false : null;
}
/** true si aujourd'hui (jusqu'à 1 h du matin) est un jour EJP, false sinon, null si pas publié, hors saison ou en panne.
 * C'est le jour EJP, pas la pointe : la pointe va de 7 h à 1 h le lendemain. */
export const ejpAujourdhui = (options) => ejpJour(0, options);
/** true si demain est un jour EJP, false sinon, null si pas encore publié, hors saison ou en panne. */
export const ejpDemain = (options) => ejpJour(1, options);
/** true si demain (date du calendrier, à Paris) est un jour de pointe PP, false sinon, null si pas encore publié ou en panne. */
export async function ppDemain(options = {}) {
  const donnees = await valide("pp.json", options);
  if (!donnees) return null;
  const jour = jourFacture(0, 1, heure(options));
  const code = donnees.calendrier?.[jour] ?? bloc(donnees, jour)?.code;
  return code === "pp" ? true : code === "non-pp" || code === "non-eligible" ? false : null;
}
/** Mention de source à afficher avec les données. */
export async function attribution(fichier = "tempo.json", options) { return (await lire(fichier, options)).attribution; }

/** Vide la mémoire (tests). */
export function viderCache() { cache.clear(); }
