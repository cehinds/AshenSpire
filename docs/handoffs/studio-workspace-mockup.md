# Handoff: Score Studio workspace mockup

A single-file HTML mockup of the redesigned Score Studio workspace, styled after Visual Studio and
Unity. The owner is shaping it before it is built into the real Studio.

## State (2026-12-03)

- **Live mockup:** https://claude.ai/artifact/6y5RTbzhjk1pWNtJSYmcv9, version 64.
  - v63 fixed every finding from the last review. v64 is a style-only cleanup.
  - Both were tested in the browser with no console errors.
- **Real Studio PR:** https://github.com/cehinds/AshenSpire/pull/3241 (branch
  `feature/deployable-lists-overlay-workspace-745e8d`). It is open and not merged.
  - Building the mockup into Studio waits for the owner to approve the mockup.
- **Nothing is waiting on the owner.** The next request comes from them.

## Get the source

The artifact is the only copy that is not tied to one machine.

1. Run `Artifact` `read` on the URL above. It saves the full page and returns its path.
2. Work on that file. Republish to the same URL.

The old session's scratchpad (`...\scratchpad\mockup\index.html`, about 657 KB) matches v64. The
`*.js` module files next to it are stale; the page is the only source of truth.

## How to change it

- **Patch with a Python script** written by the Write tool, not a Bash heredoc. Heredocs mangled the
  non-ASCII text.
  - Use `rep(old, new, count)`, which asserts the anchor count, so a patch never lands twice or
    nowhere.
  - Write a backslash in the script as `chr(92)`.
- **Syntax check after every patch.** Extract the `<script>` to `mock.js`, then run
  `node --check mock.js`.
- **Verify in the built-in browser.** Load a copy of the page, drive it with DOM scripts, then
  screenshot it. `window.__errs` collects runtime errors and must stay empty.
  - Never use computer use or mouse control.
  - The console keeps entries from earlier loads. Check a line number against the current file
    before chasing an error.
- **Review before reporting.** Quality dropped after the last context reset until a review pass
  caught it. Have an agent review each larger change, then fix and retest.

## Model reference

| Id | Pane |
|---|---|
| P | Inspector |
| D | Properties (sections E2 to E6) |
| F | Deploy & Lists |
| J | Playtest |
| K | Code |
| L | Terminal |
| M | Hierarchy |
| N | Git (torn-off views NC, NB, NH, NP) |
| O | Extensions |
| R | Structure |
| S | Assets (parts S2 list, S3 editor, S4 library) |
| U | Solution Explorer |
| Y | History |
| Z | Status bar |

- **Containers:**
  - `Tn` is a tab group.
  - `SPLITn` is a split; its direction is in `panels.splitDir`.
  - `DOCKn` is a whole dock packed into a stack.
  - `SECn` is a torn-off section: `panels.sectionPanes[id] = {host, name, view, part?}`.
- **Layout state:** `panels` (see `defaultPanels()`). It holds the tree, the zones (left, right,
  bottom and center), floats, sizes, autoHide, hidden panes and where each one came from
  (`paneHome`).
- **Key functions:**
  - `renderPanels` and `renderZone` draw the docks.
  - `moveTo(id, target)` does every move. A target is a split, well, wellSplit, tab, stack, zone
    or float.
  - `startPanelDrag` starts a drag.
  - `bindPaneTitle` is the shared pane parent: pin, right-click dock menu, drag and double-click.
    Every pane-capable thing must go through it.
  - `dockMenu` builds the right-click menu.
  - `enhanceSections`, run by a MutationObserver, makes sections fold, reorder and tear off. It
    also applies partitions.
- **Config objects:** each carries a `$note`.
  - Layout and sizing: `LAYOUTS`, `PARTITIONS`, `SECTION_SIZE`, `VIEW_FIT`, `ZONE_FIT`.
  - Component behaviour: `COMPONENTS` families.
  - A new layout or split pane is a config entry, not new code.
- **Phone layout:** applies only at 600px wide or less. Side docks are capped at 34% of the
  width.

## Built so far

- **Docking:** like Visual Studio.
  - Docks, tab groups and side-by-side splits work in any panel.
  - Floating windows; a whole dock can float.
  - Auto hide works per pane, per tab group and per dock, each with its own pin.
  - Edge tabs read sideways, stack vertically, and reorder with a preview of where they land.
- **Layouts:** built-in layouts, plus saving your own.
- **Sections:**
  - Every section of every pane folds, drags to reorder, and tears off into its own pane.
  - Properties sections resize by their lower edge.
  - S2, S3 and S4 resize at their borders and tear off.
- **Pro features:**
  - Code links (`ui/codeLinks.json`).
  - Schema checks while typing.
  - A diff before save, with the effect on parents.
  - Debug a part with Alt+click or ⌖.
  - Related tests run on save.
  - A History timeline (Y).
  - Component families that drive behaviour.
  - Monaco from a CDN, with a plain-text fallback.
- **Status bar:** zoom and the problem count, at the bottom as in IDEs.
- **The mockup's intro bar** starts collapsed.

## Known leftovers

- Float rects keep the short names `x`, `y`, `w`, `h`, because older code shares that shape.
- `LAYOUTS` is about 44 lines. It is a data table, so it was left whole.

## Owner rules that bit this work

- **Code style:** Allman braces, lines of 100 characters or fewer, no single-letter names, no magic
  values, functions of about 40 lines or fewer. See `CODE-STYLE.md` and the global `CLAUDE.md`.
- **Answers:** be brief.
  - A question or a bare screenshot is a request to fix it.
  - Finish with a fresh screenshot and the artifact link.
- **Confirmations stay modals.** Do not use inline confirms.
- **Score Studio UI:** dense one-line rows, details on hover, no extra scroll bars or buttons.
