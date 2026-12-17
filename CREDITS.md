# Credits & Asset Licenses

## Hero animation frames (2026-12-13)

[Reaver, Rogue and Starseer](assets-display/heroes/) are original Blender renders made under Constantine Hinds’ direction from the project's character rigs. Each of the five outfits includes 276 action frames, 72 stance idle frames and 84 reduced-flash alternatives. The renders contain no third-party game assets. No third-party license is claimed.

## Card effect component layers (2026-12-09)

110 transparent card effect components were generated with OpenAI image generation under Constantine Hinds' direction. [Masters and provenance](https://github.com/cehinds/AI-Art/tree/ashenspire/art/card-effects-2026-12-09) are retained in the art repository; runtime images are delivered in its common art pack. No third-party artwork or Creative Commons license is claimed.

## Mineral component proposals (2026-10-18)

The [mineral proposal collection](docs/design/new-card-art/minerals/README.md)
contains 50 objects with separate crack and glow layers (150 transparent PNGs).
The artwork was generated with OpenAI ImageGen under human direction, referencing
an earlier generated dark-pebble concept. Original sheets, hashes, effect prompts
and extraction metadata accompany the collection. ImageMagick performs fixed-grid
cropping and normalization. These are review assets, not runtime replacements.
No third-party artwork was downloaded and no third-party licence is claimed.

## Starter-class Smash paintings (2026-10-14)

The Rogue dagger-and-buckler, Starseer ash-staff and Herald bone-sceptre
[Smash strips](pose-studio/stances/class-smash/README.md) are first-party
OpenAI ImageGen paintings created under human direction from the shipped rear-view
class seeds. Each complete strip was generated in one edit; director-requested
anatomy, handedness and rear-facing corrections are retained with prompts and
raw source hashes in each class provenance record. Five slots repeat the exact
held bookend around takeoff, airborne load and ground impact. Normalization uses
one shared scale and fixed world ground registration per class, preserving the
airborne displacement. Full/Lite WebPs and production registration preserve
source hashes; review GIF exposures are separate from gameplay timing. No
third-party artwork was downloaded and no third-party licence is asserted.

## Card art library (2026-10-12)

The 60 original paintings under `assets/cards/library/` were generated with
OpenAI image generation under human direction: Physical and Magical Attack,
Smash, Counter, Evade, Sweep and Defend, each in five color and aura variants.
Each family retains one weapon or shield design. Physical Sweep uses the
owner-selected Option 14; Counter depicts a shield and sword. The
[source library and runtime provenance](https://github.com/cehinds/AshenSpire-art/tree/06170d86c6ba6baa24cd60dd516edf21180450f7/art/card-art-library-60)
preserve PNG masters, prompts, revision history and source/runtime hashes.
High exports and generated light twins are supplied by the art release pinned
in `art-release.json`. Existing artwork remains available at its original IDs.
No third-party artwork was downloaded and no third-party licence is claimed.

## HUD Component Studio authoring fixture (2026-10-10)

The standalone [HUD Component Studio](tools/hud-component-studio/README.md) reuses existing game/review artwork without changing its bytes. Its [asset manifest](tools/hud-component-studio/assets.manifest.json) records source repository paths, the `hd-assets-v18` art release where applicable, and SHA-256 receipts. Original authorship and licence records remain those documented here. The four simple SVG UI shapes and editor code were authored with Codex under human direction; they are recorded separately from copied source art. The packaged IM Fell English and Libre Baskerville font files retain their original notices and SIL OFL 1.1 in [FONT-LICENSE.txt](tools/hud-component-studio/FONT-LICENSE.txt).

## Weapon stance exploration (2026-10-11)

The [Update Stances pilot](pose-studio/stances/update-stances/README.md) contains
original OpenAI ImageGen comparison paintings made from this project's existing
Reaver references under human direction. Exact prompts, source hashes and revision
records accompany the paintings. The comparison sheets remain review sources.
The original PR #1890 delivery used five owner-selected derivatives: Sweep ← Smash04, Counter ← Smash06,
Smash ← Smash05, held Evade ← Smash08, and Guard-break ← Guard-break06.
The [selection manifest](pose-studio/stances/update-stances/selections.json)
records exact source sheets, hashes, isolated figure bounds and crop bounds.
The reproducible exporter `tools/selected-weapon-profile-export.mjs` writes the
512px/full and 256px/mobile WebPs under
`assets-display/alternative/reaver-greatsword-pilot-*.webp` and the selected
Sprite Workshop project; `src/content/alternativeSelectedStances.js` records
profile registration, export hashes and shared floor anchors. These poses apply
only to default-armour Reaver holding the sole greatsword in either active hand
with the other hand empty. The paintings visually use both hands on the sword;
eligibility does not depend on the equipment grip-mode field. They add held preparation and bounded target reactions; existing full
attack/retaliation sequences remain.
The [external reference ledger](docs/design/update-stances/references.md)
records research links and evidence limits; no external reference artwork was
imported. First-party generated artwork; no third-party asset license is claimed.

### Greatsword follow-up concepts (2026-10-12)

The Sweep, Counter and Evade boards under `pose-studio/stances/update-stances/greatsword-sweep/`, `greatsword-counter/` and `greatsword-evade/` are first-party paintings generated with OpenAI image generation from this project's Reaver references under human art direction. Exact prompts, original outputs, superseded repairs and SHA-256 provenance accompany each family. The gallery displays intact source files plus director-approved standalone replacement figures for Sweep17, Counter15 and Evade20. Original board depictions remain preserved as superseded context. These comparison sources are not runtime cutouts. The [director review record](docs/design/update-stances/followup-art-review.md) distinguishes concept approval from outstanding grip repairs. No external reference artwork or third-party licence is asserted for these generated boards.

### Sequence-order previews (2026-10-12)

The [labeled sequence review](pose-studio/stances/update-stances/sequence-review/README.md) reuses the recorded project-owned stance paintings as normalized preview frames. Its source/asset manifests retain exact original identities, hashes, scale and body-anchor recipes. Counter uses the owner's **original board Counter15**, while the earlier two-hand replacement remains an unselected alternate. EV1 uses a recorded ImageGen background/alpha repair of Evade16, preserving the pose. EV2 is the explicitly recorded OpenAI ImageGen sword-front edit of Evade11, with the original painting preserved and prompt/output/hash provenance linked by the Evade source README. The GIF renderer composes those frames with labels and hard cuts; it paints no intermediate character poses. The review GIFs remain authoring artifacts. The owner subsequently approved the P order and supplied attack/Evade routes for runtime; `sequence-production.json` and `sequence-production-provenance.json` record the exact Full/Lite exports and preserved Smash/Guard-break bytes. The body-registered profile is limited to default-armour Reaver with a sole greatsword; other loadouts and co-op are unchanged. No third-party artwork or licence is introduced.

### Sweep and Smash example art (2026-10-12)

The [five-slot option gallery](pose-studio/stances/update-stances/smash-sweep-examples/README.md) uses first-party OpenAI ImageGen paintings from the project's Reaver references under human art direction. The owner superseded the earlier horizontal Sweep and jump/vault Smash studies with low iai-inspired draw/whirlwind Sweep and heavy jumping ground-slam Smash. Earlier raw paintings and provenance remain preserved as source history. The revised Smash set records 30 action paintings and 20 repeated S exposures, preserving S decoded RGBA pixels at the approved unscaled padded placement. Selected SW09 uses its separately approved straight-arm low stance, now registered as the held Sweep; all earlier source artwork remains preserved. Exact raw outputs, prompts, repairs, crop/scale/placement and source hashes accompany the artist manifests. The gallery renderer composes labels and hard cuts only. SM03, Twisting aerial slam, is owner-selected for Smash and implemented in the runtime candidate; compiled gameplay validation is pending. SW09 is also owner-selected for Sweep; its approved straight sword-arm correction and clearer low iai hold are recorded separately in `sweep/selected-sweep-sw09/` with original/repair prompts, normalized frames and hash provenance. Full/Lite production exports and runtime registration are integrated; combined compiled gameplay validation is pending. Other examples remain references, and the original SW09 source is preserved as history. External references contribute documented research/inference only; no third-party artwork or licence is asserted.

## Molten River Blight meter (2026-10-08)

Original texture generated for AshenSpire with OpenAI image generation from the owner-selected Molten River concept. Runtime ID: `assets/ui/ashen-blight-molten-river.webp`; high and generated light twins ship through [AshenSpire-art](https://github.com/cehinds/AshenSpire-art), with the master and prompt in `art/molten-river-blight-20261008/`. No third-party artwork or license is claimed.


## AI authorship and third-party exceptions

The [classic, alternative and shared display libraries](assets-display/README.md)
organize the same pinned pack assets and reviewed AI exports. Moving an export
does not change its authorship or licence; their indexes retain original hashes.

The original game's code, design, writing, artwork and composed score are
AI-created under human direction. The [AI acknowledgement](src/content/aiDisclosure.js)
describes that work. Third-party fonts, software and system glyphs are exceptions.

| Exception / open record | Recorded source and status |
| --- | --- |
| Bundled fonts | IM Fell English, EB Garamond, Cormorant Garamond, Crimson Pro, Spectral, Libre Baskerville, Cinzel and Inter are third-party font designs. Their notices and SIL OFL 1.1 are in [asset-data/fonts/OFL.txt](asset-data/fonts/OFL.txt); the common art pack carries `licenses/OFL.txt`. [Official licence text](https://openfontlicense.org/open-font-license-official-text/). |
| Emoji and fallback fonts | Supplied by the player's OS/browser; the game does not embed these font files or claim their glyphs as its artwork. |
| Desktop software | The [Electron dependency](desktop/electron/package.json) is third-party software under [MIT](https://github.com/electron/electron/blob/main/LICENSE). Its bundled dependencies have separate notices. Development tools and platform runtimes retain their upstream terms; this is not a complete dependency licence audit. |
| Flask art | Existing rows for `assets/ui/flasks/flask-{crimson,azure}.webp` do not record the supplied artwork's source or generator. Owner confirmation remains required. |
| Crownfall landmark/local art | Existing rows for `assets/environments/crownfall-{landmark,local}.webp` do not record their source or generator. Owner confirmation remains required. |
| Enemy poses/states and regional/world maps | AI generation is recorded, but existing rows leave some rights/licence declarations unrecorded. Those gaps remain open; no licence is inferred here. |

The [project's MIT code licence](LICENSE) does not replace font or dependency
licences. AI authorship is not a completed rights review. Planned sources below
are proposals, not evidence that their assets are shipped.

## Rear combat players (2026-10-08)

The four class action sets and selected offensive, defensive and casting stances
in the canonical `assets-display/alternative/` library reuse the project's approved first-party generated art
from alternative/dev at `43221ee66f80055580dfe640418cac37137945f1`.
Their desktop/mobile hashes and source references remain in
`src/content/alternativeCardAnimations.js` and `src/content/alternativeSelectedStances.js`.
These are base-armour class animations; equipment-specific combinations are not
part of this package. No new third-party artwork or licence is introduced.

## Combat card sigils (2026-10-07)

| Source | License |
| --- | --- |
| Original project-authored monochrome SVG geometry in [combatSigils.js](https://github.com/cehinds/AshenSpire/blob/dev/src/content/combatSigils.js): ten primary actions and eight schools; approved solid B action and right-side tag geometry in [cardTagSymbols.js](https://github.com/cehinds/AshenSpire/blob/dev/src/ui/components/cardTagSymbols.js) | CC0-1.0. These inline source primitives use no third-party artwork. |

## Alternative animation reference study (2026-10-06)

`pose-studio/renewal/` contains first-party Reaver sword animation drafts made
with OpenAI's built-in Image Generation tool from the approved alternative
Wayfarer Plate sprite. [Exact prompts and review notes](pose-studio/renewal/source/prompts.json)
and [source hashes and coverage](pose-studio/renewal/manifest.json) accompany the
PNG sources, normalized PNG/WebP frames, Lite twins, and portable authoring
projects. No third-party asset license is claimed. Existing slash, ward,
shield and projectile images retain their established credits. This local
authoring study has not been published as a game asset release.

The Rogue twin-dagger continuation uses the approved alternative Rogue as its
first-party reference. Its [source prompts](pose-studio/renewal/rogue/source/prompts.json),
normalization recipe and source hashes accompany the portable projects. The
Starseer staff studies are also first-party generated drafts. Their source
prompts, repaired wind-up, normalization recipe and editable projects accompany
the preview; final hand-contact review remains open before gameplay binding.

## Full card portrait library (2026-10-06)

The 220 card identities and 17 equipment profiles use original portrait paintings
generated with OpenAI's built-in Image Generation tool from the owner's approved
AshenSpire references. [PNG masters, exact prompts and source hashes](https://github.com/cehinds/AshenSpire-art/tree/main/art/card-portraits-2026-10-05)
are preserved in the art repository. The eight additional mix-and-match illustrations
have their own [source package](https://github.com/cehinds/AshenSpire-art/tree/main/art/card-variants-2026-10-06).

`assets/cards/extended/` contains format-only desktop WebP exports; matching
`assets-mobile/cards/extended/` files are generated by the art repository's mobile
pipeline. First-party generated artwork; no third-party asset license is claimed.
Upgraded cards reuse the corresponding base artwork. Card names, costs and rules
remain live game content rather than text baked into the paintings.

| Asset path | Source | Rights |
| --- | --- | --- |
| `asset-data/card-art/` | Project-authored portrait export manifest, with original OpenAI generation prompts, source hashes and delivery metadata for the linked portrait library | First-party provenance metadata and generated artwork; no third-party asset license claimed. |

## Player component collection (2026-10-04)

The owner's expanded desktop/mobile screenshot breakdown contains 43 new raster
scene perspectives, static enemy illustrations, transparent decorations and a
parchment material made with OpenAI's built-in Image Generation tool, plus 71
original SVG frames, menu shells, controls and visual motifs authored directly.
[Exact prompts and references](docs/design/player-components-2026-10-03/generation.json)
and [asset hashes](docs/design/player-components-2026-10-03/manifest.json) identify
the unchanged PNG masters and format-only WebP exports. The
[collection guide](docs/design/player-components-2026-10-03/README.md) maps all
twelve concept boards to 24 feature recipes for desktop and mobile.

The 194 reused first-kit assets and eight additional canonical object copies
retain their source credits and licenses; the three existing fonts retain the
included OFL license. New artwork and vector geometry are first-party generated
or authored work without a claimed third-party asset license. These art files
do not register new game content, replace runtime assets or supply game rules.
## Additional artwork carried by art release v6 (2026-10-03)

These existing art-repository additions accompany the painted-book release.
Their generation batches are recorded in the [art repository credits](https://github.com/cehinds/AshenSpire-art/blob/main/CREDITS.md).

| Asset path | Source | Rights |
| --- | --- | --- |
| `assets/cards/` | Seven original OpenAI-generated card paintings and 56 project-authored SVG motifs, recorded in the art repository's 2026-10-03 additions | First-party generated and authored artwork; no third-party asset license claimed. |
| `assets/events/` | Original OpenAI-generated event paintings from the art repository's 2026-10-02 production batch | First-party generated artwork; no third-party asset license claimed. |
| `assets/portraits/` | Original OpenAI-generated Road Warden paintings from the art repository's 2026-10-02 production batch | First-party generated artwork; no third-party asset license claimed. |

## Skill-book shop assets (2026-10-02)

| Asset path | Source | Rights |
| --- | --- | --- |
| `assets/shop/` | Original OpenAI image generation from the owner's approved shop preview, plus original Codex-authored vector layers; [masters and prompts](https://github.com/cehinds/AshenSpire-art/tree/main/art/manual-shop-2026-10-02) | First-party generated paintings and project-authored SVG artwork; no third-party license claimed. |
| `assets-mobile/shop/` | Canonical mobile exports of the same original shop artwork | Same provenance and rights as the masters. |

The original three transparent book paintings and one blank brass button frame were generated
with the built-in OpenAI image generation tool from the owner's approved
shop preview. No third-party artwork or third-party license is claimed.
PNG masters, the approved source, exact prompts and export instructions are
retained in [the external source package](https://github.com/cehinds/AshenSpire-art/tree/main/art/manual-shop-2026-10-02).
Runtime WebPs resolve from the art packs as `assets/shop/`, with light twins as
`assets-mobile/shop/`; the renderer resolves them through the normal asset map.
The modular edition adds three blank charcoal cover paintings, thirty editable
SVG symbols, three trim overlays and a front-cover color mask. Its painted
masters, prompts and editable vectors are retained in the linked layers kit.
The old baked book WebPs were retired from runtime packs; their original
masters remain available in the art package.

The painted revision in `assets/shop/painted/` adds three neutral leather
bindings and eleven separate painted emblems, including the feat emblem.
They were generated with the built-in OpenAI image generator using the original
approved Shield Manual as reference. [PNG masters, exact prompts and exporter](https://github.com/cehinds/AshenSpire-art/tree/main/art/manual-shop-2026-10-02/painted-v2)
are retained in the art repository. These first-party generated layers have no
third-party source or license claim. Full-binding recoloring preserves their
painted shading, brass fittings and parchment.

## Player polish asset kit (2026-10-02)

Sixteen original raster paintings, transparent role portraits and panel material
were generated with OpenAI's built-in Image Generation tool for the owner's
requested desktop/mobile polish kit. Source prompts and reference provenance:
[generation records](docs/design/player-polish-asset-kit-2026-10-02/generation.json).
The [asset manifest](docs/design/player-polish-asset-kit-2026-10-02/manifest.json)
identifies each original PNG and its checksum. The kit also contains 129 original
SVG icons, frames and controls, authored directly; their deterministic source is
[generate-ui-kit.py](docs/design/player-polish-asset-kit-2026-10-02/ui/generate-ui-kit.py).
No third-party icon pack or artwork was used for these new assets; no third-party
asset license is claimed for first-party AI-created art or original SVG geometry.

The 49 canonical artwork copies retain their existing source credits and licenses;
[canonical-map.json](docs/design/player-polish-asset-kit-2026-10-02/canonical-map.json)
records their original paths and hashes. The three existing font copies retain
[their OFL license](docs/design/player-polish-asset-kit-2026-10-02/fonts/OFL.txt).
This kit is a design resource and does not register or replace runtime artwork.

## Player interface polish concepts (2026-10-01)

Twelve original concept boards covering 24 player-facing feature views on
desktop and portrait mobile were generated with OpenAI's built-in Image
Generation tool using this project's existing artwork and screen captures.
The PNG boards, searchable gallery, exact prompts, provenance and review notes
are preserved in [player polish inspiration](docs/design/player-polish-2026-10-01/README.md).
These are design references, not runtime assets. No third-party artwork was
downloaded and no third-party asset license is claimed.

## Empty-hand magic animation suites (2026-09-19)

Original artwork generated for AshenSpire with OpenAI's built-in image generation, using the project's approved class and armor references. Transparent PNG masters and exact prompts: `art/unarmed-magic-2026-09-19/`. Runtime WebP frames: `assets/animations/unarmed-magic/`. All four classes and 35 armor catalog entries share one choreography across 32 distinct appearances; no external artwork was downloaded and no third-party asset license is claimed. The existing `src/ui/assets.js` painted-stage and asset-map path resolves the configured frames.

## Burning and class-memory opening revision (2026-09-19)

Twelve new desktop/portrait paintings generated with OpenAI's built-in Image Generation tool: the inward Burning, forest departure, and four class memories. Compressed WebPs are in `assets/prologue/`; exact prompts and source image names are in `art/prologue-2026-09-19/revision-prompts.json`. PNG masters remain in the owner's local `masters-burning-v2/` folder. The original opening relief is unchanged. No third-party artwork or license is claimed.

The final Herald memory revision depicts the hooded, veiled novice burning from within while collapsing against the monumental summit hearth and tending the Sovereign Ember. Desktop and mobile masters, exact prompts, export settings, checksums and provenance are retained in `art/prologue-herald-summit/`. Generated with OpenAI's built-in Image Generation tool; no third-party artwork or license is claimed.

## Opening sequence art (2026-09-19)

Twelve original desktop/portrait paintings and four transparent class
adventurers generated with OpenAI's built-in Image Generation tool using the
project's intro and Crownfall paintings and the owner's weapon-placement
annotation as references. Source/provenance: `art/prologue-2026-09-19/prompts.json`.
Runtime art: `assets/prologue/`, compressed WebP with alpha preserved. Original
PNG masters remain in the author's local art archive. No third-party game
assets were used and no third-party asset license is claimed.

Every third-party asset shipped in this repository is listed here with its source and license. **A PR that adds an asset without a row in this file does not merge.**

Allowed licenses: CC0, CC BY 3.0/4.0 (with attribution), SIL OFL (fonts).

## Painted relic illustrations

The twelve 256px transparent WebPs in `assets/relics/` are project-owned
AI-generated illustrations created with built-in OpenAI imagegen.
Sources, exact prompts and export manifests are preserved in
[relic pack 01](art/relic-icons-pack-01/README.md),
[relic pack 02](art/relic-icons-pack-02/README.md), and
[relic pack 03](art/relic-icons-pack-03/README.md).
No third-party artwork was used and no third-party license is claimed.

## Painted enemy sprites from the Unity fork

`assets/enemies-unity/painted_*.png` contains twelve unchanged project-owned,
AI-generated enemy frames from [AshenSpire-Unity](https://github.com/cehinds/AshenSpire-Unity/tree/130d7c5/Unity/Assets/AshenSpire/Resources/Art).
The Unity fork generated the artwork with the built-in image-generation tool.
Its extraction manifest is retained as `asset-data/enemies-unity/provenance.json`.
Frames share a 384 × 384 canvas, a (192, 364) foot anchor and left-facing art.
These are static frames; existing combat effects provide their movement.

## Painted player outfits

The review-only relic pack in `art/relic-icons-pack-01/` contains four original
relic paintings generated with the built-in OpenAI image-generation tool and
16 transparent WebP exports. Exact prompts, unchanged sources, checksums and
export settings accompany the pack. No third-party artwork or license is
claimed; these candidates do not replace runtime relic assets.

The new Reaver greatsword reference set in
`assets/animations/reaver/greatsword-v2/` and the four-class art review pack
in `art/webp-pack-2026-09-19/` were generated with the built-in OpenAI
image-generation tool from project-owned painted references. PNG sources,
exact prompts, WebP exports and approval boundaries are recorded in the pack.
The owner approved the Reaver greatsword attack order on 2026-09-19.
These are project-owned AI-generated assets; no third-party license is claimed.
Only the Reaver binding is activated; the other review-pack sets remain drafts.

Combat technique artwork in `art/painted-combat-2026-09-07/animation-groups/`
was generated with built-in OpenAI imagegen from the existing project-owned
painted references for all sixteen outfits. The 144 shield-guard, parry and
shield-bash frame slots (143 distinct images) ship in `assets/painted-outfits/`.
Source sheets, exact prompts, preserved approved frames and the Starseer
recovery reuse are documented in that folder. These are project-owned
AI-generated assets; no third-party asset license is claimed.

| Assets | Source | Rights |
|---|---|---|
| assets/painted-outfits: 16 outfits, 256 combat frame slots, 32 menu/detail images and 16 portraits | Project-owned artwork generated with OpenAI image generation and reviewed in PRs #728 and #735; originals and generation records in art/painted-combat-2026-09-07 | Project-owned AI-generated assets; no third-party asset license claimed |

Runtime WebP exports are reproducible with tools/painted-outfits-ship.mjs (requires the sharp package). Outfit colors are retained without tint recoloring. Combat uses compact keyframe sequences, with weapons authored into the images.

## Planned sources

- [game-icons.net](https://game-icons.net) — CC BY 3.0 — card art, relic/status/intent icons
- [Kenney.nl](https://kenney.nl) — CC0 — UI panels, buttons, borders
- [OpenGameArt.org](https://opengameart.org) — per-asset CC0/CC-BY — backgrounds, portraits
- [Google Fonts](https://fonts.google.com) — SIL OFL — Cinzel (display), Inter (body)

## Assets in use

This historical v1 inventory predates bundled fonts and later painted-art
batches. Use the current attribution rows and exceptions above; today's build
does not carry a blanket claim of zero third-party files, procedural-only art
or a recorded CC0 declaration for every asset.

> **One exception, disclosed rather than absorbed.** The class sprites
> (`assets/sprites/{reaver,starseer,rogue,herald}_*.webp`) are not Blender
> renders. They are cut out from the class concept art at
> `docs/art-evidence/2026-09-03/concepts/*-concept-v1.png`, which is
> **AI-generated — produced with ChatGPT Codex for this project** (owner
> statement, 2026-09-03). They are first-party in the sense that they were
> commissioned for and by this project and no third party's asset file is
> redistributed; they are **not** hand-authored, and this file does not claim
> they are. `RUNBOOKS/art.md` §11 requires AI-assisted material to retain its
> available provenance, so it is stated here rather than left to inference.
>
> This closes the gap `asset-data/classes/SUCCESSOR-CONTRACT.md` §5.1 carried as a
> blocker from 2026-08-28: the creator was unrecorded, not unknowable. Every visual is generated at
runtime by `src/ui/assets.js` — the style guide's placeholder recipe (a tinted,
rounded panel + a Unicode glyph + the entity's name). This is a deliberate design
choice (SPEC §2.4): the game is fully playable and visually coherent with no
downloads, and real art can be swapped in later by mapping an id to a URL with a
row in the table below — no game-code changes.

| Asset | Used for | Source | Author | License |
|---|---|---|---|---|
| Generated placeholder sprites | enemy / player / card / relic art (`src/ui/assets.js`) | original to this project | AshenSpire | CC0 |
| Class sprites (`assets/sprites/{reaver,starseer,rogue,herald}_*.webp`) | player figures, one WebP per class × accent tint; inline-SVG fallback when unavailable | **AI-generated with ChatGPT Codex** for this project, then cut out from the concept art at `docs/art-evidence/2026-09-03/concepts/*-concept-v1.png` — background removed, framed to 450×570, one accent rim per tint (regenerate with `node tools/concept-cutout.mjs`). The Blender builders in `tools/sprites-blender.py` still exist and still work, but no longer produce the shipped class art. | AshenSpire (AI-generated, ChatGPT Codex) | CC0 |
| Pose sprites (`assets/poses/*.webp`, and the full set in `art/poses/*.webp`) | the animated combat figure — one WebP per class/outfit × pose × accent tint, played by `src/ui/services/PoseAnimator.js` | **AI-generated painted pose sheets**: the four default 3×3 class sheets supplied by the owner are kept at `docs/art-evidence/2026-09-04/pose-sheets/*.png`; the twelve alternative-outfit sheets generated with ChatGPT Codex under the owner's direction are kept at `docs/art-evidence/2026-09-05/outfit-pose-sheets/*.png`, with approved outfit boards beside them in `outfit-previews/`. Cut into single-pose frames, dyed per tint and encoded by this repo's own tools (`tools/painted-poses.mjs` → `tools/pose-sprites.mjs` → `tools/pose-ship.mjs`); the exact commands are in `art/poses/README.md` and reproduce the committed files. They replaced the Blender figures from `tools/lowpoly-blender.py`, which still exists and still works. | AshenSpire (AI-generated, ChatGPT Codex) | CC0 |
| Painted Reaver attack (`assets/animations/reaver/default-greatsword/right/*.webp`) | 60-step right-facing attack for Wayfarer Plate + right-hand Greatsword; 16 byte-distinct frames with runtime repeats | **AI-generated with ChatGPT Codex** under the owner's direction, refined in the approved `reaver-attack-v1` sequence, deduplicated without altering pixels | AshenSpire (AI-generated, ChatGPT Codex) | CC0 |
| Enemy sprites (`assets/sprites/enemy_*.webp`) | enemy figures | procedurally modeled + rendered by this repo's own Blender pipeline (`tools/sprites-blender.py`, headless; regenerate with `blender --background --factory-startup --python tools/sprites-blender.py -- assets/sprites`) | AshenSpire | CC0 |
| Act backdrops (`assets/bg/bg_act{1,2,3}.webp`) | act-map and combat backgrounds | procedurally modeled + rendered by this repo's own Blender pipeline (`tools/backdrops-blender.py`, headless; regenerate with `blender --background --factory-startup --python tools/backdrops-blender.py -- assets/bg`) | AshenSpire | CC0 |
| Equipment + armour-set art (`assets/equipment/*.webp`) | weapon layers and per-class/per-set bodies, composited at runtime | procedurally modeled + rendered by this repo's own Blender pipeline (`tools/equipment-blender.py`, headless, reading the same `games/ashenspire/content/weapons.csv` + `outfits.csv` the game reads; regenerate with `blender --background --factory-startup --python tools/equipment-blender.py -- assets/equipment`) | AshenSpire | CC0 |
| Equipment component reference strips (`assets/equipment/components/v1/**/*.webp`) | five-view modeling and inventory-art references for 39 class equipment components | generated for this project from project-owner-supplied character paintings; indexed by `assets/equipment/components/v1/manifest.json` | AshenSpire | CC0 |
| Painted equipment turnaround sheets (`docs/low-poly-fighters/*.png`) | the eight reference sheets on the *Low-Poly Fighters — Painted Poses* page (`docs/low-poly-fighters/index.html`) — every equipment piece per class in five orthographic views (top, right, bottom, left, back), two sheets per class: the garments and the kit (hands, feet, weapon) | **AI-generated** painted sheets supplied by the owner (owner statement, 2026-09-05), delivered as `{knight,monk,rogue,wizard}-{wearables,equipment}-turnaround.png` and renamed on commit to the names the page reads. Reference only — nothing loads them at runtime; the shipped per-piece equipment art is the `assets/equipment/*.webp` row above. The painted **pose** sheets that page also shows are covered by the *Pose sprites* row. | AshenSpire (AI-generated) | CC0 |
| Unicode emoji glyphs (⚔ 🩸 💎 ☄ …) | card/relic/status/enemy icons, sigils | Unicode standard; rendered by the player's OS/browser emoji font | Unicode / OS vendor | Not embedded — system-rendered |
| Cinzel (display), Inter (body) | interface typography | referenced by `font-family` with robust system fallbacks (Georgia / system-ui); the interface copies are **not bundled** in v1 (the card-lore row below bundles separate "AS Lore" copies used only for lore) | Google Fonts | SIL OFL (when self-hosted) |
| Card lore faces (`assets/fonts/*.woff2`): IM Fell English, EB Garamond, Cormorant Garamond, Crimson Pro, Spectral, Libre Baskerville, Cinzel, Inter — Latin subset, regular and italic | the lore line and lore modal, chosen under Advanced → Text & lore; bundled under their own "AS Lore" family names so they do not change the interface fonts; they reach the page through `@font-face` rules in `styles/kit.css`, rather than through `src/ui/assets.js`. Since EXTERNAL-ASSETS-PLAN step 8e the game file loads them at runtime from the `common` pack (an `ASSET_CSS` slot each, or the font sidecar under `file://`), and only the light single file still inlines them, like the act backdrops. The copyright notices and full licence are `asset-data/fonts/OFL.txt`, which travels in the `common` pack beside the faces as `licenses/OFL.txt` and is repeated in a header comment in `styles/kit.css` so it ships inside every build | [Fontsource](https://fontsource.org) packages of the Google Fonts releases (`cdn.jsdelivr.net/npm/@fontsource/<family>/files/…-latin-*.woff2`) | Google Fonts / each face's designers | SIL OFL 1.1 |

> **Where these files are (2026-10-03, docs/EXTERNAL-ASSETS-PLAN.md step 13).**
> The art trees named in this file left this repository: `assets/` (as
> `hd/assets/`), `assets-mobile/` (generated there as `light/assets/`), the
> fonts, `music/` renders and `map-detail/` (under `common/`), and `art/` live
> in [`cehinds/AshenSpire-art`](https://github.com/cehinds/AshenSpire-art), and
> builds read its pinned release (`art-release.json`, `art-manifest.json`). The
> runtime ids (`assets/…`, `music/…`, `map-detail/…`) and every row below are
> unchanged; older commits here still carry the files. `music/score/` (the
> score as code) stays here.

> When real art lands: add it to `cehinds/AshenSpire-art` (its `hd/assets/`,
> which the release ships under `assets/`), reference it from
> `src/ui/assets.js`, bump the pin here, and add a row here (source URL,
> author, license). The Cinzel/Inter interface faces, when they ship, load at
> runtime as pack files through the pack loader like every other asset
> (SPEC §7, *Fonts*; docs/EXTERNAL-ASSETS-PLAN.md) — not from a self-hosted
> `assets/fonts/` folder, which step 13 retires — with a row here. The system
> fallbacks keep the game readable until then.

## Remaining asset directories (2026-09-24)

These directories had no attribution row until `node tools/credits-check.mjs`
required one for every child directory of `assets/` and `music/` and for the
mobile twin tree. The check counts only a table row whose first cell names the
path and whose Source and Rights cells are filled; a path named in prose does
not count. Several rows below restate, in table form, what a prose section of
this file already records. Each row gives only what the repository records, and
says so where a fact is not recorded.

| Assets | Source | Rights |
|---|---|---|
| `asset-data/components/armoury.json` | Armoury UI component manifest (data, no artwork), written for this project in this repository | Project-owned; MIT with the code |
| `asset-data/enemy-concepts/` | AshenSpire’s catalog of 32 dormant enemy designs. The corresponding original artwork was generated with OpenAI ImageGen under human direction and is maintained in [AI-Art](https://github.com/cehinds/AI-Art/pull/5). | Project-authored catalog metadata, MIT with the code ([LICENSE](LICENSE)). |
| `asset-data/equipment/manifest.json`, `asset-data/poses/pose-sprites.manifest.json`, `asset-data/sprites/class-sprites.manifest.json`, `asset-data/enemy-poses/manifest.json`, `asset-data/enemy-states/manifest.json` | JSON manifests (data, no artwork) describing the art under the matching `assets/` folders, written by this repository's tools (`tools/equipment-blender.py`, `tools/pose-ship.mjs`, `tools/concept-cutout.mjs` and `tools/pose-cutout.mjs`, `art/enemy-poses/build.mjs`, `art/enemy-states/build.mjs`); moved out of `assets/` in #1367 | Project-owned; MIT with the code ([LICENSE](LICENSE)) |
| `asset-data/fonts/OFL.txt` | The copyright notices of the bundled lore fonts under `assets/fonts/` and the SIL Open Font License 1.1 text (see the card lore faces row above) | SIL Open Font License 1.1: the notices and licence text the fonts' licence requires to be distributed with them |
| `assets/framework/missing.svg`, `asset-data/framework/silence.txt` | Missing-asset placeholder glyph and silent audio-fallback stub, hand-written in this repository | Project-owned, CC0 |
| `assets/map/parchment_act{1,2,3}.svg` | Procedural parchment plates generated by this repository's `tools/parchment.mjs` | Project-owned procedural artwork, CC0 |
| `assets/defeated-poses/`: 49 grounded defeated frames, and their `manifest.json` (tracked as `asset-data/defeated-poses/manifest.json`) | AI-generated from the project's approved enemy idle and painted outfit art; the prompt is in `art/defeated-poses/generation.json`, the 49 source sheets are in `art/defeated-poses/sheets/`, and `art/defeated-poses/build.mjs` exports them (added 2026-09-08). The record does not name the image-generation tool | Project-owned AI-generated artwork; no third-party asset license claimed |
| `assets/ui/flasks/flask-{crimson,azure}.webp` | Added by the owner on 2026-08-12 as PNGs and converted to WebP on 2026-09-10. The commits record no source or generator | **Provenance not recorded. The owner must confirm it before release** |
| `assets-mobile/` | Downscaled twin of `assets/`, produced by `tools/mobile-art.mjs` (in `cehinds/AshenSpire-art` since step 13): the light tier (the light pack and the light single file) | Each file has the same source and rights as its `assets/` original |
| `map-detail/`: the world map's detail tiles (the common art pack) | Cut from the world-map artwork (`art/environments/worlds/`, see the square-world detail remaster below) by `tools/map-detail-build.mjs` | Same source and rights as that artwork: project-owned AI artwork, CC0-1.0 |
| `licenses/OFL.txt` (the common art pack) | The common pack's copy of `asset-data/fonts/OFL.txt`, shipped beside the fonts it covers | SIL Open Font License 1.1: the notices and licence text the fonts' licence requires to be distributed with them |
| `asset-data/classes/` | Class-art working documents, JSON manifests and scripts written in this repository (the successor contract, look reference, crop receipts and their checkers). The directory holds no image, audio or font files | Project-owned; MIT with the code ([LICENSE](LICENSE)) |
| `assets/relics/`: twelve 256px painted relic illustrations | AI-generated with built-in OpenAI imagegen; sources, exact prompts and export manifests in `art/relic-icons-pack-01/`, `-02/` and `-03/` (see *Painted relic illustrations* above) | Project-owned AI-generated artwork; no third-party artwork used and no third-party license claimed |
| `assets/enemies-unity/`: twelve painted enemy frames, and their `provenance.json` (tracked as `asset-data/enemies-unity/provenance.json`) | Unchanged AI-generated frames from the [AshenSpire-Unity](https://github.com/cehinds/AshenSpire-Unity/tree/130d7c5/Unity/Assets/AshenSpire/Resources/Art) fork, which generated them with its built-in image-generation tool; extraction manifest in `asset-data/enemies-unity/provenance.json` (see *Painted enemy sprites from the Unity fork* above) | Project-owned AI-generated artwork |
| `assets/enemies-expansion/`: fourteen expansion portraits | Generated for AshenSpire with ChatGPT Codex in September 2026, in the Unity fork's painted style (see *Code* below) | Project-generated artwork, CC0 |
| `assets/enemy-poses/`: seven replacement idle and 33 attack sprites, plus 26 unchanged idle frames | Generated with built-in image_gen from this project's enemy artwork; sheets, prompts and records in `art/enemy-poses/` (2026-09-07). The 26 unchanged idle frames are copies of their existing credited sources | **Rights not recorded** for the generated sprites: neither this file nor `art/enemy-poses/` states a licence. The owner must confirm them before release |
| `assets/enemy-states/`: 231 enemy combat-state sprites | Generated with built-in image_gen from the project's approved enemy idle sprites; sheets and generation records in `art/enemy-states/` (2026-09-08) | **Rights not recorded**: neither this file nor `art/enemy-states/` states a licence. The owner must confirm them before release |
| `assets/environments/*-combat.webp`: five combat-field atlases (twenty locations) | Generated with built-in OpenAI imagegen from the project's regional concept boards; sources and prompt brief in `art/environments/combat-fields/` (see *Combat field backgrounds* below); encoded by `tools/environment-art-build.mjs` | Project-owned AI-generated artwork, CC0-1.0 |
| `assets/environments/*-map.webp`, `assets/environments/*-world.webp`, `assets/environments/fractured-realm-square.webp`: regional and world maps | Produced with the built-in image generator, per `art/environments/README.md` and `art/environments/world-maps.md`; masters in `art/environments/maps/` and `art/environments/worlds/`; encoded by `tools/environment-art-build.mjs` | Original generated art; no third-party map or screenshot shipped. No licence is recorded |
| `assets/environments/legacy/`: three dungeon maps and 24 floor/background plates | Generated with OpenAI imagegen; sources, prompts and provenance in `art/webp-maps-2026-09-19/` (see *Playable legacy dungeon environments* below) | Original artwork generated for AshenSpire; no third-party asset license claimed |
| `assets/environments/crownfall-landmark.webp`, `assets/environments/crownfall-local.webp` | Encoded by `tools/environment-art-build.mjs` from `art/environments/locations/`, added in commit bfc28f1f6 (2026-09-08). Neither the commit nor any file records a source or generator | **Provenance not recorded. The owner must confirm it before release** |
| `assets/prologue/`: opening-sequence paintings, class adventurers and the starting-path plates | Opening sequence, class adventurers and class-memory revision: generated with OpenAI's built-in Image Generation tool; prompts and provenance in `art/prologue-2026-09-19/` and `art/prologue-herald-summit/` (see *Opening sequence art* and *Burning and class-memory opening revision* above). Starting-path plates: generated, or edited from existing journey art, and refined with the built-in image tool; prompts in `art/prologue-path-art/` | Original artwork for AshenSpire; no third-party artwork used and no third-party license claimed |
| `assets/readiness-poses/`: twelve readiness and twelve transition pose illustrations | Generated with OpenAI imagegen from the project's painted outfit art; sources and prompts in `art/readiness-poses/` (see *Combat readiness poses* and *Readiness transition sprites* below) | Project-owned, CC0-1.0 |
| `music/score/` (the score as code) and its renders `music/title/`, `music/map/`, `music/combat/`, `music/elite/`, `music/boss/`, `music/shop/`, `music/rest/`, `music/victory/` | Composed as code for this project: each track is written as note data in `music/score/<id>.mjs` and rendered offline by `tools/score/render.mjs` on the synthesizer in `tools/score/synth.mjs` (additive, Karplus-Strong and noise voices; no samples, no soundfont, no AI music model). Score and tools were written by AI under the owner's direction (see *Rendered music score* below) | Original work for AshenSpire; no third-party recordings, samples or licence |

## Code

Enemy combat states (2026-09-08): 231 additional pose sprites in `assets/enemy-states/` were generated with built-in image_gen from the project's approved enemy idle sprites. Source sheets and generation records are retained in `art/enemy-states/`. Buff auras are runtime silhouette effects.

Enemy pose additions (2026-09-07): seven painted replacement idle sprites and 33 attack sprites in `assets/enemy-poses/` were generated with built-in image_gen using this project's existing enemy artwork as identity references. The remaining 26 idle frames are unchanged copies of their existing credited sources. Source sheets, prompts and processing records are retained in `art/enemy-poses/`.

The fourteen expansion portraits in `assets/enemies-expansion/` were generated for AshenSpire with ChatGPT Codex in September 2026, following the project's Unity-fork painted style. They are project-generated artwork, offered under CC0 like the existing generated game assets. Each transparent idle frame is normalized to 384 × 384 with foot anchor (192, 364); combat movement is supplied by the runtime. The twelve imported Unity portraits remain byte-identical to their credited source.

| Code | Used for | Source | License |
|---|---|---|---|
| mulberry32 PRNG | seeded RNG (`src/engine/rng.js`) | widely published public-domain snippet by Tommy Ettinger | Public domain / CC0 |

## Non-affiliation

AshenSpire is an original fan-inspired work. It contains no assets, music, text, or proper nouns from Elden Ring, and is not affiliated with, endorsed by, or sponsored by FromSoftware Inc. or Bandai Namco Entertainment. Elden Ring is a trademark of its respective owners.

## Painted combat effect sprites

The September 9 card-effect refresh adds 24 lossless transparent frames in `assets/combat-effects` for slash, shield bash, Starstone bolt and blood slash. Source: OpenAI built-in imagegen, with complete prompts and green-matte source plates in [art/card-effect-refresh-2026-09-09/sources.json](art/card-effect-refresh-2026-09-09/sources.json). Project-owned AI-generated artwork, CC0. Reproducible crop, matte extraction and export: `tools/card-effect-art-build.mjs`. The previous frames remain under `art/card-effect-refresh-2026-09-09/before` for visual comparison.

| Assets | Source | Rights |
|---|---|---|
| assets/combat-effects: 336 transparent frames (56 six-frame effects) for projectiles, guards, barriers, stances, auras, afflictions, healing, impact, melee trails and authored card schools | Project-generated with built-in OpenAI imagegen; six-frame source sheets and exact prompts in art/combat-effects-2026-09-07/six-frame-generation.json, guard-status-generation.json and integration-generation.json; exported by tools/combat-effects-ship.mjs | Project-owned AI-generated artwork, CC0 |
| assets/pose-effects: 144 transparent frames (24 six-frame sets) for subtle movement, contact, casting, barriers, status ticks and utility | Original vector recipes authored for this project in [pose-studio/new-effects.mjs](pose-studio/new-effects.mjs); rasterized to lossless WebP | Project-owned procedural artwork, CC0 |

# Combat readiness poses (2026-09-08)

Twelve original outfit pose illustrations generated with OpenAI imagegen for
AshenSpire, using the project's existing painted outfit art as references.
First-party source sheets: `art/readiness-poses/sources/`; transparent shipped
frames: `assets/readiness-poses/`. No external game artwork. Original procedural
diamond, constellation, and halo glows are authored in `paintedOutfits.js`.
Source: this repository; dedicated CC0-1.0 by the project for these new assets.

## Combat field backgrounds (2026-09-08)

Twenty original location paintings in five source sheets under
`art/environments/combat-fields/`, generated with built-in OpenAI imagegen using
the project's own regional concept boards. Runtime WebP atlases are encoded by
`tools/environment-art-build.mjs`. Prompt briefs and panel order are documented
beside the source sheets. Project-owned AI-generated artwork, CC0-1.0.

## Readiness transition sprites (2026-09-08)

Twelve additional project-owned CC0-1.0 pose illustrations created with the
built-in OpenAI imagegen tool from the readiness outfit references. First-party
sources: `art/readiness-poses/sources/*-transition.png`; exact prompts:
`art/readiness-poses/transition-generation.json`. Exported to transparent WebP
through `tools/readiness-poses-ship.mjs`.

## Map detail and engraving (2026-09-09)

Original square-world detail remaster: `art/environments/worlds/fractured-realm-square-detail.png`, generated with OpenAI imagegen from the project-owned original. Project-owned AI artwork, CC0-1.0. Geography retained, fine shapes redrawn; native output remains 1254px, not a 4K master. Original procedural parchment engraving: `src/ui/components/mapFog.js`, CC0-1.0. Source: this repository. Pyramid exports are derived by `tools/map-detail-build.mjs`.

## Title city and tower (2026-09-10)

`assets/bg/title-city-tower.webp` is original project-owned artwork generated
with OpenAI imagegen using the existing `bg_act1.webp` as a palette and mood
reference. It depicts a central stone spire above a medieval city in muted
umber and olive-gold haze. Exported at its native 1586 × 992 resolution as WebP,
quality 90. Used by the startup gate and title menu. No third-party asset
license is claimed.

Three review-only alternatives generated from the approved title artwork are
retained in `art/title-background-variations/`: River Citadel, Forgotten
Observatory, and Ashen Bastion. They use the same native resolution and WebP
export settings and are excluded from the runtime asset bundle.

## Tower entrance preview (2026-09-10)

The River Citadel unlit/lit pair and landscape/portrait entrance hall in
`assets/bg/` are project-owned artwork generated with OpenAI imagegen from
the River Citadel concept and its derived hall. Exported to WebP at quality
90. Prompt specifications and preview scope are in
`art/tower-entry-preview/README.md`. No third-party asset license is claimed.

`assets/bg/tower-city-background.webp` is a generated outdoor-only background
plate derived from the hall reference. The foreground retains the existing
hall paintings with project-authored SVG display masks. City brightness is
controlled independently from the doorway and sconces.

`assets/bg/tower-city-background-unlit.webp` is a generated lighting edit of
that city plate with artificial lights and their reflections removed, exported
to WebP at quality 90 for the menu's separate background layer.

### Greatsword outfit suites (2026-09-19)

Thirty-one original atlas edits generated with the built-in image_gen tool from the project's approved Reaver motion and existing class/outfit references. Full prompts and PNG masters are in `art/greatsword-outfits-2026-09-19/`; WebP exports cover 32 appearances including the unchanged approved Reaver. Three armor aliases reuse catalog-authorized artwork. No third-party downloads or asserted CC license.

## Sword and shield outfit suites (2026-09-19)

Thirty-two original transparent atlases and 32 aura-free Buff-pose edits generated with the built-in image_gen tool using the project's class/outfit references. Full prompts, PNG masters and adaptive extraction metadata are retained in `art/sword-shield-outfits-2026-09-19/`, including `prompts-no-aura.json`. The 512 runtime WebPs cover 32 appearances and 35 armor entries. Canonical right-sword/left-shield paintings are shared by reversed hand selectors; no separately painted hand swap is claimed. No third-party artwork was downloaded and no third-party license is claimed.

### Single-dagger class/outfit suite (2026-09-19)

Thirty-two transparent atlases generated with built-in image_gen from the project's approved class/outfit paintings, all following one Rogue single-dagger pose reference. Exact prompts, PNG masters, source/frame hashes and normalization records are in `art/dagger-outfits-2026-09-19/`. The 512 runtime WebPs cover 32 appearances and all 35 catalog armor entries. Artwork depicts one right-hand dagger with the left hand empty; no dual-dagger or reversed-hand coverage is claimed. Cast and Buff contain no baked aura or particles. No third-party artwork was downloaded and no third-party license is claimed.

### Shared armor inventory art (2026-09-19)
Six original illustrations generated with OpenAI built-in image generation for this project. Sources and exact prompts: art/inventory-webp-2026-09-19/. Runtime exports: assets/equipment/icon_wayfarerPlate.webp, icon_nightweave.webp, icon_riteVestments.webp, icon_gutterLeathers.webp, icon_straightSwordInventory2026.webp and icon_kiteShieldInventory2026.webp. No third-party asset license is claimed.

Sixteen class-specific shared-outfit atlases were generated with the same tool from the existing class paintings and approved armor references. Sources, prompts, normalization script and review sheet: art/class-outfit-sprites-2026-09-19/. Runtime exports: assets/painted-outfits/shared-*/. Each atlas contains eight poses; no third-party asset license is claimed.

## Playable legacy dungeon environments (2026-09-19)

Three maps and twelve original scene paintings generated with OpenAI imagegen
for AshenSpire. Runtime assets in `assets/environments/legacy/` use optimized
map WebPs and 24 lossless alpha floor/background plates. Original sources,
exact prompts, provenance, and extraction instructions are retained under
`art/webp-maps-2026-09-19/`. No third-party asset license is claimed.

## Twin-sword outfit suites (2026-09-19)

Thirty-two original transparent atlases generated with the built-in image_gen tool from project-owned class and armor references. Exact prompts, provenance, PNG masters, normalization metadata and the interactive review are retained in `art/twin-sword-reference-2026-09-19/`. The 512 runtime WebPs cover 32 appearances and 35 armor entries, with one shared motion and authored right Straight Sword / left Katana hands. No third-party artwork was downloaded and no third-party license is claimed.

## Unarmed physical outfit suites (2026-09-19)

Thirty-two original transparent atlases generated with built-in OpenAI image generation from the project's class/outfit paintings and one shared unarmed pose reference. Exact prompts and PNG masters are retained in `art/unarmed-reference-2026-09-19/`. The 512 runtime WebPs cover 32 appearances and all 35 armor entries, including three existing catalog art aliases. Both hands are empty; no effects are baked into these frames. No third-party artwork was downloaded and no third-party license is claimed.

## Bow attack outfit suites (2026-09-28)

Eight original transparent atlases generated with the built-in OpenAI image
generation tool from project-owned character and shortbow references. The PNG
masters, prompt, row mapping, and normalization script are retained in
`art/bow-attack-source/`. The 224 runtime WebP frames cover 32 appearances
and all 35 catalog armor entries. Left-hand bow selectors share the painted
right-facing choreography. No third-party artwork was downloaded and no
third-party license is claimed.

## Painted combat footer (2026-10-03)

The blank button plate, draw cradle, discarded-card cradle, potion tray and
joining rail were generated with OpenAI image generation from the approved
project-owned SP/mana style reference. Source PNGs, prompts, alpha crop receipts,
and deterministic WebP export are retained in `AshenSpire-art/art/footer-atelier/`.
Art PR #10 released these in `hd-assets-v8`, including transparent light twins.
The game draws all labels and live values separately; no third-party artwork
was downloaded and no third-party asset licence is claimed.

## Rendered music score (2026-09-26)

The recorded score is written as code. Each track is a list of notes in `music/score/<id>.mjs`, rendered offline by `node tools/score/render.mjs` on the synthesizer in `tools/score/synth.mjs` into `music/<context>/<id>.mp3`. Every instrument (strings, cello, wordless choir, organ, harp, bells, bowed metal, drones, taiko, frame drum) is synthesized from oscillators and noise: no samples, soundfonts or licensed music, and no AI music model. The two earlier AI-model recordings were removed on the owner's instruction (2026-09-26). No third-party asset licence is claimed.

## Recovered Reading Desk references (2026-10-03)

The existing project illustrations, card outline symbols and title-city backdrop
were recovered unchanged from the prior deck editor work. They are staged in
`docs/design/deck-editor/` as design references. The game resolves their matching
runtime card art from [AshenSpire-art hd-assets-v6](https://github.com/cehinds/AshenSpire-art/releases/tag/hd-assets-v6), with source and rights recorded in that release's CREDITS.md. Source paths,
source chat IDs and SHA-256 digests are retained in `provenance.json` there.
No new artwork or third-party license is claimed. The published v7 pack is pinned
and verified by the normal game build.

### Stamina orb and mana harness

`assets/ui/stamina-orb/`: original OpenAI imagegen artwork directed and approved by the project owner. Modular weathered metal harness, emerald stamina orb, green sigil, sapphire mana gem and dim spent gem. PNG masters, prompts and approved layout live in cehinds/AshenSpire-art under `art/ui/stamina-orb/`; high and light runtime images ship in `hd-assets-v7`.

## Approved illustrated card and scene components (art release v9)

| Asset path | Source | Rights |
| --- | --- | --- |
| `assets/player-polish/` | [Approved paintings and authored SVG kit](https://github.com/cehinds/AshenSpire-art/tree/main/art/player-polish-runtime), imported from the owner-approved JavaScript prototype | First-party OpenAI-generated paintings and project-authored SVGs; no third-party license claimed. |
| `assets/card-components/` | [Editable Card Studio masters and export hashes](https://github.com/cehinds/AshenSpire-art/tree/main/art/illustrated-card-components) | Original project-generated artwork and authored layers; lossless runtime derivatives; no third-party license claimed. |
| `assets/ui-components/` | [Approved Armoury and Menu layers](https://github.com/cehinds/AshenSpire-art/tree/main/art/illustrated-card-components) | Original project-generated artwork and authored layers; no third-party license claimed. |

The matching assets-mobile derivatives retain the same provenance and rights.

## Board fidelity correction components (2026-10-04)

`docs/design/board-fidelity-2026-10-04/` contains original OpenAI-generated
ability paintings and transparent class/equipment illustrations, plus native
project-authored card skins, menus and icons, reconstructed from the project's
original October 1 boards. Exact prompts, unchanged PNG masters and export
hashes are retained in the package. Existing fonts retain their OFL license.
This is design-source material; no external runtime art release is changed.
See the package's CREDITS.md and COVERAGE.md for provenance and review limits.

## Signature starter card paintings (2026-10-03)

Original Starstone Pebble, Urgent Heal, and Ambush illustrations generated with
OpenAI's built-in image generator for AshenSpire. Exact prompts, unchanged PNG
masters, export recipe and source/export hashes are preserved in
[the art source package](https://github.com/cehinds/AshenSpire-art/tree/main/art/starter-card-paintings-2026-10-03).
The 512px and 1024px WebPs under `assets/cards/` and their light twins share
this provenance. No third-party artwork was downloaded and no third-party
license is claimed.

## Runtime display export relocation (2026-10-25)

| Asset path | Source | Rights |
| --- | --- | --- |
| `assets-display/` — runtime display exports | Byte-preserved exported artwork in [AI-Art's immutable AshenSpire snapshot](https://github.com/cehinds/AI-Art/tree/59663d814b62ab96cb5309b4e0720cd871782ee1/common/assets-display); source and export hashes are retained in the library/runtime catalogs and the [preserved original game credits](https://github.com/cehinds/AI-Art/blob/e71ff1f23d95da84deede90907f2f28f7aedb55a/provenance/AshenSpire/CREDITS.md). | Reused/derived artwork retains the authorship, source and rights notices recorded here and in the linked provenance. No new licence is granted or inferred by relocation; unresolved provenance or rights gaps remain open. |

## Alternative combat collection (2026-10-06)

The 59 idle actor appearances and 69 scenery masters in
`docs/design/combat-depth-2026-10-05/` are original OpenAI image-generation
outputs for AshenSpire. This integration imports the reviewed package from
local source commit `41ae95ae42cce66e56805cc35ae1903a92a4d5a5`.
Exact prompts, PNG source hashes and generation receipts remain in that package.
`tools/alternative-art-build.py` verifies the selected source hashes and produces
branch-owned desktop and phone WebPs under `assets-alternative/`, with lossless
alpha and export hashes in `src/ui/alternativeArtCatalog.js`. No third-party
license is claimed. This uses the existing alternative art pack/inline loader;
it does not change the shared external art release.

### Alternative animation authoring studies

`pose-studio/renewal/` contains first-party paintings generated and edited with
OpenAI's built-in image generation tool from the project's own class references.
The Reaver/sword, Rogue/twin-dagger, Starseer/staff and Herald/sword-and-shield
studies retain their source sheets, prompts, hashes and normalization recipes.
Herald hand corrections are recorded in `herald/source/handedness-prompts.json`.
The base strike/defense/power pass adds Reaver's full cape and class defense
sheets; prompts are in `source/base-action-prompts.json` and each class retains
its `source/base-normalization.json` recipe.
These are authoring assets with empty gameplay bindings; no third-party artwork
was downloaded and no third-party license is claimed.

### Alternative held stance studies (2026-10-07)

`pose-studio/stances/` preserves four base-player stance sheets generated with
OpenAI's built-in image generator from the project's own rear character
references, exact prompts, source hashes, normalization recipes and portable
authoring projects. Enemy held frames reuse the project's existing attack,
guard and buff paintings and retain their original provenance; these are
adaptations rather than newly painted enemy art. This package is authoring
material with a separate integration seam and empty gameplay bindings.
Other canonical armour cells remain explicitly unpainted. No third-party
artwork was downloaded and no third-party license is claimed.

`pose-studio/stances/options-20261008/` adds twelve first-party ImageGen
comparison paintings containing sixty stance candidates for owner selection.
The exact prompts and reference identities are retained in its manifest.
The PNG paintings are unchanged originals; native HTML labels and CSS cell
views support review. No candidate is promoted into a runtime asset by this
selection package.
### Alternative class card actions (2026-10-07)

The 90 original poses under `pose-studio/renewal/cards/` were generated and
edited with OpenAI image generation from the project's own class references.
[Source provenance and exact prompts](pose-studio/renewal/cards/source-provenance.json)
and each class's normalization recipe accompany the PNG sheets. Starseer's
casting layout repair is recorded beside its source sheet. The reproducible
512px/256px WebPs are copied into the branch-owned `assets-alternative/` pack;
`src/content/alternativeCardAnimations.js` records their hashes. These assets
power alternative combat and the authoring preview. No third-party artwork
was downloaded and no third-party license is claimed.

### Owner-selected alternative held stances (2026-10-08)

The twelve owner selections in
`pose-studio/stances/options-20261008/selections.json` are exported unchanged
from the first-party paintings above into `assets-alternative/stances/`.
The selection receipt records the original viewports and source hashes;
`src/content/alternativeSelectedStances.js` records registration and Full/Lite
hashes. `tools/alternative-selected-stances-export.mjs` reproduces the browser
Canvas normalization. Four embedded Sprite Workshop projects accompany the
exports under `pose-studio/stances/selected-projects/`. No new third-party
artwork or license is introduced by this integration.

## Enemy expansion, 2026-10-09

The 33 enemy pose sets under `assets/enemy-poses/expansion/` are first-party
AI-generated artwork made with OpenAI image generation from the project's
existing enemy references and the owner's supplied facing references. Source
sheets, recorded prompts, corrections and the Sprite Workshop rebuild recipe are
maintained in [AshenSpire-art](https://github.com/cehinds/AshenSpire-art), under
`art/enemy-expansion-2026-10-09/`. No third-party or Creative Commons licence is
asserted for these generated paintings. Known visual and design deviations are
recorded in `docs/ai/ENEMY-SPRITE-HANDOFF-2026-10-09.md`.

### Reviewed default-outfit player attacks (2026-10-09)

Original OpenAI-generated paintings and reused first-party AshenSpire poses power
32 four-phase attack sequences for Reaver, Starseer, Herald and Rogue.
[Retained PNGs, prompts and review provenance](https://github.com/cehinds/AshenSpire-art/tree/main/art/player-attacks-2026-10-09)
identify each source and reused pose. Runtime exports live under
`assets/animations/player-attacks/`; light twins follow the art repository policy.
The four provisional spear sequences are excluded. No third-party artwork was
downloaded and no third-party license is claimed.

### Selected counter and sweep clips (2026-10-09)

Eight owner selections retain their transparent PNGs, generated source sheets and
exact prompts, authored SVG effects, editable Sprite Workshop projects and playback
preview in [the art source package](https://github.com/cehinds/AshenSpire-art/tree/main/art/player-counter-sweep-2026-10-09).
Option 01 reuses existing first-party card paintings; other selected variants use
OpenAI image generation. Separate steel, arcane staff, gold palm and paired dagger
effects follow the attack and recovery. The pinned art release ships
`assets/animations/player-counter-sweep/`. No third-party artwork was downloaded
and no third-party license is claimed.

### Original character-creation feat emblems (2026-10-12)

The layered ornate feat emblems are reused first-party OpenAI-generated artwork
from the approved [Character Creation concept](https://github.com/cehinds/AshenSpire/tree/7602ec929/tools/hud-component-studio/projects/character-creation/assets).
No new generation, third-party artwork or Creative Commons license is introduced.
Separate transparent PNG layers, exact geometry and reproducible 420×468 composites
are staged for intake into cehinds/AshenSpire-art and preserved on branch
`worker/updateCharacterCreation/ornate-art-preview`. The game release pin remains unchanged.

## Layered map design and prop wireframes

The original technical illustrations, editable SVG wireframes, and 24 transparent prop-placeholder PNGs in [the map art handoff](docs/design/improve-map-battlefield-art/HANDOFF.md) were authored with Codex under human direction. They are documentation and integration prototypes, not registered production paintings. Their source is the adjacent generator scripts and prop definitions. No third-party artwork or licence is claimed.

Source-art paths in the sections below are relative to the [dedicated art repository](https://github.com/cehinds/AshenSpire-art/tree/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts). Original PNGs, editable JSON, prompts and reviews are retained there; the game keeps only runtime exports.

### Map and battlefield draft paintings (2026-10-17)

Eight original OpenAI-generated paintings under user direction are retained in the dedicated art repository under `art/map-battlefield-drafts/batch-01/`.
Each source has its exact generation prompt and provenance; the readable manifest
records dimensions, hashes and review limitations. The scene preview composites
three unchanged source PNGs. These are unregistered drafts pending palette, alpha,
canvas and production-intake review. No third-party artwork or license is claimed.

### Map and battlefield draft paintings — batch 02 (2026-10-17)

Ten additional original OpenAI-generated paintings are retained in the dedicated art repository under `art/map-battlefield-drafts/batch-02/`:
six map props, three night forest layers and one misty forest background.
Source PNGs, exact prompts, reference provenance, hashes and review limitations
are retained together. Browser-rendered previews use the editable composition
recipe and preserve the original source pixels. These remain unregistered drafts;
no third-party artwork or license is claimed.

### Map and battlefield draft paintings — batch 03 (2026-10-17)

Eight original OpenAI-generated paintings in
`art/map-battlefield-drafts/batch-03/` add four travel landmarks, separate misty
tent and arch props, and two ground variants. Exact prompts, source outputs,
reference provenance and draft QA are retained. Editable preview recipes reuse
the batch02 misty sky. Sources remain unregistered on the art feature branch;
no third-party artwork or license is claimed.

### Map atmosphere layers — batch 04 (2026-10-17)

Original editable vector illustrations provide eight translucent color filters,
three seamless particle patterns and an oversized neutral fog field in
`art/map-battlefield-drafts/batch-04-atmosphere/`. Browser exports, deterministic
source scripts and pixel/coverage checks are retained. Two lightning frames and
one alternate fog texture are original OpenAI-generated paintings with exact
prompts and provenance. Composition stills and a motion video preserve source
assets and demonstrate editable placement/timing. These remain unregistered art
feature drafts; no third-party artwork or license is claimed.

### Regional map and battlefield paintings — batch 05 (2026-10-17)

Thirty-two original OpenAI-generated drafts in
`art/map-battlefield-drafts/batch-05-regions/` provide twelve grounds, twelve
independent props and eight backdrops. Existing first-party regional map/combat
art informed their palettes and materials; exact prompts and reference paths
are retained with source hashes and measured dimensions. Browser previews
compose unchanged sources using editable placement and crop recipes. Candidate
location mappings preserve the existing presentation profile assignments. These
remain unregistered feature-branch art; no third-party artwork or license is claimed.

### Settlement and regional floor paintings — batch 06 (2026-10-17)

Seventeen original OpenAI-generated drafts in
`art/map-battlefield-drafts/batch-06-settlements/` add eleven grounds, five
independent regional buildings and a frozen-inlet backdrop. Existing first-party
map art and earlier regional drafts informed the palette and material direction.
Exact prompts, reference paths, original outputs, measured dimensions and hashes
are retained. Browser previews combine these unchanged sources with earlier
backdrops and accents through editable recipes. The source library remains
unregistered feature-branch art; no third-party artwork or license is claimed.

### Hex world authoring module (2026-10-17)

The JSON templates, connected example tiles, schemas and editable SVG overview in
`art/map-battlefield-drafts/hex-world-module/` were authored with Codex under human
direction. The diagram's PNG is a browser rendering of its adjacent SVG. Existing
first-party draft paintings and technical map icons are referenced without new
image generation or changes to their source files. This remains a proposal module
with no production world bindings. No third-party artwork or license is claimed.

The map-component catalog sheet in the same module is a browser composition of
39 existing first-party map icon variants, indexed into 25 object types. Its
adjacent render script and JSON mappings preserve the original PNG sources.
No additional painted artwork was generated for this catalog update.

The hex-generation compatibility diagram is an original technical SVG authored
from the module's generated topology data; its PNG is a browser rendering of that
SVG. Edge profiles, templates and matching code introduce no third-party artwork.

### Consistent painted map-icon collection — batch 07 (2026-10-17)

Twenty-five original OpenAI-generated transparent map-icon drafts in
`art/map-battlefield-drafts/batch-07-map-icons/` use a shared first-party art brief
for camera, palette, materials and lighting. Exact prompts, generated source paths,
source hashes and measured dimensions are retained with each icon. PNG sources
are copied unchanged; browser sheets demonstrate the collection and small-size
contrast. Earlier technical and painted variants remain indexed as inactive
history. These are unregistered feature-branch drafts; no third-party artwork or
license is claimed.

### Shared component art direction and corrections — batch 08 (2026-10-17)

Four original OpenAI-generated edits in
`art/map-battlefield-drafts/batch-08-style-alignment/` correct a frozen ground,
daylight forest backdrop and two lightning frames using existing first-party
references. Exact prompts, references, original outputs, hashes and measured
native dimensions are retained. Sources are copied unchanged; browser sheets
compose them for review. The adjacent `style-system/` JSON modules document a
shared art direction, per-role profiles and hash-bound visual reviews for all
retained component families. Earlier outliers remain indexed as history.
These are unregistered feature drafts; no third-party artwork or license is claimed.

### Mountain and biome architecture paintings — batch 09 (2026-10-17)

Forty-five original OpenAI-generated source paintings in
`art/map-battlefield-drafts/batch-09-biome-architecture/` add transparent near and
faded distant mountain props, desert/jungle/snowy architecture, streets, dungeon
entrances/floors/interiors, and painted daylight/rain/night environment variants.
Exact prompts, original generated source paths, native dimensions and hashes are
retained. PNGs remain byte-identical copies of tool outputs. Browser review sheets
compose the original paintings with earlier first-party weather/filter layers.
Editable JSON records responsive placement and any preview ambient grading;
neutral city/castle/entrance props are not claimed as painted night relights.
These remain unregistered feature-branch drafts; no third-party artwork or
license is claimed.

### Close-location layered paintings — batch 10 (2026-10-17)

Eighty-six original OpenAI image_gen paintings in
`art/map-battlefield-drafts/batch-10-location-streets/` provide 25 opaque
backdrops, 19 transparent ground planes and 42 transparent nearby props.
Exact prompts, original generated output paths, native dimensions and SHA-256
records accompany unchanged source PNGs. Hash-bound reviews are indexed in
`style-system/audit-location-streets.json`. The [editable modules](https://github.com/cehinds/AshenSpire-art/blob/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts/batch-10-location-streets/modules/index.json)
define 28 layered scenes and [12 Crownfall intro-map art candidates](https://github.com/cehinds/AshenSpire-art/blob/54a0a2374d138af7b51da985b6e1055d0d87bacb/art/map-battlefield-drafts/batch-10-location-streets/modules/intro-map.json).
Preview crops and declared viewport-edge prop framing do not alter source files.
These remain unregistered feature-branch drafts; no third-party artwork or
license is claimed.

### Separate throne-room floor decoration (2026-10-17)

One original OpenAI image_gen transparent rug PNG in `art/map-battlefield-drafts/batch-11-floor-props/`, with exact prompt, native1672×941 dimensions, original output path and SHA-256 provenance. Original bytes preserved. The recipe combines existing bare ground, separate throne, room backdrop and independent translucent day/night filters. No production binding or third-party artwork is claimed.

### Runtime layered environment exports (2026-10-17)

`assets-display/layered/` contains95 native-size WebP derivatives of the reviewed original PNG components in `art/map-battlefield-drafts/`. Source paths and SHA-256 hashes, encoded hashes and dimensions are recorded in its manifest. `tools/layered-environment-build.mjs` uses Sharp/libwebp to encode these separate layers without resizing. They introduce no third-party artwork; original AI-generated source provenance remains alongside the PNGs.

### Layered card-art runtime cutouts (2026-10-18)

The 44 PNGs in `assets-display/card-cutouts/` are byte-for-byte exports of
first-party OpenAI-generated and reconstructed components approved in the
[card-art proposal library](docs/design/new-card-art/README.md).
[Runtime JSON](asset-data/card-art/layered-runtime.json) records each source
reference and SHA-256; the proposal manifest records the original generation
and extraction provenance. The implementation adds no third-party artwork
and claims no third-party license. Scepters, ethereal outlines, objects,
backgrounds and effects remain separate components.

### Reviewed card-art cutouts (2026-10-30)

The 73 additional status/mineral cutouts reuse existing project proposal PNGs byte-for-byte. Source URLs, SHA-256 hashes and original component labels are recorded in `asset-data/card-art/reviewed-library.json` and [AI-Art provenance](https://github.com/cehinds/AI-Art/blob/ashenspire-hd-assets-v25/provenance/AshenSpire/reviewed-card-cutouts.json). Existing authorship and unresolved provenance remain unchanged; reuse does not establish a new license.

The default physical Skill object, `assets-display/card-cutouts/skill.object.png`, is first-party artwork generated with OpenAI image generation and selected by the project owner. The game uses the approved PNG bytes. The SHA-256 is recorded in [the reviewed card-art library](asset-data/card-art/reviewed-library.json).

The stat modifier cutouts at `assets-display/card-cutouts/stat.*.png` are project-directed OpenAI ImageGen artwork selected by the project owner. The game uses the original transparent PNG bytes. The [reviewed card-art library](asset-data/card-art/reviewed-library.json) records their dimensions and SHA-256 hashes. AI-Art records the generation provenance in `provenance/AshenSpire/stat-buff-cutouts.json`.

### Recipient impact, casting and reaction sprites (2026-11-18)

| Asset path | Source | Rights |
| --- | --- | --- |
| `assets/recipient-effects/` | Original OpenAI ImageGen pixel effects under human direction; [v27 provenance and SHA-256 catalog](https://github.com/cehinds/AI-Art/tree/ashenspire-hd-assets-v27/provenance/recipient-effects/v5) retain source PNGs, prompts and extraction records for all 35 strips. | Project-directed AI-generated artwork; no third-party artwork or license claimed. |

Original pixel effects generated with OpenAI ImageGen under human direction.
The 35 runtime strips use `assets/recipient-effects/v5/*.png` in both art tiers.
[AI-Art PR #4](https://github.com/cehinds/AI-Art/pull/4) retains the original raw
PNGs, exact generation prompts, extraction scripts and SHA-256 catalog under
`provenance/recipient-effects/v5/`. The [recipient-effect guide](docs/RECIPIENT-EFFECTS.md)
documents local export and preview. No third-party artwork or license is claimed;
art publication and release pinning are separate. The current pin uses the
[published v29 art release](https://github.com/cehinds/AI-Art/releases/tag/ashenspire-hd-assets-v29),
which retains these reviewed strips and their provenance. Debug SVG marks are authored
game code. Ward and Evade reuse each affected actor's existing artwork and
attribution rather than the demonstration silhouette sprite.
