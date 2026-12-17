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
const ATTRIBUTION = "Données : RTE et EDF, via Jour Tempo (https://jourtempo.fr/api/)";
// Date complète avec fuseau, comme l'écrit l'API : 2026-12-18T12:00:00+01:00
// (heures 00 à 23, au plus trois décimales : même règle que le paquet Python)
const DATE_HEURE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/;
/** Instant de perime_apres en millisecondes, ou NaN si absente, incomplète ou impossible (30 février…). */
function limite(donnees) {
  const texte = donnees?.perime_apres;
  const m = typeof texte === "string" ? DATE_HEURE.exec(texte) : null;
  if (!m) return NaN;
  const [an, mois, jour, h, mi, s] = m.slice(1, 7).map(Number);
  const joursDuMois = new Date(Date.UTC(an, mois, 0)).getUTCDate();
  if (mois < 1 || mois > 12 || jour < 1 || jour > joursDuMois || h > 23 || mi > 59 || s > 59) return NaN;
  if (m[7] !== undefined && (Number(m[7]) > 14 || Number(m[8]) > 59)) return NaN;
  return Date.parse(texte);
}
// Valable seulement si perime_apres est lisible et pas encore passée (NaN : jamais valable).
const valable = (donnees, instant) => instant.getTime() < limite(donnees);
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
  let entree = cache.get(fichier);
  const avant = (maintenant ?? new Date()).getTime();
  // Une réponse fraîche sert tout de suite, même pendant une actualisation forcée (mais pas une réponse
  // déjà périmée, gardée seulement pendant la pause d'une minute : on attend alors la lecture en cours).
  if (!rafraichir && entree?.donnees && avant < entree.relire && (!entree.enCours || avant < limite(entree.donnees))) {
    return entree.donnees;
  }
  // Un seul téléchargement à la fois par fichier : les appels qui se chevauchent attendent le même.
  if (entree?.enCours) return entree.enCours;
  if (!rafraichir && entree) {
    const depuisEchec = avant - (entree.echec ?? -Infinity);
    if (depuisEchec >= 0 && depuisEchec < PAUSE_MS) {
      if (entree.donnees) return entree.donnees;
      throw new JourTempoErreur(`Jour Tempo : ${fichier} injoignable, nouvel essai dans une minute`);
    }
  }
  if (!entree) {
    entree = { donnees: null, relire: 0, echec: null, enCours: null };
    cache.set(fichier, entree);
  }
  const operation = (async () => {
    await null; // la promesse est enregistrée avant que fetchImpl ne s'exécute (fournisseur réentrant)
    let donnees;
    try {
      donnees = await telecharger(fichier, fetchImpl);
    } catch (erreur) {
      entree.echec = (maintenant ?? new Date()).getTime();
      if (entree.donnees) return entree.donnees;
      throw new JourTempoErreur(`Jour Tempo : ${fichier} illisible (${erreur?.message ?? String(erreur)})`, { cause: erreur });
    }
    const recu = (maintenant ?? new Date()).getTime();
    const fin = limite(donnees);
    if (recu < fin) {
      // Réponse valable : relue au bout de 15 minutes, ou dès son échéance si elle tombe avant.
      Object.assign(entree, { donnees, relire: Math.min(recu + MEMOIRE_MS, fin), echec: null });
    } else if (entree.donnees && recu < limite(entree.donnees)) {
      entree.relire = recu + PAUSE_MS; // réponse inutilisable : on garde l'ancienne, encore valable
    } else {
      Object.assign(entree, { donnees, relire: recu + PAUSE_MS, echec: null }); // nouvel essai dans une minute
    }
    return entree.donnees;
  })();
  entree.enCours = operation;
  try {
    return await operation;
  } finally {
    if (entree.enCours === operation) entree.enCours = null;
  }
}

/** [réponse encore valable ou null, heure de la décision] : l'heure est lue une seule fois, après la réponse. */
async function valide(fichier, options) {
  let donnees = null;
  try {
    donnees = await lire(fichier, options);
  } catch (erreur) {
    if (!(erreur instanceof JourTempoErreur)) throw erreur;
  }
  const instant = heure(options);
  return [donnees && valable(donnees, instant) ? donnees : null, instant];
}

/** Réponse complète de tempo.json (aujourd'hui, demain, saison, calendrier). */
export const tempo = (options) => lire("tempo.json", options);
/** Réponse complète de ejp.json. */
export const ejp = (options) => lire("ejp.json", options);
/** Réponse complète de pp.json (jours de pointe PP, RTE). */
export const pp = (options) => lire("pp.json", options);

async function couleur(decalage, options = {}) {
  const [donnees, instant] = await valide("tempo.json", options);
  if (!donnees) return "inconnu";
  const jour = jourFacture(6, decalage, instant);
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
  if (!COULEURS.includes(couleur)) return null;
  const [donnees] = await valide("tempo.json", options);
  const compteur = donnees?.saison?.compteurs?.[couleur];
  const restants = compteur?.restants;
  if (!Number.isSafeInteger(restants) || restants < 0) return null;
  // plus de jours restants que le quota de la saison : compteur faux
  return typeof compteur.quota === "number" && restants > compteur.quota ? null : restants;
}
async function ejpJour(decalage, options = {}) {
  const [donnees, instant] = await valide("ejp.json", options);
  if (!donnees) return null;
  const jour = jourFacture(1, decalage, instant);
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
  const [donnees, instant] = await valide("pp.json", options);
  if (!donnees) return null;
  const jour = jourFacture(0, 1, instant);
  const c = donnees.calendrier?.[jour];
  const code = typeof c === "string" && c ? c : bloc(donnees, jour)?.code;
  return code === "pp" ? true : code === "non-pp" || code === "non-eligible" ? false : null;
}
/** Mention de source à afficher avec les données. */
export async function attribution(fichier = "tempo.json", options) {
  const texte = (await lire(fichier, options)).attribution;
  return typeof texte === "string" && texte ? texte : ATTRIBUTION;
}

/** Vide la mémoire (tests). */
export function viderCache() { cache.clear(); }
