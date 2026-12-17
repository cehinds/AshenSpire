# Score Studio dock workspace

> **Superseded** by [studio-mockup-port.md](studio-mockup-port.md): Score Studio becomes the workspace mockup.

The real Studio gets the look and behaviour of the workspace mockup
(https://claude.ai/artifact/6y5RTbzhjk1pWNtJSYmcv9): Visual-Studio-style docks, tab groups,
splits, floating windows and auto hide, driven by JSON and built on a class hierarchy.

The mockup is one 14,700-line prototype with global state. The build does not copy it. It keeps
the behaviour and replaces the structure:

- **Layout state is data.** One plain JSON object, saved in the browser, rebuilt by a renderer.
- **Code only implements.** Panes, families and layouts are entries in JSON. A new pane, layout or
  family is a config edit.
- **Inheritance twice.** Config families and layouts `extend` a base and hold only their changes.
  Model nodes and panes are class hierarchies, so shared behaviour lives once.
- **Behind a flag until it has parity.** `dockWorkspace.json` `enabled` (or `?workspace=dock`)
  switches it on. The old layout stays the default until the owner switches.

## Files

All under `tools/score-studio/studio/dock/`.

| File | Concern |
|---|---|
| `dockLayout.js` | The layout model: node classes and every move. Pure, no DOM. |
| `dockLayouts.json` | Built-in layouts. Each one `extends` another and lists its changes. |
| `dockPanes.json` | The pane registry and the pane families. |
| `dockConfig.js` | Resolves `extends` chains for families and layouts. |
| `studioPane.js` | The pane class hierarchy: title bar, pin, fold, drag, dock menu. |
| `dockRenderer.js` | Draws a layout: zones, splits, tab strips, floats, edge tabs. |
| `dockDrag.js` | Drag a pane, show the drop targets, commit a move. |
| `dockWorkspace.js` | Boot: read the flag, load or reset the layout, save on change. |
| `dockWorkspace.json` | Flag, storage key, sizes, limits, CSS classes and text keys. |
| `dockWorkspace.css` | The look, from the mockup. |

It reuses the kit: `pointerDrag.js`, `dockGeometry.js`, `dockSplitter.js`, `vsMenu.js`,
`contextMenu.js` and `dialogKit.js` `Render`.

## Layout model (`dockLayout.js`)

```js
{
  version: 1,
  zones: { left: ["T2"], right: ["T3"], bottom: ["T4"], center: "T1" },
  nodes: {
    T1: { kind: "tabs", children: ["cards", "items"], active: "cards" },
    S1: { kind: "split", direction: "row", children: ["T1", "T5"], sizes: [0.6, 0.4] },
  },
  floats: { T6: { left: 320, top: 80, width: 420, height: 320 } },
  zoneSizes: { left: 260, right: 420, bottom: 220 },
  autoHide: { left: false, right: false, bottom: true },
  hidden: { terminal: { zone: "bottom", node: "T4" } },
}
```

- A pane is a leaf, named by its id from `dockPanes.json`. It is never in `nodes`.
- A side zone is a vertical stack of nodes; `center` is one node.
- `hidden[paneId]` remembers where a closed pane came from, so reopening puts it back.

Classes:

- `DockNode`: id, `Contains(id)`.
  - `ContainerNode`: children, `Insert(child, index)`, `Remove(child)`.
    - `TabGroup`: `active`.
    - `Split`: `direction`, `sizes` (fractions that sum to 1).
- `DockLayout` owns the nodes and does every change:
  - `Move(paneId, target)`. Targets:
    - `{ kind: "zone", zone, index }`
    - `{ kind: "tab", node }`
    - `{ kind: "split", node, side }` with side `left`, `right`, `top` or `bottom`
    - `{ kind: "float", rect }`
  - `Hide(paneId)`, `Show(paneId)`, `SetAutoHide(zone, on)`, `Activate(paneId)`,
    `Resize(nodeId, sizes)`, `SetZoneSize(zone, px)`.
  - `Normalize()` after every change: an empty container goes; a one-child container is replaced
    by its child; a split's sizes are renormalised.
  - `ToJSON()`, `static FromJSON(json, registry)`, `static FromConfig(layoutConfig, registry)`.
    A pane in the registry but missing from the saved layout goes to its `home` zone.

## Config inheritance (`dockPanes.json`, `dockLayouts.json`)

```json
{
  "families": {
    "pane":      { "foldable": true, "draggable": true, "closable": true, "autoHide": true },
    "document":  { "extends": "pane", "class": "DocumentPane", "home": "center" },
    "tool":      { "extends": "pane", "class": "ToolPane", "home": "right" },
    "inspector": { "extends": "tool", "closable": false }
  },
  "panes": {
    "cards":     { "family": "document", "titleKey": "dock.panes.cards", "mount": "#cards-gallery" },
    "inspector": { "family": "inspector", "titleKey": "dock.panes.inspector", "mount": "#card-inspector" }
  }
}
```

A pane's settings are its family chain merged base first, then its own entry. Layouts work the
same way: `Default` is complete; `Coding` is `{ "extends": "Default", "open": [...] }`.

## Pane classes (`studioPane.js`)

- `StudioPane` is the one parent for every pane-capable thing. It owns the title bar: pin,
  right-click dock menu, drag, double-click to float or dock, and fold.
  - `DocumentPane`: lives in the centre tab group; its tab is its title.
  - `ToolPane`: lives in side docks; can auto hide to an edge tab.
    - `InspectorPane`: keeps the selection header pinned above its scroll.
- The class comes from the family's `class` field through a registry map, so JSON picks it.
- A pane mounts an existing Studio element by selector. Studio's own code keeps rendering into
  that element; the pane only moves it. No Studio feature is rewritten to fit a pane.

## Feature registry

Studio must take features in and out without code changes. Today the Properties pane hard-codes
its views (`VIEWS` and the node map in `cardEditorDock.js`), so a feature can live in two places
at once: the Play view and the Play pane fight over one game frame.

- **One registry, `studio/features/features.json`.** Each feature is one entry:
  - `id`, `titleKey`, `icon`, `enabled`
  - `content`: the selector of its existing element, or a module that builds it
  - `hosts`: where it may appear, `pane` (a dock pane) and/or `view` (a Properties view)
  - `defaultHost`, `family`, `role`, `tab` (the Studio tab whose handler starts it)
  - `requires`: features it needs; `module`: the `studioModules.json` id it belongs to
- **Everything reads it.** Dock panes, the Properties view tabs, Window ▸ Panes, layouts and
  the Ctrl+Alt layout keys all come from the registry. `dockPanes.json` keeps only families.
- **One owner per feature.** A feature's element lives in exactly one host. With the dock on,
  a feature shown as a pane leaves the Properties views; with it off, it goes back.
- **On and off at runtime.** `RegisterFeature(entry)` and `UnregisterFeature(id)` add or remove
  a feature live: its pane, view, menu items and layout slots appear or go, and saved layouts
  drop or re-place it as they already do for unknown panes. A disabled module disables its
  features. A Settings list switches features on and off.
- **Adding a feature** is a registry entry plus, at most, the module that builds its content.

## Build order

Each step is one or more small commits, pushed as made, reviewed before the next.

1. **Model.** `dockLayout.js`, `dockConfig.js`, the two JSON files, unit tests.
2. **Static workspace.** Renderer, pane classes and CSS behind the flag. The Default layout shows
   the Cards and Items galleries as centre tabs, the Inspector on the right, and Weights, Art,
   Sandbox, Play and Game content as further centre tabs. Splitters resize zones and splits.
3. **Moving.** Drag with drop targets, the dock menu, floating windows, auto hide and edge tabs.
4. **Layouts.** Window ▸ Layouts, save your own, reset.
5. **Sections.** Fold, reorder and tear off Inspector sections; split-pane parts.
6. **The rest of the mockup:** status bar, History, Code, Terminal, Git, Extensions.
7. **Switch over.** The dock is on by default (`?workspace=classic` or the Settings box gives the
   old layout); the old tab bar stays only as the hidden internal tab switch.
8. **Mockup parity.** The mockup is the base; Studio is ported into it (the port map below).

## Port map: the workspace mockup to Studio

The mockup (`mockup/index.html`: its CSS, and the markup its render functions build) is the base.
The dock engine (model, registry, renderer, layouts, features) stays; it is the tested, data-driven
version of the mockup's behaviour. Each area below is built and compared at 1280x800 with the
mockup before the next. Theme CSS lives in `tools/score-studio/studio/theme/`, one file per
concern, reading the mockup's values from `tokens.css`.

| Mockup area | Fed by (Studio source) | Theme file | Code changed | Status |
| --- | --- | --- | --- | --- |
| Tokens (colours, control height, radius, fonts, `--right-w`) | the mockup's `:root` | `tokens.css` | none | done |
| Topbar row: menus, Local Overlay, Publish, branch, deploy pill | menubar, `deployTopbar`, `gitBranchMenu` | `chrome.css`, `menus.css` | topbar render helpers | done |
| Status bar: zoom, problems, layout, draft | the status feature (`studio/status/`) | `status.css` | status items | done |
| Dock frame: zones, tab groups, doc tabs, node heads, edge tabs, splitters, float windows, flyouts, drop guides | `dockRenderer`, `dockGroupView`, `studioPane`, `dockSplitView`, `dockFloatWindows` | `dock.css` | `CreateElement` adds the mockup classes beside the `dockws-*` hooks (`dom.mockupClasses` in `dockWorkspace.json`); the old `dockWorkspace.css` is deleted | done |
| Default arrangement: gallery centre, Properties over Deploy & Lists on the right (400 px), bottom edge auto-hidden | `dockLayouts.json` (Default) | none | config only; the other layouts extend it | done |
| Inspector (Properties): dense one-line label and value rows, section heads | `cardEditorDock.js`, the customization pane forms | `inspector*.css` | Inspector render helpers | done |
| Deploy & Lists rows | `deployPane.js` and its panels | `deploy.css` | pane render helpers | done |
| Gallery: toolbar row, grouped rows (Loadouts, Decks, Cards with "+ New" first) | `listsGallery.js`, the cards grid | gallery theme file | gallery toolbar and group helpers | with the gallery agent |
| Embedded tools: Effects timing page, Play toolbar, Sandbox | `recipient-effects-runtime-preview.html/.css`, Play and Sandbox panels | `tools.css` | tool chrome | done |

Rules that hold for every area:

- Studio's ids and hooks stay (the dock drives Studio through them); only classes and markup the
  mockup also has are added or changed.
- The dockws classes are code hooks and carry structure only; every look rule is a mockup selector
  in the theme files. The mockup theme is Studio's look in both layouts; `?workspace=classic`
  only restores the old arrangement (tab bar and inspector column), not the old look.
- Every value (sizes, colours, glyphs, words) is config or a token; nothing new is typed in code.
- Mockup-only annotations (letter badges, the intro bar, `data-lbl`) are not ported.
