# Game menus and screen layout

Open **All settings** in [Score Studio](../../tools/score-studio/index.html). Select **Settings & menus** and search for one of the file names below. Search in **Fields** for a value or property. **Source** lets you add properties or reorder a list as JSON. Both views work on the same draft.

Use **Review** to compare the proposed changes with the open file, then **Save file**. Test in a freshly loaded source game or rebuild a bundled game. Save one file before moving to the next.

## A first layout change

1. In `titleMenu.json`, find **Settings** and change the label to **Preferences**. Keep the `settings` action so the button opens the same screen. Save.
2. In `screenSections.json`, find the title screen. Set **menu → order** to `-1` and **subtitle → visible** to off. Save and reload the game. The menu should now appear above the title with its new button label.
3. Test a fresh profile and a profile with a saved run. Continue and Load require a save. Keep a reachable New Game and avoid hiding the only way out of a screen.
4. To restore the original composition, set the menu order back to `0` and subtitle visibility to on. Restore the prior button label in the title menu document.

## What each file controls

| File | Controls |
| --- | --- |
| `titleMenu.json` | Main actions, labels, visibility, save conditions, focus order and icons. The active world can supply the subtitle. |
| `runMenu.json` | Which registered panel each tab opens, the footer caption, action labels, button visibility and primary action. The active profile also controls which actions are available. |
| `groups.json` | Settings categories, advanced groups, release visibility, default sections, topics and windows. |
| `rows.json` | Ordered settings rows, including category, topic, visibility, options and defaults. A row with a label ID gets its text from the game string table. |
| `availability.json` | Which modules or profile features a setting requires. Rules are evaluated in order. The first matching rule applies. |
| `deviceKeys.json` | Settings treated as device preferences by profile sync. Credentials and local-only exclusions retain their separate handling. |
| `inspector.json` | Combatant section order, meter order, titles, resource labels and history direction. |
| `screenSections.json` | Visibility and relative order for named regions across 26 screen modules. |

## How to use the advanced controls

**Section order** compares siblings under the same parent. Lower values come first and ties preserve game order. A positive value moves an item later. Visibility off suppresses a region. Visibility on respects the game's normal conditions, such as whether a player has unlocked that region. Placement does not move a control between different parent panels. Layered artwork can have its own position independent of document order.

**Generated settings** are grouped under family entries such as `advanced`, `tooltips` and `wireframes`. Put selected row keys in the family's `order` list to display them first. Use the `defaults` object to adjust a whole family. Use `overrides` keyed by setting ID for individual changes. Set `shown` to false to retire a setting while preserving its key.

**Defaults and player preferences** may come from different sources. Defaults for shared settings such as card widths and pacing normally come from their owning configuration. Edit those values in their original source so the control and the game agree. A stored preference or promoted default can override a row default. Test with a fresh profile and inspect the active game's overrides before diagnosing a missing change.

**Adding behavior** still requires a registered action, renderer or game consumer. A label or setting key alone does not implement new logic. Validate newly added options in the game. Some layouts, action combinations and string references can be structurally valid and still be unsuitable for a given screen.
