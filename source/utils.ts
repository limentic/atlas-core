/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Small helpers shared by the engine and by the atlases.

/** The element matching `selector`; throws when it is missing. Use `querySelector` for an optional one. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the element's type
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector)
  if (!el) throw new Error(`Missing element: ${selector}`)
  return el
}
export const $$ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] => [
  ...root.querySelectorAll<T>(selector),
]
/** The closest ancestor of the event's target (or the target itself) matching `selector`. */
export const closest = (e: Event, selector: string): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
// eslint-disable-next-line @typescript-eslint/no-base-to-string -- the atlases pass texts and numbers
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ENTITIES[c] ?? c)
/** Lower case without accents, to compare what people type. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Returns `value`, or throws when the data refers to something that does not exist. */
export function known<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Unknown ${what}`)
  return value
}

// A phone, or a window as narrow as one. Same limit as in atlas.css.
export const SMALL = matchMedia('(max-width: 720px)')
// Same thing, or a phone held sideways: no room for a card next to a tour.
export const COMPACT = matchMedia('(max-width: 720px), (max-width: 1000px) and (max-height: 500px)')
// A cramped map, whatever the cause: a small screen, or a card open next to it.
export const isTight = (map: HTMLElement): boolean => map.clientWidth <= 700 || map.clientHeight <= 460

/** A link to an atlas reference ("type:id"), opened on click. */
export function chip(ref: string, html: string, color?: string): string {
  const style = color ? ` style="--c:${color}"` : ''
  return `<a class="chip${color ? ' tinted' : ''}" data-ref="${esc(ref)}"${style}>${html}</a>`
}

/** Settings kept in the browser; unreadable or refused, they are {}. */
export function load<T extends object>(key: string): Partial<T> {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? '') || {}) as Partial<T>
  } catch {
    return {}
  }
}
export function save(key: string, state: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    /* storage unavailable */
  }
}
