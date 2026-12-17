# Score Studio implementation reference

The [editor specification](../EDITOR-SPEC.md) controls requirements, priorities
and persistent-workbench behavior. This directory provides supporting research,
implementation detail and bounded stories within that contract.

Use this directory as the shared reference for the approved planning sequence and the next bounded story. Requested capabilities and proposed budgets are not claims of implementation. Current user instructions determine the task being delivered; this reference does not itself authorize a release or unrelated work.

## Start here

- [Game Workshop](GAME-WORKSHOP.md) covers modular projects, playable templates, the standalone player and adding a package.

- [Workbench guide](WORKBENCH-GUIDE.md) covers card tuning, Rule Lab, world styles and project settings.

- [Coverage map](COVERAGE.md) and [plan to 100%](COVERAGE-PLAN.md): which config sources Studio can edit today, by area, and the phased tasks to reach every setting. Regenerate with `node tools/studio-coverage.mjs`.
- [First story SS-001: persistent library preview and inspector](stories/SS-001-persistent-workspace.md) — user story, acceptance criteria and implementation tasks written before code changes.
- [Claude execution prompt for SS-001](stories/SS-001-claude-execution-prompt.md) — copyable implementation handoff using the story's scope and acceptance reference.
- [SS-002: one active entity and shared working context](stories/SS-002-shared-working-context.md) and its [Claude prompt](stories/SS-002-claude-execution-prompt.md). The selected card or item stays the same across views, filters, Undo and reload.
- [SS-003: Save tier, save the Studio's own config file](stories/SS-003-studio-save.md) and its [Claude prompt](stories/SS-003-claude-execution-prompt.md). File > Save and Ctrl+S write the Studio config; Auto-save and Export are separate tiers.
- [SS-004: card templates](stories/SS-004-card-templates.md) and its [Claude prompt](stories/SS-004-claude-execution-prompt.md). Save a card's mechanics as a template and start new cards from it. Depends on SS-003.
- [Feature checklist](FEATURE-CHECKLIST.md) — tool features first, followed by the complete requested scope.
- [Prioritized implementation plan](IMPLEMENTATION-PLAN.md) — milestones, work packages, reuse boundaries and future local-game acceptance tests.
- [Use cases and proposed UI paths](USE-CASES.md) — the researched cases, interaction targets and package mapping.
- [Structured plan](implementation-plan.json) — the same packages, dependencies, tests and requested-scope coverage for tooling.

## First delivery

Complete a supported card edit, actual starter assignment, candidate-revision load, normal local-game play and reversible project handoff. Reuse the current native editor and approved art. A separate combat simulator, a mock preview or a source-only test does not prove this loop works.

SS-001 is the first selected UI task, not the entire first-delivery milestone. Implement only its bounded workspace connection after identifying the actual served source. New presets, drag/drop, mechanic registries and the game bridge retain their own packages and acceptance.

## Status and evidence

This directory records planning as of 26 November 2026. No implementation or future acceptance is marked passed by adding these documents. Earlier local UI checks found working generation, custom decks and bulk removal, but missing sort/tradition controls, inconsistent operation memory and a blocked actual-game starter handoff. Those observations must be rechecked against the current served revision.

The current canonical Starseer starter is installed in source; resolve its stable IDs from the Core starter declaration and card definitions. Verify ten authored cards (Arcane Strike x4, Mana Rite x1, Ward x4 and Arcane Bolt x1) plus equipment grants in a fresh actual run. The historical user-supplied 20261125 export was missing during planning; recover its original bytes only for a test explicitly checking that historical import. Its absence does not block current starter or unrelated tests. Temporary Starseer test availability and the explicitly permitted Reaver QA fallback must not alter ordinary progression or silently reclassify original cards.

Keep raw screenshots, browser dumps and run evidence outside this reference directory or in CI artifacts. Update story status only with actual evidence, and leave unrelated drafts, edits, worktrees and archives intact.
