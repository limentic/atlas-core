/*!
 * atlas-core, moteur d'atlas 3D interactifs. Copyright (c) 2026 Limentic <limentic@hotmail.com> (https://github.com/limentic)
 * This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */
// L'atlas complet : barre, explorateur, carte 3D, onglets, lecteur, recherche, parcours et clavier. Un atlas lui donne
// ses données et ses fiches ; tout passe par des références « type:identifiant » (data-ref dans le HTML).

import { $, $$, COMPACT, esc, PETIT, puce, sansAccent } from './outils.js';
import { creerCarte } from './carte.js';
import { creerPanneau } from './panneau.js';
import { creerParcours } from './parcours.js';
import { creerSchemas } from './schemas.js';
import { creerSon } from './son.js';

export { $, $$, ecrire, esc, lire, puce, sansAccent } from './outils.js';
export { pageGlossaire, pageSuivi } from './pages.js';
export { creerCarte, creerSon };

const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="#b28cff" stroke-width="1.2" transform="rotate(-20 16 16)"/><circle cx="16" cy="16" r="7" fill="#7aa2ff"/></svg>';

/**
 * @param {object} o
 * @param {string} o.cle préfixe des réglages gardés dans le navigateur
 * @param {string} o.titre
 * @param {string} [o.version] ligne sous le titre
 * @param {string} [o.logo] SVG
 * @param {string} [o.invite] texte du champ de recherche
 * @param {string} [o.aide] ligne d'aide en bas de la carte
 * @param {string} [o.outils] boutons ajoutés à l'en-tête de l'explorateur (HTML)
 * @param {{id: string, nom: string, rendre?: (vue: HTMLElement) => void}[]} o.onglets après « Carte 3D » ; chacun est
 *   rendu à sa première ouverture, et `schemas` se rend tout seul
 * @param {Record<string, {ouvrir: (id: string) => void, nom?: (id: string) => string, couleur?: (id: string) => string,
 *   noeud?: (id: string) => string}>} o.refs ce que veut dire chaque type de référence ; `noeud` = celui de la carte
 * @param {{ouvrir: (ref: string) => boolean, nom?: (ref: string) => string}} [o.autreRef] références sans type connu
 * @param {object[] | ((el: HTMLElement) => void)} o.arbre groupes de l'explorateur, ou fonction qui le construit
 * @param {() => object[]} o.recherche entrées { t: texte, s: sous-titre, r: référence, b: [icône, classe], p: rang }
 * @param {object} o.carte options de creerCarte, plus `vues` et `interrupteurs` (voir panneau.js)
 * @param {object} [o.parcours] voir parcours.js
 * @param {object} [o.schemas] voir schemas.js
 * @param {() => boolean} [o.surEchap] vrai si l'atlas a lui-même fermé quelque chose
 */
export function creerAtlas({
  cle, titre, version = '', logo = LOGO, invite = 'Rechercher…', aide = '', outils = '', onglets = [], refs = {}, autreRef,
  arbre, recherche = () => [], carte: optionsCarte, parcours: optionsParcours, schemas: optionsSchemas, surEchap = () => false,
}) {
  const son = creerSon({ cle });
  const schemas = optionsSchemas && creerSchemas(optionsSchemas);
  const tous = [{ id: 'carte', nom: 'Carte 3D' }, ...onglets];
  let carte = null;
  let panneau = null;
  let parcours = null;
  let ongletActif = 'carte';

  // ═════════════════════════════════════════════════════════════ références et navigation
  const couper = (ref) => { const i = ref.indexOf(':'); return [ref.slice(0, i), ref.slice(i + 1)]; };
  const noeudDe = (ref) => { const [type, id] = couper(ref); return refs[type]?.noeud?.(id); };
  const nav = { pile: [], pos: -1 };
  function ouvrir(ref, { histo = true } = {}) {
    if (!ref) return;
    tiroir(false);
    const [type, id] = couper(ref);
    if (type === 'tour') { parcours?.lancer(id); return; }
    if (type === 'schema') { montrerOnglet('schemas'); schemas?.choisir(id); return; }
    if (type === 'tab') { montrerOnglet(id); fermerLecteur(); return; }
    if (histo && nav.pile[nav.pos] !== ref) {
      nav.pile = nav.pile.slice(0, nav.pos + 1);
      nav.pile.push(ref);
      nav.pos = nav.pile.length - 1;
    }
    majNav();
    if (refs[type]) refs[type].ouvrir(id);
    else if (!autreRef?.ouvrir(ref)) toast(`Introuvable : ${ref}`);
  }
  function nom(ref) {
    const [type, id] = couper(ref);
    if (type === 'tour') { const p = optionsParcours?.liste.find((x) => x.id === id); return p ? `${p.icone} ${esc(p.titre)}` : esc(ref); }
    if (type === 'schema') { const s = optionsSchemas?.liste.find((x) => x.id === id); return s ? `◇ ${esc(s.titre)}` : esc(ref); }
    if (type === 'tab') return `→ ${esc(id)}`;
    return refs[type]?.nom?.(id) ?? autreRef?.nom?.(ref) ?? esc(ref);
  }
  const puceRef = (ref) => { const [type, id] = couper(ref); return puce(ref, nom(ref), refs[type]?.couleur?.(id)); };
  function majNav() {
    $('#nav-arriere').disabled = nav.pos <= 0;
    $('#nav-avant').disabled = nav.pos >= nav.pile.length - 1;
  }
  function naviguer(delta) {
    const pos = nav.pos + delta;
    if (pos < 0 || pos >= nav.pile.length) return;
    nav.pos = pos;
    ouvrir(nav.pile[pos], { histo: false });
  }
  // Depuis la page : la fiche, et sur la carte le nœud qui va avec.
  function suivre(ref) {
    ouvrir(ref);
    const n = noeudDe(ref);
    if (n && ongletActif === 'carte' && !parcours?.enCours) carte?.focaliser(n, true);
  }

  let toastMinuteur = null;
  function toast(texte) {
    const el = $('#toast');
    el.textContent = texte;
    el.classList.add('vu');
    clearTimeout(toastMinuteur);
    toastMinuteur = setTimeout(() => el.classList.remove('vu'), 2600);
  }

  // ═════════════════════════════════════════════════════════════ lecteur (panneau de droite)
  function ouvrirLecteur() {
    $('#choix-parcours').classList.add('replie');
    document.body.classList.add('lecteur-ouvert');
    if (COMPACT.matches && parcours?.enCours) agrandir(true);
  }
  const fermerLecteur = () => document.body.classList.remove('lecteur-ouvert', 'lecteur-plein');
  const agrandir = (valeur) => document.body.classList.toggle('lecteur-plein', valeur);
  function lecteur(tete, corps) {
    $('#lecteur-tete').innerHTML = tete;
    const c = $('#lecteur-corps');
    c.innerHTML = corps;
    c.scrollTop = 0;
    ouvrirLecteur();
  }

  // ═════════════════════════════════════════════════════════════ onglets
  const rendus = new Set(['carte']);
  function montrerOnglet(id) {
    const o = tous.find((x) => x.id === id);
    if (!o) return;
    ongletActif = id;
    // Le lecteur change de place entre la carte et les pages : sans transition, sinon il traverse l'écran, vide.
    const volet = $('.lecteur');
    volet.style.transition = 'none';
    document.body.classList.toggle('page-active', id !== 'carte');
    volet.getBoundingClientRect();
    volet.style.transition = '';
    $$('.onglet').forEach((b) => b.classList.toggle('actif', b.dataset.onglet === id));
    $$('.vue').forEach((v) => { v.hidden = v.id !== `vue-${id}`; });
    if (!rendus.has(id)) {
      rendus.add(id);
      const vue = $(`#vue-${id}`);
      if (o.rendre) o.rendre(vue);
      else if (id === 'schemas') schemas?.monter(vue);
    }
    const barre = $('.onglets');
    const b = $('.onglet.actif');
    barre.scrollLeft = b.offsetLeft - (barre.clientWidth - b.offsetWidth) / 2;
    if (id === 'carte') carte?.redimensionner();
  }

  // ═════════════════════════════════════════════════════════════ explorateur
  // Sous 1000 px de large, l'explorateur est un tiroir.
  function tiroir(ouvert) {
    document.body.classList.toggle('explorateur-ouvert', ouvert);
    $('#ouvrir-explorateur').setAttribute('aria-expanded', String(ouvert));
  }
  // Groupes : [{ cle, titre, ico | couleur, lignes: [{ ref, ico, nom, couleur?, note?, lignes? }] }]
  function construireArbre(el) {
    const ligne = (l) => {
      const ico = `<span class="ico"${l.couleur ? ` style="color:${l.couleur}"` : ''}>${l.ico}</span><span class="nom">${esc(l.nom)}</span>`;
      if (!l.lignes?.length) return `<div class="n" data-ref="${esc(l.ref)}"><span class="chev vide">▶</span>${ico}${l.note ? `<span class="compte">${esc(l.note)}</span>` : ''}</div>`;
      return `<div class="groupe"><div class="n" data-ref="${esc(l.ref)}"><span class="chev" data-bascule="${esc(l.ref)}">▶</span>${ico}</div><div class="enfants" hidden>${l.lignes.map(ligne).join('')}</div></div>`;
    };
    el.innerHTML = arbre.map((g) => `<div class="groupe">
    <div class="n dossier" data-bascule="${esc(g.cle)}"><span class="chev">▶</span>${g.couleur ? `<span class="pastille" style="--c:${g.couleur}"></span>` : `<span class="ico">${g.ico}</span>`}<span class="nom">${esc(g.titre)}</span><span class="compte">${g.lignes.length}</span></div>
    <div class="enfants" hidden>${g.lignes.map(ligne).join('')}</div></div>`).join('');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bascule]');
      if (b) {
        const g = b.closest('.groupe');
        const enfants = $(':scope > .enfants', g);
        enfants.hidden = !enfants.hidden;
        $(':scope > .n', g).classList.toggle('ouvert', !enfants.hidden);
        son.tic(b.dataset.bascule);
        return;
      }
      const n = e.target.closest('[data-ref]');
      if (!n) return;
      $$('.n.actif', el).forEach((x) => x.classList.remove('actif'));
      n.classList.add('actif');
      const r = n.dataset.ref;
      const noeud = noeudDe(r);
      son.objet(noeud && !r.includes('#') ? 'planete' : 'lune', r, e.clientX);
      ouvrir(r);
      if (noeud) carte?.focaliser(noeud, true);
    });
  }

  // ═════════════════════════════════════════════════════════════ recherche
  let index = [];
  let resultats = [];
  let choix = 0;
  const fermerResultats = () => $('#resultats').classList.remove('vu');
  function chercher(q) {
    const boite = $('#resultats');
    const nq = sansAccent(q.trim());
    if (!nq) { fermerResultats(); return; }
    resultats = index.map((e) => {
      const i = e.k.indexOf(nq);
      if (i < 0) return null;
      return [e, (i === 0 ? 0 : 10) + e.p * 2 + (e.k === nq ? -5 : 0) + e.k.length / 100];
    }).filter(Boolean).sort((a, b) => a[1] - b[1]).slice(0, 40).map(([e]) => e);
    choix = 0;
    boite.innerHTML = resultats.length
      ? resultats.map((e, i) => `<a class="res${i === 0 ? ' choisi' : ''}" data-i="${i}"><span class="b k-${e.b[1]}">${e.b[0]}</span><b>${esc(e.t.length > 70 ? e.t.slice(0, 68) + '…' : e.t)}</b><span class="discret">${esc(e.s)}</span></a>`).join('')
      : '<div class="discret petit" style="padding:10px">Rien trouvé.</div>';
    boite.classList.add('vu');
  }
  function validerRecherche(i) {
    const e = resultats[i];
    if (!e) return;
    fermerResultats();
    $('#recherche').blur();
    son.pling(e.r, { echo: true });
    suivre(e.r);
  }

  // ═════════════════════════════════════════════════════════════ clavier et clics
  function brancher() {
    document.addEventListener('click', (e) => {
      const res = e.target.closest('#resultats .res');
      if (res) { validerRecherche(Number(res.dataset.i)); return; }
      const a = e.target.closest('[data-ref]');
      if (a && !a.closest('#arbre')) { e.preventDefault(); suivre(a.dataset.ref); }
      if (!e.target.closest('.recherche')) fermerResultats();
    });
    $$('.onglet').forEach((b) => b.addEventListener('click', () => {
      montrerOnglet(b.dataset.onglet);
      if (b.dataset.onglet !== 'carte') fermerLecteur();
    }));
    $('#fermer-lecteur').addEventListener('click', fermerLecteur);
    $('#agrandir-lecteur').addEventListener('click', () => agrandir());
    $('#ouvrir-explorateur').addEventListener('click', () => tiroir(!document.body.classList.contains('explorateur-ouvert')));
    $('#rideau').addEventListener('click', () => tiroir(false));
    // Téléphone : la barre du lecteur se tire vers le haut (plein écran) ou vers le bas (réduire, puis fermer).
    let y0 = null;
    const barre = $('.lecteur-barre');
    barre.addEventListener('pointerdown', (e) => { y0 = PETIT.matches && !e.target.closest('button, a') ? e.clientY : null; });
    window.addEventListener('pointerup', (e) => {
      if (y0 === null) return;
      const d = e.clientY - y0;
      y0 = null;
      if (d < -30) agrandir(true);
      else if (d > 30 && document.body.classList.contains('lecteur-plein') && !parcours?.enCours) agrandir(false);
      else if (d > 30) fermerLecteur();
    });
    // Les flèches de navigation suivent la fiche quand la barre du haut n'a plus la place.
    const placerFleches = () => (PETIT.matches ? $('#agrandir-lecteur') : $('.recherche')).before($('.navigation'));
    PETIT.addEventListener('change', placerFleches);
    placerFleches();
    $('#nav-arriere').addEventListener('click', () => naviguer(-1));
    $('#nav-avant').addEventListener('click', () => naviguer(1));
    const champ = $('#recherche');
    champ.addEventListener('input', () => chercher(champ.value));
    champ.addEventListener('focus', () => { if (champ.value) chercher(champ.value); });
    champ.addEventListener('keydown', (e) => {
      const els = $$('#resultats .res');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        choix = Math.max(0, Math.min(els.length - 1, choix + (e.key === 'ArrowDown' ? 1 : -1)));
        els.forEach((el, i) => el.classList.toggle('choisi', i === choix));
        els[choix]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { validerRecherche(choix); }
    });
    document.addEventListener('keydown', (e) => {
      const saisie = /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '');
      if (e.key === '/' && !saisie) { e.preventDefault(); champ.focus(); champ.select(); return; }
      if (e.key === 'Escape') {
        if (saisie) { document.activeElement.blur(); fermerResultats(); return; }
        if (surEchap()) return;
        if (document.body.classList.contains('explorateur-ouvert')) { tiroir(false); return; }
        if (parcours?.enCours) { parcours.quitter(); return; }
        if (carte?.focus && ongletActif === 'carte') carte.focaliser(null, false, { retour: true });
        fermerLecteur();
        return;
      }
      // M : musique. Le curseur de volume ou une case cochée peuvent garder le focus, la touche marche quand même.
      const ecrit = saisie && !/^(range|checkbox)$/.test(document.activeElement.type || '');
      if (!ecrit && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'm' || e.key === 'M')) {
        toast(son.basculerMusique() ? '♫ Musique : ambiance cosmique' : 'Musique coupée');
        return;
      }
      if (saisie) return;
      if (e.altKey && e.key === 'ArrowLeft') { naviguer(-1); return; }
      if (e.altKey && e.key === 'ArrowRight') { naviguer(1); return; }
      if (e.key === 'ArrowRight') parcours?.suivante();
      if (e.key === 'ArrowLeft') parcours?.precedente();
    });
  }

  function squelette() {
    document.body.insertAdjacentHTML('afterbegin', `
<header class="barre">
  <button id="ouvrir-explorateur" aria-label="Explorateur" aria-expanded="false">☰</button>
  <div class="logo">${logo}<div><b>${esc(titre)}</b><div id="version">${esc(version)}</div></div></div>
  <nav class="onglets">${tous.map((o) => `<button class="onglet" data-onglet="${o.id}">${esc(o.nom)}</button>`).join('')}</nav>
  <div class="espace"></div>
  <div class="son">
    <button id="bascule-musique" aria-label="Musique d'ambiance"><span class="eq"><i></i><i></i><i></i><i></i></span></button>
    <button id="bascule-effets" aria-label="Effets sonores">✦</button>
    <input id="volume" type="range" min="0" max="1" step="0.01" title="Volume" aria-label="Volume">
  </div>
  <div class="navigation"><button id="nav-arriere" title="Précédent (Alt+←)">◀</button><button id="nav-avant" title="Suivant (Alt+→)">▶</button></div>
  <div class="recherche"><input id="recherche" placeholder="${esc(invite)}" autocomplete="off" spellcheck="false"><kbd>/</kbd><div id="resultats"></div></div>
</header>
<main>
  <aside class="explorateur">
    <div class="ex-tete">Explorateur <span class="espace"></span>${outils}<button class="mini" id="tout-replier" title="Tout replier">⇤</button></div>
    <div id="arbre"></div>
  </aside>
  <section class="centre">
    <div class="vue" id="vue-carte">
      <div class="calque" id="choix-parcours"></div>
      <div class="calque" id="panneau-parcours"></div>
      <div class="calque" id="aide-carte">${esc(aide)}</div>
    </div>
    ${onglets.map((o) => `<div class="vue" id="vue-${o.id}" hidden></div>`).join('')}
  </section>
  <aside class="lecteur">
    <div class="lecteur-barre"><div id="lecteur-tete"></div><button class="fermer" id="agrandir-lecteur" title="Agrandir ou réduire">⤢</button><button class="fermer" id="fermer-lecteur" title="Fermer (Échap)">✕</button></div>
    <div id="lecteur-corps"></div>
  </aside>
  <div id="rideau"></div>
</main>
<div id="toast"></div>`);
  }

  return {
    son,
    ouvrir,
    nom,
    puceRef,
    toast,
    lecteur,
    ouvrirLecteur,
    fermerLecteur,
    montrerOnglet,
    get carte() { return carte; },
    get parcours() { return parcours?.enCours ?? null; },
    /** Construit la page et lance la carte. À appeler une fois, quand les fiches de l'atlas sont prêtes. */
    demarrer() {
      squelette();
      window.atlasOuvrir = (ref) => ouvrir(ref); // pour les clics des schémas Mermaid
      index = recherche().map((e) => ({ ...e, k: sansAccent(e.t) }));
      if (typeof arbre === 'function') arbre($('#arbre')); else construireArbre($('#arbre'));
      $('#tout-replier').addEventListener('click', () => {
        son.arpege(false, 4);
        $$('#arbre .enfants').forEach((x) => { x.hidden = true; });
        $$('#arbre .n.ouvert').forEach((x) => x.classList.remove('ouvert'));
      });
      son.brancher({ musique: $('#bascule-musique'), effets: $('#bascule-effets'), volume: $('#volume'), sauf: '#arbre' });
      if (optionsParcours) {
        parcours = creerParcours({ ...optionsParcours, son, ouvrir, carte: () => carte, panneau: () => panneau, montrerCarte: () => { montrerOnglet('carte'); if (COMPACT.matches) fermerLecteur(); } });
      }
      const occupe = () => !!parcours?.enCours;
      const { vues = [{ id: 'ensemble', nom: 'Ensemble', texte: '' }], interrupteurs, ...options } = optionsCarte;
      const conteneur = $('#vue-carte');
      try {
        carte = creerCarte({ ...options, conteneur, son, ouvrir, occupe, actif: () => ongletActif === 'carte' });
        panneau = creerPanneau({
          conteneur, carte, son, cle, occupe, vues, interrupteurs, zones: options.zones, typesLiens: options.typesLiens || {},
          noeuds: Object.keys(options.noeuds), zoneDe: (id) => options.noeuds[id].zone,
        });
      } catch (err) {
        conteneur.insertAdjacentHTML('afterbegin', `<div class="page"><h2>La carte 3D n'a pas pu démarrer</h2><p class="discret">${esc(err.message)}</p><p>WebGL est peut-être désactivé. Le reste de l'atlas fonctionne.</p></div>`);
      }
      brancher();
      majNav();
      montrerOnglet('carte');
    },
  };
}
