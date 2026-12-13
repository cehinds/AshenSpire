# Score Studio workbench guide

Open [Score Studio](../../tools/score-studio/index.html) for your existing game. In Game Workshop, **← Score Studio** or **Close** takes you back. Save your draft before reloading the browser.

## Start here

1. Select **Workspace** below the Gallery search box. Search for a name such as **Dawn Bulwark** or a setting such as **Starting resources**. Press Enter to open the first available match. Use **Game objects** or **Game data** to narrow the list.
2. Select an object to open its Gallery and Inspector. An explicit **Edit** follows that object even if you pinned another one. When filters would hide the match, Studio shows it temporarily and keeps your search intact. Change the filter to end the exception.
3. Use the dropdown beside **Workspace** for Content, Design, Balance, Rules, Playtest, Project or Programming shortcuts. Switching shortcuts keeps your panels in place. **Arrange** applies the corresponding panel layout where available. **Restore layout** returns to the panel positions from before the first Arrange in this session.
4. Star frequently used objects, sections or tools. Open **Favorites**, use the arrows to order them and choose **Use favorites**. The shortcut list lives in this browser. Object shortcuts belong to the project where you created them.
5. **Health** shows draft and storage issues, card and deck errors, missing links and provider checks. **Open deck** takes you to the rule that needs attention. **Export backup** downloads a copy. Reopen it with **File → Open project → Import project file**. Repairing broken links creates a separate download.
6. Use **Ctrl+Shift+K** for the command finder. Use **Workspace → Game templates** to experiment with [other game types](GAME-WORKSHOP.md) in a separate project.

## All settings

Open **All settings** from the Content, Project, Rules or Programming shortcuts, or from **Tools**. Use the editor server with local writes enabled. Browser storage is scoped to a server origin. If you change ports, save or export your current project first.

1. Search the left pane by file name, path or topic. The category menu limits results. The parent folder distinguishes files with the same name. On a phone, use **Choose file** to return to this list.
2. Browse a group or search across fields and values. In **Title Menu**, try **settings label**. In **Enemy Knowledge**, try **base exact**. Use **Back** to leave a group. In a table, open a row or use **Add row**.
3. Change a value. Use **Review** to compare the original and proposed values. **Undo** and **Redo** operate on this file. **Source** is available for advanced JSON or CSV changes such as reordering entries. Changing a field and editing its source share one draft.
4. **Save file** or **Ctrl+S** writes the open file directly to the working checkout. This is independent of File → Save for your Studio project. An external change stops the write. Copy any edits you want to keep before using **Reload**.
5. Check the save message. If a source was saved but its rebuild failed, the game may still use the previous build. Correct the issue and save again. Reload a source game to pick up direct runtime imports. A bundled game needs a new build.

| Search for | Try |
| --- | --- |
| Title menu, screen sections | Edit registered menu actions, labels, visibility and sibling order. [Menu and screen guide](GAME-UI-SETTINGS.md) |
| Enemy behavior, enemy knowledge, encounter rules | Adjust move selection, knowledge and encounter preferences. |
| Act shapes, formation layout | Adjust act overrides and battlefield defaults. |
| Style colors, UI colors | Edit stylesheet and drawing colors. The game theme or profile can override defaults. |
| Audio routing, combat, motifs | Route sounds and change arrangement settings. Re-render arrangements with the score renderer to hear them. Distributed audio uses a separate art build. |
| Display wording | Match complete displayed text or a phrase with numbered placeholders. Use **Add phrase** for custom text. Returning a phrase to its original value removes its override. |
| UI strings | Edit the underlying localized copy table and its text forms. |

Display wording changes text nodes and accessible labels across the page where the phrase matches. It leaves the game’s stored identifiers and values unchanged. Use it for shared copy. Text split across elements, drawn into a canvas or rendered by a separate player may require a dedicated source control. Review changes in the actual game, especially shared names, prompts and values controlled by another profile.

All settings preserves the document root type and checks syntax, supported schemas and selected game constraints. It cannot verify the meaning of arbitrary references or prove that every combination is playable. Keep a backup of source files before making broad changes. Project health backups cover the Studio snapshot and do not include every source file.

## Tune game data

Under **Workspace → Game data**, choose a category or search by a field, file path or section. For example, search for **Starting resources** and expand **Advanced**. In **Flask growth**, filter by **amount** to reveal a nested value without editing JSON. Review other entries that use that table before saving.

**Core** controls change the game bundle. All projects using that bundle inherit its values unless they override them. A game override takes priority. The [coverage map](COVERAGE.md) lists each source, its editor and the scope of the checks. [Project systems](PROVIDERS.md) controls editor behavior and offers a test before saving.

## Where changes go

| Task | Where to work | What changes |
| --- | --- | --- |
| Reorder groups, show fields or change columns | Properties → Customize Inspector | Personal workspace layout for this object kind. Saved in browser storage. |
| Compare the price of one card | Tools → Card tuning | A copy until you choose **Apply to draft**. Both resource costs then use the displayed amounts. |
| Adjust a scoring weight | Select its signed value in Card basics | The weight is shared by all matching cards. Review the contribution and total before applying. |
| Add a trigger | Tools → Rule Lab | The test runs on a copy. Apply to card updates the selected draft. |
| Change editor behavior | Tools → Project systems | **Save settings** writes project-wide Studio settings through the editor server. |
| Switch the game's presentation | Tools → World styles | **Save to game** writes the active profile and its definitions. The saved-screen preview uses the rebuilt game. |

Project settings and world saves write separate files. Saving one does not save a card draft. Use **File → Save** to persist your Studio project.

## Build and test a card

1. Find **Dawn Bulwark** in the card Gallery. Use **Edit** and confirm its name in the Inspector before editing. In **Customize Inspector**, put Card basics first, choose the visible fields and apply the layout.
2. Inspect rarity, SP and MP. A minus sign means the weight reduces the raw score. The contribution accounts for quantity. For example, two units at −15 contribute −30. Open **Score parts** to see the other terms and final rounding.
3. Use **Card tuning** to add 1 SP. Review the current and proposed values. Use **Apply to draft** for a single undoable change. Variable or locked cost rules must be edited in the Inspector first.
4. In **Rule Lab**, insert a template. **Guided**, **Graph** and **Advanced JSON** edit the same trigger list. After editing JSON, update the blocks before leaving that view. Invalid code stays editable.
5. Pick a test event, opponent, HP and seed. Run the test, expand the event trace, then replay. HP threshold conditions include the boundary. A 50% condition includes exactly 50 HP out of 100.
6. Apply to the card, choose artwork and add the card to a deck. Save the project and reopen it. Confirm the layer, card ID, deck membership, price and trigger behavior.

## Switch between fantasy styles

In **World styles**, use **Duplicate** to make an independent copy or **Create variant** to inherit from another profile. Change the scene assignments, typography, lighting, terminology and palette. Inspect text contrast and check both preview sizes. Changes to the draft preview appear before saving. **Preview saved screen** shows the last built game. Rebuild warnings mean the source and runtime can differ.

Choose **Dark Fantasy · Original** and save to restore the original presentation. Select **High Fantasy · Daybreak** to bring it back. This preserves the other profile. Switching does not create new artwork or change combat mechanics.

## Configure and extend the tools

Project systems shows the implementation ID and contract version for selectable providers. Use **Restore group** to discard changes in a section or **Revert all** for the whole unsaved profile. Review the differences before saving. If another process changed the file, reopen it and reapply the intended changes. If an extension is missing, the editor offers a replacement for review. Close without saving to preserve the file.

| Contract | Example | Consumer |
| --- | --- | --- |
| expression, arithmetic | Add vs. multiply, round down vs. nearest | Card tuning |
| resources, validation | Reject or clamp, warn or block a score decrease | Card tuning |
| properties, surfaces | Stepper vs. input, drawer vs. dialog | Shared number controls and authoring tools |
| assets, themes | Alphabetical ordering and initial preview screen | World styles |
| history | Retain undo after saving or create a checkpoint | Shared draft documents |
| combat | Run all repeats or stop at the first trigger | Rule Lab simulation |

### Add a formula

Use the [registry](../../tools/score-studio/studio/workspace/systems/registry.js) from a trusted Studio module. The manifest holds data. The host supplies functions. Register before opening the relevant tools. For a module next to `registry.js`, this example adds a formula that applies the adjustment twice.

```js
import { InstallExtension } from './registry.js';

const manifest = {
    version: 1,
    providers: [
        {
            slot: 'expression',
            id: 'doubleAdjustment',
            version: 1,
            label: 'Apply adjustment twice',
        },
    ],
};
const remove = InstallExtension(manifest, {
    doubleAdjustment: (base, adjustment) => base + adjustment + adjustment,
});
```

Select the new formula in Card tuning. With a starting cost of 1 and adjustment of 1, expect 3. Restore the previous formula before calling `remove()`. A project using this option needs the extension loaded on every machine. JSON cannot execute code. Unsupported versions, duplicate IDs, missing dependencies and cycles fail registration.

The registry applies to these Studio workflows. A new runtime resource, an engine scheduler or a custom renderer still needs an implementation and an adapter. Review the [architecture plan](STUDIO-2-ARCHITECTURE.md) for the longer-term design.
