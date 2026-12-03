/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Ready-made pages for the tabs of an atlas: the glossary and the checklist.

import { ui } from './i18n'
import type { Sound } from './sound'
import { $, $$, chip, esc, fold, load, save } from './utils'

/** `definition` is plain text, used by the filter; `html` replaces it on screen. */
export interface Term {
  term: string
  category: string
  definition: string
  html?: string
  ref?: string
}

export function glossaryPage(
  view: HTMLElement,
  { title = ui.glossary, lead, terms }: { title?: string; lead: string; terms: readonly Term[] },
): void {
  const categories = [...new Set(terms.map((t) => t.category))]
  const filterButton = (label: string, category = '') =>
    `<button class="filter${category ? '' : ' active'}" data-category="${esc(category)}">${esc(label)}</button>`
  view.innerHTML = `<div class="page">
    <h1>${esc(title)}</h1>
    <p class="lead">${esc(lead)}</p>
    <div class="filters">${filterButton(ui.all)}${categories.map((c) => filterButton(c, c)).join('')}
      <input id="glossary-filter" placeholder="${ui.filter}"></div>
    <div class="glossary-grid">${terms
      .map(
        (
          t,
        ) => `<article class="term" data-category="${esc(t.category)}" data-text="${esc(fold(`${t.term} ${t.definition}`))}">
      <h3>${esc(t.term)} <small>${esc(t.category)}</small></h3><p>${t.html ?? t.definition}</p>
      ${t.ref ? chip(t.ref, ui.seeInAtlas) : ''}</article>`,
      )
      .join('')}</div></div>`
  let category = ''
  const input = $<HTMLInputElement>('#glossary-filter', view)
  const refresh = () => {
    const q = fold(input.value)
    $$('.term', view).forEach((t) => {
      t.hidden = !((!category || t.dataset.category === category) && t.dataset.text?.includes(q))
    })
  }
  $$('.filter', view).forEach((b) =>
    b.addEventListener('click', () => {
      category = b.dataset.category ?? ''
      $$('.filter', view).forEach((x) => x.classList.toggle('active', x === b))
      refresh()
    }),
  )
  input.addEventListener('input', refresh)
}

export interface ChecklistOptions {
  /** Boxes and notes are kept in the browser under this key. */
  key: string
  title: string
  lead: string
  placeholder: string
  groups: readonly {
    title: string
    html?: string
    items: readonly { id: string; text: string; html?: string; chips?: string }[]
  }[]
  sound: Sound
  toast: (text: string) => void
}
interface Entry {
  ok?: boolean
  note?: string
}

/** Boxes to tick and notes, to copy as Markdown. */
export function checklistPage(
  view: HTMLElement,
  { key, title, lead, placeholder, groups, sound, toast }: ChecklistOptions,
): void {
  const read = () => load<Record<string, Entry>>(key)
  const state = read()
  const all = groups.flatMap((g) => g.items)
  view.innerHTML = `<div class="page">
    <h1>${esc(title)}</h1>
    <p class="lead">${esc(lead)}</p>
    <div class="progress"><div class="bar"><span id="check-bar"></span></div><b id="check-count"></b>
      <button class="button small" id="copy-checks">${ui.copyNotes}</button></div>
    ${groups
      .map(
        (g) =>
          `<h2>${g.html ?? esc(g.title)}</h2><div class="checklist">${g.items
            .map((it) => {
              const { ok, note } = state[it.id] ?? {}
              return `<div class="check${ok ? ' done' : ''}" data-id="${it.id}">
        <label><input type="checkbox"${ok ? ' checked' : ''}><span>${it.html ?? esc(it.text)}</span></label>
        <div class="chips">${it.chips ?? ''}<button class="button mini note-button">${note ? ui.editNote : ui.addNote}</button></div>
        <textarea placeholder="${esc(placeholder)}"${note ? '' : ' hidden'}>${esc(note)}</textarea></div>`
            })
            .join('')}</div>`,
      )
      .join('')}</div>`
  const refresh = () => {
    const now = read()
    const done = all.filter((it) => now[it.id]?.ok).length
    $('#check-bar', view).style.width = `${(100 * done) / all.length}%`
    $('#check-count', view).textContent = `${done} / ${all.length}`
  }
  $$('.check', view).forEach((row) => {
    const id = row.dataset.id ?? ''
    const box = $<HTMLInputElement>('input', row)
    const note = $<HTMLTextAreaElement>('textarea', row)
    const keep = (change: Entry) => {
      const now = read()
      now[id] = { ...now[id], ...change }
      save(key, now)
      return now
    }
    box.addEventListener('change', () => {
      const now = keep({ ok: box.checked })
      row.classList.toggle('done', box.checked)
      refresh()
      // Ticked: a small rise; everything ticked: the fanfare; unticked: two notes going down.
      if (!box.checked) sound.arpeggio(false, 2)
      else if (all.every((it) => now[it.id]?.ok)) sound.fanfare()
      else sound.arpeggio(true, 3)
    })
    $('.note-button', row).addEventListener('click', () => {
      note.hidden = !note.hidden
      if (!note.hidden) note.focus()
    })
    note.addEventListener('input', () => keep({ note: note.value }))
  })
  $('#copy-checks', view).addEventListener('click', async () => {
    const now = read()
    const markdown = groups
      .map(
        (g) =>
          `## ${g.title}\n\n${g.items
            .map((it) => {
              const { ok, note } = now[it.id] ?? {}
              return `- [${ok ? 'x' : ' '}] ${it.text}${note ? `\n  > ${note.replace(/\n/g, '\n  > ')}` : ''}`
            })
            .join('\n')}`,
      )
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(markdown)
      toast(ui.notesCopied)
    } catch {
      toast(ui.copyFailed)
    }
  })
  refresh()
}
