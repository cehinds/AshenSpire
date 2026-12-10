# Conditional reaction coverage and Core 2 Guard-break limitation

This is a read-only engine finding. No combat mechanics were changed for the player-placement task.

## Real Guard-break receipt is unreachable in configured Core 2

The actual engine probe played Reaver `core.defend`, then resolved canonical Husk Brute `club`.
The player held 8 Block; the connected attack reported damage 10, blocked 8, final Block 0, and
the player remained alive. The engine emitted `blockBroken`, but no `combatGuardBroken`.
Living Armor `slam` exhausted Block with the same missing reaction receipt. These moves resolve
to the canonical Smash maneuver; choosing another Smash does not repair this route.

Owning source proof:

- `src/engine/combatMatchups.js:754`: `configuredCombat(ctx)` returns the tactical receipt early.
  It records `blockBefore`, but supplies neither `smash` nor `guardBefore`.
- `src/engine/combatMatchups.js:789` and `:801`: the later, nonconfigured version-2 path supplies
  `guardBefore` and `smash`. The configured early return bypasses these assignments.
- `src/engine/combatMatchups.js:937`: `isSmashGuardBreak` requires `receipt.smash === true`,
  a connected hit, positive `receipt.guardBefore`, and final Block at or below zero.
- `src/engine/combatMatchups.js:942` and `:984`: finalization calls `completeGuardBreak`, which
  returns without emitting because the configured receipt is missing the required fields.
- `src/model/selectedWeaponStances.js:43`: the finite player Guard-break animation requires an
  actual `combatGuardBroken` event targeting the player and the selected greatsword profile.

The predicate therefore cannot pass on this configured receipt. This is a pre-existing engine
contract limitation, separate from sprite placement and source-art acceptance. A direct pose
call, injected event, or switch to a different mechanics profile would not demonstrate the
required real Core 2 outcome. Guard-break gameplay coverage remains explicitly blocked; the
finite stage reaction is covered by focused renderer tests only.

The actual model snapshots and negative event receipt are preserved in
`player-scale/configured-core2-guardbreak-negative-probe.json` under the evidence root.
The connected canonical Husk Brute attack leaves player HP998 and Block0, with `blockBroken`
but no `combatGuardBroken`; this is observed engine behavior, not an inferred missing pose.

## Other real conditional outcomes

The engine's real Evade route can emit `attackMissed` with `missReason: 'evaded'` and active
Evade. A range-only miss does not qualify. Full defense can emit `damageDealt` with positive
incoming damage entirely blocked, selecting the finite defense/impact sequence. Counter root
receipts may suppress the standalone reaction because their feedback is already integrated
into the Counter sequence. Their actual playback evidence is recorded separately by the QA
worker; this source diagnosis does not claim those gameplay captures passed.

## Custom preparation priority

The selected pilot's stock Evade preparation previously replaced a Studio `counterPrepare`
sequence's pose list even when that sequence owned custom files and multiple durations. The
stock substitution now requires no `overrideGroup`. The existing stage regression uses three
custom files with 90/180/90 ms durations and contact at the second frame. Before the fix it
remained on the first file at the second sample; after the fix all files and durations survive
while Evade is held. Evidence: `counter-prepare-regression-before.log` and
`counter-prepare-composition-after.log` in the player-scale evidence directory.

## Same-file frame geometry is part of the paint identity

A custom sequence can deliberately repeat one file with different frame scale or offsets.
The former paint signature included the file/pose but omitted those frame transforms. The
next frame therefore retained the previous pixels and draw receipt. The active custom
sequence's normalized scale/offset tuple is now included before the paint gate. A stock body
reaction does not read an underlying action's custom tuple; only the visible sequence owns it.

The actual-stage regression uses one file three times. Its first draw is
`[left:128, top:16, width:512, height:512]`; the second independently expects
`[left:273, top:237, width:256, height:256]` after scale0.5 and offset17/-11. Before the fix the
second frame retained the first rectangle. Afterward it paints the second rectangle, while
the identical third transform does not clear the canvas again. This preserves paint-cache
deduplication without using frame index as an unconditional repaint trigger. Evidence:
`same-file-transform-before.log` and `same-file-transform-after.log`.

The existing structural paint test now checks that `paint()` itself never resizes the canvas.
Its former whole-file count also matched the intentional geometry-refresh size assignments;
those assignments reserve newly loaded calibrated reach and are covered by geometry tests.
