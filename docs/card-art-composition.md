# Simple card art composition

## Procedural Simple mode

Simple is the default, including existing saved Simple preferences. Its pure
`proceduralCardArt({type, tags, rank}, {registries})` factory selects only from
the shipped 28 compositions, 44 base PNGs and 108 reviewed PNG/template pool,
plus the approved default physical Skill object, the pinned spear cutout and
existing shortbow artwork for physical range.
It never routes by card ID, name, equipment profile, costs or effects. Semantic
templates are indexed once; a bounded cache uses canonical sorted/deduplicated
tags, type and rank. Returned recipes and their nested transforms are frozen.

An explicit physical/spell camp is required. Maneuver tags override type;
attack, smash, counter, evade, sweep, defend, skill and power are supported,
including defense/evasion aliases. Explicit element wins over school and then
damage tags; aliases deduplicate before combining canonical elements. Blood is also supported; its foreground uses the approved Force template.
Cast/projectile delivery selects approved elemental projectiles; explicit melee
retains the ethereal weapon. Physical attack, smash, sweep and counter use a spear
for `range:reach` and a bow for ranged delivery or `range:ranged`; Ranged wins
over Reach. Explicit melee delivery suppresses compatibility projectile aliases.
The chosen weapon participates in the semantic cache. Counter keeps its shield;
un-ranged physical and all magical Counters paint the approved hammer in front
with the same geometry. Range-tagged physical Counters replace only that foreground
weapon. Magical elements and statuses retain their own backgrounds and cues. Evade
uses the approved feather. Utility effect tags select healing, draw and cleanse
objects. A physical Skill with no utility or approved status object uses the
static cutout placed by `proceduralObjects.skill` in the reviewed library.
Status tags select approved PNG marks/glows (a restrained approved
generic cue for other registered statuses). Action plus element and statuses
never exceeds four visual identities.

In Score Studio, open **Game content → Card art by tag** and select a status
treatment to edit its back, focal and front cutouts. Each layer has its own
scale, offset, rotation, opacity, blend mode and lighting filter.
`games/ashenspire/content/balanceCardArt.json` stores the recipes under `statusTreatments`.
A focal cutout in the recipe takes precedence over the object in `statusSymbols`.
A status with only an object assignment still paints that single cutout.

Simple places the three layers together. When a status supplies a Skill’s main
object, the back layer sits in the aura band and the front layer paints above
the focal cutout. When another action, status or utility supplies the main
object, the three layers occupy one status mark position. The focal mark keeps
its configured opacity across ranks. Rank adjusts the decorative layers.
Each painted status consumes one of the card’s four visual identities.

Starstone Charge places a crystal between orbital haze and a glow. Vulnerable
paints a fractured surface beneath a pink-red reticle and the Weak mark.
Insanity offsets Decoy and Confused glows beneath the Confused mark. Ward
rotates the Astral Armor glow and mark through 180 degrees to make a dome over
orbital haze. Shock forks two blue Lightning projectiles at different angles
over a Paralysis spark. Waxing Moon layers orbital haze with the Sleep glow
and mark. The [tag art inventory](card-art-tag-gaps.md) lists the three source
assets and coverage for each.

A specific Attack, Smash, Sweep, Defend, Counter or Evade silhouette wins
first, including a weapon or staff for a spell attack. Counter keeps its shield
and foreground weapon as one stance assembly. Otherwise, a supported secondary
effect object wins over a main effect object. A card with neither uses its
existing Skill or generic spell art. The reviewed library config ranks stat,
utility and status objects within each effect group.

Stat modifier tags use `buff:<stat>` or `debuff:<stat>`. Within the same
effect group, the reviewed library tries HP, MP, SP, Damage, Poise, Hand Size,
STR, DEX, CON, INT, WIS, Gold and XP in that order. A stat without a registered
cutout falls through. Presentation-only tags can specify `main:` or
`secondary:` before the complete tag, for example `secondary:buff:str`.
An unscoped tag defaults to main when it has no matching secondary effect.

Effect roles follow the current resolved definition and prepared combat effects.
An authored main visual focus or matching explicit utility takes precedence
when classifying a main effect. Otherwise, the primary ranked effect is main,
or the first eligible effect if none can be ranked. Linked effects inherit the
role of the calling effect, and combo riders count as secondary. Existing
utility and registered status symbols qualify as objects. A heal can select its
utility art and ordinary resource gains do not qualify as stat modifiers.

A stat object uses its original cutout with a light interior tint and a stronger
soft tint along its edges. The chosen stat still contributes centered green up
or red down chevrons when a stance or another effect supplies the object. If the
chosen stat has both directions, both chevron sets are centered as a group and
the object tint and aura are neutral. Art paints from back to front in the
configured order of background, chevrons, aura, object, effects and projectiles,
with card UI above the artwork.

The hand refresh recomputes the choice as effective cards change. A weapon
range change can switch the weapon and its aura silhouette while the centered
chevrons and compatible effects stay in place.

`PROCEDURAL_BACKGROUND_COLORS` maps element identities to background hue and
saturation. Explicit element wins over the camp: physical cards without an
element keep neutral gray smoke, while non-elemental magic defaults to Force blue.
Explicit Force and Blood are red; untyped magic remains blue with a distinct cache identity. Fire uses the approved orange-brown (#88552f), Earth a muted brown (#705440), Lightning yellow, Alteration green, Frost pale blue
with white highlights, Psychic violet, Divine warm ivory/gold, Necrotic purple,
and Wind pale teal. Fire + Frost is purple (#9455c7), and Lightning + Alteration lime (#9aca35). Other combinations equally average the sRGB palette channels after alias deduplication and canonical sorting. All elements contribute to the background; at most two elemental PNG cues and one status cue accompany the action for mixed identities. The first canonical element selects the foreground template, retaining stable weapon geometry across tag order and ranks. Invalid explicit element/school tags fail safely; physical damage tags do not suppress recognized elemental damage tags. The builder includes Blood in its element selector; its additional-tag field accepts mixed elements. Weapons use a contrasting pale ivory 0.9px outline; shields, books and the Evade feather retain their thin warm gold outline. Existing sprite filters are preserved. The spear is enlarged to a 548px square for main weapons and 459px for Counter; its measured alpha bounds keep the full tip and handle inside the stage. Bow scale is unchanged. Physical Sweep rotates its two separate slash arc PNGs +90 degrees to follow the fixed scythe blade; the combined magical scythe PNG is unchanged. Status glow/mark PNGs paint above the entire weapon and shield assembly. Their cloned base opacity is multiplied by 1.3 and capped at 0.65 before rank intensity is applied, retaining rank variation and the approved catalog unchanged. Burn and other statuses retain their PNG effects but never
override the background element or category color. CSS
`mix-blend-mode:color` preserves the original background PNG's per-pixel
luminosity, texture and lighting instead of adding a translucent flat wash.
The treatment paints before the component stacking context, inside the isolated
artwork well; weapons, shields and effects keep their original colors. Native
cards, deck thumbnails, row lists and the builder share this renderer. Rank
changes decorative intensity only. Reviewed and Legacy art retain their
existing colors and counter placement.

Ranks 1, 3 and 5 change actual decorative PNG opacity without changing weapon
geometry or recoloring art. Higher ranks retain rank-5 decorative intensity.
Invalid ranks become 1. The definition adapter prefers live resolved rank,
then zero-based abilityRank plus one, before reference rank; abilityRank 0 is
explicitly the first visual rank. This affects presentation only.

`proceduralDefinitionArt` adapts definitions without explicit `cardTags` by
reading their declared utility and status effects and attack damage. Explicit
tags select the base art. Effective stat modifiers and applied or built-up
statuses with a Studio treatment or object assignment can also contribute their layers.
Simple resolves before dedicated or curated ID-based art. Reviewed
retains the earlier curated ID snapshots and compatibility formula; Legacy
retains the original illustrations and outline chain. Custom component
appearance overrides still apply afterward. Any failed component abandons
the whole assembly and follows the existing Legacy/outline fallback.

## Applied card-art review

The approved review assigns layered art to all 175 current card IDs without a
dedicated illustration (the 19 theme G cards of the 2026-11-17 playtest reuse an
approved recipe of the same kind unchanged). `asset-data/card-art/reviewed-library.json` is the
editable approval snapshot: it retains the source combat tags, chosen rule,
up to four visual cues, source references and every independent layer transform.
`node tools/export-reviewed-card-art.mjs` compiles it into the runtime module;
`--check` verifies reproducibility. These are approved results of the tag formula,
not new combat rules. New cards still use the live formula below until reviewed.
Rank variants share their approved base artwork.

### Effect layers (`fx:` tags)

Every presentation `fx:` tag (`games/ashenspire/content/nodes.csv`) other than `fx:heal` and
`fx:cleanse`, which select utility objects, has one effect layer in the library's
`effectLayers` table: an already-approved PNG (a status mark, a symbol or an effect
cutout), placed in one shared upper-right slot, screened at 0.42 opacity. The exporter
compiles each like a recipe layer into `reviewedCardArtCatalog.effectLayers`
(sprite id `fx-<name>`). Procedural Simple art paints at most one, above the weapon
and status cues, only while action, elements and statuses leave a visual identity
free (four in all); it joins the semantic cache key and `visualCues`, and rank
scales its opacity like the other decorative layers. Adding a tag's layer is a row in
that table plus `node tools/export-reviewed-card-art.mjs`; no PNG is repainted.

`playingCardArt` selects these recipes only in Reviewed mode, for reviewed cards
without dedicated art and without equipment profiles. Existing dedicated-art
routing and Legacy mode retain their previous behavior. Approved compositions
already contain their effect PNGs, so the renderer does not add duplicate motifs.
The cutouts include cleansing fire, floating spell projectiles, the earth pebble,
separate counter sword/shield, and status objects with independent marks/glows.
Some status symbols intentionally reuse an existing visual proxy; this does not
alias the corresponding gameplay statuses.

Open [Card art review](card-art-review.html) through `tools/serve.mjs` to see the
checkbox list, standalone art, linked component PNGs and the actual game card.
Position, size, rotation and opacity controls update both previews. JSON export
includes edits and the checklist; PNG export composites the selected artwork.
Changes stay in the browser session until exported. The exported runtime catalog
contains numeric transforms, affine matrices and CSS for each component; the
authoring snapshot remains the reviewed source of truth.
To apply a downloaded placement edit, run
`node tools/export-reviewed-card-art.mjs --import <exported-json-path>`.
The importer preserves component identities and rejects invalid transforms.

The 73 additional PNGs are byte-identical exports of existing proposal assets in
AI-Art. Their original URLs and hashes remain in the source JSON and the art
repository's `provenance/AshenSpire/reviewed-card-cutouts.json`.

## Original general-purpose formula

Simple artwork now renders the approved revision-14 cutouts as independent PNG layers. Card frames, titles, rules, combat definitions and Legacy artwork are unchanged. Full cards and deck-editor thumbnails use the same composition resolver.

## Authoring and runtime data

Edit `asset-data/card-art/layered-selection.json` to choose approved composition codes for combat identities. Run:

```
node tools/attic/export-layered-card-art.mjs
node tools/attic/export-layered-card-art.mjs --check
```

The exporter selects 28 compositions and 44 component PNGs from `docs/design/new-card-art/cutout-manifest.json`, verifies their hashes, and copies them unchanged into `assets-display/card-cutouts/`. It writes the readable `asset-data/card-art/layered-runtime.json` and its synchronous browser-module twin, `src/content/layeredCardArt.generated.js`. The full proposal library stays separate from the runtime subset.

Each JSON asset includes its PNG reference, dimensions, hash, source references, anchors and default transform. Each composition layer includes numeric position, size, rotation, opacity, scale, resolved affine matrix, CSS, z-order and any scepter attachment. Geometry is resolved with the proposal viewer's shared layer math at export time. No image is flattened or recolored. Zero is a real choice: `Y00` means the blue sword on the amber scepter.

| Resolved identity | Runtime art |
| --- | --- |
| Physical Attack | O00 sword |
| Physical Smash | O11 hammer |
| Physical Sweep | L40 scythe |
| Physical Defend | O44 shield, secondary sword hidden |
| Physical Counter | O44 shield and separate sword |
| Spell melee Attack / Smash / Sweep / Defend | Y00 / Y01 / Y02 / Y04, or their pale mint equivalents |
| Spell Attack with projectile/ranged delivery | Z00–Z09; elemental projectile plus separate amber scepter |
| Utility removing a status from self | H00 cleansing fire |
| Utility draw / retain / reshuffle | F00 cards |
| Utility heal | G00 leaf |
| Other spell utility | I00 spellbook |

All ten approved ethereal weapon/color combinations remain in the runtime JSON, including the scimitar. The melee mapping can select any of the five digit choices without regenerating art. Earth, alteration, necrotic and wind choose pale mint; the other schools use blue. All ten element projectiles are supported. Spell Counter and Evade retain the prior Simple bases until a matching cutout assembly is approved. Other unsupported identities retain Legacy; this pass does not invent additional status, power or consumable object art.

## Retained compatibility selection and shared rendering

The following selection rules describe the retained `simpleCardArt` compatibility resolver. Default procedural Simple mode uses the multi-element rules above: recognized elemental damage tags combine even alongside physical damage types, while invalid explicit element/school tags fail safely.

`simpleCardArt(def, {ref, registries, large, variant})` accepts an already-resolved definition. Identity follows `cardTags ?? tags ?? activeRegistryJunction`. Explicit empty tags are authoritative. Conflicting camps/maneuvers fall back; names and profile IDs never guess a weapon. Cast skills/powers use utility objects; explicit maneuvers still take precedence. A legacy Attack type with an authored camp and no explicit maneuver remains Attack. An evade payload or direct `dodgeRoll` selects Evade; a block effect alone does not.

Elements resolve from `element:`, then `school:`, then a single authored damage identity. Mixed damage does not imply an element. Presentation aliases remain `alternation → alteration`, `illusion → psychic`, `decay → necrotic`, `cold → frost`, `holy/sacred → divine`, and `arcane → force`. Unknown magical schools use force. These themes introduce no combat schools or mechanics.

The result retains `kind: 'simple'`, `path`, `fit`, `position`, `category`, `maneuver`, `element`, `statuses` and `layers`, and adds `componentArt` when an approved assembly exists. `path` is its background PNG. `cardArtLayersHtml` renders the remaining cutouts in a uniformly scaled 512×640 stage, centered inside the clipped artwork well. Backgrounds cover the well; the stage fits inside it, preserving the weapon axis at every aspect ratio. All layers are decorative and ignore pointer input.

Each melee projection uses `V.object.0`, exactly 152.95×152.95 in composition space, on its approved shaft axis. The foreground weapon stays separate; blue opacity is 0.4 and pale mint is 0.2. Existing element/status perimeter accents remain until dedicated status PNGs are approved. An action plus its element and at most two statuses uses at most four visual identities; unthemed physical actions may show three statuses. Statuses remain registry-scoped, deduplicated, deterministic and presentation-only.

If the background **or any cutout** fails, the whole assembly falls back to retained art, then outlines. Removing all overlays prevents orphaned glow/scepter layers. Switching Display → Card artwork refreshes mounted cards and deck thumbnails. Existing 1–5 variant overrides apply to retained flat bases; approved physical objects remain stable across cards.

## Packaging and verification

The existing branch-owned art path adds the hash-verified PNGs to the common pack through `tools/card-cutout-assets.mjs`; both light and high builds share the same cutouts. The portable build inlines the same bytes through `cardCutoutUrl`, while web builds resolve them through `assetUrl`. Neither build depends on hosting proposal pages or fetching the runtime JSON asynchronously. The pinned external art release remains unchanged.

The [runtime preview](preview/layered-card-art/index.html) exercises production card rendering and shows all ten ethereal assemblies. Tests cover selection, real cleansing/healing cards, strict tag precedence, transform fidelity, common-pack membership, status limits and component failure. Browser captures cover desktop, mobile, wide and tablet; the preview also checks Simple/Legacy switching and a deliberately failed component.
