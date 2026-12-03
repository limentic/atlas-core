/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Onglet des schémas Mermaid. La bibliothèque est attendue dans window.mermaid (script chargé par la page).

import { $, $$, esc } from './outils.js';

const THEME = {
  startOnLoad: false, securityLevel: 'loose', theme: 'dark',
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif',
  themeVariables: {
    background: '#0b0f1d', primaryColor: '#16203d', primaryBorderColor: '#4f6bd8', primaryTextColor: '#e6ecff',
    lineColor: '#7d8fd6', secondaryColor: '#1d2547', tertiaryColor: '#121933', clusterBkg: '#0f1530', clusterBorder: '#2b3770',
    noteBkgColor: '#2a2350', noteTextColor: '#efe8ff', noteBorderColor: '#7a5ee0', actorBkg: '#16203d', actorBorder: '#4f6bd8',
    signalColor: '#b9c6ff', signalTextColor: '#e6ecff', labelBoxBkgColor: '#16203d', edgeLabelBackground: '#0b0f1d',
  },
  flowchart: { curve: 'basis', htmlLabels: true }, sequence: { mirrorActors: false, showSequenceNumbers: false },
};

/** `liste` : [{ id, titre, texte (HTML), code }] ; `mermaid` : réglages ajoutés au thème ; `echelleMin` : plancher de l'ajustement. */
export function creerSchemas({ liste, mermaid = {}, echelleMin = 0.3 }) {
  let pret = false;
  let monte = false;
  let actif = null;
  let compteur = 0;
  let zoom = null;

  function monter(vue) {
    vue.innerHTML = `<div class="schemas">
    <nav class="liste-schemas">${liste.map((s) => `<a data-schema="${s.id}">${esc(s.titre)}</a>`).join('')}</nav>
    <div class="zone-schema"><div id="schema-tete"></div>
      <div class="zoom"><button class="mini" data-zoom="-1">−</button><button class="mini" data-zoom="0">ajuster</button><button class="mini" data-zoom="1">+</button><span class="discret petit" id="zoom-val"></span></div>
      <div id="schema-svg"></div>
      <details class="source-mermaid"><summary>Source Mermaid</summary><pre id="schema-source"></pre></details></div></div>`;
    $('.zoom', vue).addEventListener('click', (e) => {
      const b = e.target.closest('[data-zoom]');
      if (!b) return;
      const d = Number(b.dataset.zoom);
      zoom = d === 0 ? null : Math.max(0.4, Math.min(3, (zoom || echelleAjustee()) * (d > 0 ? 1.25 : 0.8)));
      appliquerZoom();
    });
    $('.liste-schemas', vue).addEventListener('click', (e) => {
      const a = e.target.closest('[data-schema]');
      if (a) choisir(a.dataset.schema);
    });
    monte = true;
    choisir(actif || liste[0].id);
  }
  function largeurNaturelle() {
    const vb = $('#schema-svg svg')?.viewBox?.baseVal;
    return vb && vb.width ? vb.width : 0;
  }
  function echelleAjustee() {
    const w = largeurNaturelle();
    const dispo = $('#schema-svg').clientWidth - 40;
    return w ? Math.min(1.6, Math.max(echelleMin, dispo / w)) : 1;
  }
  function appliquerZoom() {
    const svg = $('#schema-svg svg');
    const w = largeurNaturelle();
    if (!svg || !w) return;
    const echelle = zoom || echelleAjustee();
    svg.style.maxWidth = 'none';
    svg.style.width = `${Math.round(w * echelle)}px`;
    svg.removeAttribute('height');
    $('#zoom-val').textContent = `${Math.round(echelle * 100)} %${zoom ? '' : ' (ajusté)'}`;
  }
  async function choisir(id) {
    if (!monte) { actif = id; return; }
    const s = liste.find((x) => x.id === id);
    if (!s) return;
    actif = id;
    $$('.liste-schemas a').forEach((a) => a.classList.toggle('actif', a.dataset.schema === id));
    $('#schema-tete').innerHTML = `<h2>${esc(s.titre)}</h2><p>${s.texte}</p>`;
    $('#schema-source').textContent = s.code;
    const zone = $('#schema-svg');
    if (!window.mermaid) { zone.innerHTML = '<p class="discret">Mermaid n\'a pas pu être chargé.</p>'; return; }
    if (!pret) {
      window.mermaid.initialize({ ...THEME, ...mermaid, sequence: { ...THEME.sequence, ...mermaid.sequence } });
      pret = true;
    }
    zone.innerHTML = '<p class="discret">Rendu…</p>';
    try {
      const { svg, bindFunctions } = await window.mermaid.render(`mmd-${id}-${compteur++}`, s.code);
      if (actif !== id) return;
      zone.innerHTML = svg;
      bindFunctions?.(zone);
      zoom = null;
      appliquerZoom();
    } catch (err) {
      zone.innerHTML = `<pre class="erreur">${esc(String(err && err.message || err))}</pre>`;
    }
  }
  return { monter, choisir };
}
