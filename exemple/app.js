/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Un atlas complet en une page : le système solaire et le Grand Tour de Voyager 2.

import { creerAtlas, esc, pageGlossaire } from 'atlas-core';
import 'atlas-core/atlas.css';

const zones = {
  etoile: { nom: 'Étoile', couleur: '#ffd479' },
  telluriques: { nom: 'Planètes telluriques', couleur: '#ff9a6b' },
  geantes: { nom: 'Planètes géantes', couleur: '#7aa2ff' },
};
const ASTRES = {
  soleil: { nom: 'Soleil', zone: 'etoile', role: 'l’étoile', rayon: 8, position: [0, 0, 0], rang: 'coeur', texte: 'Il porte plus de 99 % de la masse du système.' },
  mercure: { nom: 'Mercure', zone: 'telluriques', role: 'la plus proche', rayon: 1.6, position: [16, 5, 8], texte: 'Une année de 88 jours.' },
  venus: { nom: 'Vénus', zone: 'telluriques', role: 'la plus chaude', rayon: 2.4, position: [-22, -6, 12], texte: 'Environ 465 °C au sol, sous une atmosphère de gaz carbonique.' },
  terre: { nom: 'Terre', zone: 'telluriques', role: 'la nôtre', rayon: 2.5, position: [28, -8, -14], rang: 'coeur', lunes: ['Lune'], texte: 'La seule où l’on connaît de la vie.' },
  mars: { nom: 'Mars', zone: 'telluriques', role: 'la rouge', rayon: 1.9, position: [-34, 12, -16], lunes: ['Phobos', 'Déimos'], texte: 'Sa couleur vient de l’oxyde de fer.' },
  jupiter: { nom: 'Jupiter', zone: 'geantes', role: 'la plus grande', rayon: 5.5, position: [56, 14, 18], rang: 'coeur', lunes: ['Io', 'Europe', 'Ganymède', 'Callisto'], texte: 'Ses quatre plus grandes lunes ont été vues par Galilée en 1610.' },
  saturne: { nom: 'Saturne', zone: 'geantes', role: 'les anneaux', rayon: 4.8, position: [-62, -16, 24], lunes: ['Titan', 'Encelade', 'Rhéa', 'Japet'], texte: 'Titan est la seule lune connue à l’atmosphère épaisse.' },
  uranus: { nom: 'Uranus', zone: 'geantes', role: 'la couchée', rayon: 3.4, position: [72, -22, -38], lunes: ['Titania', 'Obéron', 'Miranda'], texte: 'Son axe est presque couché sur son orbite.' },
  neptune: { nom: 'Neptune', zone: 'geantes', role: 'la plus lointaine', rayon: 3.3, position: [-78, 20, -44], lunes: ['Triton'], texte: 'Trouvée en 1846 là où le calcul l’annonçait.' },
};
const noeuds = Object.fromEntries(Object.entries(ASTRES).map(([id, a]) => [id, { rang: 'courant', ...a, ref: 'astre:' + id, lunes: (a.lunes || []).map((nom, i) => ({ nom, ref: `astre:${id}#${i}` })) }]));
const ESCALES = [
  ['terre', 'Le départ', 'Voyager 2 quitte la Terre le 20 août 1977.'],
  ['jupiter', 'Jupiter', 'Juillet 1979 : la planète géante courbe la trajectoire et accélère la sonde.'],
  ['saturne', 'Saturne', 'Août 1981 : la sonde passe les anneaux et repart vers Uranus.'],
  ['uranus', 'Uranus', 'Janvier 1986 : la seule visite jamais faite à cette planète.'],
  ['neptune', 'Neptune', 'Août 1989 : dernière planète du Grand Tour, et dernière escale.'],
];

const atlas = creerAtlas({
  cle: 'atlas-exemple',
  titre: 'Atlas du système solaire',
  version: 'exemple d’atlas-core',
  aide: 'Survol : un astre et ses voisins · clic : sa fiche · glisser et molette pour naviguer · M : musique.',
  onglets: [{
    id: 'glossaire', nom: 'Glossaire',
    rendre: (vue) => pageGlossaire(vue, {
      phrase: 'Les mots utiles pour lire la carte.',
      mots: [
        { mot: 'Assistance gravitationnelle', cat: 'Trajectoire', def: 'Gagner de la vitesse en passant près d’une planète.', ref: 'tour:voyager' },
        { mot: 'Planète tellurique', cat: 'Astre', def: 'Une planète faite surtout de roche et de métal.', ref: 'astre:terre' },
      ],
    }),
  }],
  refs: {
    astre: {
      ouvrir(ref) {
        const [id, i] = ref.split('#');
        const a = ASTRES[id];
        atlas.lecteur(esc(zones[a.zone].nom), `<h2 class="titre-lecteur" style="--c:${zones[a.zone].couleur}">${esc(a.nom)} <small>${esc(a.role)}</small></h2><p class="resume">${esc(a.texte)}</p>
          ${a.lunes ? `<h3>Lunes</h3><div class="parties">${a.lunes.map((l, j) => `<div class="partie${String(j) === i ? ' vise' : ''}" style="--c:${zones[a.zone].couleur}"><b>${esc(l)}</b></div>`).join('')}</div>` : ''}`);
      },
      nom: (ref) => esc(ASTRES[ref.split('#')[0]].nom),
      couleur: (ref) => zones[ASTRES[ref.split('#')[0]].zone].couleur,
      noeud: (ref) => ref.split('#')[0],
    },
  },
  arbre: Object.entries(zones).map(([z, { nom, couleur }]) => ({
    cle: z, titre: nom, couleur,
    lignes: Object.entries(noeuds).filter(([, a]) => a.zone === z).map(([, a]) => ({ ref: a.ref, ico: '◉', nom: a.nom, couleur, lignes: a.lunes.map((l) => ({ ref: l.ref, ico: '·', nom: l.nom })) })),
  })),
  recherche: () => Object.values(noeuds).flatMap((a) => [{ t: a.nom, s: a.role, r: a.ref, b: ['◉', 'mod'], p: 0 }, ...a.lunes.map((l) => ({ t: l.nom, s: `lune de ${a.nom}`, r: l.ref, b: ['·', 'fichier'], p: 1 }))]),
  carte: {
    zones,
    noeuds,
    typesLiens: { orbite: { nom: 'tourne autour', trait: 'plein' }, sonde: { nom: 'Voyager 2', couleur: '#7ee08a', trait: 'tirets', opacite: 0.4 } },
    liens: [
      ...Object.keys(ASTRES).filter((id) => id !== 'soleil').map((id) => ({ de: id, vers: 'soleil', type: 'orbite', label: 'tourne autour', particules: 1 })),
      ...ESCALES.slice(1).map(([id], i) => ({ de: ESCALES[i][0], vers: id, type: 'sonde', label: 'Voyager 2' })),
    ],
    vues: [
      { id: 'ensemble', icone: '🪐', nom: 'Ensemble', texte: 'Le Soleil et ses huit planètes.' },
      { id: 'voyager', icone: '🛰️', nom: 'Grand Tour', texte: 'Les planètes visitées par Voyager 2.', noeuds: ESCALES.map(([id]) => id), calques: { orbite: false } },
    ],
    bulle: ({ id }) => `<b>${esc(ASTRES[id].nom)}</b><br>${esc(ASTRES[id].role)}`,
    decor: { vue: { position: [-30, 50, 170], cible: [0, 0, 0] }, nomsZones: false },
  },
  parcours: {
    liste: [{ id: 'voyager', icone: '🛰️', titre: 'Le Grand Tour de Voyager 2', intro: 'Quatre planètes géantes en douze ans.', etapes: ESCALES.map(([n, titre, texte]) => ({ n, titre, texte })) }],
    etape: (s) => ({ ref: 'astre:' + s.n }),
  },
});
atlas.demarrer();
