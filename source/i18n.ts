/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Languages: the interface's own strings, the reader's choice, and the translation of an atlas's data.

import en, { type Strings } from './locales/en';
import fr from './locales/fr';
import { load, save } from './utils';

const LANGUAGES = { en: { name: 'English', strings: en }, fr: { name: 'Français', strings: fr } };
export type Locale = keyof typeof LANGUAGES;

/** The interface in the current language. */
export let ui: Strings = en;
let current: Locale = 'en';
let offered: readonly Locale[] = ['en'];
let storageKey = '';

/**
 * Picks the language among those the atlas speaks: the one chosen last time, else the first.
 * To call before building the data and `createAtlas`; without it, the atlas is in English.
 */
export function setupLocale(key: string, locales: readonly [Locale, ...Locale[]]): Locale {
  storageKey = `${key}.locale`;
  offered = locales;
  const chosen = load<{ locale: string }>(storageKey).locale;
  current = locales.find((l) => l === chosen) ?? locales[0];
  ui = LANGUAGES[current].strings;
  document.documentElement.lang = current;
  return current;
}

/** The language menu, empty when the atlas speaks only one. The page reloads in the chosen language. */
export const languageMenu = (): string => (offered.length < 2 ? ''
  : `<select class="mini" id="language" title="${ui.language}" aria-label="${ui.language}">${offered.map((l) => `<option value="${l}"${l === current ? ' selected' : ''} title="${LANGUAGES[l].name}">${l.toUpperCase()}</option>`).join('')}</select>`);
export function chooseLanguage(locale: string): void {
  save(storageKey, { locale });
  location.reload();
}

/**
 * The texts of `T` in another language: same shape, only what changes. A list whose items have an `id` becomes an
 * object, by id; any other list is matched by position, with null for what does not change.
 */
export type Translation<T> = T extends string ? string
  : T extends readonly { id: string }[] ? { readonly [id: string]: Translation<T[number]> }
    : T extends readonly unknown[] ? readonly (Translation<T[number]> | null)[]
      : T extends object ? { readonly [K in keyof T]?: Translation<T[K]> }
        : never;

/** `data` with the texts found in `translation`; the rest is kept as is. */
export function translate<T>(data: T, translation: Translation<T> | null | undefined): T;
export function translate(data: unknown, translation: unknown): unknown {
  if (translation === undefined || translation === null) return data;
  if (Array.isArray(data) && Array.isArray(translation)) return data.map((item, i) => translate(item, translation[i]));
  if (typeof data === 'object' && data !== null) {
    const texts = new Map(Object.entries(translation));
    if (Array.isArray(data)) return data.map((item) => translate(item, texts.get(item.id)));
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, translate(v, texts.get(k))]));
  }
  return translation;
}
