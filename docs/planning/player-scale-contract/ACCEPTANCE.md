# Player scale acceptance — 9 December 2026

Request: fix inconsistent player scale across all four classes, with real Reaver Sweep and Strike playback as the first acceptance cases. Full request is retained at `C:/Users/const/.codex/attachments/28cd2f42-450e-4990-a84d-c30ec5210b22/Pasted text.txt`.

## Baseline and boundaries

- Isolated game worktree: `C:/Users/const/.codex/worktrees/player-scale-contract/AshenSpire`, branch `codex/player-scale-contract`, base `7f7b0f3155c85d5534b567a51fb4f466357f3319` (live dev and fetched origin/dev verified at start).
- Art pin: `cehinds/AI-Art`, `ashenspire-hd-assets-v31`. Runtime cache is immutable; an untracked junction reads the existing cache. No user saves or Studio session may be changed. All browser contexts and fixture state must be isolated.
- No push, merge, release, publication, deletion of pre-existing work, or invented release pin. Any necessary source-art correction remains in a separate art worktree and explicit authoring preview until publication is authorized.

## Required gates, written before implementation

1. Enumerate all selectable default/profile/override frames, families, returns and reactions for Reaver, Rogue, Starseer and Herald. Record paths, hashes, native and logical dimensions. Legacy-only paths are labelled separately. Inspection coverage must be explicit.
2. Use one player placement contract. Native resolution conversion must not change physical scale. Calibration uses matched head, torso/shoulder and limb features with confidence and exclusions, never weapon bounds or posed height alone. No nonuniform stretching. A crouch remains a crouch.
3. For comparable medium/high-confidence feature lengths, flag adjacent projected changes above 10% for visual review; use a 2-source-pixel endpoint uncertainty propagated through each draw multiplier. A tolerance is not permission for a visible pop: uncertain, occluded and perspective-ambiguous cases require explicit review and cannot silently pass.
4. Grounded supporting-root error should be at most 2 stage units after calibration (or the propagated endpoint uncertainty when larger). Intentional lift/travel is recorded separately and preserved. Identical image/bookend placements must agree to 1e-6 stage units when movement and overrides agree.
5. Class/actor/group/frame settings apply consistently, including files, timing, scale, offsets and pixel locks. Verify committed defaults, live overlay, refresh, reset and invalid/missing file fallback. Record effective values rather than infer them from the stock file.
6. Real cards must resolve through normal game input/interpreter. Capture ready, held, windup, contact, recovery, held and final neutral, including repeated actions and different starting stances. A programmatic seek is supplementary evidence only. Observe short phases using rAF/event receipts and temporal captures at normal and slow playback.
7. Run at actual 1280×800 and 390×844 viewports. Record DPR, build/base revision plus dirty source hash, art pin/image hashes, settings, effective image-to-stage and stage-to-screen transforms. Include representative real actions for every class and every corrected family, interruptions/reactions, reduced motion and a known Studio overlay.
8. No essential body clipping at viewport edges. Targeting remains usable; outlines and stable overhead HUD stay attached to the body reference without overlap caused by scale errors. Do not fit a wide weapon by unpredictably shrinking ready anatomy.
9. Focused regressions cover independent known placements, native-resolution equivalence, roots/movement, identical bookends and override inheritance/reset. Run relevant existing tests, core, build, plantsites and sandbox visual QA. Report every failure and its ownership.
10. Delivery includes per-class/action inspected/corrected/verified/open matrix, annotated before/after source and actual-game comparisons, desktop/phone playback including return, measured draw-scale versus anatomy, test output and exact reproduction commands. Incomplete class coverage or unexecuted gameplay gates means incomplete task.

## Evidence location

Raw recordings, image comparisons and large measurement JSON: `C:/Users/const/.codex/visualizations/2026/12/10/01a25dbd-f0dc-7380-8fca-09bec0058e77/player-scale/`.

Inventory, contract decisions and final report belong beside this file. Raw evidence is not committed.
