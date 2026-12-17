# jourtempo

Couleur Tempo EDF d'aujourd'hui et de demain, jours EJP et jours de pointe PP, en JavaScript (Node 18+ ou navigateur),
**sans clé ni compte**. Les données viennent de l'API gratuite de [Jour Tempo](https://jourtempo.fr/api/) (couleurs RTE,
calendrier EJP d'EDF, signaux PP de RTE).

```bash
npm install jourtempo
```

```js
import { couleurAujourdhui, couleurDemain, joursRestants, ejpAujourdhui, ejpDemain, ppDemain, attribution } from "jourtempo";

await couleurAujourdhui();        // "bleu", "blanc" ou "rouge"
await couleurDemain();            // idem, ou "inconnu" avant l'annonce de RTE (vers 10 h 30)
await joursRestants("rouge");     // jours rouges restants dans la saison
await ejpDemain();                // true, false, ou null si pas encore publié / hors saison
await ppDemain();                 // jour de pointe PP demain ?
console.log(await attribution()); // mention de source à afficher
```

- Aucune dépendance (utilise `fetch`), types TypeScript inclus.
- Les réponses restent en mémoire 15 minutes : appelez les fonctions aussi souvent que vous voulez. En panne, au plus
  une nouvelle tentative par minute (`rafraichir: true` force une lecture, même pendant cette minute) ; une lecture est abandonnée au bout de 15 secondes.
- Source en panne, réponse illisible ou donnée périmée (`perime_apres` passé) : les fonctions rendent `"inconnu"` ou
  `null`, sans exception. Seules `tempo()`, `ejp()`, `pp()` et `attribution()` lèvent `JourTempoErreur` quand aucune
  réponse n'a encore pu être lue. Pour piloter un appareil, décidez ce qu'il fait quand la valeur est inconnue.
- `ejpAujourdhui()` dit si le jour est un jour EJP ; la pointe, elle, va de 7 h à 1 h le lendemain.
- « Aujourd'hui » et « demain » suivent la facture, à l'heure de Paris : Tempo va de 6 h à 6 h, la pointe d'un jour EJP
  de 7 h à 1 h. À 3 h du matin, « aujourd'hui » reste donc la couleur de la veille.

**Version 0.3.0** : une panne ou une réponse illisible rend `"inconnu"` ou `null` au lieu d'une exception ; les compteurs
et le jour PP ne sont plus lus dans une réponse périmée ; `ppDemain()` vise bien le lendemain juste après minuit ;
`joursRestants()` rend `null` si le compteur est inconnu ; l'heure est relue après la réponse du réseau.

**Version 0.2.0** : deux corrections. La bascule se fait à 6 h (vers minuit auparavant), et un programme lancé la nuit voit
bien la couleur annoncée le matin (la réponse restait en mémoire jusqu'au lendemain midi). Nouveau : `ejpAujourdhui()`.

**Réutilisation des données** : gratuite, à condition de citer la source (champ `attribution` de chaque réponse).
Tous les champs sont décrits sur [jourtempo.fr/api](https://jourtempo.fr/api/).

## English

JavaScript client for the free, keyless [Jour Tempo API](https://jourtempo.fr/api/#english): French EDF Tempo tariff
colour for today and tomorrow (RTE open data), EJP and PP peak days. `npm install jourtempo`, then
`await couleurDemain()`. No dependencies. Credit the source when you reuse the data.

Licence du code : MIT.
