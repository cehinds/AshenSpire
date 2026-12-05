# Score Studio: movable toolbars

Row B becomes a toolbar tray, Visual Studio style. Owner's choices (2026-12-04): all VS drop places,
six toolbars, no dragging on a phone.

## Toolbars

Row B splits into six named toolbars. Groups, order and contents live in
`workspace/config/rowB.json` `toolbars.groups`; names live in `studioText/workspaceRowB.json`
`toolbars.names`.

| id | holds (Row B data-keys) |
| --- | --- |
| `selection` | `selectAll`, `count` |
| `history` | `history` |
| `codeTools` | `codeTools` |
| `search` | `search` (and the hidden `typeDropdown`, `classDropdown`) |
| `view` | `display`, `group` |
| `filter` | `filter` |

The old `spacer` goes: tray rows pack left, as in VS. Each toolbar is a `.tb-bar` element with a
`⋮` grip (`.tb-grip`) first, then its controls. Customize toolbar still hides parts and orders
them inside their toolbar; a toolbar whose parts are all hidden is not drawn.

## Placement

Placement is part of the panels (`panels.toolbars`), so it saves with the dock, with saved window
layouts and in layout JSON files without new plumbing. Default in `layouts.json`
`defaultPanels.toolbars`:

```json
{
  "top": [["selection", "history", "codeTools", "search", "view", "filter"]],
  "bottom": [],
  "left": [],
  "right": [],
  "panes": {},
  "floats": {}
}
```

- `top`, `bottom`, `left`, `right`: tray rows, each a list of toolbar ids packed from the start.
  Left and right rows are vertical columns.
- `panes`: pane id to the toolbar ids docked at that pane's head. They move and resize with the
  pane (docked, tabbed or floating).
- `floats`: toolbar id to `{ x, y }`, a small floating window.

Normalizing keeps every known id exactly once (unknown ids dropped, missing ids appended to the
last top row) and drops empty rows. A toolbar whose pane is not placed is drawn in the top tray
until the pane comes back; its placement is not changed.

Built-in layouts may carry a `toolbars` placement in their recipe; without one they use the
default. **Window ▸ Reset toolbars** (and the tray's right-click menu) puts the default back.

## Drag

Dragging a grip (past `DragStartPx`) shows a ghost and one drop mark:

- **In a tray row**: an insertion bar between toolbars.
- **New tray row**: a line above or below the existing rows of an edge, or on an empty edge.
- **Window edge**: bottom, left or right edge bands of the frame (left/right are vertical).
- **Pane head**: over a docked pane's head, the toolbar joins that pane.
- **Anywhere else**: floats at the pointer.

Escape cancels. The drop is a pure target (`ResolveToolbarDrop`) that `MoveToolbar` applies
through the panels store.

## Phone

At or below `responsive.json` `phoneMaxWidthPx` all toolbars draw in the top tray, wrapping,
grips hidden and drag off. The stored placement is kept for the desktop.

## Later

The VS overflow chevron (») with Add or Remove Buttons is a later step.
