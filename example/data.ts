/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The data of the example: the solar system and Voyager 2's Grand Tour. Its French version is in data.fr.ts.

import type { Vec3 } from 'atlas-core'

interface Body {
  name: string
  zone: 'star' | 'rocky' | 'giants'
  role: string
  radius: number
  position: Vec3
  rank?: string
  moons?: string[]
  text: string
}

const bodies = {
  sun: {
    name: 'Sun',
    zone: 'star',
    role: 'the star',
    radius: 8,
    position: [0, 0, 0],
    rank: 'core',
    text: 'It holds more than 99% of the mass of the system.',
  },
  mercury: {
    name: 'Mercury',
    zone: 'rocky',
    role: 'the closest',
    radius: 1.6,
    position: [16, 5, 8],
    text: 'A year of 88 days.',
  },
  venus: {
    name: 'Venus',
    zone: 'rocky',
    role: 'the hottest',
    radius: 2.4,
    position: [-22, -6, 12],
    text: 'About 465 °C on the ground, under an atmosphere of carbon dioxide.',
  },
  earth: {
    name: 'Earth',
    zone: 'rocky',
    role: 'ours',
    radius: 2.5,
    position: [28, -8, -14],
    rank: 'core',
    moons: ['Moon'],
    text: 'The only one known to host life.',
  },
  mars: {
    name: 'Mars',
    zone: 'rocky',
    role: 'the red one',
    radius: 1.9,
    position: [-34, 12, -16],
    moons: ['Phobos', 'Deimos'],
    text: 'Its color comes from iron oxide.',
  },
  jupiter: {
    name: 'Jupiter',
    zone: 'giants',
    role: 'the largest',
    radius: 5.5,
    position: [56, 14, 18],
    rank: 'core',
    moons: ['Io', 'Europa', 'Ganymede', 'Callisto'],
    text: 'Galileo saw its four largest moons in 1610.',
  },
  saturn: {
    name: 'Saturn',
    zone: 'giants',
    role: 'the rings',
    radius: 4.8,
    position: [-62, -16, 24],
    moons: ['Titan', 'Enceladus', 'Rhea', 'Iapetus'],
    text: 'Titan is the only known moon with a thick atmosphere.',
  },
  uranus: {
    name: 'Uranus',
    zone: 'giants',
    role: 'the tilted one',
    radius: 3.4,
    position: [72, -22, -38],
    moons: ['Titania', 'Oberon', 'Miranda'],
    text: 'Its axis almost lies in the plane of its orbit.',
  },
  neptune: {
    name: 'Neptune',
    zone: 'giants',
    role: 'the farthest',
    radius: 3.3,
    position: [-78, 20, -44],
    moons: ['Triton'],
    text: 'Found in 1846 where the calculations said it would be.',
  },
} satisfies Record<string, Body>
export type BodyId = keyof typeof bodies

export const data = {
  title: 'Solar system atlas',
  version: 'atlas-core example',
  help: 'Hover: a body and its neighbors · click: its card · drag and wheel to navigate · M: music.',
  moons: 'Moons',
  moonOf: 'moon of',
  zones: {
    star: { name: 'Star', color: '#ffd479' },
    rocky: { name: 'Rocky planets', color: '#ff9a6b' },
    giants: { name: 'Giant planets', color: '#7aa2ff' },
  },
  bodies: bodies as Record<BodyId, Body>,
  orbits: 'orbits',
  overview: { name: 'Overview', text: 'The Sun and its eight planets.' },
  grandTour: { name: 'Grand Tour', text: 'The planets visited by Voyager 2.' },
  tour: { title: 'Voyager 2’s Grand Tour', intro: 'Four giant planets in twelve years.' },
  stops: [
    { node: 'earth', title: 'Departure', text: 'Voyager 2 leaves the Earth on August 20, 1977.' },
    {
      node: 'jupiter',
      title: 'Jupiter',
      text: 'July 1979: the giant planet bends the path of the probe and speeds it up.',
    },
    { node: 'saturn', title: 'Saturn', text: 'August 1981: the probe passes the rings and leaves for Uranus.' },
    { node: 'uranus', title: 'Uranus', text: 'January 1986: the only visit ever made to this planet.' },
    { node: 'neptune', title: 'Neptune', text: 'August 1989: last planet of the Grand Tour, and last stop.' },
  ],
  glossary: {
    name: 'Glossary',
    lead: 'The words you need to read the map.',
    terms: [
      {
        term: 'Gravity assist',
        category: 'Trajectory',
        definition: 'Gaining speed by passing close to a planet.',
        ref: 'tour:voyager',
      },
      {
        term: 'Rocky planet',
        category: 'Body',
        definition: 'A planet made mostly of rock and metal.',
        ref: 'body:earth',
      },
    ],
  },
}
