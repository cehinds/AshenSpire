# ADR-002: UI authority

Status: proposed (owner to accept or change) · Date: 2026-12-10 · Story: MG-F0.2

## Context

- Two UI descriptions exist: 14 JSON screens in `games/ashenspire/ui/screens/` (plus 31 component
  files in `engine/ui/`), and the hand-coded `src/ui/screens/*.js` the browser actually runs.
- No code renders the JSON screens; they drift from the real UI with every change.
- The hand-coded screens are large: `src/ui/screens/combat.js` is 4,654 lines, `settings.js` 3,291.
- Layout numbers already have one JSON authority, `content/config/ui`, which the game reads today.
- The owner's goal is that Score Studio edits the whole game, menus and screens included.

## Options

1. **JSON screens are the authority**, drawn by a DOM renderer. Hand-coded screens retire one by
   one, each behind a visual parity check.
2. **Code is the authority**; delete the JSON screens and components.
3. **Keep both.** Rejected: two UI authorities means drift.

## Decision

Option 1. The JSON screens become the UI authority, rendered by a DOM renderer from the scene
state (render adapter contract, MG-F6). This is the only option that lets Studio edit screens and
lets another host (canvas, native) draw the same UI.

## Consequences

- Until a screen's port lands, its hand-coded file stays the authority for that screen; its JSON
  file is the target, not live.
- A screen switches authority only with its visual parity check green (existing shot tools).
- Port order (MG-F14.1): title, gameOver, rest, shop, reward, map, combat.
- Each ported screen deletes its hand-coded file in a later PR, after its switch holds one release.
- `src/framework/presentation` folds into this renderer, not into a third UI layer (ADR-001).
- If the owner picks option 2 instead, the 14 screens and 31 components are deleted in one PR.

## Deadline

- Renderer exists: MG-M2 (MG-F6 scene graph and host boot).
- Every screen ported or deleted: MG-M5 exit gate (MG-F14.1).
