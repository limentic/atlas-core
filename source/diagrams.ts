/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Tab of Mermaid diagrams. The library is expected in window.mermaid (a script loaded by the page).

import { ui } from './i18n'
import { $, $$, closest, esc } from './utils'

interface MermaidConfig {
  sequence?: object
  [setting: string]: unknown
}
declare global {
  interface Window {
    mermaid?: {
      initialize: (config: MermaidConfig) => void
      render: (id: string, code: string) => Promise<{ svg: string; bindFunctions?: (el: Element) => void }>
    }
  }
}

const THEME = {
  startOnLoad: false,
  securityLevel: 'loose',
  theme: 'dark',
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif',
  themeVariables: {
    background: '#0b0f1d',
    primaryColor: '#16203d',
    primaryBorderColor: '#4f6bd8',
    primaryTextColor: '#e6ecff',
    lineColor: '#7d8fd6',
    secondaryColor: '#1d2547',
    tertiaryColor: '#121933',
    clusterBkg: '#0f1530',
    clusterBorder: '#2b3770',
    noteBkgColor: '#2a2350',
    noteTextColor: '#efe8ff',
    noteBorderColor: '#7a5ee0',
    actorBkg: '#16203d',
    actorBorder: '#4f6bd8',
    signalColor: '#b9c6ff',
    signalTextColor: '#e6ecff',
    labelBoxBkgColor: '#16203d',
    edgeLabelBackground: '#0b0f1d',
  },
  flowchart: { curve: 'basis', htmlLabels: true },
  sequence: { mirrorActors: false, showSequenceNumbers: false },
}

/** `text` is HTML. */
export interface Diagram {
  id: string
  title: string
  text: string
  code: string
}
export interface DiagramsOptions {
  list: readonly Diagram[]
  /** Settings added to the theme. */
  mermaid?: MermaidConfig
  /** Floor of the fitted scale. */
  minScale?: number
}

export function createDiagrams({ list, mermaid = {}, minScale = 0.3 }: DiagramsOptions) {
  let ready = false
  let mounted = false
  let active = list[0]?.id
  let renders = 0
  let zoom: number | null = null

  function mount(view: HTMLElement): void {
    view.innerHTML = `<div class="diagrams">
    <nav class="diagram-list">${list.map((d) => `<a data-diagram="${d.id}">${esc(d.title)}</a>`).join('')}</nav>
    <div class="diagram-area"><div id="diagram-head"></div>
      <div class="zoom"><button class="mini" data-zoom="-1">−</button><button class="mini" data-zoom="0">${ui.fit}</button><button class="mini" data-zoom="1">+</button><span class="muted small" id="zoom-value"></span></div>
      <div id="diagram-svg"></div>
      <details class="mermaid-source"><summary>${ui.mermaidSource}</summary><pre id="diagram-source"></pre></details></div></div>`
    $('.zoom', view).addEventListener('click', (e) => {
      const b = closest(e, '[data-zoom]')
      if (!b) return
      const d = Number(b.dataset.zoom)
      zoom = d === 0 ? null : Math.max(0.4, Math.min(3, (zoom ?? fittedScale()) * (d > 0 ? 1.25 : 0.8)))
      applyZoom()
    })
    $('.diagram-list', view).addEventListener('click', (e) => {
      const id = closest(e, '[data-diagram]')?.dataset.diagram
      if (id) void choose(id)
    })
    mounted = true
    if (active) void choose(active)
  }
  const drawing = () => document.querySelector<SVGSVGElement>('#diagram-svg svg')
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- null in Firefox without a viewBox
  const naturalWidth = () => drawing()?.viewBox.baseVal?.width ?? 0
  function fittedScale(): number {
    const w = naturalWidth()
    return w ? Math.min(1.6, Math.max(minScale, ($('#diagram-svg').clientWidth - 40) / w)) : 1
  }
  function applyZoom(): void {
    const svg = drawing()
    const w = naturalWidth()
    if (!svg || !w) return
    const scale = zoom ?? fittedScale()
    svg.style.maxWidth = 'none'
    svg.style.width = `${Math.round(w * scale)}px`
    svg.removeAttribute('height')
    $('#zoom-value').textContent = ui.zoom(Math.round(scale * 100), zoom === null)
  }
  async function choose(id: string): Promise<void> {
    const d = list.find((x) => x.id === id)
    if (!d) return
    active = id
    if (!mounted) return
    $$('.diagram-list a').forEach((a) => a.classList.toggle('active', a.dataset.diagram === id))
    $('#diagram-head').innerHTML = `<h2>${esc(d.title)}</h2><p>${d.text}</p>`
    $('#diagram-source').textContent = d.code
    const area = $('#diagram-svg')
    if (!window.mermaid) {
      area.innerHTML = `<p class="muted">${ui.mermaidMissing}</p>`
      return
    }
    if (!ready) {
      window.mermaid.initialize({ ...THEME, ...mermaid, sequence: { ...THEME.sequence, ...mermaid.sequence } })
      ready = true
    }
    area.innerHTML = `<p class="muted">${ui.rendering}</p>`
    const svgId = `mmd-${id}-${renders}`
    renders += 1
    try {
      const { svg, bindFunctions } = await window.mermaid.render(svgId, d.code)
      if (active !== id) return
      area.innerHTML = svg
      bindFunctions?.(area)
      zoom = null
      applyZoom()
    } catch (err) {
      area.innerHTML = `<pre class="error">${esc(err instanceof Error ? err.message : err)}</pre>`
    }
  }
  return { mount, choose }
}
