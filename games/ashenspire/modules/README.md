# AshenSpire modules

A module lives in `engine/modules/` when any card game could switch it on, and here when it is
built around AshenSpire's own rules. Loaders read both roots through `tools/lib/gamePaths.mjs`
(`ModuleFolders`); a module id may sit in only one of them.

| Module | Why it belongs to the game |
| --- | --- |
| `attribute-variance` | Spreads AshenSpire attributes on characters tagged `character.enemy`. |
| `card-pools` | Resolves default decks by AshenSpire class and weapon pools. |
| `deck-training` | Copy limits by AshenSpire maneuver rank and class training. |
| `enemy-relics` | Reads the game's `enemyRelics.json` attribute and SP/MP relics. |
| `enemy-visibility` | Shows poise, intent and stance, which are AshenSpire combat fields. |
| `heal-rules` | Heal shapes priced in AshenSpire SP and MP. |
| `posture` | Reserved in AshenSpire's module catalog for a future game feature. |
| `reward-ranks` | Reward odds by AshenSpire maneuver rank. |
| `stagger` | Poise break penalty: SP loss plus a Vulnerable stack. |
| `stances` | The four-stance matchup grid and stance rules. |

Every other module in `engine/modules/` names a generic system (cards, statuses, shops, routes,
audio, and so on) and stays there. Old `engine/modules/<id>/` paths for the modules above
resolve through `tools/lib/pathAliases.json` for one release.
