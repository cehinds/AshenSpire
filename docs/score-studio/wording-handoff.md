# Card face wording handoff

The Card text section of the card inspector has a Face wording selector. Automatic keeps the existing compact projection. Authored description prints the card's template using live values. Custom face wording prints the custom template when it retains the description's live tokens, qualifiers, named statuses and required keywords; otherwise the editor explains what is missing and the game uses the automatic projection.

The existing renderer escapes authored and custom text and supplies live token values. It appends derived riders and reserved costs where needed. Long explicit faces show an ellipsis when the fitter reports overflow; full rules remain in Information. Layout sizing remains in the existing per-card Design controls.

The optional card field is `faceWording: { mode: "auto" | "authored" | "custom", text?: string }`. The absent field keeps existing behavior. The Studio save path preserves other card and wording fields.

Focused tests cover schema presence, the save merge, token and downside validation, escaping, live values, and existing compact/fitter behavior. Browser inspection is still needed for wording control focus, the overflow cue and Information access. The naming pools and icon configuration remain in their existing panes; discoverability links were not implemented in this slice.
