/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Side panels resized by dragging their edge, with a mouse or a finger. Their widths are kept in the browser.

import { ui } from './i18n';
import { $, load, save } from './utils';

// The largest widths depend on the window: they are in atlas.css.
const NARROWEST = { explorer: 180, reader: 280 };
type Side = keyof typeof NARROWEST;

export function makeResizable(key: string): void {
  const storageKey = `${key}-widths`;
  const widths = load<Record<Side, number>>(storageKey);
  const addHandle = (side: Side) => {
    const panel = $(`aside.${side}`);
    const apply = () => {
      const width = widths[side];
      if (width) document.documentElement.style.setProperty(`--${side}-width`, `${width}px`);
      else document.documentElement.style.removeProperty(`--${side}-width`);
    };
    panel.insertAdjacentHTML('beforeend', `<div class="handle" title="${ui.resizePanel}"></div>`);
    const handle = $('.handle', panel);
    handle.addEventListener('pointerdown', (e) => {
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      const { left, right } = panel.getBoundingClientRect();
      widths[side] = Math.max(NARROWEST[side], Math.round(side === 'explorer' ? e.clientX - left : right - e.clientX));
      apply();
    });
    handle.addEventListener('lostpointercapture', () => {
      document.body.classList.remove('resizing');
      save(storageKey, widths);
    });
    handle.addEventListener('dblclick', () => {
      delete widths[side];
      apply();
      save(storageKey, widths);
    });
    apply();
  };
  addHandle('explorer');
  addHandle('reader');
}
