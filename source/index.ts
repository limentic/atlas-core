/*!
 * atlas-core, an engine for interactive 3D atlases. Copyright (c) 2026 Limentic <limentic@hotmail.com> (https://github.com/limentic)
 * This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */
// The whole atlas: bar, explorer, 3D map, tabs, reader, search, tours and keyboard. An atlas gives it its data and its
// cards; everything goes through references, "type:id" (data-ref in the HTML).

import { chooseLanguage, languageMenu, ui } from './i18n'
import { createDiagrams, type DiagramsOptions } from './diagrams'
import { createMap, type AtlasMap, type MapOptions } from './map'
import { createPanel, type Panel, type Switch, type View } from './panel'
import { makeResizable } from './resize'
import { createSound, type Sound } from './sound'
import { createTours, type Tours, type ToursOptions, type TourStep } from './tours'
import { $, $$, chip, closest, COMPACT, esc, fold, SMALL } from './utils'

export { $, $$, chip, closest, esc, fold, known, load, save } from './utils'
export { setupLocale, translate, type Locale, type Translation } from './i18n'
export { checklistPage, glossaryPage, type ChecklistOptions, type Term } from './pages'
export { createMap, createSound }
export type { Diagram, DiagramsOptions } from './diagrams'
export type {
  AtlasMap,
  LinkType,
  LinkUpdate,
  MapLink,
  MapNode,
  MapOptions,
  MapRing,
  Moon,
  Rank,
  Scenery,
  Target,
  Vec3,
  Zone,
} from './map'
export type { Switch, View } from './panel'
export type { Sound } from './sound'
export type { Shape } from './textures'
export type { StepDetail, Tour, ToursOptions, TourStep } from './tours'

declare global {
  interface Window {
    /** For the clicks of the Mermaid diagrams. */
    atlasOpen?: (ref: string) => void
  }
}

/** A tab after the map's; rendered the first time it opens. `diagrams` renders itself. */
export interface Tab {
  id: string
  name: string
  render?: (view: HTMLElement) => void
}
/** What a type of reference means. */
export interface RefType {
  open: (id: string) => void
  /** HTML. */
  name?: (id: string) => string | undefined
  color?: (id: string) => string | undefined
  /** The node of the map that goes with the card. */
  node?: (id: string) => string | undefined
}
export interface TreeRow {
  ref: string
  icon: string
  name: string
  color?: string
  note?: string
  rows?: readonly TreeRow[]
}
/** A group of the explorer, with an icon or a colored dot. */
export interface TreeGroup {
  key: string
  title: string
  icon?: string
  color?: string
  rows: readonly TreeRow[]
}
export interface SearchEntry {
  text: string
  detail: string
  ref: string
  badge: readonly [icon: string, kind: string]
  /** The lower, the higher in the results. */
  rank: number
}
export interface AtlasOptions<S extends TourStep> {
  /** Prefix of the settings kept in the browser. */
  key: string
  title: string
  /** Line under the title. */
  version?: string
  /** SVG. */
  logo?: string
  /** Text of the search field. */
  placeholder?: string
  /** Line of help at the bottom of the map. */
  help?: string
  /** Buttons added to the header of the explorer (HTML). */
  tools?: string
  tabs?: readonly Tab[]
  refs?: Readonly<Record<string, RefType>>
  /** References without a known type; `open` returns false when it does not know the reference either. */
  otherRefs?: { open: (ref: string) => boolean; name?: (ref: string) => string | undefined }
  /** Groups of the explorer, or a function that builds it. */
  tree: readonly TreeGroup[] | ((el: HTMLElement) => void)
  search?: () => readonly SearchEntry[]
  map: Omit<MapOptions, 'container' | 'sound' | 'open' | 'visible' | 'busy'> & {
    views?: readonly [View, ...View[]]
    switches?: readonly Switch[]
  }
  tours?: ToursOptions<S>
  diagrams?: DiagramsOptions
  /** True if the atlas closed something itself. */
  onEscape?: () => boolean
}
export interface Atlas {
  readonly sound: Sound
  readonly map: AtlasMap | null
  /** Is a guided tour under way? */
  readonly touring: boolean
  open: (ref: string) => void
  /** The name of a reference (HTML). */
  name: (ref: string) => string
  /** A link to a reference, with its name and its color. */
  refChip: (ref: string) => string
  toast: (text: string) => void
  /** Opens the reader with this header and this body (HTML). */
  read: (head: string, body: string) => void
  openReader: () => void
  closeReader: () => void
  showTab: (id: string) => void
  /** Builds the page and starts the map. To call once, when the atlas's cards are ready. */
  start: () => void
}

const LOGO =
  '<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="#b28cff" stroke-width="1.2" transform="rotate(-20 16 16)"/><circle cx="16" cy="16" r="7" fill="#7aa2ff"/></svg>'

export function createAtlas<S extends TourStep>({
  key,
  title,
  version = '',
  logo = LOGO,
  placeholder = ui.search,
  help = '',
  tools = '',
  tabs = [],
  refs = {},
  otherRefs,
  tree,
  search = () => [],
  map: mapOptions,
  tours: tourOptions,
  diagrams: diagramOptions,
  onEscape = () => false,
}: AtlasOptions<S>): Atlas {
  const sound = createSound({ key })
  const diagrams = diagramOptions && createDiagrams(diagramOptions)
  const allTabs: Tab[] = [{ id: 'map', name: ui.map }, ...tabs]
  let map: AtlasMap | null = null
  let panel: Panel | null = null
  let tours: Tours | null = null
  let activeTab = 'map'

  // ═════════════════════════════════════════════════════════════ references and navigation
  const split = (ref: string) => {
    const i = ref.indexOf(':')
    return { type: ref.slice(0, Math.max(0, i)), id: ref.slice(i + 1) }
  }
  const nodeOf = (ref: string) => {
    const { type, id } = split(ref)
    return refs[type]?.node?.(id)
  }
  const history: { refs: string[]; at: number } = { refs: [], at: -1 }
  function open(ref: string, { history: remember = true } = {}): void {
    drawer(false)
    const { type, id } = split(ref)
    if (type === 'tour') {
      tours?.start(id)
      return
    }
    if (type === 'diagram') {
      showTab('diagrams')
      void diagrams?.choose(id)
      return
    }
    if (type === 'tab') {
      showTab(id)
      closeReader()
      return
    }
    if (remember && history.refs[history.at] !== ref) {
      history.refs = [...history.refs.slice(0, history.at + 1), ref]
      history.at = history.refs.length - 1
    }
    refreshArrows()
    const known = refs[type]
    if (known) known.open(id)
    else if (!otherRefs?.open(ref)) toast(ui.notFound(ref))
  }
  function name(ref: string): string {
    const { type, id } = split(ref)
    const tour = type === 'tour' && tourOptions?.list.find((t) => t.id === id)
    if (tour) return `${tour.icon} ${esc(tour.title)}`
    const diagram = type === 'diagram' && diagramOptions?.list.find((d) => d.id === id)
    if (diagram) return `◇ ${esc(diagram.title)}`
    if (type === 'tab') return `→ ${esc(allTabs.find((t) => t.id === id)?.name ?? id)}`
    return refs[type]?.name?.(id) ?? otherRefs?.name?.(ref) ?? esc(ref)
  }
  const refChip = (ref: string) => {
    const { type, id } = split(ref)
    return chip(ref, name(ref), refs[type]?.color?.(id))
  }
  function refreshArrows(): void {
    $<HTMLButtonElement>('#nav-back').disabled = history.at <= 0
    $<HTMLButtonElement>('#nav-forward').disabled = history.at >= history.refs.length - 1
  }
  function travel(delta: number): void {
    const ref = history.refs[history.at + delta]
    if (ref === undefined) return
    history.at += delta
    open(ref, { history: false })
  }
  // From the page: the card, and on the map the node that goes with it.
  function follow(ref: string): void {
    open(ref)
    const node = nodeOf(ref)
    if (node && activeTab === 'map' && !tours?.current) map?.focusOn(node, true)
  }

  let toastTimer = 0
  function toast(text: string): void {
    const el = $('#toast')
    el.textContent = text
    el.classList.add('shown')
    clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => el.classList.remove('shown'), 2600)
  }

  // ═════════════════════════════════════════════════════════════ reader (right-hand panel)
  const page = document.body.classList
  function openReader(): void {
    $('#tour-picker').classList.add('collapsed')
    page.add('reader-open')
    if (COMPACT.matches && tours?.current) page.add('reader-full')
  }
  function closeReader(): void {
    page.remove('reader-open', 'reader-full')
  }
  function read(head: string, html: string): void {
    $('#reader-head').innerHTML = head
    const body = $('#reader-body')
    body.innerHTML = html
    body.scrollTop = 0
    openReader()
  }

  // ═════════════════════════════════════════════════════════════ tabs
  const rendered = new Set(['map'])
  function showTab(id: string): void {
    const tab = allTabs.find((t) => t.id === id)
    if (!tab) return
    activeTab = id
    // The reader moves between the map and the pages: without a transition, otherwise it crosses the screen, empty.
    const reader = $('.reader')
    reader.style.transition = 'none'
    page.toggle('page-active', id !== 'map')
    reader.getBoundingClientRect()
    reader.style.transition = ''
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id))
    $$('.view').forEach((v) => {
      v.hidden = v.id !== `view-${id}`
    })
    if (!rendered.has(id)) {
      rendered.add(id)
      const view = $(`#view-${id}`)
      if (tab.render) tab.render(view)
      else if (id === 'diagrams') diagrams?.mount(view)
    }
    const bar = $('.tabs')
    const b = $('.tab.active')
    bar.scrollLeft = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2
    if (id === 'map') map?.resize()
  }

  // ═════════════════════════════════════════════════════════════ explorer
  // Under 1000 px wide, the explorer is a drawer.
  function drawer(opened: boolean): void {
    page.toggle('explorer-open', opened)
    $('#open-explorer').setAttribute('aria-expanded', String(opened))
  }
  function buildTree(el: HTMLElement, groups: readonly TreeGroup[]): void {
    const row = (r: TreeRow): string => {
      const label = `<span class="icon"${r.color ? ` style="color:${r.color}"` : ''}>${r.icon}</span><span class="name">${esc(r.name)}</span>`
      if (!r.rows?.length)
        return `<div class="row" data-ref="${esc(r.ref)}"><span class="chevron empty">▶</span>${label}${r.note ? `<span class="count">${esc(r.note)}</span>` : ''}</div>`
      return `<div class="group"><div class="row" data-ref="${esc(r.ref)}"><span class="chevron" data-toggle="${esc(r.ref)}">▶</span>${label}</div><div class="children" hidden>${r.rows.map(row).join('')}</div></div>`
    }
    el.innerHTML = groups
      .map(
        (g) => `<div class="group">
    <div class="row folder" data-toggle="${esc(g.key)}"><span class="chevron">▶</span>${g.color ? `<span class="dot" style="--c:${g.color}"></span>` : `<span class="icon">${g.icon ?? ''}</span>`}<span class="name">${esc(g.title)}</span><span class="count">${g.rows.length}</span></div>
    <div class="children" hidden>${g.rows.map(row).join('')}</div></div>`,
      )
      .join('')
    el.addEventListener('click', (e) => {
      const toggle = closest(e, '[data-toggle]')
      const group = toggle?.closest('.group')
      if (toggle && group) {
        const children = $(':scope > .children', group)
        children.hidden = !children.hidden
        $(':scope > .row', group).classList.toggle('open', !children.hidden)
        sound.tick(toggle.dataset.toggle)
        return
      }
      const target = closest(e, '[data-ref]')
      const ref = target?.dataset.ref
      if (!target || !ref) return
      $$('.row.active', el).forEach((x) => x.classList.remove('active'))
      target.classList.add('active')
      const node = nodeOf(ref)
      sound.object(node && !ref.includes('#') ? 'planet' : 'moon', ref, e.clientX)
      open(ref)
      if (node) map?.focusOn(node, true)
    })
  }

  // ═════════════════════════════════════════════════════════════ search
  let index: (SearchEntry & { key: string })[] = []
  let results: SearchEntry[] = []
  let choice = 0
  const closeResults = () => $('#results').classList.remove('shown')
  function find(query: string): void {
    const box = $('#results')
    const q = fold(query.trim())
    if (!q) {
      closeResults()
      return
    }
    results = index
      .flatMap((entry) => {
        const i = entry.key.indexOf(q)
        return i < 0
          ? []
          : [
              {
                entry,
                score: (i === 0 ? 0 : 10) + entry.rank * 2 + (entry.key === q ? -5 : 0) + entry.key.length / 100,
              },
            ]
      })
      .sort((a, b) => a.score - b.score)
      .slice(0, 40)
      .map(({ entry }) => entry)
    choice = 0
    box.innerHTML = results.length
      ? results
          .map(
            (r, i) =>
              `<a class="result${i === 0 ? ' selected' : ''}" data-index="${i}"><span class="badge k-${r.badge[1]}">${r.badge[0]}</span><b>${esc(r.text.length > 70 ? `${r.text.slice(0, 68)}…` : r.text)}</b><span class="muted">${esc(r.detail)}</span></a>`,
          )
          .join('')
      : `<div class="muted small" style="padding:10px">${ui.nothingFound}</div>`
    box.classList.add('shown')
  }
  function pickResult(i: number): void {
    const r = results[i]
    if (!r) return
    closeResults()
    $('#search').blur()
    sound.pling(r.ref, { echo: true })
    follow(r.ref)
  }

  // ═════════════════════════════════════════════════════════════ keyboard and clicks
  function connect(): void {
    document.addEventListener('click', (e) => {
      const result = closest(e, '#results .result')
      if (result) {
        pickResult(Number(result.dataset.index))
        return
      }
      const link = closest(e, '[data-ref]')
      if (link?.dataset.ref && !link.closest('#tree')) {
        e.preventDefault()
        follow(link.dataset.ref)
      }
      if (!closest(e, '.search')) closeResults()
    })
    $$('.tab').forEach((b) =>
      b.addEventListener('click', () => {
        showTab(b.dataset.tab ?? 'map')
        if (activeTab !== 'map') closeReader()
      }),
    )
    $('#close-reader').addEventListener('click', closeReader)
    $('#resize-reader').addEventListener('click', () => page.toggle('reader-full'))
    $('#open-explorer').addEventListener('click', () => drawer(!page.contains('explorer-open')))
    $('#backdrop').addEventListener('click', () => drawer(false))
    const language = document.querySelector<HTMLSelectElement>('#language')
    language?.addEventListener('change', () => chooseLanguage(language.value))
    // Phone: the bar of the reader is pulled up (full screen) or down (shrink, then close).
    let startY: number | null = null
    $('.reader-bar').addEventListener('pointerdown', (e) => {
      startY = SMALL.matches && !closest(e, 'button, a') ? e.clientY : null
    })
    window.addEventListener('pointerup', (e) => {
      if (startY === null) return
      const d = e.clientY - startY
      startY = null
      if (d < -30) page.add('reader-full')
      else if (d > 30 && page.contains('reader-full') && !tours?.current) page.remove('reader-full')
      else if (d > 30) closeReader()
    })
    // The navigation arrows follow the card when the top bar has no room left.
    const placeArrows = () => (SMALL.matches ? $('#resize-reader') : $('.search')).before($('.navigation'))
    SMALL.addEventListener('change', placeArrows)
    placeArrows()
    $('#nav-back').addEventListener('click', () => travel(-1))
    $('#nav-forward').addEventListener('click', () => travel(1))
    const field = $<HTMLInputElement>('#search')
    field.addEventListener('input', () => find(field.value))
    field.addEventListener('focus', () => {
      if (field.value) find(field.value)
    })
    field.addEventListener('keydown', (e) => {
      const rows = $$('#results .result')
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        choice = Math.max(0, Math.min(rows.length - 1, choice + (e.key === 'ArrowDown' ? 1 : -1)))
        rows.forEach((el, i) => el.classList.toggle('selected', i === choice))
        rows[choice]?.scrollIntoView({ block: 'nearest' })
      } else if (e.key === 'Enter') {
        pickResult(choice)
      }
    })
    document.addEventListener('keydown', (e) => {
      const focused = document.activeElement
      const input =
        focused instanceof HTMLInputElement ||
        focused instanceof HTMLTextAreaElement ||
        focused instanceof HTMLSelectElement
          ? focused
          : null
      if (e.key === '/' && !input) {
        e.preventDefault()
        field.focus()
        field.select()
        return
      }
      if (e.key === 'Escape') {
        if (input) {
          input.blur()
          closeResults()
          return
        }
        if (onEscape()) return
        if (page.contains('explorer-open')) {
          drawer(false)
          return
        }
        if (tours?.current) {
          tours.quit()
          return
        }
        if (map?.focus && activeTab === 'map') map.focusOn(null, false, { back: true })
        closeReader()
        return
      }
      // M: music. The volume slider or a ticked box may keep the focus, the key works all the same.
      const typing = input && !/^(range|checkbox)$/.test(input.type)
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'm') {
        toast(sound.toggleMusic() ? ui.musicOn : ui.musicOff)
        return
      }
      if (input) return
      if (e.altKey && e.key === 'ArrowLeft') {
        travel(-1)
        return
      }
      if (e.altKey && e.key === 'ArrowRight') {
        travel(1)
        return
      }
      if (e.key === 'ArrowRight') tours?.next()
      if (e.key === 'ArrowLeft') tours?.previous()
    })
  }

  const skeleton = () => `
<header class="topbar">
  <button id="open-explorer" aria-label="${ui.explorer}" aria-expanded="false">☰</button>
  <div class="logo">${logo}<div><b>${esc(title)}</b><div id="version">${esc(version)}</div></div></div>
  <nav class="tabs">${allTabs.map((t) => `<button class="tab" data-tab="${t.id}">${esc(t.name)}</button>`).join('')}</nav>
  <div class="spacer"></div>
  <div class="sound">
    <button id="toggle-music" aria-label="${ui.music}"><span class="eq"><i></i><i></i><i></i><i></i></span></button>
    <button id="toggle-effects" aria-label="${ui.effects}">✦</button>
    <input id="volume" type="range" min="0" max="1" step="0.01" title="${ui.volume}" aria-label="${ui.volume}">
  </div>
  <div class="navigation"><button id="nav-back" title="${ui.back}">◀</button><button id="nav-forward" title="${ui.forward}">▶</button></div>
  <div class="search"><input id="search" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"><kbd>/</kbd><div id="results"></div></div>
</header>
<main>
  <aside class="explorer">
    <div class="explorer-head">${ui.explorer} <span class="spacer"></span>${languageMenu()}${tools}<button class="mini" id="collapse-all" title="${ui.collapseAll}">⇤</button></div>
    <div id="tree"></div>
  </aside>
  <section class="center">
    <div class="view" id="view-map">
      <div class="overlay" id="tour-picker"></div>
      <div class="overlay" id="tour-panel"></div>
      <div class="overlay" id="map-help">${esc(help)}</div>
    </div>
    ${tabs.map((t) => `<div class="view" id="view-${t.id}" hidden></div>`).join('')}
  </section>
  <aside class="reader">
    <div class="reader-bar"><div id="reader-head"></div><button class="close" id="resize-reader" title="${ui.resizeReader}">⤢</button><button class="close" id="close-reader" title="${ui.closeReader}">✕</button></div>
    <div id="reader-body"></div>
  </aside>
  <div id="backdrop"></div>
</main>
<div id="toast"></div>`

  return {
    sound,
    open,
    name,
    refChip,
    toast,
    read,
    openReader,
    closeReader,
    showTab,
    get map() {
      return map
    },
    get touring() {
      return !!tours?.current
    },
    start() {
      document.body.insertAdjacentHTML('afterbegin', skeleton())
      window.atlasOpen = (ref) => open(ref)
      index = search().map((entry) => ({ ...entry, key: fold(entry.text) }))
      const treeBox = $('#tree')
      if (typeof tree === 'function') tree(treeBox)
      else buildTree(treeBox, tree)
      $('#collapse-all').addEventListener('click', () => {
        sound.arpeggio(false, 4)
        $$('#tree .children').forEach((x) => {
          x.hidden = true
        })
        $$('#tree .row.open').forEach((x) => x.classList.remove('open'))
      })
      sound.connect({
        music: $('#toggle-music'),
        effects: $('#toggle-effects'),
        volume: $<HTMLInputElement>('#volume'),
        except: '#tree',
      })
      if (tourOptions) {
        tours = createTours(tourOptions, {
          sound,
          open,
          map: () => map,
          panel: () => panel,
          showMap: () => {
            showTab('map')
            if (COMPACT.matches) closeReader()
          },
        })
      }
      const busy = () => !!tours?.current
      const { views = [{ id: 'all', name: ui.overview, text: '' }], switches, ...options } = mapOptions
      const container = $('#view-map')
      try {
        map = createMap({ ...options, container, sound, open, busy, visible: () => activeTab === 'map' })
        panel = createPanel({
          container,
          map,
          sound,
          key,
          busy,
          views,
          switches,
          zones: options.zones,
          linkTypes: options.linkTypes ?? {},
          nodes: new Map(Object.entries(options.nodes).map(([id, n]) => [id, n.zone])),
        })
      } catch (err) {
        container.insertAdjacentHTML(
          'afterbegin',
          `<div class="page"><h2>${ui.mapFailed}</h2><p class="muted">${esc(err instanceof Error ? err.message : err)}</p><p>${ui.mapFailedHint}</p></div>`,
        )
      }
      connect()
      makeResizable(key)
      refreshArrows()
      showTab('map')
    },
  }
}
