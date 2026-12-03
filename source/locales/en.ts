/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The interface in English. Every other language has the same entries.

const en = {
  // bar, explorer, reader
  map: '3D map',
  search: 'Search…',
  nothingFound: 'Nothing found.',
  notFound: (ref: string) => `Not found: ${ref}`,
  language: 'Language',
  back: 'Back (Alt+←)',
  forward: 'Forward (Alt+→)',
  explorer: 'Explorer',
  collapseAll: 'Collapse all',
  resizeReader: 'Expand or shrink',
  closeReader: 'Close (Esc)',
  resizePanel: 'Drag to resize, double-click to reset',
  mapFailed: 'The 3D map could not start',
  mapFailedHint: 'WebGL may be turned off. The rest of the atlas works.',

  // sound
  music: 'Background music',
  musicOn: '♫ Music: cosmic ambience',
  musicOff: 'Music off',
  musicPlaying: 'Background music: playing (M to turn it off)',
  musicWaiting: 'Background music: starts on the first click (M)',
  musicMuted: 'Background music: off (M to turn it on)',
  effects: 'Sound effects',
  effectsOn: 'Sound effects: on (pling, plong)',
  effectsOff: 'Sound effects: off',
  volume: 'Volume',

  // map settings and legend
  overview: 'Overview',
  settings: 'Settings',
  mapSettings: 'Map settings',
  foldSettings: 'Fold or unfold the settings',
  recenter: 'Recenter',
  recenterHint: 'Back to the starting frame of the current view',
  whatToShow: 'What to show',
  display: 'Display',
  allNames: 'All names',
  allNamesHint: 'Otherwise they fade with distance',
  rotation: 'Slow rotation',
  rotationHint: 'Stops as soon as you touch the map',
  legend: 'Legend',
  foldLegend: 'Fold or unfold the legend',
  zones: 'Zones',
  zonesHint: 'click: isolate',
  isolateZone: 'Click to isolate this zone',
  showEverything: 'Click to see everything again',
  zoneIsolated: (zone: string) => `Isolated zone: ${zone}. Click it again in the legend to see everything.`,
  links: 'Links',
  linksHint: 'off: faint thread',
  turnLinksOff: 'Turn off: the link stays as a faint thread',
  turnLinksOn: 'Turn these links on',

  // guided tours
  tours: 'Guided tours',
  quitTour: 'Leave the tour',
  step: (i: number, count: number) => `Step ${i} / ${count}`,
  previousStep: '← Previous',
  nextStep: 'Next →',
  finishTour: 'Finish',
  seeCard: '▤ See the card',

  // diagrams
  fit: 'fit',
  zoom: (percent: number, fitted: boolean) => `${percent}%${fitted ? ' (fitted)' : ''}`,
  mermaidSource: 'Mermaid source',
  mermaidMissing: 'Mermaid could not be loaded.',
  rendering: 'Rendering…',

  // glossary and checklist
  glossary: 'Glossary',
  all: 'All',
  filter: 'filter…',
  seeInAtlas: 'see it in the atlas →',
  copyNotes: 'Copy my notes (Markdown)',
  notesCopied: 'Notes copied to the clipboard',
  copyFailed: 'Copying is not possible here',
  addNote: '+ note',
  editNote: 'note ✎',
};

export type Strings = typeof en;
export default en;
