# RPG card art library

The library contains 60 editable compositions made from transparent game artwork. The [gallery](qa/rpg-art-library/index.html) shows every entry at 90 and 28 pixels.

| Icons | Supporting layers | Effects |
| --- | --- | --- |
| Health | Circular halo | Healing pulse |
| Mana | Runic ring | Mana surge |
| Stamina | Orbital trail | Stamina rush |
| Sword | Crossed blades | Flame burst |
| Shield | Shield silhouette | Frost burst |
| Bow | Open pages | Lightning arc |
| Spellbook | Arrow cluster | Poison cloud |
| Potion | Potion mist | Bleeding drops |
| Gold | Coin scatter | Necrotic decay |
| Experience | Star cluster | Holy radiance |
| Strength | Impact rays | Arcane discharge |
| Agility | Motion streaks | Psychic distortion |
| Endurance | Stone fragments | Wind gust |
| Wisdom | Eye-shaped aura | Earth impact |
| Perception | Target reticle | Barrier shimmer |
| Fire | Ember field | Barrier fracture |
| Ice | Crystal shards | Cleansing flare |
| Lightning | Branching sparks | Stealth fade |
| Poison | Dripping streaks | Summoning swirl |
| Moon | Crescent arc | Power charge |

## Using the art

- In Score Studio, open **Cards → Design**, select an artwork row and choose an entry under **Icons**, **Supporting layers** or **Effects**. Individual cutouts are also available. Use **File → Save** to persist per-card artwork and trim choices.
- To reuse an overlay across cards, open **Art & Layers**, select **Cards**, add a layer and set its match to a tag, applied status, card type or all cards. Choose an asset, position, scale, opacity and blend. **Save Layers to Repo** rebuilds the game’s global rules. Simple artwork paints matching overlays in order of increasing z-index. The shipped rule list starts empty. The existing global card modes both stack matched overlays.
- Edit a recipe in the content editor’s **Card art library** section. A composition can use a back, focal and front cutout. Its tags describe its subject for the editor. A card gets the composition when an art row, status treatment or global rule selects it.
- In **Cards → Design → Card trim**, choose a finish by name and theme. Use **File → Save** to keep it on that card, or select **Original frame** to clear it. The tags describe each finish for manual selection.

## Metallic card trims

All fifteen finishes have a beveled rim, raised ornament and cut jewel. The upper-left opening leaves space for the cost ribbon.

| Trim | Finish | Associated tags |
| --- | --- | --- |
| Runesilver | Lavender silver | Arcane |
| Sunburst | Antique gold | Divine |
| Briarleaf | Moss green | Nature |
| Gravebarb | Smoked violet | Necrotic |
| Ironbound | Gunmetal | Martial |
| Ember Copper | Warm copper | Fire, Burn |
| Crimson Steel | Crimson steel | Blood, Bleed |
| Rime Silver | Icy silver | Frost, Cold |
| Storm Cobalt | Cobalt blue | Lightning, Shock |
| Viper Brass | Yellow-green brass | Poison, Venom |
| Mirage Rose Gold | Rose gold | Psychic, Illusion |
| Umbral Blacksteel | Blackened steel | Shadow, Concealed |
| Pearl Silver | Pearl silver | Radiant, Cleanse |
| Tideworn Verdigris | Teal patina | Tide Sigil |
| Bedrock Bronze | Earthen bronze | Earth, Grounded |

To change a finish for every card that uses it, open **Rules → Card trim designs**, edit the catalog entry and select **Save**. The card stores the trim ID, so updated colors also appear on cards that already use it.

[Icon sheet](qa/rpg-art-library/icon-sheet.png) · [Layer sheet](qa/rpg-art-library/layer-sheet.png) · [Effect sheet](qa/rpg-art-library/effect-sheet.png)

[Fifteen trims on desktop](qa/rpg-art-library/metal-trims-desktop.webp) · [Fifteen trims on phone](qa/rpg-art-library/metal-trims-phone.webp) · [Before and after, with enlarged corners](qa/rpg-art-library/metal-trims-comparison.webp) · [Saved Studio trim catalog](qa/rpg-art-library/metal-trims-saved.webp)

[Desktop Design panel](qa/rpg-art-library/studio-design.webp) | [Mobile Design panel](qa/rpg-art-library/studio-design-mobile.webp) | [Global layer selector](qa/rpg-art-library/studio-global.webp)

[Saved per-card preset](qa/rpg-art-library/studio-preset-reloaded.png)

## Verification

The core run passed 164 checks (`node tests/run-node.mjs --no-selftests --no-discovered`). The focused card-art and Studio run passed 140 tests. All 56 earlier status treatments matched their saved definitions. The card layer picker showed the same 60 presets at desktop and phone widths, with Sword selected by name. A fresh Score Studio session and a native card both showed the saved global Runic ring once per matching face. The shared-layer tests also exercised stale-save rejection and rollback after a failed rebuild.

Standalone build **0.7.5.440** has source fingerprint `4fb7582148`. Chromium opened the single-file game offline and reached its title screen. The bundle contained decodable PNG or WebP bytes for all 22 additional source images, including the bow, arrow and potion.

The separate Pages packaging check also fails in an untouched checkout of the branch base, `a288750b1e40`. Run `node --test --test-name-pattern "pages-site publishScoreStudio extracts" tests/score-studio.test.mjs` to reproduce it. Score Studio imports `games/ashenspire/packs/core/cardPools.json`, which the Pages publisher omits from `SCORE_STUDIO_TREES`.
