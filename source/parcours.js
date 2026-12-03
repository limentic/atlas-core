/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Parcours guidés : une comète va d'un nœud à l'autre, un panneau raconte l'étape.

import { $, $$, COMPACT, esc, puce } from './outils.js';

/**
 * `liste` : [{ id, icone, titre, intro, filtre?, etapes: [{ n: nœud, titre, texte, … }] }]
 * `groupes` : [[intitulé, [id de parcours]]], facultatif
 * `enrichir(html)` : dernière main sur les textes (liens automatiques)
 * `etape(s, i, parcours)` : { sous?, puces?, ref?, histo? } : sous-titre, liens, et fiche à ouvrir
 */
export function creerParcours({ liste, groupes = [['', liste.map((p) => p.id)]], enrichir = (h) => h, etape: detail = () => ({}), son, carte, panneau, ouvrir, montrerCarte }) {
  let enCours = null;
  let rang = -1;
  let filtresAvant = [];
  let vueAvant = null;

  const choix = $('#choix-parcours');
  const bouton = (p) => `<button data-parcours="${p.id}" title="${esc(p.intro)}">${p.icone} ${esc(p.titre)}</button>`;
  choix.innerHTML = `<button class="tete-parcours" id="tete-parcours">➜ Parcours guidés <span class="discret">${liste.length}</span> <span class="fleche">▾</span></button>
    <div class="liste-parcours">${groupes.map(([titre, ids], i) => (titre ? `<span class="discret petit"${i ? ' style="margin-top:6px"' : ''}>${esc(titre)}</span>` : '') + ids.map((id) => bouton(liste.find((p) => p.id === id))).join('')).join('')}</div>`;
  choix.addEventListener('click', (e) => {
    if (e.target.closest('#tete-parcours')) { choix.classList.toggle('replie'); return; }
    const b = e.target.closest('[data-parcours]');
    if (b) { choix.classList.add('replie'); lancer(b.dataset.parcours); }
  });
  // Peu de place : la liste attend d'être ouverte au lieu de couvrir la carte.
  choix.classList.toggle('replie', choix.parentElement.clientWidth < 1000);
  const marquer = (id) => $$('[data-parcours]', choix).forEach((b) => b.classList.toggle('actif', b.dataset.parcours === id));

  function lancer(id) {
    const p = liste.find((x) => x.id === id);
    if (!p) return;
    montrerCarte();
    if (!enCours) {
      vueAvant = carte()?.sauverVue();
      filtresAvant = panneau()?.filtres || [];
    }
    enCours = p;
    rang = -1;
    const pa = panneau();
    if (pa) { pa.replierSelonPlace(); pa.filtres = p.filtre ? [p.filtre] : []; }
    $('#panneau-parcours').classList.add('vu');
    marquer(id);
    aller(0);
  }
  function quitter(termine = false) {
    if (!enCours) return;
    if (termine) son.fanfare(); else son.plong('quitter', { force: 0.5, grave: true });
    enCours = null;
    rang = -1;
    $('#panneau-parcours').classList.remove('vu');
    marquer(null);
    const pa = panneau();
    if (pa) { pa.replierSelonPlace(); pa.filtres = filtresAvant; }
    carte()?.degager();
    carte()?.focaliser(null);
    carte()?.restaurerVue(vueAvant);
    vueAvant = null;
  }
  function aller(i) {
    if (!enCours || i < 0 || i >= enCours.etapes.length) return;
    const p = enCours;
    const precedente = rang >= 0 ? p.etapes[rang].n : null;
    rang = i;
    const s = p.etapes[i];
    const n = p.etapes.length;
    const { sous, puces = '', ref, histo = false } = detail(s, i, p);
    const voirFiche = COMPACT.matches && ref && !puces.includes(`data-ref="${esc(ref)}"`) ? puce(ref, '▤ Voir la fiche') : '';
    $('#panneau-parcours').innerHTML = `
    <div class="pp-tete"><span>${p.icone} ${esc(p.titre)}</span><button class="fermer" id="pp-fermer" title="Quitter le parcours">✕</button></div>
    <div class="pp-points">${p.etapes.map((e, j) => `<button data-etape="${j}" class="${j === i ? 'actif' : j < i ? 'vu' : ''}" title="${esc(e.titre)}"></button>`).join('')}</div>
    <div class="pp-num">Étape ${i + 1} / ${n}${sous ? ` · ${esc(sous)}` : ''}</div>
    <h3>${esc(s.titre)}</h3>
    <p>${enrichir(s.texte)}</p>
    <div class="puces">${puces}${voirFiche}</div>
    <div class="pp-boutons"><button class="bouton" id="pp-prec"${i === 0 ? ' disabled' : ''}>← Précédente</button>
      <button class="bouton plein" id="pp-suiv">${i === n - 1 ? 'Terminer' : 'Suivante →'}</button></div>
    ${i === 0 ? `<p class="discret petit">${enrichir(esc(p.intro))}</p>` : ''}`;
    $('#pp-fermer').onclick = () => quitter();
    $('#pp-prec').onclick = () => aller(rang - 1);
    $('#pp-suiv').onclick = () => (rang === n - 1 ? quitter(true) : aller(rang + 1));
    $$('#panneau-parcours [data-etape]').forEach((b) => { b.onclick = () => aller(Number(b.dataset.etape)); });
    // Au téléphone, la fiche couvrirait l'étape : elle s'ouvre par son lien, et la scène se recentre à côté du panneau.
    const boite = $('#panneau-parcours');
    const enBas = boite.offsetWidth > boite.parentElement.clientWidth * 0.7;
    carte()?.degager(!COMPACT.matches ? {} : enBas ? { bas: boite.offsetHeight + 8 } : { gauche: boite.offsetWidth + 12 });
    carte()?.etape(precedente, s.n);
    if (ref && !COMPACT.matches) ouvrir(ref, { histo });
  }

  return {
    lancer,
    quitter,
    suivante: () => aller(rang + 1),
    precedente: () => aller(rang - 1),
    get enCours() { return enCours; },
  };
}
