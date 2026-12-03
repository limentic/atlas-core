/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Translation } from 'atlas-core'
import type { data } from './data'

export const fr: Translation<typeof data> = {
  title: 'Atlas du système solaire',
  version: 'exemple d’atlas-core',
  help: 'Survol : un astre et ses voisins · clic : sa fiche · glisser et molette pour naviguer · M : musique.',
  moons: 'Lunes',
  moonOf: 'lune de',
  zones: { star: { name: 'Étoile' }, rocky: { name: 'Planètes telluriques' }, giants: { name: 'Planètes géantes' } },
  bodies: {
    sun: { name: 'Soleil', role: 'l’étoile', text: 'Il porte plus de 99 % de la masse du système.' },
    mercury: { name: 'Mercure', role: 'la plus proche', text: 'Une année de 88 jours.' },
    venus: {
      name: 'Vénus',
      role: 'la plus chaude',
      text: 'Environ 465 °C au sol, sous une atmosphère de gaz carbonique.',
    },
    earth: { name: 'Terre', role: 'la nôtre', moons: ['Lune'], text: 'La seule où l’on connaît de la vie.' },
    mars: { role: 'la rouge', moons: [null, 'Déimos'], text: 'Sa couleur vient de l’oxyde de fer.' },
    jupiter: {
      role: 'la plus grande',
      moons: [null, 'Europe', 'Ganymède'],
      text: 'Ses quatre plus grandes lunes ont été vues par Galilée en 1610.',
    },
    saturn: {
      name: 'Saturne',
      role: 'les anneaux',
      moons: [null, 'Encelade', 'Rhéa', 'Japet'],
      text: 'Titan est la seule lune connue à l’atmosphère épaisse.',
    },
    uranus: { role: 'la couchée', moons: [null, 'Obéron'], text: 'Son axe est presque couché sur son orbite.' },
    neptune: { role: 'la plus lointaine', text: 'Trouvée en 1846 là où le calcul l’annonçait.' },
  },
  orbits: 'tourne autour',
  overview: { name: 'Ensemble', text: 'Le Soleil et ses huit planètes.' },
  grandTour: { text: 'Les planètes visitées par Voyager 2.' },
  tour: { title: 'Le Grand Tour de Voyager 2', intro: 'Quatre planètes géantes en douze ans.' },
  stops: [
    { title: 'Le départ', text: 'Voyager 2 quitte la Terre le 20 août 1977.' },
    { text: 'Juillet 1979 : la planète géante courbe la trajectoire et accélère la sonde.' },
    { title: 'Saturne', text: 'Août 1981 : la sonde passe les anneaux et repart vers Uranus.' },
    { text: 'Janvier 1986 : la seule visite jamais faite à cette planète.' },
    { text: 'Août 1989 : dernière planète du Grand Tour, et dernière escale.' },
  ],
  glossary: {
    name: 'Glossaire',
    lead: 'Les mots utiles pour lire la carte.',
    terms: [
      {
        term: 'Assistance gravitationnelle',
        category: 'Trajectoire',
        definition: 'Gagner de la vitesse en passant près d’une planète.',
      },
      { term: 'Planète tellurique', category: 'Astre', definition: 'Une planète faite surtout de roche et de métal.' },
    ],
  },
}
