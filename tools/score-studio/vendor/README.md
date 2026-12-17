# Third-party libraries (Score Studio only)

These files are used by Score Studio, the authoring tool, and never by the game.
Nothing under `src/` imports them, and they are not part of any shipped build.
Each library keeps its own LICENSE file and its dist header.

| Library | Author | Licence | Version | Used for |
| --- | --- | --- | --- | --- |
| [Floating UI](https://github.com/floating-ui/floating-ui) | Floating UI contributors | MIT | DOM 1.7.4 | Position and update Studio menus and dropdowns |
| [Moveable](https://github.com/daybrush/moveable) | Daybrush | MIT | 0.53.0 | Drag, resize, snap guides and bounds handles on a card face part |
| [Selecto](https://github.com/daybrush/selecto) | Daybrush | MIT | 1.26.3 | Marquee and Shift or Ctrl selection of card face parts |
| [SortableJS](https://github.com/SortableJS/Sortable) | All contributors to Sortable | MIT | 1.15.7 | Drag-reorder of the Layers panel |

Floating UI is an ES module bundled from @floating-ui/dom 1.7.4, core 1.8.0 and utils 0.2.12.
From an isolated install, run esbuild 0.25.12 on node_modules/@floating-ui/dom/dist/floating-ui.dom.mjs
with --format=esm --bundle --minify --outfile=floating-ui.min.js. Keep the three licences alongside it.

The versions are also in `tools/score-studio/studio/vendorLibraries.json`.
