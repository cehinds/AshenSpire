# Heuristic review: Score Studio walkthrough fixes

Built-in browser, 1280x800, branch `feature/StudioWalkthroughBlockers` at cbeb26fab3, 2026-12-05.
Rated against Nielsen's 10 usability heuristics. Severity: 3 blocks or misleads, 2 slows, 1 polish.

## Findings

| # | Where | Heuristic | Sev | What happens | Fix |
| --- | --- | --- | --- | --- | --- |
| 1 | Output header | Consistency, minimal design | 2 | "Copy all" and "Clear" overlap ("Copy aClear") at 1280 wide. | Let the header wrap or fold its actions into a menu below a width set in config. |
| 2 | Output on start | Visibility of status, minimal design | 2 | About 150 rows of card-art 404s bury real messages; the Errors badge shows 2 with no hint what they are. | Group repeated resource failures into one expandable row per kind; the badge opens the Errors tab. |
| 3 | Start toast | Match the real world | 1 | "Loaded games/ashenspire/content/scoring.json" pops up on every start. | Drop routine load toasts; keep them in the Log filter. |
| 4 | Playtest toolbar | Consistency | 2 | Two reloads ("Reload build" and "Reload") and two starts ("Run" and "Start in a fight") with no clear difference. | One Reload with a dropdown (game only, rebuild first); Run becomes Resume next to Pause/Step; Start in a fight stays the main action. |
| 5 | Playtest toolbar | Minimal design | 1 | "Tab in C" is cut off. | Short label from config ("New tab") with the full text as tooltip. |
| 6 | Playtest pane | Visibility of status | 1 | The game first draws tiny in the top-left, then jumps to fit about 3 s later. | Hide the stage until the first fit, or fit before first paint. |
| 7 | Deploy & Lists (left column) | Minimal design, recognition | 2 | Names and kind chips are cut ("NewStar...", "LOADO...", "DE..."); "Deploy 0 &..." is cut. | Kind as an icon with tooltip, name gets the width; button label "Deploy (0)" with full text as tooltip. |
| 8 | Pause / Step | Help, visibility | 1 | Greyed with no reason given. | Tooltip "Available while a fight runs" (debugger wave 1 makes them work). |
| 9 | Section "+ Add" | Recognition over recall | 2 | "+ Add" only appears on hover and moves when Undo/Apply show. | Always show it at a fixed spot in the section header. |
| 10 | File menu | Error prevention | 1 | New loadout and New equipment are listed but disabled with no reason. | Hide placeholders or give a "Coming soon" tooltip from config. |

Items 1, 2, 4, 5, 6, 7 and 8 touch screens this branch changed, so they are fixed on this branch. Items 3, 9 and 10 are older and go to the coverage plan's polish list.
