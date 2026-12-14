# CI/CD improvement backlog

This is an executable backlog for future AI sessions improving AshenSpire's PR → Dev → Review → Test pipeline. It records planned work, not completed implementation or permission to change GitHub. Created 2026-11-26.

Source: [CI/CD audit and evidence](docs/reviews/CI-CD-AUDIT-2026-11-26.md). Read [CLAUDE.md](CLAUDE.md), [CONTRIBUTING.md](CONTRIBUTING.md), [DEVELOPER.md](DEVELOPER.md), [SPEC.md](SPEC.md), and applicable referenced governance before starting. Current user instructions take precedence over historical standing permissions.

## Scope and existing work

The local audit repairs are already implemented in `f24300b4d2d` and `440494eed5f`: fail-closed stage verdicts, independent boundary completeness, real card-text coverage, configurable balance fixtures, invariant shard coverage, and removal of a dormant test's dedicated Windows allocation. Do not reopen these repairs as new TODOs. Verify their adoption on actual deployed refs separately under CICD-1.2.

The audit's `95f2c1a3d44` Dev snapshot, observed channel SHAs, run results and browser-script count are historical evidence. They are not current remote state. The six epics below organize all six remaining audit recommendations, including the balance-testing and safe-retirement follow-up.

This documentation request authorizes no implementation, push, merge, promotion, publication, settings change or external ticket/message. Future sessions must establish authority for the action they intend to take; local validation does not authorize rollout.

## AI operating instructions

- Claim one story by adding owner/session, start date, baseline SHA and status before changing its implementation. Status values: Not started, In progress, Blocked, Ready for review, Locally verified, Deployed and verified.
- First compare local HEAD and working-tree edits, freshly fetched remote-tracking refs, and live GitHub branches/checks/rules. Label each source and timestamp. Refresh the relevant live state before a consequential decision.
- Preserve existing commits, uncommitted work, untracked files, archives and worktrees. Do not reset, clean, discard or overwrite them. Resolve the exact repository before Git operations.
- Follow repository branching and worker instructions where compatible with current authority. Assign one file owner per implementation wave. Keep shared generated files with a named owner.
- Write a narrow plan and baseline comparison. Reproduce a failure before changing it. A new guard needs a planted failing case plus a repaired passing case.
- Keep explicit SPEC defaults distinct from configurable behavior. No target win rate is authorized. Do not skip, quarantine or weaken tests to obtain green.
- Update story status, acceptance results, blocker, evidence locations, next step and handoff after each meaningful step. Store bulk logs/screenshots in artifacts or an appropriate ignored output directory.
- Review remains a code-read-only stage with no CI by current policy. Fix findings through Dev. Test's heavy functional checks run after promotion; do not require those same push-only runs before the Review → Test PR can merge.
- Distinguish PR head SHA, GitHub synthetic merge SHA, merged Dev SHA, stamped bot SHA and deployed artifact source. Ref movement invalidates a decision unless explicitly revalidated.
- External rollout requires separately established explicit authorization and a concrete reviewed plan. Do not create tickets or post reviews/comments merely because a story describes them.

## Suggested sequence and dependencies

1. Start CICD-1.1, CICD-2.1, CICD-3.1, CICD-4.1, CICD-5.1 and CICD-6.1 as bounded read-only investigations. Parallel work must own disjoint files.
2. Complete local Dev blocker fixes in Epic 2 before demanding their checks for rollout. Design stable checks in Epic 1 with the exact-SHA contract in Epic 3.
3. Implement and independently verify Epic 3's preflight, Epic 4's targeted tests, Epic 5's selected browser gates and Epic 6's isolated assembly/provenance locally.
4. CICD-1.3 is a separately authorized GitHub rules rollout, after its named required checks actually exist on the correct events. Epic 5 and Epic 6 workflow/publication rollout also need their own action authority.
5. Verify adoption and published outcomes on exact refs/artifacts after authorized integration; update this file from evidence, not from intent.

Priorities: P1 = correctness, promotion integrity or a known blocker; P2 = coverage, maintainability or delivery reliability. All stories below are Not started. Dependencies are story IDs, not permission to act.

## Epic 1 — Stable required gates and authorized GitHub rules

Outcome: every permitted transition has an enforceable, stable CI contract that matches its real event timing.

### CICD-1.1 — Define checks for each transition

**Priority:** P1 · **Status:** Not started · **Dependencies:** none; coordinate CICD-3.1.
**Likely sources:** `.github/workflows/tests.yml`, `ci.yml`, `receipts.yml`, `dev-preview.yml`; repository branch rules and live GitHub check/rules metadata.
**Story:** As a maintainer, I want a transition-to-check matrix so that a protected branch cannot accept work on the strength of an unrelated green check.

**Acceptance criteria**
- [ ] Matrix identifies PR → Dev, settled Dev → Review, Review → Test transition approval, and post-push Test validation separately.
- [ ] Each row names event, workflow/job/check identity, evaluated SHA kind, trust origin and missing/pending/cancelled/skipped behavior.
- [ ] Review gains no CI or code-edit path; post-push Test checks are not impossible pre-merge requirements.

**Tasks**
1. [ ] **CICD-1.1-T01** Refresh local/fetched/live state and inventory emitted checks, required rules and branch-specific exceptions.
2. [ ] **CICD-1.1-T02** Trace head, synthetic merge and stamped-tip coverage; explain whether each repeated Preview check covers an otherwise unchecked bot SHA.
3. [ ] **CICD-1.1-T03** Specify stable aggregate check names and policies for documentation-only changes, forks and intentionally inactive stages.
4. [ ] **CICD-1.1-T04** Record approval points and a proposed rules diff for review without applying it.

**Verification:** Read-only GitHub inspection plus `node tools/workflow-lint.mjs` and `node --test tests/ci-stage-placement.test.mjs` for local contract consistency.
**Deliverables/evidence:** Dated transition matrix, actual check-name samples and proposed rules diff; no live change claimed.

### CICD-1.2 — Implement stable gates and verify audit adoption

**Priority:** P1 · **Status:** Not started · **Dependencies:** CICD-1.1; CICD-2.1–2.3 before a clean rollout claim.
**Likely sources:** `.github/workflows/tests.yml`, `ci.yml`, `dev-preview.yml`, `build-stamp.yml`; `tests/ci-stage-placement.test.mjs`, `tests/run-node-lanes.test.mjs`.
**Story:** As a contributor, I want stable final checks for the work a stage actually requires so that matrix changes cannot silently weaken branch protection.

**Acceptance criteria**
- [ ] Aggregates fail closed on required work that is missing, failed, cancelled or unexpectedly skipped; allowed inactive work is explicit.
- [ ] Expected jobs are derived independently from the verdict's own list, with exact-once shard and timing-batch coverage preserved.
- [ ] Existing audit repairs are checked for presence/behavior on the relevant refs; only missing adoption or new gaps create implementation work.
- [ ] Stable gates never execute untrusted PR checkout code with privileged credentials or expose secrets to PR-defined code.

**Tasks**
1. [ ] **CICD-1.2-T01** Refresh target refs and compare the two completed audit commits with the current implementation.
2. [ ] **CICD-1.2-T02** Implement only the matrix's missing stable gate contracts, including stamped bot commits where applicable.
3. [ ] **CICD-1.2-T03** Plant missing-job, skipped-job, empty-output and omitted-dependency failures; keep valid stage selections green.
4. [ ] **CICD-1.2-T04** Independently review workflow permissions, dependencies and event-to-SHA mapping before proposing rollout.

**Verification:** `node --test tests/ci-stage-placement.test.mjs tests/run-node-lanes.test.mjs`; `node tools/workflow-lint.mjs`; `node tools/workflow-lint.mjs --selftest`; core lane appropriate to the final diff.
**Deliverables/evidence:** Local patch, mutation results, reviewer disposition and an adoption table distinguishing local code from hosted checks.

### CICD-1.3 — Roll out required-check rules with explicit authority

**Priority:** P1 · **Status:** Not started · **Dependencies:** CICD-1.1, CICD-1.2; required checks demonstrably emitted; explicit settings-change authority.
**Likely sources:** Live GitHub rulesets/branch rules, approved transition matrix; governance documentation if the agreed policy changes.
**Story:** As the repository owner, I want reviewed required-check rules applied to the intended branches so that CI success is enforced before authorized transitions.

**Acceptance criteria**
- [ ] A reviewable before/after rules plan states branch targets, exact check identities, app identities where supported, bypasses and rollback.
- [ ] Deletion protection and Copilot review are not mistaken for required-status-check rules.
- [ ] Authorized rollout is read back and verified against representative eligible PRs without performing an unauthorized merge or promotion.

**Tasks**
1. [ ] **CICD-1.3-T01** Refresh live rules and available check identities immediately before requesting the specific settings action.
2. [ ] **CICD-1.3-T02** Record authority, approved diff and rollback snapshot; leave status Blocked if authorization is absent.
3. [ ] **CICD-1.3-T03** Apply only the authorized rules and read them back to detect unsupported or broadened settings.
4. [ ] **CICD-1.3-T04** Demonstrate blocking for missing/failing checks and eligibility for green checks; record Review and post-Test distinctions.

**Verification:** Read-back comparison and authorized controlled PR/check evidence; no automatic settings mutation or merge command is supplied here.
**Deliverables/evidence:** Before/after settings, authority reference, check enforcement evidence and rollback instructions.

## Epic 2 — Existing Dev blockers, generation and save compatibility

Outcome: current Dev becomes verifiably healthy without masking compatibility failures or changing historical saves to match new code.

### CICD-2.1 — Repair current public-export naming failures

**Priority:** P1 · **Status:** Not started · **Dependencies:** none.
**Likely sources:** `tools/code-quality/`, runtime definitions and callers of `meleeCounterCovers`, `breakStanceOnHit`, `reactionDealsDamage`; relevant existing tests.
**Story:** As an engine contributor, I want public exports to satisfy the established API rules so that Dev checks expose contract defects without blocking unrelated work indefinitely.

**Acceptance criteria**
- [ ] The named audit failures are reproduced or documented as already resolved on the refreshed base; new current failures are distinguished.
- [ ] Any renaming or annotation follows the existing rule's intent and updates all affected consumers without broad suppression.
- [ ] Behavior and public API contracts remain covered; no generated/runtime compatibility change is waved through as a cosmetic rename.

**Tasks**
1. [ ] **CICD-2.1-T01** Run the quality baseline and trace each reported export through imports, tests, serialization and runtime hashing.
2. [ ] **CICD-2.1-T02** Choose the narrow rule-compliant correction; document why an exception is justified if the existing policy supports one.
3. [ ] **CICD-2.1-T03** Update affected definitions and consumers; add a focused regression only where the change affects behavior or rule enforcement.
4. [ ] **CICD-2.1-T04** Compare against the base and independently review affected API and compatibility surfaces.

**Verification:** `npm run code:check`; existing code-quality self-tests via `npm --prefix tools/code-quality run selftest`; affected engine tests and compatibility tests when runtime artifacts change.
**Deliverables/evidence:** Baseline diagnostics, scoped API diff, command results and review disposition.

### CICD-2.2 — Repair receipt ordering and isolate receipt fixtures

**Priority:** P1 · **Status:** Not started · **Dependencies:** none; coordinate CICD-2.1 only for shared delivery files.
**Likely sources:** `CHANGELOG.md`, `tools/build-stamp.mjs`, `tools/about-changelog.mjs`, `tests/build-stamp.test.mjs`, `tests/receipts-*.test.mjs`, `.github/workflows/receipts.yml`.
**Story:** As a contributor, I want valid receipt ordering and self-contained receipt tests so that a daily changelog edit cannot hide the regression a fixture intends to exercise.

**Acceptance criteria**
- [ ] Current receipt errors are reproduced against their actual range and repaired through the governed receipt/build tooling.
- [ ] The same-date fixture reaches its intended diagnostic independently of today's repository changelog dates or ordinals.
- [ ] Duplicate, missing, malformed and out-of-order receipts still fail; pending Dev receipts retain their documented treatment.

**Tasks**
1. [ ] **CICD-2.2-T01** Refresh Dev/Test refs and capture strict versus pending receipt behavior before editing.
2. [ ] **CICD-2.2-T02** Trace the audit's November 26 `.116` versus November 25 `.118` observation against current data; do not assume it remains present.
3. [ ] **CICD-2.2-T03** Replace accidental live-changelog dependencies with controlled temporary receipt data and repair real ordering separately.
4. [ ] **CICD-2.2-T04** Regenerate only governed derived receipt output, preserve unrelated entries and review the resulting history references.

**Verification:** `node --test tests/build-stamp.test.mjs tests/receipts-pr.test.mjs tests/receipts-root.test.mjs tests/receipts-window.test.mjs`; `node tools/receipts.mjs --selftest`; `node tools/about-changelog.mjs --check-order --pending auto` in the appropriate Dev context.
**Deliverables/evidence:** Controlled fixture, planted diagnostic failures, actual range used and receipt-order results.

### CICD-2.3 — Repair generation drift with proven save compatibility

**Priority:** P1 · **Status:** Not started · **Dependencies:** none; required before Epic 1's clean Dev rollout claim.
**Likely sources:** `tools/game-config.mjs`, `games/ashenspire/game.lock.json`, `src/content/generated/gameProfiles.js`, `src/model/coreEvasionCompatibility.js`; archived-profile fixtures and tests.
**Story:** As a player, I want generated catalog corrections to preserve supported saved profiles so that a hash-only refresh cannot make my existing run unloadable.

**Acceptance criteria**
- [ ] Source, generated catalog and runtime compatibility relationships are explained and `game-config check` passes on the candidate.
- [ ] Archived save behavior is compared before and after through real import/load paths; live versus pinned configuration semantics remain intact.
- [ ] Historical fixtures stay unchanged unless a separately justified fixture defect is proven; whitelists are not widened solely to obtain green.
- [ ] Unknown runtimes remain rejected and failed compatibility/import checks leave the original saved bytes unchanged.

**Tasks**
1. [ ] **CICD-2.3-T01** Refresh state and reproduce drift in an isolated fixture/checkout while preserving the original catalog and saves.
2. [ ] **CICD-2.3-T02** Repeat the audit's A/B comparison: its baseline passed 33 archived-profile tests, while hash-only regeneration caused four failures; these counts are historical, not new results.
3. [ ] **CICD-2.3-T03** Identify the source cause and a behaviorally justified migration/compatibility repair, including unsupported runtime rejection.
4. [ ] **CICD-2.3-T04** Regenerate canonical outputs only after the design is verified; review the source-to-hash chain and save evidence independently.

**Verification:** `node tools/game-config.mjs check`; `node --test tests/core-new-mana-mixed.test.mjs tests/dexterity-status-block.test.mjs tests/element-necrotic.test.mjs tests/gear-pass-reach-decay.test.mjs tests/mechanics-runtime-compatibility.test.mjs tests/config-lifetimes.test.mjs`; `game-config build` only in the controlled candidate after baseline capture.
**Deliverables/evidence:** Before/after hashes, unchanged archive fixture identities, real-load comparison and narrowly justified compatibility decision.

## Epic 3 — Read-only exact-SHA promotion preflight

Outcome: an operator can assess promotion readiness from fresh evidence without a tool mutating branches or replacing review judgment.

### CICD-3.1 — Specify promotion evidence and identity

**Priority:** P1 · **Status:** Not started · **Dependencies:** CICD-1.1 draft; may proceed together.
**Likely sources:** `.github/workflows/build-stamp.yml`, `architecture-sync.yml`, `pr-restamp.yml`, `dev-preview.yml`, `version-advance.yml`; promotion governance.
**Story:** As a promotion operator, I want an exact evidence contract so that green checks for an earlier or different commit cannot authorize the current transition.

**Acceptance criteria**
- [ ] Contract distinguishes source/destination refs, resolved SHAs, PR head/synthetic merge, stamped tip and preview artifact identity.
- [ ] Settled automation, review disposition and missing/stale evidence have explicit outcomes; head movement requires a fresh decision.
- [ ] Review evidence names the source it actually reviewed; source changes invalidate that disposition until the new delta is reviewed.
- [ ] Review → Test readiness does not require future Test push-only checks; subsequent Test validation is separately required before onward promotion.

**Tasks**
1. [ ] **CICD-3.1-T01** Refresh live transition behavior and map branch-writing automation, bot-trigger suppression and asynchronous completion.
2. [ ] **CICD-3.1-T02** Define timestamped evidence fields, acceptable event origins and check/artifact associations for each transition.
3. [ ] **CICD-3.1-T03** Specify review disposition provenance and what needs human judgment rather than a machine-inferred approval.
4. [ ] **CICD-3.1-T04** Design fail-closed cases for ref movement, stale previews, pending stamps and absent metadata.

**Verification:** Walk one historical successful and one failed/stale promotion against the proposed contract; label examples as historical.
**Deliverables/evidence:** Schema/decision table and sample read-only reports; no branch mutation or rollout.

### CICD-3.2 — Implement the read-only preflight

**Priority:** P1 · **Status:** Not started · **Dependencies:** CICD-3.1; coordinate stable check identities with CICD-1.2.
**Likely sources:** Proposed new promotion-preflight tool/tests, with paths chosen after surveying existing GitHub readers; current workflow metadata.
**Story:** As a maintainer, I want a bounded read-only readiness report so that I can review the precise blockers and evidence before a separately authorized promotion.

**Acceptance criteria**
- [ ] Tool reads only and emits explicit ready/blocked/unknown outcomes with source/destination SHAs and evidence links.
- [ ] Missing permissions, API failures, pagination gaps or expired artifacts cannot become empty-success results.
- [ ] Tool rechecks tip identity before completing and emits no automatic push, merge, settings change, workflow dispatch or external comment.

**Tasks**
1. [ ] **CICD-3.2-T01** Reuse existing repository readers where suitable and design an injectable transport for deterministic test fixtures.
2. [ ] **CICD-3.2-T02** Implement bounded evidence collection, exact-SHA association and ref-movement detection.
3. [ ] **CICD-3.2-T03** Add fixtures for success, missing/pending/failing checks, stale artifacts, moving refs and network/auth failures.
4. [ ] **CICD-3.2-T04** Review permissions and output redaction; document proposed promotion commands as nonexecuted operator guidance only.

**Verification:** Planned commands, not existing tools: run the selected preflight test file with `node --test <new-test-path>` and the chosen CLI's read-only/dry-run mode after its interface is implemented.
**Deliverables/evidence:** Tool, documented interface, planted-failure results and a sample report from authorized read-only inspection.

### CICD-3.3 — Validate and document the operator handoff

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-3.2; CICD-1.3 only when claiming enforced live rules.
**Likely sources:** Promotion guidance in `CONTRIBUTING.md`, `DEVELOPER.md`, proposed preflight documentation and evidence schema.
**Story:** As the next review session, I want a resumable promotion packet so that readiness, authorization and post-push validation are unambiguous across machines and agents.

**Acceptance criteria**
- [ ] Packet records transition, exact refs/SHAs, settled automation, review disposition, known limits and expiration/ref-change conditions.
- [ ] Dry-run readiness and actual promotion are separate states; successful Test checks are collected after an authorized Test promotion.
- [ ] A failed post-push Test run routes a fix through Dev rather than editing Review or declaring the channel complete.

**Tasks**
1. [ ] **CICD-3.3-T01** Run a tabletop exercise covering normal promotion, new Dev stamp during review and failed Test validation.
2. [ ] **CICD-3.3-T02** Write the operator steps and evidence/handoff template using the implemented interface.
3. [ ] **CICD-3.3-T03** Independently review the packet for stale-SHA and circular prerequisite errors.
4. [ ] **CICD-3.3-T04** After separately authorized rollout, record actual transition and post-push validation evidence without conflating either with public availability.

**Verification:** Preflight fixture suite plus documented read-only rehearsal; hosted transition checks only when that action is explicitly authorized.
**Deliverables/evidence:** Operator runbook, rehearsal outcomes and optional separately authorized rollout record.

## Epic 4 — Balance policy, configurable mechanics and safe test retirement

Outcome: ordinary JSON tuning passes while mechanics regressions, broken configuration doors and intentional default-policy violations remain detectable.

### CICD-4.1 — Classify numeric tests by contract

**Priority:** P2 · **Status:** Not started · **Dependencies:** none.
**Likely sources:** `SPEC.md`, `content/source/`, `content/framework/`, `engine/mechanics/`; balance, mechanics, progression and configuration test files.
**Story:** As a balance author, I want each numeric assertion tied to its purpose so that changing a tunable JSON value does not require weakening useful regression tests.

**Acceptance criteria**
- [ ] Inventory classifies intentional shipped-default policy, controlled-mechanic behavior, compatibility history and accidental golden expectations.
- [ ] Each proposed replacement identifies its configuration source, runtime consumer and independently calculated oracle.
- [ ] Existing mechanics-bindings, runtime-compatibility and config-lifetimes tests remain distinct unless actual duplicate coverage is proven.

**Tasks**
1. [ ] **CICD-4.1-T01** Refresh the active game profile and trace representative authored JSON through generation and runtime.
2. [ ] **CICD-4.1-T02** Record numeric-test candidates with SPEC citations or the absence of a contract; include fixtures versus production data.
3. [ ] **CICD-4.1-T03** Identify missing boundaries: malformed input, zero/negative limits where supported, overrides and saved configuration lifetimes.
4. [ ] **CICD-4.1-T04** Rank narrow changes by demonstrated brittleness or blind spot; do not impose a balance/win-rate target.

**Verification:** Read-only inventory and selected current tests; examples include `node --test tests/balance-intent.test.mjs tests/mechanics-bindings.test.mjs tests/config-lifetimes.test.mjs`.
**Deliverables/evidence:** Classified inventory with keep/replace/investigate decisions and explicit source-to-assertion traces.

### CICD-4.2 — Add controlled tuning and boundary tests

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-4.1; coordinate CICD-2.3 where generation/save behavior overlaps.
**Likely sources:** Selected mechanics/configuration tests and existing temporary-fixture helpers; authored JSON and generator validators for chosen systems.
**Story:** As an engine developer, I want behavior tested against controlled configurations so that valid retuning works and broken parameter binding still fails.

**Acceptance criteria**
- [ ] Chosen tests exercise at least baseline and retuned valid inputs through the intended public configuration/runtime door.
- [ ] Expected results are independently derived; tests do not call the implementation under test to manufacture their oracle.
- [ ] Invalid inputs fail atomically and relevant live/pinned/save behavior is preserved, with unchanged authored defaults checked only where contractual.

**Tasks**
1. [ ] **CICD-4.2-T01** Choose a bounded system from CICD-4.1 and capture its existing baseline failure/coverage gap.
2. [ ] **CICD-4.2-T02** Build small JSON-shaped fixtures or isolated generator inputs; preserve production data and archived saves.
3. [ ] **CICD-4.2-T03** Add relational/boundary assertions and plant a hardcoded-default or ignored-override regression to prove detection.
4. [ ] **CICD-4.2-T04** Replace only the accidental golden assertions now covered, then independently review formulas and configuration lifetime semantics.

**Verification:** Selected `node --test <existing-or-new-test-path>` commands documented per patch; `node tools/game-config.mjs check`, relevant build checks and archived-save tests if their artifacts change.
**Deliverables/evidence:** Controlled fixtures, independent expected calculations and before/mutant/after results.

### CICD-4.3 — Retire or consolidate tests with replacement evidence

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-4.1 and relevant CICD-4.2 replacement coverage; coordinate CICD-5.1 for browser overlap.
**Likely sources:** `tests/run-node-lanes.mjs`, `tests/run-node.mjs`, `tests/balance-doc.test.mjs`, affected workflow jobs and developer test documentation.
**Story:** As a CI maintainer, I want obsolete or duplicate work removed only with evidence so that faster checks do not silently reduce regression protection.

**Acceptance criteria**
- [ ] Every retirement has a current purpose assessment and explicit replacement/intentional-retirement rationale approved through review.
- [ ] Discovery exclusions, slow/timing lists and workflow matrices have no stale entries; remaining coverage stays exhaustive.
- [ ] No test is skipped/quarantined for green; the dormant balance-doc runner removal already completed by the audit is not redone.

**Tasks**
1. [ ] **CICD-4.3-T01** Refresh discovery and scheduled jobs; measure candidate duplication/cost rather than inferring it from filenames.
2. [ ] **CICD-4.3-T02** Prove replacement tests catch the candidate's important planted regressions, including stamped-SHA coverage before removing Preview repeats.
3. [ ] **CICD-4.3-T03** Remove/consolidate only reviewed candidates and update registries, reason records and docs together.
4. [ ] **CICD-4.3-T04** Run exact-once discovery checks and compare surviving assertions/stage coverage with the baseline.

**Verification:** `node --test tests/run-node-lanes.test.mjs tests/ci-stage-placement.test.mjs`; affected regression/self-test commands; core and touched discovery shard as appropriate.
**Deliverables/evidence:** Retirement ledger naming old purpose, replacement, mutation proof, measured cost and reviewer decision.

## Epic 5 — Browser ownership, reliable Test scheduling and maintenance

Outcome: high-value native browser behavior is continuously tested, with every remaining browser script assigned an explicit current role.

### CICD-5.1 — Inventory browser scripts and existing equivalents

**Priority:** P2 · **Status:** Not started · **Dependencies:** none; coordinate CICD-4.1.
**Likely sources:** `tests/*.browser.mjs`, scheduled `tools/` browser probes, `.github/workflows/ci.yml`, `quick-start.yml`, `dev-preview.yml` and browser QA docs.
**Story:** As a QA owner, I want a behavior-to-gate inventory so that manual scripts and scheduled probes do not give contradictory impressions of coverage.

**Acceptance criteria**
- [ ] Refreshed inventory records each script's behavior, profile/seed/art dependencies, supported entry point and current runnable status.
- [ ] Each item maps to a scheduled equivalent, a proposed missing gate, intentional manual work or a reviewed retirement candidate.
- [ ] Historical count of 51 scripts is remeasured; absence of a direct workflow filename is not presented as 51 proven coverage gaps.

**Tasks**
1. [ ] **CICD-5.1-T01** Enumerate scripts and trace indirect invocation/overlap through current tools and workflows.
2. [ ] **CICD-5.1-T02** Sample-run representative native interactions to identify stale seed-specific hands and obsolete UI assumptions.
3. [ ] **CICD-5.1-T03** Prioritize demonstrable gaps such as one-tap play, displayed configured costs or target interaction where no equivalent exists.
4. [ ] **CICD-5.1-T04** Record owner, execution tier, prerequisites and keep/update/retire recommendation for every item.

**Verification:** Read-only invocation census plus explicitly recorded local browser runs with actual available Playwright/Chromium prerequisites; no blanket claim that unrun scripts pass.
**Deliverables/evidence:** Inventory and prioritized scheduling shortlist with behavior-level overlap evidence.

### CICD-5.2 — Schedule selected reliable browser regressions at Test

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-5.1; CICD-1.1 and CICD-1.2 stage contract.
**Likely sources:** Selected existing browser scripts, shared fixtures and `.github/workflows/ci.yml`; browser preparation/artifact steps.
**Story:** As a player, I want important native interactions validated on the promoted Test build so that source-level or synthetic DOM checks cannot miss broken real controls.

**Acceptance criteria**
- [ ] Selected scripts reliably exercise current behavior with trusted interaction where native input matters; fixture shortcuts are clearly labeled.
- [ ] Tests run at the Test functional stage, not Review, with bounded waits, deterministic setup and actionable failure artifacts.
- [ ] Missing browser/art prerequisites, script crashes or zero executed cases fail explicitly; new jobs participate in the final stage verdict.

**Tasks**
1. [ ] **CICD-5.2-T01** Repair stale assumptions in the shortlist using controlled setup that still exercises each intended interaction path.
2. [ ] **CICD-5.2-T02** Measure clean local repetitions and planted failure detection before workflow scheduling; explain chosen time budgets.
3. [ ] **CICD-5.2-T03** Add selected functional jobs with required setup, exact build/source identity and failure captures.
4. [ ] **CICD-5.2-T04** Independently review native input fidelity, security, stage membership and reproducibility before authorized workflow rollout.

**Verification:** Existing candidates, after prerequisite validation: `node tests/combat-one-tap-play.browser.mjs`, `node tests/evade-defend-discount-live.browser.mjs`, `npm run test:fixcore:ui`; run only selected maintained candidates. Also run workflow lint and stage-placement tests.
**Deliverables/evidence:** Measured pass/mutant runs, screenshots/logs for failures, chosen scheduling diff and exact source/build metadata.

### CICD-5.3 — Maintain browser coverage ownership and drift detection

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-5.1, CICD-5.2.
**Likely sources:** Browser coverage inventory, proposed inventory validator/tests, existing QA guidance and test discovery contracts.
**Story:** As a future contributor, I want new or stale browser scripts surfaced automatically so that useful regression work cannot become silently manual again.

**Acceptance criteria**
- [ ] New/deleted scripts and stale scheduled-equivalent references require an explicit inventory decision.
- [ ] The guard checks ownership/registration, not unreliable pixel goldens or an exact historical file count.
- [ ] Manual and retired entries retain reasons; flaky failures are diagnosed and repaired rather than quarantined.

**Tasks**
1. [ ] **CICD-5.3-T01** Choose the smallest maintainable inventory format and owner/update protocol from actual scheduling needs.
2. [ ] **CICD-5.3-T02** Add a bounded census check with added/missing/stale-reference mutation fixtures.
3. [ ] **CICD-5.3-T03** Document troubleshooting, artifact locations and review expectations for changed browser behavior.
4. [ ] **CICD-5.3-T04** Verify inventory and scheduled gates together after separately authorized adoption; record remaining manual limits.

**Verification:** Planned validator/test commands must be named when implemented; validate new/missing/stale inventory fixtures plus the selected browser suite and existing discovery guards.
**Deliverables/evidence:** Maintained inventory, census guard, mutation proof and a concise maintenance runbook.

## Epic 6 — Channel publication isolation, provenance and recovery

Outcome: a validated Test artifact can be published without rebuilding an unrelated broken channel, while preserving trust boundaries and previously good deliveries.

### CICD-6.1 — Design isolated channel assembly

**Priority:** P1 · **Status:** Not started · **Dependencies:** none; align identity with CICD-3.1.
**Likely sources:** `.github/workflows/pages-builds.yml`, `tools/pages-site.mjs`, `tools/pages-store.mjs`, build collection helpers and Pages tests.
**Story:** As a Test player, I want my channel's delivery independent of unrelated channel rebuild failures so that successful functional validation can produce an available build.

**Acceptance criteria**
- [ ] Current assembly dependencies and the historical Main-blocks-Test failure are reproduced or identified as already repaired.
- [ ] Design preserves previous validated channels while changing only the selected authorized channel and shared assets required by it.
- [ ] Concurrent channel updates have an atomic assembly/publication contract that prevents one writer from discarding another channel's newer validated state.
- [ ] Frozen alternatives remain preserved; assembly design does not grant publication authority or silently promote other branches.

**Tasks**
1. [ ] **CICD-6.1-T01** Refresh live workflow/source state and capture current channel inputs, artifact availability and publication triggers.
2. [ ] **CICD-6.1-T02** Reproduce an unrelated-channel failure in temporary assembly fixtures and trace its coupling to Test.
3. [ ] **CICD-6.1-T03** Compare preserving validated artifacts with splitting channel assembly; select a design with explicit shared-store consistency rules.
4. [ ] **CICD-6.1-T04** Specify missing/expired/corrupt artifact behavior and review artifact retention/size implications before implementation.

**Verification:** Existing `node --test tests/pages-site-branches.test.mjs tests/pages-site-changes.test.mjs tests/pages-artifact-size.test.mjs`; proposed unrelated-channel failure fixture, clearly identified when added.
**Deliverables/evidence:** Dependency map, reproduced coupling, reviewed isolation design and recovery constraints.

### CICD-6.2 — Implement trusted artifact provenance and isolated publication inputs

**Priority:** P1 · **Status:** Not started · **Dependencies:** CICD-6.1; coordinate CICD-1.2 and CICD-3.1.
**Likely sources:** `pages-builds.yml`, `dev-preview.yml`, `tools/pages-site.mjs`, `tools/collect-feature-previews.mjs`, existing artifact/site stamp tests.
**Story:** As a maintainer, I want publication to consume the exact successful trusted artifact so that a green check, a rebuilt file and the public game cannot refer to different code.

**Acceptance criteria**
- [ ] Inputs identify source SHA, successful workflow/run/attempt, artifact identity and digest; stale/failed/untrusted artifacts cannot replace a channel.
- [ ] Untrusted PR previews retain their sandbox/text-serving isolation and cannot execute with privileged publication credentials.
- [ ] Partial assembly failure preserves the last verified site; no public availability claim is made until the actual URL and build identity are checked.
- [ ] Concurrent-update and failed-current-tip fixtures preserve channel integrity; retained last-good artifacts are labeled with their actual source and validation state.

**Tasks**
1. [ ] **CICD-6.2-T01** Implement the reviewed channel-isolation design with explicit trust/provenance validation before artifact acceptance.
2. [ ] **CICD-6.2-T02** Add wrong-SHA, corrupt digest, failed-run, expired-artifact, untrusted-preview, concurrent-update and unrelated-channel-failure fixtures.
3. [ ] **CICD-6.2-T03** Verify shared art/object references, build badges, history/latest links and unchanged channel outputs in assembled fixtures.
4. [ ] **CICD-6.2-T04** Independently review workflow_run trust, archive handling and publishing permissions; prepare the authorized rollout plan without executing it.

**Verification:** `node --test tests/pages-site-stamp.test.mjs tests/pages-site-branches.test.mjs tests/pages-site-changes.test.mjs tests/collect-feature-previews.test.mjs tests/check-feature-pages.test.mjs`; workflow lint; `node tools/pages-site.mjs --check <assembled-fixture-directory>` after fixture assembly.
**Deliverables/evidence:** Provenance manifest/schema, negative fixtures, assembled-site checks and reviewed publication diff.

### CICD-6.3 — Prove publication and failure recovery after authorized rollout

**Priority:** P2 · **Status:** Not started · **Dependencies:** CICD-6.2; explicit deployment/rollback authority for any live action.
**Likely sources:** Pages workflow/runbook, artifact history, channel index/latest metadata and public URLs; recovery fixtures.
**Story:** As the channel operator, I want a rehearsed recovery path so that a failed delivery can be diagnosed or restored without misreporting validation as publication.

**Acceptance criteria**
- [ ] Runbook separates functional CI, artifact production, assembly, deployment and public URL verification with exact identities for each.
- [ ] Recovery handles failed deployment, stale latest metadata and missing artifacts while retaining the last verified channel and other channels.
- [ ] A retained last-good build is never labeled as the failed current tip; public metadata distinguishes available artifact identity from current branch health.
- [ ] Live verification, if authorized, checks loaded build/source identity and critical entry paths; failed or untested URLs are never called working previews.

**Tasks**
1. [ ] **CICD-6.3-T01** Rehearse failure/recovery locally using retained validated artifacts and record unchanged channel digests.
2. [ ] **CICD-6.3-T02** Document narrowly scoped republish/rollback procedures, authorization requirements and how to detect incomplete cache/latest updates.
3. [ ] **CICD-6.3-T03** After explicit rollout approval, observe the exact run and verify the actual public URL, badge/history metadata and playable entry.
4. [ ] **CICD-6.3-T04** Record outcome, residual failures and rollback evidence; leave deployed status unchecked if any live phase was not performed.

**Verification:** Local recovery fixture checks and existing Pages tests first; subsequent authorized hosted run evidence and real-browser verification of the published artifact, not screenshots from a local candidate.
**Deliverables/evidence:** Recovery runbook, rehearsal proof and separately labeled hosted deployment/public-availability evidence.

## Definition of done and handoff

A story can be Locally verified only when its acceptance criteria pass, the diff is scoped, relevant tests and planted regressions pass, and independent review findings are resolved or explicitly accepted with evidence. For read-only/design stories, the reviewed deliverable and reproducible observations satisfy their stated verification; they do not imply implementation.

A rollout story can be Deployed and verified only after its external action was specifically authorized, performed on the identified refs/settings/artifact, read back or inspected, and its resulting behavior verified. Keep local completion and external adoption separate. Record a blocker instead of silently narrowing scope.

Use this template when claiming or resuming a story; append its completed record below the relevant story or link an evidence note. Do not overwrite another session's active ownership.

```text
Story ID / status / owner-session / date:
Authority and scope (local work versus external actions):
Local HEAD + existing edits preserved:
Fetched refs + fetch time:
Live refs/rules/checks + inspection time:
Chosen source SHA / synthetic merge SHA / stamped SHA / artifact identity:
Baseline reproduction and comparison:
Files owned this wave / collaborating sessions:
Acceptance criteria results and remaining tasks:
Commands run + exit/results + evidence paths/links:
Planted regressions and clean rerun:
Independent reviewer / findings / dispositions:
External rollout authorized/performed/verified (or not performed):
Blocker, next exact step and handoff:
```
