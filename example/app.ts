/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// A complete atlas on one page, in two languages.

import { createAtlas, esc, glossaryPage, setupLocale, translate, type Atlas } from 'atlas-core'
import 'atlas-core/atlas.css'
import { data, type BodyId } from './data'
import { fr } from './data.fr'

const KEY = 'atlas-example'
const t = translate(data, setupLocale(KEY, ['en', 'fr']) === 'fr' ? fr : null)
document.title = t.title

const bodies = Object.entries(t.bodies).map(([id, b]) => ({
  rank: 'common',
  ...b,
  id,
  ref: `body:${id}`,
  color: t.zones[b.zone].color,
  moons: (b.moons ?? []).map((name, i) => ({ name, ref: `body:${id}#${i}` })),
}))
const bodyOf = (ref: string) => bodies.find((b) => b.id === ref.split('#')[0])
const visited = t.stops.map((s) => s.node)

const atlas: Atlas = createAtlas({
  key: KEY,
  title: t.title,
  version: t.version,
  help: t.help,
  tabs: [{ id: 'glossary', name: t.glossary.name, render: (view) => glossaryPage(view, t.glossary) }],
  refs: {
    body: {
      open(ref) {
        const b = bodyOf(ref)
        if (!b) return
        const moon = ref.split('#')[1]
        atlas.read(
          esc(t.zones[b.zone].name),
          `<h2 class="reader-title" style="--c:${b.color}">${esc(b.name)} <small>${esc(b.role)}</small></h2><p class="summary">${esc(b.text)}</p>
          ${b.moons.length ? `<h3>${t.moons}</h3><div class="parts">${b.moons.map((m, i) => `<div class="part${String(i) === moon ? ' targeted' : ''}" style="--c:${b.color}"><b>${esc(m.name)}</b></div>`).join('')}</div>` : ''}`,
        )
      },
      name: (ref) => esc(bodyOf(ref)?.name),
      color: (ref) => bodyOf(ref)?.color,
      node: (ref) => bodyOf(ref)?.id,
    },
  },
  tree: Object.entries(t.zones).map(([key, { name, color }]) => ({
    key,
    title: name,
    color,
    rows: bodies
      .filter((b) => b.zone === key)
      .map((b) => ({
        ref: b.ref,
        icon: '◉',
        name: b.name,
        color,
        rows: b.moons.map((m) => ({ ref: m.ref, icon: '·', name: m.name })),
      })),
  })),
  search: () =>
    bodies.flatMap((b) => [
      { text: b.name, detail: b.role, ref: b.ref, badge: ['◉', 'mod'], rank: 0 } as const,
      ...b.moons.map(
        (m) => ({ text: m.name, detail: `${t.moonOf} ${b.name}`, ref: m.ref, badge: ['·', 'file'], rank: 1 }) as const,
      ),
    ]),
  map: {
    zones: t.zones,
    nodes: Object.fromEntries(bodies.map(({ color, ...b }) => [b.id, b])),
    linkTypes: {
      orbit: { name: t.orbits },
      probe: { name: 'Voyager 2', color: '#7ee08a', line: 'dashed', opacity: 0.4 },
    },
    links: [
      ...bodies
        .filter((b) => b.id !== 'sun')
        .map((b) => ({ from: b.id, to: 'sun', type: 'orbit', label: t.orbits, particles: 1 })),
      ...visited.slice(1).map((to, i) => ({ from: visited[i] ?? to, to, type: 'probe', label: 'Voyager 2' })),
    ],
    views: [
      { id: 'all', icon: '🪐', ...t.overview },
      { id: 'voyager', icon: '🛰️', ...t.grandTour, nodes: visited, layers: { orbit: false } },
    ],
    tooltip: ({ id }) => {
      const b = t.bodies[id as BodyId]
      return `<b>${esc(b.name)}</b><br>${esc(b.role)}`
    },
    scenery: { view: { position: [-30, 50, 170], target: [0, 0, 0] }, zoneNames: false },
  },
  tours: {
    list: [{ id: 'voyager', icon: '🛰️', ...t.tour, steps: t.stops }],
    detail: (s) => ({ ref: `body:${s.node}` }),
  },
})
atlas.start()
