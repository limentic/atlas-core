# atlas-core

An engine to tell the story of a system in 3D, in the browser: planets and their moons, links with particles flowing
along them, guided tours led by a comet, cards, a search and an ambience generated live. You bring the data, it does the
rest, on computers, tablets and phones. There is no image or audio file to load.

## Try it

```shell
npm install
npm run example
open example/index.html     # works from file://, without a server
```

The example, [example/app.ts](example/app.ts), is a complete atlas of the solar system, in English and French.

## Use it

```ts
import { createAtlas, esc, type Atlas } from 'atlas-core'
import 'atlas-core/atlas.css'

const atlas: Atlas = createAtlas({
  key: 'my-atlas', // prefix of the settings kept in the browser
  title: 'My atlas',
  refs: {
    svc: {
      open: (id) => atlas.read(esc(id), `<h2 class="reader-title">${esc(id)}</h2>`),
      node: (id) => id, // the node of the map that goes with the card
    },
  },
  tree: [{ key: 'a', title: 'Services', icon: '◉', rows: [{ ref: 'svc:api', icon: '◉', name: 'API' }] }],
  map: {
    zones: { core: { name: 'Core', color: '#7aa2ff' } },
    nodes: {
      api: { name: 'API', role: 'takes the calls', zone: 'core', ref: 'svc:api', radius: 4, position: [-20, 0, 0] },
      db: {
        name: 'Database',
        role: 'keeps the data',
        zone: 'core',
        ref: 'svc:db',
        shape: 'cylinder',
        radius: 3,
        position: [20, 0, 0],
      },
    },
    linkTypes: { call: { name: 'calls' } },
    links: [{ from: 'api', to: 'db', type: 'call', label: 'SQL' }],
  },
})
atlas.start()
```

Every link of the page is a `type:id` reference carried by `data-ref`. `tour:`, `diagram:` and `tab:` are built in; the
other types are those of `refs`.

The package ships its TypeScript source, for a bundler that reads it (esbuild, Vite…). `npm run check` type-checks it in
strict mode, `npm run lint` applies the Airbnb rules, and `npm run format` runs Prettier.

## Languages

The interface speaks English and French. An atlas says which languages it speaks, and translates its own data:

```ts
import { setupLocale, translate, type Translation } from 'atlas-core'

const data = { title: 'My atlas', planets: ['Earth', 'Mars'] }
const fr: Translation<typeof data> = { title: 'Mon atlas', planets: ['Terre'] } // only what changes

const locale = setupLocale('my-atlas', ['en', 'fr']) // the last choice, else the first one
const texts = translate(data, locale === 'fr' ? fr : null)
```

With several languages, a menu appears at the top of the explorer. To add one to the interface, copy
[source/locales/en.ts](source/locales/en.ts) and list it in [source/i18n.ts](source/i18n.ts).

## Files

| File                                | Role                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `source/index.ts`                   | `createAtlas`: bar, explorer, tabs, reader, search, keyboard                                                                           |
| `source/map.ts`                     | `createMap`: the 3D map, usable on its own; `animate` updates its links live (for monitoring, say), `destroy` removes it from the page |
| `source/panel.ts`                   | Views, switches and legend of the map                                                                                                  |
| `source/tours.ts`                   | Guided tours                                                                                                                           |
| `source/resize.ts`                  | Side panels resized by dragging their edge                                                                                             |
| `source/diagrams.ts`                | Tab of diagrams, if the page loads Mermaid                                                                                             |
| `source/pages.ts`                   | `glossaryPage` and `checklistPage` (boxes and notes kept in the browser)                                                               |
| `source/sound.ts`                   | `createSound`: music and effects in Web Audio, usable on its own                                                                       |
| `source/i18n.ts`, `source/locales/` | Languages                                                                                                                              |
| `styles/atlas.css`                  | The look                                                                                                                               |

The options of each function are described by its types.

## License

Copyright (c) 2026 [Limentic](https://github.com/limentic), under the [Mozilla Public License 2.0](LICENSE). You can use
it for anything, including in a commercial or closed product. In return:

- the files of atlas-core, modified or not, stay under this license, and their source stays available to the people you
  distribute your product to;
- the author and license notices stay in place.

Your own files keep the license you want. esbuild copies the notices at the end of the built file.
