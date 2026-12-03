/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Pages toutes faites pour les onglets d'un atlas : le glossaire et la liste à cocher.

import { $, $$, ecrire, esc, lire, puce, sansAccent } from './outils.js';

/** `mots` : [{ mot, cat, def (texte, pour le filtre), html?, ref? }] */
export function pageGlossaire(vue, { titre = 'Glossaire', phrase, mots }) {
  const cats = [...new Set(mots.map((g) => g.cat))];
  vue.innerHTML = `<div class="page">
    <h1>${esc(titre)}</h1>
    <p class="phrase">${esc(phrase)}</p>
    <div class="filtres">${['Tout', ...cats].map((c, i) => `<button class="filtre${i === 0 ? ' actif' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
      <input id="filtre-glossaire" placeholder="filtrer…"></div>
    <div class="grille-glossaire">${mots.map((g) => `<article class="mot" data-cat="${esc(g.cat)}" data-k="${esc(sansAccent(g.mot + ' ' + g.def))}">
      <h3>${esc(g.mot)} <small>${esc(g.cat)}</small></h3><p>${g.html ?? g.def}</p>
      ${g.ref ? puce(g.ref, 'voir dans l\'atlas →') : ''}</article>`).join('')}</div></div>`;
  let cat = 'Tout';
  const filtrer = () => {
    const q = sansAccent($('#filtre-glossaire', vue).value);
    $$('.mot', vue).forEach((m) => { m.hidden = !((cat === 'Tout' || m.dataset.cat === cat) && m.dataset.k.includes(q)); });
  };
  $$('.filtre', vue).forEach((b) => b.addEventListener('click', () => {
    cat = b.dataset.cat;
    $$('.filtre', vue).forEach((x) => x.classList.toggle('actif', x === b));
    filtrer();
  }));
  $('#filtre-glossaire', vue).addEventListener('input', filtrer);
}

/**
 * Cases et notes gardées dans le navigateur sous `cle`, à copier en Markdown.
 * `groupes` : [{ titre, html?, items: [{ id, texte, html?, puces? }] }]
 */
export function pageSuivi(vue, { cle, titre, phrase, invite, groupes, son, toast }) {
  const etat = lire(cle);
  const tous = groupes.flatMap((g) => g.items);
  vue.innerHTML = `<div class="page">
    <h1>${esc(titre)}</h1>
    <p class="phrase">${esc(phrase)}</p>
    <div class="progression"><div class="barre"><span id="barre-suivi"></span></div><b id="compte-suivi"></b>
      <button class="bouton petit" id="copier-suivi">Copier mes notes (Markdown)</button></div>
    ${groupes.map((g) => `<h2>${g.html ?? esc(g.titre)}</h2><div class="liste-valider">${g.items.map((it) => {
      const e = etat[it.id] || {};
      return `<div class="a-valider${e.ok ? ' fait' : ''}" data-id="${it.id}">
        <label><input type="checkbox"${e.ok ? ' checked' : ''}><span>${it.html ?? esc(it.texte)}</span></label>
        <div class="puces">${it.puces || ''}<button class="bouton mini note-bouton">${e.note ? 'note ✎' : '+ note'}</button></div>
        <textarea placeholder="${esc(invite)}"${e.note ? '' : ' hidden'}>${esc(e.note || '')}</textarea></div>`;
    }).join('')}</div>`).join('')}</div>`;
  const maj = () => {
    const et = lire(cle);
    const faits = tous.filter((it) => et[it.id]?.ok).length;
    $('#barre-suivi', vue).style.width = `${(100 * faits) / tous.length}%`;
    $('#compte-suivi', vue).textContent = `${faits} / ${tous.length}`;
  };
  $$('.a-valider', vue).forEach((b) => {
    const id = b.dataset.id;
    const noter = (champ) => { const et = lire(cle); et[id] = { ...et[id], ...champ }; ecrire(cle, et); return et; };
    $('input', b).addEventListener('change', (e) => {
      const et = noter({ ok: e.target.checked });
      b.classList.toggle('fait', e.target.checked);
      maj();
      // Coché : petite montée ; tout coché : la fanfare ; décoché : deux notes qui redescendent.
      if (!e.target.checked) son.arpege(false, 2);
      else if (tous.every((it) => et[it.id]?.ok)) son.fanfare();
      else son.arpege(true, 3);
    });
    $('.note-bouton', b).addEventListener('click', () => { const t = $('textarea', b); t.hidden = !t.hidden; if (!t.hidden) t.focus(); });
    $('textarea', b).addEventListener('input', (e) => noter({ note: e.target.value }));
  });
  $('#copier-suivi', vue).addEventListener('click', async () => {
    const et = lire(cle);
    const md = groupes.map((g) => `## ${g.titre}\n\n${g.items.map((it) => {
      const e = et[it.id] || {};
      return `- [${e.ok ? 'x' : ' '}] ${it.texte}${e.note ? `\n  > ${e.note.replace(/\n/g, '\n  > ')}` : ''}`;
    }).join('\n')}`).join('\n\n');
    try { await navigator.clipboard.writeText(md); toast('Notes copiées dans le presse-papiers'); } catch { toast('Copie impossible dans ce contexte'); }
  });
  maj();
}
