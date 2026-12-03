/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Guided tours: a comet goes from one node to the next, a panel tells the step.

import { ui } from './i18n'
import type { AtlasMap } from './map'
import type { Panel } from './panel'
import type { Sound } from './sound'
import { $, $$, closest, COMPACT, esc, isTight, known, chip } from './utils'

export interface TourStep {
  node: string
  title: string
  text: string
}
export interface Tour<S extends TourStep = TourStep> {
  id: string
  icon: string
  title: string
  intro: string
  /** A switch to turn on for the length of the tour. */
  filter?: string
  steps: readonly S[]
}
/** What a step adds to its text: subtitle, links, and the card to open. */
export interface StepDetail {
  subtitle?: string
  chips?: string
  ref?: string
  history?: boolean
}
export interface ToursOptions<S extends TourStep = TourStep> {
  list: readonly Tour<S>[]
  groups?: readonly { title?: string; ids: readonly string[] }[]
  /** Last touch on the texts (automatic links). */
  enrich?: (html: string) => string
  detail?: (step: S, i: number, tour: Tour<S>) => StepDetail
}
interface Surroundings {
  sound: Sound
  map: () => AtlasMap | null
  panel: () => Panel | null
  open: (ref: string, options: { history: boolean }) => void
  showMap: () => void
}
export type Tours = ReturnType<typeof createTours>

export function createTours<S extends TourStep>(
  { list, groups = [{ ids: list.map((t) => t.id) }], enrich = (h) => h, detail = () => ({}) }: ToursOptions<S>,
  { sound, map, panel, open, showMap }: Surroundings,
) {
  let current: Tour<S> | null = null
  let index = -1
  let filtersBefore: string[] = []
  let viewBefore: ReturnType<AtlasMap['saveView']> | undefined

  const picker = $('#tour-picker')
  const button = (id: string) => {
    const t = known(
      list.find((x) => x.id === id),
      `tour ${id}`,
    )
    return `<button data-tour="${t.id}" title="${esc(t.intro)}">${t.icon} ${esc(t.title)}</button>`
  }
  picker.innerHTML = `<button class="tour-toggle" id="tour-toggle">➜ ${ui.tours} <span class="muted">${list.length}</span> <span class="arrow">▾</span></button>
    <div class="tour-list">${groups.map(({ title, ids }, i) => (title ? `<span class="muted small"${i ? ' style="margin-top:6px"' : ''}>${esc(title)}</span>` : '') + ids.map(button).join('')).join('')}</div>`
  picker.addEventListener('click', (e) => {
    if (closest(e, '#tour-toggle')) {
      picker.classList.toggle('collapsed')
      return
    }
    const id = closest(e, '[data-tour]')?.dataset.tour
    if (id) {
      picker.classList.add('collapsed')
      start(id)
    }
  })
  // Little room: the list waits to be opened instead of covering the map.
  picker.classList.toggle('collapsed', (picker.parentElement?.clientWidth ?? 0) < 1000)
  const mark = (id: string | null) =>
    $$('[data-tour]', picker).forEach((b) => b.classList.toggle('active', b.dataset.tour === id))

  // On a tight map, the scene recenters in what the panel leaves visible.
  const box = $('#tour-panel')
  const stage = $('#view-map')
  function makeRoom(): void {
    const below = box.offsetHeight / stage.clientHeight < box.offsetWidth / stage.clientWidth
    const covered = below ? { bottom: box.offsetHeight + 8 } : { left: box.offsetWidth + 12 }
    // On a phone the panel takes most of the map: the scene always leaves it its place.
    if (isTight(stage)) map()?.clearOf(covered, COMPACT.matches ? undefined : box)
    else map()?.clearOf()
  }
  new ResizeObserver(() => {
    if (current) makeRoom()
  }).observe(stage)

  function start(id: string): void {
    const tour = list.find((x) => x.id === id)
    if (!tour) return
    showMap()
    const p = panel()
    if (!current) {
      viewBefore = map()?.saveView()
      filtersBefore = p?.filters ?? []
    }
    current = tour
    index = -1
    if (p) {
      p.foldToFit()
      p.filters = tour.filter ? [tour.filter] : []
    }
    box.classList.add('shown')
    mark(id)
    goTo(0)
  }
  function quit(finished = false): void {
    if (!current) return
    if (finished) sound.fanfare()
    else sound.plong('close', { force: 0.5, low: true })
    current = null
    index = -1
    box.classList.remove('shown')
    mark(null)
    const p = panel()
    if (p) {
      p.foldToFit()
      p.filters = filtersBefore
    }
    const m = map()
    m?.clearOf()
    m?.focusOn(null)
    if (viewBefore) m?.restoreView(viewBefore)
    viewBefore = undefined
  }
  function goTo(i: number): void {
    const tour = current
    const step = tour?.steps[i]
    if (!tour || !step) return
    const previous = tour.steps[index]?.node ?? null
    index = i
    const last = i === tour.steps.length - 1
    const dotClass = (j: number) => {
      if (j === i) return 'active'
      return j < i ? 'seen' : ''
    }
    const { subtitle, chips = '', ref, history = false } = detail(step, i, tour)
    const seeCard = COMPACT.matches && ref && !chips.includes(`data-ref="${esc(ref)}"`) ? chip(ref, ui.seeCard) : ''
    box.innerHTML = `
    <div class="tour-head"><span>${tour.icon} ${esc(tour.title)}</span><button class="close" id="tour-close" title="${ui.quitTour}">✕</button></div>
    <div class="tour-dots">${tour.steps.map((s, j) => `<button data-step="${j}" class="${dotClass(j)}" title="${esc(s.title)}"></button>`).join('')}</div>
    <div class="tour-count">${ui.step(i + 1, tour.steps.length)}${subtitle ? ` · ${esc(subtitle)}` : ''}</div>
    <h3>${esc(step.title)}</h3>
    <p>${enrich(step.text)}</p>
    <div class="chips">${chips}${seeCard}</div>
    <div class="tour-buttons"><button class="button" id="tour-previous"${i === 0 ? ' disabled' : ''}>${ui.previousStep}</button>
      <button class="button primary" id="tour-next">${last ? ui.finishTour : ui.nextStep}</button></div>
    ${i === 0 ? `<p class="muted small">${enrich(esc(tour.intro))}</p>` : ''}`
    $('#tour-close').onclick = () => quit()
    $('#tour-previous').onclick = () => goTo(index - 1)
    $('#tour-next').onclick = () => (last ? quit(true) : goTo(index + 1))
    $$('[data-step]', box).forEach((b, j) => {
      b.onclick = () => goTo(j)
    })
    makeRoom()
    map()?.step(previous, step.node)
    // On a phone, the card would cover the step: it opens from its link.
    if (ref && !COMPACT.matches) open(ref, { history })
  }

  return {
    start,
    quit,
    next: () => goTo(index + 1),
    previous: () => goTo(index - 1),
    get current() {
      return current
    },
  }
}
