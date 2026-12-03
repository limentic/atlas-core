# atlas-core

Un moteur pour raconter un système en 3D, dans le navigateur : des planètes et leurs lunes, des liens où circulent des
particules, des parcours guidés par une comète, des fiches, une recherche et une ambiance sonore générée en direct.
Vous apportez les données, il fait le reste, sur ordinateur, tablette et téléphone. Il n'y a ni image ni fichier audio à
charger.

## Essayer

```shell
npm install
npm run exemple
open exemple/index.html     # marche en file://, sans serveur
```

L'exemple, [exemple/app.js](exemple/app.js), est un atlas complet du système solaire en une page de code.

## S'en servir

```js
import { creerAtlas, esc } from 'atlas-core';
import 'atlas-core/atlas.css';

const atlas = creerAtlas({
  cle: 'mon-atlas',              // préfixe des réglages gardés dans le navigateur
  titre: 'Mon atlas',
  refs: {
    svc: {
      ouvrir: (id) => atlas.lecteur(esc(id), `<h2 class="titre-lecteur">${esc(id)}</h2>`),
      noeud: (id) => id,         // le nœud de la carte qui va avec la fiche
    },
  },
  arbre: [{ cle: 'a', titre: 'Services', ico: '◉', lignes: [{ ref: 'svc:api', ico: '◉', nom: 'API' }] }],
  carte: {
    zones: { coeur: { nom: 'Cœur', couleur: '#7aa2ff' } },
    noeuds: {
      api: { nom: 'API', role: 'reçoit les appels', zone: 'coeur', ref: 'svc:api', rayon: 4, position: [-20, 0, 0] },
      base: { nom: 'Base', role: 'garde les données', zone: 'coeur', ref: 'svc:base', forme: 'cylindre', rayon: 3, position: [20, 0, 0] },
    },
    typesLiens: { appel: { nom: 'appels', trait: 'plein' } },
    liens: [{ de: 'api', vers: 'base', type: 'appel', label: 'SQL' }],
  },
});
atlas.demarrer();
```

Tout lien de la page est une référence `type:identifiant` portée par `data-ref`. `tour:`, `schema:` et `tab:` sont
compris d'office ; les autres types sont ceux de `refs`.

| Fichier | Rôle |
| --- | --- |
| `source/index.js` | `creerAtlas` : barre, explorateur, onglets, lecteur, recherche, clavier |
| `source/carte.js` | `creerCarte` : la carte 3D, utilisable seule ; `animer` met ses liens à jour en direct (une supervision, par exemple), `detruire` la retire de la page |
| `source/panneau.js` | Vues, interrupteurs et légende de la carte |
| `source/parcours.js` | Parcours guidés |
| `source/schemas.js` | Onglet de schémas, si la page charge Mermaid |
| `source/pages.js` | `pageGlossaire` et `pageSuivi` (cases et notes gardées dans le navigateur) |
| `source/son.js` | `creerSon` : musique et effets en Web Audio, utilisable seul |
| `styles/atlas.css` | L'habillage |

Les options de chaque fonction sont décrites au-dessus d'elle, dans le code. L'interface et le code sont en français.

## Licence

Copyright (c) 2026 [Limentic](https://github.com/limentic), sous [Mozilla Public License 2.0](LICENSE). Vous pouvez vous en servir pour tout, y compris dans un produit commercial ou
fermé. En échange :

- les fichiers d'atlas-core, modifiés ou non, restent sous cette licence et leur source reste accessible à ceux à qui
  vous distribuez votre produit ;
- les mentions d'auteur et de licence restent en place.

Vos propres fichiers gardent la licence que vous voulez. esbuild recopie les mentions à la fin du fichier construit.
