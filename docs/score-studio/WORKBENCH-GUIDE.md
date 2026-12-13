# Score Studio workbench guide

Open [Score Studio](../../tools/score-studio/index.html) for your existing game. In Game Workshop, **← Score Studio** or **Close** takes you back. Save your draft before reloading the browser.

## Start here

1. Select **Workspace** below the Gallery search box. Search for a name such as **Dawn Bulwark** or a setting such as **Starting resources**. Press Enter to open the first available match. Use **Game objects** or **Game data** to narrow the list.
2. Select an object to open its Gallery and Inspector. An explicit **Edit** follows that object even if you pinned another one. When filters would hide the match, Studio shows it temporarily and keeps your search intact. Change the filter to end the exception.
3. Use the dropdown beside **Workspace** for Content, Design, Balance, Rules, Playtest, Project or Programming shortcuts. Switching shortcuts keeps your panels in place. **Arrange** applies the corresponding panel layout where available. **Restore layout** returns to the panel positions from before the first Arrange in this session.
4. Star frequently used objects, sections or tools. Open **Favorites**, use the arrows to order them and choose **Use favorites**. The shortcut list lives in this browser. Object shortcuts belong to the project where you created them.
5. **Health** shows draft and storage issues, card and deck errors, missing links and provider checks. **Open deck** takes you to the rule that needs attention. **Export backup** downloads a copy. Reopen it with **File → Open project → Import project file**. Repairing broken links creates a separate download.
6. Use **Ctrl+Shift+K** for the command finder. Use **Workspace → Game templates** to experiment with [other game types](GAME-WORKSHOP.md) in a separate project.

## Tune game data

Under **Workspace → Game data**, choose a category or search by a field, file path or section. For example, search for **Starting resources** and expand **Advanced**. In **Flask growth**, filter by **amount** to reveal a nested value without editing JSON. Review other entries that use that table before saving.

**Core** controls change the game bundle. All projects using that bundle inherit its values unless they override them. A game override takes priority. The [coverage map](COVERAGE.md) lists available controls and remaining code-only settings. [Project systems](PROVIDERS.md) controls editor behavior and offers a test before saving.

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
