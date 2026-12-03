/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Petits outils partagés par le moteur et par les atlas.

export const $ = (sel, racine = document) => racine.querySelector(sel);
export const $$ = (sel, racine = document) => [...racine.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const sansAccent = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Un téléphone, ou une fenêtre aussi étroite. La même limite que dans atlas.css.
export const PETIT = matchMedia('(max-width: 720px)');
// La même chose, ou un téléphone couché : pas la place d'une fiche à côté d'un parcours.
export const COMPACT = matchMedia('(max-width: 720px), (max-width: 1000px) and (max-height: 500px)');
// Une carte serrée, quelle qu'en soit la cause : petit écran ou fiche ouverte à côté.
export const serree = (carte) => carte.clientWidth <= 700 || carte.clientHeight <= 460;

// Un lien vers une référence de l'atlas (« type:identifiant »), ouvert par le clic.
export function puce(ref, html, couleur) {
  const style = couleur ? ` style="--c:${couleur}"` : '';
  return `<a class="puce${couleur ? ' coloree' : ''}" data-ref="${esc(ref)}"${style}>${html}</a>`;
}

// Réglages gardés dans le navigateur ; illisibles ou refusés, ils valent {}.
export const lire = (cle) => { try { return JSON.parse(localStorage.getItem(cle)) || {}; } catch { return {}; } };
export const ecrire = (cle, etat) => { try { localStorage.setItem(cle, JSON.stringify(etat)); } catch { /* stockage indisponible */ } };
