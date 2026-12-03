/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The settings of the map and its legend: ready-made views, switches, zones to isolate, layers of links.

import { ui } from './i18n'
import type { AtlasMap, LinkType, Zone } from './map'
import type { Sound } from './sound'
import { $, $$, closest, esc, isTight, known, load, save } from './utils'

export interface View {
  id: string
  icon?: string
  name: string
  text: string
  nodes?: readonly string[]
  layers?: Readonly<Record<string, boolean>>
  /** Everything at full strength: ranks, layers and names. */
  full?: boolean
}
/** A switch, with one of these effects: `keep`, `colors` or `ring`. */
export interface Switch {
  id: string
  name: string
  hint: string
  /** Darkens the nodes it refuses, and shows `banner`. */
  keep?: (id: string) => boolean
  banner?: string
  /** Colors the nodes, and replaces the zones in the legend. */
  colors?: { title?: string; values: Readonly<Record<string, Zone>>; of: (id: string) => string }
  /** Shows the ring of this name. */
  ring?: string
}
export interface PanelOptions {
  container: HTMLElement
  map: AtlasMap
  sound: Sound
  key: string
  zones: Readonly<Record<string, Zone>>
  /** The zone of each node. */
  nodes: ReadonlyMap<string, string>
  linkTypes: Readonly<Record<string, LinkType>>
  /** The first one is the starting view. */
  views: readonly [View, ...View[]]
  switches?: readonly Switch[]
  busy: () => boolean
}
export type Panel = ReturnType<typeof createPanel>

const mark = (button: HTMLElement | null, active: boolean) => {
  button?.classList.toggle('active', active)
  button?.setAttribute('aria-checked', String(active))
}

export function createPanel({
  container,
  map,
  sound,
  key,
  zones,
  nodes,
  linkTypes,
  views,
  switches = [],
  busy,
}: PanelOptions) {
  const toggle = (id: string, name: string, hint: string, active = false) =>
    `<button class="switch${active ? ' active' : ''}" data-switch="${id}" role="switch" aria-checked="${active}"><span class="switch-text"><b>${esc(name)}</b><small>${esc(hint)}</small></span><span class="switch-thumb" aria-hidden="true"></span></button>`
  container.insertAdjacentHTML(
    'beforeend',
    `
    <div class="overlay" id="side-column">
      <div id="settings">
        <div class="settings-head"><button class="settings-toggle" id="settings-head" aria-expanded="true" title="${ui.foldSettings}"><span class="fold-arrow" aria-hidden="true">▾</span><span class="settings-title when-open">${ui.mapSettings}</span><span class="settings-title when-collapsed">${ui.settings}</span><span class="settings-summary" id="settings-summary"></span></button><button class="recenter" id="recenter" title="${ui.recenterHint}"><span aria-hidden="true">⌖</span> ${ui.recenter}</button></div>
        <div class="settings-body">
          <div class="settings-section" id="views-section"><div class="settings-heading">${ui.whatToShow}</div><div id="views">${views.map((v) => `<button data-view="${v.id}" aria-pressed="false"><span class="view-icon" aria-hidden="true">${v.icon ?? '•'}</span><span class="view-name">${esc(v.name)}</span></button>`).join('')}<div id="view-text"></div></div></div>
          <div class="settings-section"><div class="settings-heading">${ui.display}</div>
            ${map.namesFade ? toggle('names', ui.allNames, ui.allNamesHint) : ''}
            ${switches.map((s) => toggle(s.id, s.name, s.hint)).join('')}
            ${toggle('rotation', ui.rotation, ui.rotationHint, map.rotating)}
          </div>
        </div>
      </div>
      <div id="legend"><button class="legend-head" id="legend-head" aria-expanded="true" title="${ui.foldLegend}"><span class="fold-arrow" aria-hidden="true">▾</span>${ui.legend}</button><div class="legend-body" id="legend-body"></div></div>
    </div>
    <div class="overlay" id="map-banner"></div>`,
  )
  if (views.length < 2) $('#views-section').hidden = true

  const button = (id: string) => document.querySelector<HTMLElement>(`#settings [data-switch="${id}"]`)
  const active = new Set<string>()
  const coloring = () => switches.find((s) => s.colors && active.has(s.id))?.colors
  let view: View = views[0]
  let soloZone: string | null = null
  let names = false
  let namesBefore: boolean | null = null // a `full` view turns every name on, then gives the switch back as it was

  // ── Switches
  map.onRotate = (v) => mark(button('rotation'), v)
  function showNames(v: boolean): void {
    names = v
    mark(button('names'), v)
    map.showAllNames(v)
  }
  function flip(id: string, value = !active.has(id)): void {
    const s = switches.find((x) => x.id === id)
    if (!s || active.has(id) === value) return
    if (value) active.add(id)
    else active.delete(id)
    mark(button(id), value)
    if (s.keep) {
      const filters = switches.filter((x) => x.keep && active.has(x.id))
      const banners = filters.flatMap((x) => x.banner ?? [])
      $('#map-banner').innerHTML = banners.join('<br>')
      $('#map-banner').classList.toggle('shown', banners.length > 0)
      map.filter(filters.length ? (n) => filters.every((x) => x.keep?.(n)) : null)
    }
    if (s.colors) {
      // One coloring at a time.
      if (value)
        switches
          .filter((x) => x.colors && x.id !== id && active.has(x.id))
          .forEach((x) => {
            active.delete(x.id)
            mark(button(x.id), false)
          })
      const c = coloring()
      map.colorBy(c ? (n) => known(c.values[c.of(n)], `color ${c.of(n)}`).color : null)
      refreshLegend()
    }
    if (s.ring) map.showRing(s.ring, value)
  }
  $('#settings').addEventListener('click', (e) => {
    const id = closest(e, '[data-switch]')?.dataset.switch
    if (!id) return
    if (id === 'rotation') map.rotate(!map.rotating)
    else if (id === 'names') {
      namesBefore = null
      showNames(!names)
    } else {
      flip(id)
      sound.arpeggio(active.has(id), 4)
    }
  })
  $('#recenter').addEventListener('click', () => {
    closeSettings()
    sound.flight()
    sound.plong('recenter', { force: 0.6, low: true })
    map.recenter()
  })

  // ── Views
  function setView(next: View): void {
    if (next.full && !view.full) {
      namesBefore = names
      showNames(true)
    } else if (!next.full && view.full && namesBefore !== null) {
      showNames(namesBefore)
      namesBefore = null
    }
    view = next
  }
  // The current view: marked button, explanatory sentence, summary in the header when the settings are folded.
  function markView(
    text = view.text,
    summary = views.length > 1 ? `${view.icon ?? ''} ${view.name}`.trim() : '',
  ): void {
    $$('#views [data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view.id)
      b.setAttribute('aria-pressed', String(b.dataset.view === view.id))
    })
    $('#view-text').textContent = text
    $('#settings-summary').textContent = summary
  }
  function chooseView(id: string | undefined): void {
    setView(views.find((x) => x.id === id) ?? views[0])
    if (view.full) switches.filter((s) => s.keep).forEach((s) => flip(s.id, false))
    soloZone = null
    map.show({ nodes: view.nodes, layers: view.layers ?? {}, full: view.full })
    markView()
    refreshLegend()
  }
  $('#views').addEventListener('click', (e) => {
    const b = closest(e, '[data-view]')
    if (!b) return
    sound.arpeggio(true, 3)
    chooseView(b.dataset.view)
    closeSettings()
  })

  // ── Folds, kept from one visit to the next
  const FOLDS = `${key}.folds.v1`
  type Block = 'settings' | 'legend'
  const folds = load<Record<Block, boolean>>(FOLDS)
  const foldBlock = (block: Block, value: boolean) => {
    $(`#${block}`).classList.toggle('collapsed', value)
    $(`#${block}-head`).setAttribute('aria-expanded', String(!value))
  }
  let narrow = false
  for (const block of ['settings', 'legend'] as const) {
    foldBlock(block, !!folds[block])
    $(`#${block}-head`).addEventListener('click', () => {
      const value = !$(`#${block}`).classList.contains('collapsed')
      foldBlock(block, value)
      if (block === 'settings' && narrow) return // folded by circumstance: the saved choice does not move
      folds[block] = value
      save(FOLDS, folds)
    })
  }
  // Narrow map (open card) or tour under way: the settings fold by themselves, then go back to the chosen state when
  // there is room again.
  function foldToFit(): void {
    const n = container.clientWidth < 1100 || isTight(container) || busy()
    if (n === narrow) return
    narrow = n
    foldBlock('settings', n || !!folds.settings)
  }
  new ResizeObserver(foldToFit).observe(container)
  // Very tight map (phone): the settings cover it, they close as soon as there is an effect to see.
  const closeSettings = () => {
    if (isTight(container)) foldBlock('settings', true)
  }
  $('.canvas', container).addEventListener('pointerdown', closeSettings)

  // ── Legend: zones (hover = spot, click = isolate), layers of links (click = turn on or faint thread).
  function refreshLegend(): void {
    const c = coloring()
    const dot = (color: string) => `<span class="dot" style="--c:${color}"></span>`
    const top = c
      ? `<div class="legend-heading">${esc(c.title ?? '')}</div>` +
        Object.entries(c.values)
          .map(([k, s]) => `<a data-color="${k}">${dot(s.color)}${esc(s.name)}</a>`)
          .join('')
      : `<div class="legend-heading">${ui.zones} <i>${ui.zonesHint}</i></div>` +
        Object.entries(zones)
          .map(
            ([k, z]) =>
              `<a data-zone="${k}" class="${soloZone === k ? 'solo' : ''}" title="${soloZone === k ? ui.showEverything : ui.isolateZone}">${dot(z.color)}${esc(z.name)}</a>`,
          )
          .join('')
    const lines = Object.entries(linkTypes).map(([k, t]) => {
      const on = !!map.layers[k]
      return `<a data-layer="${k}" class="link-layer${on ? '' : ' off'}" role="switch" aria-checked="${on}" title="${on ? ui.turnLinksOff : ui.turnLinksOn}"><span class="line ${t.line ?? 'solid'}" style="--c:${t.color ?? '#9fb0ff'}"></span>${esc(t.name)}<span class="mini-switch" aria-hidden="true"></span></a>`
    })
    $('#legend-body').innerHTML =
      `${top}<div class="legend-heading">${ui.links} <i>${ui.linksHint}</i></div>${lines.join('')}`
  }
  $('#legend').addEventListener('mouseover', (e) => {
    const { zone, color } = closest(e, '[data-zone],[data-color]')?.dataset ?? {}
    const c = coloring()
    if (zone) map.highlight((id) => nodes.get(id) === zone, { haze: true })
    else if (color && c) map.highlight((id) => c.of(id) === color)
  })
  $('#legend').addEventListener('mouseleave', () => map.highlight(null))
  $('#legend').addEventListener('click', (e) => {
    const { zone, layer } = closest(e, '[data-zone],[data-layer]')?.dataset ?? {}
    if (zone) {
      setView(views[0])
      if (soloZone === zone) {
        soloZone = null
        map.show({}, { reframe: false })
        markView()
      } else {
        const { name } = known(zones[zone], `zone ${zone}`)
        soloZone = zone
        map.show({ nodes: [...nodes.keys()].filter((id) => nodes.get(id) === zone), zone }, { margin: 1.05 })
        markView(ui.zoneIsolated(name), `◎ ${name}`)
      }
      refreshLegend()
      closeSettings()
      sound.arpeggio(!!soloZone, 3)
    } else if (layer) {
      const on = map.toggleLayer(layer)
      refreshLegend()
      sound.arpeggio(on, 2)
    }
  })

  markView()
  refreshLegend()
  foldToFit()

  return {
    flip,
    chooseView,
    foldToFit,
    /** The filters that are on: a tour can impose its own, then give them back. */
    get filters(): string[] {
      return switches.filter((s) => s.keep && active.has(s.id)).map((s) => s.id)
    },
    set filters(ids: readonly string[]) {
      switches.filter((s) => s.keep).forEach((s) => flip(s.id, ids.includes(s.id)))
    },
  }
}
