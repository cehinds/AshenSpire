# Game Workshop

**Working on AshenSpire?** Select **← Score Studio** in the standalone toolbar or **Close** in the embedded editor to return to the [original workspace](../../tools/score-studio/index.html). The [workbench guide](WORKBENCH-GUIDE.md) covers cards, weights, triggers and World styles. Workshop projects have a separate library.

Open **Tools → Game Workshop** in Score Studio, or visit [the workshop](../../tools/score-studio/workshop/index.html) through the running Studio server. Open **Projects** to choose a template or return to a saved project. On a narrow screen, switch between **Modules**, **Preview** and **Settings**.

Use **Density** at the bottom right to switch between **Compact** and **Comfortable**. Compact uses the original Studio toolbar height and places short settings beside their labels. The browser remembers your preference across projects. Density changes leave your game, export and full-size Play view untouched.

Try [The Sunwing Isles](examples/Sunwing-Isles.json), a high-fantasy project exported from Workshop. Choose **Projects → Import JSON** and select the file. Switch between the lantern puzzle and a six-scene story with three endings. The two scenes share a voyage log and keep their own play state.

## Try a resource simulation

Select **Workspace → Game templates → Focus training** in Studio, or **Projects → Focus training** in Workshop. **Resource lab** lets you define a resource, its bounds, starting balance, controls and actions. A negative change spends a resource. A gain can stop at the cap or reject overflow. A cost needs the full amount. Each action earns its base score plus a multiplier times the selected resource’s balance before the action.

Import [Beacon of Aster Vale](examples/Beacon-of-Aster-Vale.json) with **Projects → Import JSON**. Try **Grow crystal**, **Light beacon**, then **Prism burst**. The trace should show 8 points from three crystals and 3 points from two sunlight, for a total of 11. Try **Undo move** and **Restart**. Export the project and open it in the [standalone player](../../tools/score-studio/workshop/player.html) to play without the editor.

Workshop stores these projects in your browser. Resource lab does not modify AshenSpire’s combat resources. Use **Save** and keep a downloaded copy. The editor and player check the same UTF-8 size limit. If compact JSON still exceeds it, Workshop offers a recovery backup. Reduce the project size before trying to play that backup. Unapplied Project JSON edits prompt before dismissal.

## Build a game without code

1. Choose **The Glass Harbor** and give the project a name. Select **Branching story** in Modules. While previewing a route, **Edit this scene** jumps to the displayed passage in the inspector.
2. Under **Edit scene**, choose a passage. Select **Add linked scene** to create a destination and a choice leading to it. Edit the new title and text. Leave the scene without choices for an ending, or use **Add choice** and **Leads to** to connect it elsewhere.
3. Use **Start here** to change the opening. To delete a scene, redirect its incoming choices first. The links beside **Delete scene** take you to the passages that reference it.
4. Select **Journey journal** and turn off **Allow backtracking**. Choose **Play** and follow a route. The journal still records choices. Disable the journal module to remove it entirely.
5. Try **Undo** and **Redo**, then **Save**. Use **Projects → Duplicate current** before trying a larger change.

| To try | Start with | Change |
| --- | --- | --- |
| A puzzle | Lantern Garden | Edit Board dimensions and enable Diagonal paths. |
| Two genres in one project | Twilight Collection | Switch between the puzzle and story during play. The Activity log receives events from both. |
| An empty canvas | Untitled project | Select a game in the preview to add it. Lantern Garden also enables Board. |

A required module stays enabled while another enabled module depends on it. Turn off the dependent first. Disabling a module preserves its settings. A settings-only module can add options without adding a playable scene.

## Keep and share work

**Save** stores a project in this browser for this site. A different port, browser or device has separate storage. Export a backup before clearing site data or switching computers. If the saved version changed in another window, export your draft before reopening the saved version.

- **Project JSON → Apply JSON** validates the draft and makes one undoable edit. The project ID stays fixed.
- **Export JSON** downloads the project definition. **Projects → Import JSON** opens a game under a fresh ID. Save to retain the copy.
- **Projects → Open player** opens the [standalone player](../../tools/score-studio/workshop/player.html). Select **Open game** and choose the exported file. The player needs compatible packages installed on its server. The file contains module settings and versions, with no executable packages or play history.

**Projects → Studio toolset** uses a separate configuration. Save it to choose which of **Project systems**, **Card tuning**, **Rule Lab** and **World styles** appear in Studio’s Tools menu and tool finder. This changes local shortcuts only. If the toolset is damaged, Studio keeps the tools available. Saving the restored defaults backs up the original data in browser storage. Workshop saves do not publish builds, change AshenSpire’s rules or replace its active game.

## How modules fit together

```mermaid
flowchart LR
    Catalog["Trusted package catalog"] --> Registry["Project registry"]
    Project["Project JSON"] --> Registry
    Registry --> Inspector["Inspector fields and custom editors"]
    Inspector --> Project
    Registry --> Compile["Resolve dependencies and validate settings"]
    Compile --> Run["Preview or standalone player"]
    Run --> Scenes["Playable scenes"]
    Scenes -->|report| Observers["Shared observers"]
```

The [catalog](../../tools/score-studio/workshop/catalog.json) names trusted code and optional stylesheets. A package exports a `packages` array. Each entry supplies a `manifest` with a stable ID, integer version, display labels, requirements, conflicts and fields. Built-in controls support integer, boolean, text, choice, color and JSON fields.

| Optional hook | Contract |
| --- | --- |
| `validate({ settings, modules })` | Return an array of error strings, empty on success. Check references here. |
| `editors[fieldId]({ root, value, change, target })` | Render a custom control. Call `change(nextValue)` with the complete field value. Return cleanup if needed. See the [scene editor](../../tools/score-studio/workshop/packages/story/editor.js). |
| `mount({ root, settings, modules, report, inspect })` | Render a playable scene. Read other enabled settings from the `modules` map. Call `report(message)` for activity. In Workshop, `inspect?.(target)` routes a selection to this module’s custom editor. Return cleanup for timers and listeners. |
| `observe({ root, settings, modules })` | Return a function that receives each reported message from the run. |
| `migrations[oldVersion](settings)` | Return settings for the next integer version. Supply each intermediate step. |

## Add a report counter

In `tools/score-studio/workshop/packages/counter/`, create `manifest.json` and `index.js`. This example requires the story module and counts reports across the whole run, including the initial ready message.

```json
{
    "id": "counter",
    "version": 1,
    "label": "Report counter",
    "description": "Count activity messages in this run.",
    "requires": [{ "id": "story", "version": 1 }],
    "conflicts": [],
    "fields": [
        { "id": "caption", "type": "text", "label": "Caption", "default": "Reports" }
    ]
}
```

```js
import manifest from './manifest.json' with { type: 'json' };

function observe({ root, settings })
{
    let total = 0;
    return () =>
    {
        total++;
        root.textContent = [settings.caption, total].join(' ');
    };
}

export const packages = [{ manifest, observe }];
```

Append this entry to the catalog’s `packages` array and reload Workshop.

```json
{ "source": "./packages/counter/index.js", "group": "Shared tools" }
```

In an empty project, enable **Report counter**. **Branching story** should appear automatically. Expect **Reports 1** at the start and **Reports 2** after the first choice. Restart the entire preview to reset the counter. Disable the counter and confirm the story still plays.

For a breaking settings change, increment the manifest version and supply a migration from the old version. Update dependent manifests to require the new version. Test a previously exported project with [the registry](../../engine/core/projects/registry.js) before distributing the updated package. A missing migration or incompatible dependency blocks loading.
