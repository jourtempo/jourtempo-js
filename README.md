# jourtempo

Couleur Tempo EDF d'aujourd'hui et de demain, jours EJP et jours de pointe PP, en JavaScript (Node 18+ ou navigateur),
**sans clé ni compte**. Les données viennent de l'API gratuite de [Jour Tempo](https://jourtempo.fr/api/) (couleurs RTE,
calendrier EJP d'EDF, signaux PP de RTE).

```bash
npm install jourtempo
```

```js
import { couleurAujourdhui, couleurDemain, joursRestants, ejpDemain, ppDemain, attribution } from "jourtempo";

await couleurAujourdhui();        // "bleu", "blanc" ou "rouge"
await couleurDemain();            // idem, ou "inconnu" avant l'annonce de RTE (vers 10 h 30)
await joursRestants("rouge");     // jours rouges restants dans la saison
await ejpDemain();                // true, false, ou null si pas encore publié / hors saison
await ppDemain();                 // jour de pointe PP demain ?
console.log(await attribution()); // mention de source à afficher
```

- Aucune dépendance (utilise `fetch`), types TypeScript inclus.
- Les réponses restent en mémoire jusqu'à l'heure `perime_apres` donnée par l'API : la couleur ne change qu'une fois
  par jour, inutile d'interroger plus souvent.
- Le jour Tempo va de 6 h à 6 h : avant 6 h, « aujourd'hui » reste la couleur de la veille, comme sur la facture.

**Réutilisation des données** : gratuite, à condition de citer la source (champ `attribution` de chaque réponse).
Tous les champs sont décrits sur [jourtempo.fr/api](https://jourtempo.fr/api/).

## English

JavaScript client for the free, keyless [Jour Tempo API](https://jourtempo.fr/api/#english): French EDF Tempo tariff
colour for today and tomorrow (RTE open data), EJP and PP peak days. `npm install jourtempo`, then
`await couleurDemain()`. No dependencies. Credit the source when you reuse the data.

Licence du code : MIT.
