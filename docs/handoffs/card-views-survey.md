# Card views survey

Every place the game and Score Studio draw a card face, with its rendered width.
This is the input for the "Card views" Game rules section (`balanceCardViews`).

Method: headless Chrome through playwright-core against `tools/serve.mjs` (own port), viewports 1280x800
and 390x844. "measured" is the rendered `.illustrated-card` width; "css" is read from the stylesheet or a
`--card-w-*` token because the screen is hard to reach in a shot. Card art packs were absent, so faces
were drawn with the fallback art, which does not change the width.

Width tokens (read from the live page): `--card-w-glance` 182.4px / 170px (desktop / mobile),
`--card-w-focus` 336px / 280px, `--card-w-inspect` 384px / 320px, `--card-w-glance-compact` 108px,
`--card-modal-scale` .625.

## One face, one entry point

- The game draws every playing card through `renderCard` in `src/ui/components/card.js`. It builds the
  face with `illustratedCardHtml` (`src/ui/components/illustratedCard.js`).
- Studio draws through `RenderCardWithLayers` and `BuildCardFace` (`tools/score-studio/studio/cardFace*.js`),
  which call the same `renderCard`.
- The face is a size container (`container-type: inline-size`), so a view can hide a part below a width.

## Views

| View id | Where | Mount (selector of the host) | Desktop 1280 | Mobile 390 | How |
| --- | --- | --- | --- | --- | --- |
| `hand` | Combat hand, resting (also hover: size unchanged) | `#combat-hand` | 169-180px | 121-129px | measured |
| `handSelected` | Combat hand, selected card (`data-level=focus`) | `#combat-hand` | 164px | 117px | measured |
| `reward` | Reward choice grid | `.reward-choice-grid` | 176px | 138px | measured |
| `draft` | Draft pick | `draft.js` pick grid | ~182px | ~170px | css (`--card-w-glance`) |
| `shop` | Shop and blacksmith card shelf | `.card-shelf` | 120-182px | 120-170px | css (shelf floor `--card-shelf-min` 120px, cap `--card-w-glance`) |
| `pile` | Draw, discard, exhaust and View Deck lists | `.pile-body` | 136px | 156px | measured (`small` cards) |
| `inspect` | Card reading door (modal face) | `.card-inspection-art` | 240px | 200px | css (`--card-w-inspect` x `--card-modal-scale`) |
| `deckEditor` | Deck editor reading pane | `.deck-editor-reading` | up to 640px | up to 640px | css (`max-width: 40rem`) |
| `creation` | Character creation: starting abilities, review | `.cc-design-workspace` | 224px / ~182px | 224px / ~170px | css (`--card-w` 14rem, glance) |
| `upgrade` | Smith, upgrade and mount modals, what-changed list | `.upgrade-confirm-face-holder` | ~182px | ~170px | css (`--card-w-glance`) |
| `characterSheet` | Class progression cards | `.progression-associated-cards` | ~182px | ~170px | css (flex row, no width rule) |
| `settingsPreview` | Settings screen sample card | `[data-settings-host]` | min(182px, 40%) | min(170px, 40%) | css |
| `studioGallery` | Studio Gallery card tile | `.tile.card-shape` | 194px | 346px | measured |
| `studioPreview` | Studio Card preview (Document area) | `.card-preview-slot` | 340px | n/a (menus hidden) | measured |
| `studioInspector` | Studio Inspector and Art preview | `#art-live-preview` | 220px | 220px | css (`studio.css`) |
| `studioDeckList` | Studio deck list row thumbnail | `.deck-member-thumb` | 26px | 26px | css (`deckListPanel.css`) |

Not given its own view (it falls under the nearest one, tagged on the same mount): the game's Playtest
pane inside Studio (the game's views), the sandbox hand, the naming, rebalance and card-icon previews in
Studio (all `RenderCardWithLayers` hosts; they take the `studioGallery` default until a view is chosen),
`tooltipReviewScene` (a developer page).

## The parts

The ten parts a view can show or hide, reusing the lists that already exist:

| Part id | What | Selector on the face | Existing home |
| --- | --- | --- | --- |
| `cost` | Cost badge and number | `.ic-layer[data-component^="stamina"], .ic-layer[data-component^="mana"]` | `faceSelection.json` costBadge |
| `title` | Card name | `.ic-text[data-card-binding="name"]` | `textRules.sections` title |
| `art` | Artwork | `.ic-layer[data-component="art"]` | layer `art` in `card-layout.json` |
| `rail` | Right-edge marks | `.card-tag-rail` | `faceSelection.json` railGroup |
| `rank` | Rank badge | `.card-rank` | `faceSelection.json` rankBadge |
| `keyword` | Keyword line | `[data-face-kind="keyword"]` | `textRules.sections` keyword |
| `effect` | Effect lines (every rules line but keyword and reminder) | `.face-line:not([data-face-kind="keyword"], [data-face-kind="reminder"])` | own selector: today's lines are kinds damage, gain, status, not `effect` |
| `reminder` | Reminder text | `[data-face-kind="reminder"]` | `textRules.sections` reminder |
| `footerMarks` | Footer marks | `.card-sigil-band .card-action-icon` | `faceSelection.json` footerGroup |
| `footerLabel` | Footer label | `.card-type-name` | `textRules.sections` tags |

The title, keyword and reminder take their selectors from `textRules.sections` (the Card text box list), so a
selector is written once. The others carry their own selector in `balanceCardViews.parts`.

## What already hides parts

- `cards.json#balanceCardText.reminder.fill` `whenRoom`: the grammar drops a reminder from a card whose
  text would take more than `maxLines` lines; the face is flagged `reminderDropped` and
  `styles/illustrated-cards.css` hides it. This is a fit rule for one part, per card. It stays as it is.
- `balanceCardText.reminder.show` (`default`, `byCardType`): turns the reminder off for every card or per
  card type. This is a card-type axis. A view is a surface axis. A part shows only when both allow it.
- `textRules.sections[].active` and `cards[id].art.components[...].visible`: a section or one card's
  layer switched off everywhere. Unchanged.
- `cardFields` levels (`glance`, `focus`, `inspect`) and `balance.ui.equipmentCard.regions`: this is the
  equipment card, not the playing-card face. Not touched.
- `opts.level` and `opts.small` on `renderCard`: size and reading depth, not part visibility.

So nothing hides a playing-card part per surface or per width today. `balanceCardViews` adds that, as a
display layer on top of the rules above: it never changes the card's words or its fit.

## Design that follows

- A mount tags its host with `data-card-view="<mount>"`. Faces inside it are styled by CSS generated
  from config, so no card is rebuilt when a setting changes and the Playtest and Studio follow live.
- A view row has `id`, `label`, `note`, `typicalWidthPx`, `mount`, optional `level`, `parts`
  (`show`, `hide`, `inherit` per part) and `minWidthPx` (a part hides when the face is narrower).
  `defaults` holds the same two maps for every view that inherits.
