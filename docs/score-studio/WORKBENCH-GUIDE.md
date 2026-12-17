# Score Studio workbench guide

Open [Score Studio](../../tools/score-studio/index.html) for your existing game. In Game Workshop, **← Score Studio** or **Close** takes you back. Save your draft before reloading the browser.

## Start here

1. Select **Workspace** below Gallery search or press **Ctrl+P**. Search for a name such as **Dawn Bulwark** or a setting such as **Starting resources**. Press Enter to open the first available match. Use **Game objects** or **Game data** to narrow the list.
2. Select an object to open its Gallery and Inspector. An explicit **Edit** follows that object even if you pinned another one. When filters would hide the match, Studio shows it temporarily and keeps your search intact. Change the filter to end the exception.
3. Choose **Content**, **Design**, **Balance**, **Logic**, **World**, **Testing**, **Project**, **Develop** or **Favorites**. On narrower screens, choose the same group from the dropdown. **More** contains tools that do not fit. Switching groups keeps your panels in place. Use **Layouts** to manage arrangements.
4. Star frequently used objects, sections or tools. Open **Favorites**, use the arrows to order them and choose **Use favorites**. The shortcut list lives in this browser. Object shortcuts belong to the project where you created them.
5. **Health** shows draft and storage issues, card and deck errors, missing links and provider checks. **Open deck** takes you to the rule that needs attention. **Export backup** downloads a copy. Reopen it with **File → Open project → Import project file**. You can also preview a repair or export a separate repaired copy.
6. Use **Ctrl+Shift+P** to find commands. **Ctrl+Alt+K** opens Keyboard shortcuts. Search for an action, select its binding, press the new keys and choose **Save shortcuts**. Conflicts identify the existing action. **Restore defaults** takes effect when saved. Use **Workspace → Game templates** to experiment with [other game types](GAME-WORKSHOP.md) in a separate project.

On phones, use the bottom bar for **Gallery**, **Inspect**, **Create**, **Health** and **Toolbar**. Tap **Problems** to see diagnostics. On desktop, Terminal and Output start folded unless you saved a different arrangement.

## Keyboard and mouse

Press **Ctrl+P** or choose **Workspace**. Try `sp cost` with a card selected, `@ enemies`, `# divine`, `world lighting` or `> duplicate`. **Ctrl+Shift+P** starts a command search. Use ↑ or ↓ to choose a result, Enter to open it, or Shift+Enter to edit an object in a separate draft where supported. **Recent** includes inspected objects. Use **Alt+PageUp** and **Alt+PageDown** to travel through workspace history.

| Task | Keyboard | Mouse |
| --- | --- | --- |
| Move between panes | F6 or Shift+F6 | Click a pane or its edge tab |
| Inspect an object | Arrow keys, then Enter | Click the tile |
| Edit a draft | Shift+Enter | Double-click |
| Rename an editable object | F2 | Object menu → Rename |
| Toggle a mark or extend a range | Space or Shift+arrow | Ctrl+click or Shift+click |
| Show actions | Shift+F10 | Right-click or use the ellipsis |
| Adjust a number | ↑ or ↓, hold Shift for larger steps | Drag the value or open its picker |
| Find references | Shift+F12 | Alt+click |
| Review edits | Ctrl+Alt+R | Changes in the status bar |

Arrow keys move the Gallery cursor without replacing the Inspector. Object shortcuts act on the focused tile while the cursor is in the Gallery. Elsewhere they use the inspected object. **Reveal in Gallery** returns to the Inspector target. To change your bindings, open **Ctrl+Alt+K**. Search for `mouse` to swap two Gallery gestures. Settings apply when you choose **Save shortcuts**.

### Edit a collection

Open **Spreadsheet** from the Gallery view picker or a card or equipment menu. It uses the configured batch fields for marked objects, or visible cards and equipment when nothing is marked. Move with arrows and use Enter or F2 to edit. Escape cancels the current cell. **Apply changes** commits the staged values together. One Undo reverses the batch.

### Set up a repeatable workspace

1. Choose **Layouts → Workspace toolbars**. Set each group to **Auto**, **Always show** or **Hide** for the current workspace. Drag its grip to move it. Auto follows Gallery and Code.
2. Open **Workspace → Quick actions → Manage quick actions** or press **Ctrl+Alt+M**. Name an action and add steps. For example, choose **Workspace · Balance**, **Browse · Cards**, then **Filter Gallery by text** and enter `acid`.
3. Save, find the action by name and star it. Choose **Use favorites** from Favorites to put it on your shortcuts bar. Actions belong to this project in this browser. They can navigate, filter and open registered editors. They cannot run scripts, save or export project files.

## Review and save

Press **Ctrl+Alt+R** or choose **Changes** in the status bar. Filter by object or field. Expand a row to compare values, open the Inspector or follow a reference. Review covers changes tracked by project undo since opening the project, restoring its draft or completing a project save. A restored draft can already contain unsaved work.

- **Save project and game** writes the default project and its game files. **Save project** updates a separate project. Use **Export to game** separately when you want that project in the game.
- Check the affected cards, equipment and ranks before applying staged weights. **Revert changes** restores the entire checkpoint, including rows hidden by a filter. Undo brings them back. Saved files stay unchanged.
- Apply tab drafts and private copies to the project first. **All settings** and other file editors have their own save destinations.

## Keep two edits open

Open **Compare objects**. Choose Cards, Characters or Scoring profiles. Select a record on each side and turn on **Differences only**. Choose **Edit** for the first record, return to the comparison, then open the second. Use **Compare…** on the tab bar to show both drafts together. The slider adjusts the split. On a phone the two views stack vertically.

- **Workspace** or Escape hides your tabs. **Open edit tabs** brings them back. Alt+Page Up and Alt+Page Down step through visited editors.
- The **+** menu opens tools. Choose **Dock right**, **Float** or **Full screen** on desktop. **Workspace appearance** changes density, text size, accent, contrast and motion. **Done** saves these choices in this browser.
- **Apply changes** commits a record draft in one undo step. If another editor changed that record, keep your draft open while you review the live version. Reopening the same record selects its existing tab.
- **Save copy** stores a scoring profile in this browser. Return to **Balance sheet → Profiles** to stage it. Use **Refresh** in comparisons to pick up new profiles. The main Balance sheet edits the shared project. For a separate set of weights, start an independent panel.
- Hiding preserves mounted drafts. Apply or save them before refreshing the browser, changing projects or leaving Studio.

## Try a change privately

Choose **Tools → Independent panel**, or right-click a panel tab and choose **Open independent copy**. To start with a particular card, character or scoring profile, use **Compare objects → arrow beside Edit → Open as independent panel** on the desired side.

1. Choose **Panel** to switch tools within this draft. **Full workspace** shows the surrounding panels. **Focus panel** returns to one tool. **New copy** opens another draft from the project with the same starting target.
2. Each copy keeps its own selection, undo history and in-memory changes. Compare two copies to see their differences side by side. **Alt+Page Up** and **Alt+Page Down** also move through visits to the main workspace, including its filters, scroll position and pinned selection.
3. Finish nested editors and apply any staged weights in the copy. **Apply to project** transfers supported project edits as one undo step. If both sides changed the same value, Studio names the conflict and keeps the copy open. Reconcile the value before trying again.
4. Save the project from the main workspace. A private panel is temporary. Closing it without applying discards its edits, and reloading ends the private session. Browser preferences and file operations are separate from project edits.

## Edit without leaving your place

- Select a Gallery tile to inspect it. Double-click to edit, middle-click for an independent copy or Alt+click to see references. The tile menu offers these actions too.
- In **Find property**, search visible section names, labels and values. Enter moves to a match. Escape clears the filter. Drag supported numeric values left or right to adjust them. Hold Shift for larger steps.
- Check multiple cards or equipment records of one kind. Use **Edit selected** in the Inspector to preview a shared property, including the CP change for each record. **Apply changes** makes one undoable edit.
- **Weight** shows the signed scoring rule. **Impact** shows what that rule contributes to this object. For example, a cost of zero at a weight of −15 contributes zero. In Balance sheet, **Check scoring note** flags a stated ratio when it disagrees with the active weights.
- Focus a supported Gallery or Explorer entry and press **F2** to rename it. **Enter** accepts the name. **Escape** cancels.
- At a weight, use **Alt+Enter** or the adjacent action to edit its signed value. Negative values subtract, positive values add. Apply staged changes after reviewing the result.
- Long choice lists offer a search field. Open with a click or **Alt+Down**, filter by typing, and choose a result with the arrow keys and **Enter**.
- Use **Alt+Enter** on a formula or choose **Expand formula** for more space. Collapse it to return to the compact view.

## Customize the Inspector

Use the category tabs below **Find property** to narrow the Inspector. Arrow keys move between tabs. Search covers every category and Escape clears the filter. Assign a category to a section under **Customize**.

Choose Essential, Advanced or Developer. **Customize** lets you override the level per section, reorder fields with the mouse or arrows, make groups and choose columns. Expand a field to change its label, help text, control type or visibility condition. Use **Layout JSON** to start from a schema, check the result and save a named layout. Use **Property actions** for the operations available on that value. The formula control on supported amounts lets you inspect inputs and bind an expression.

## Create an inherited object

Open **Create**, choose Card, Character, Deck, Class or Loadout and select **Inherit**. Choose the parent, give the child a name and review the affected records. A child follows changes to supported parent fields, including fields added later. Editing a child field creates an override. Restore that field to follow its parent again or detach the child to keep the current values. Other types take you to their native template or specialist editor.

## Review and debug

- **Health** groups errors, warnings and suggestions. Open a finding to see its source and available remedies. Preview supported missing-card repairs before applying them to the draft. Undo restores the prior deck. Deck sizes need a design decision.
- In **Rule Lab**, guided fields, graph and JSON share a draft. Use **Ctrl+Space** in JSON for suggestions. Correct invalid JSON before switching back. **Compare original** uses identical combat inputs. Follow a trace entry to its graph node.
- In **Rule Lab**, insert a template and choose **Graph → Step event**. Use **Debug** to watch values, break on a trigger and inspect event history. Each step completes the current combat event. Timings for matched nodes include nested calls. Formula variables and functions belong to the current editor. Applying a formula writes a self-contained expression.
- In **Balance sheet**, change the proposed SP weight and check affected cards, items and rank changes. Negative values subtract. Use **Compare** before **Apply all**. **Simulation** compares affordable hands with paired inputs and supports saved runs. It estimates card effects and resource use. It does not play enemy turns or predict win rates.

## Compose a world

Choose **World styles** for the presentation, then **World presets** for mechanics, content and economy. Try Daybreak with Relentless, Fixed paths and Generous markets. The content layer can adjust map paths, encounter availability, lore and synthesized music. **Review changes** lists the settings that will change before **Save to game**. Choose **Game defaults** to drop a layer without deleting it. Reload the source game and start a fresh run to see generated maps and rewards. A bundled game needs a rebuild.

## Play a Workshop game

From **Game Workshop → Projects**, import [Sunwake Couriers](examples/Sunwake-Couriers.json). Play the route, then adjust resources and encounters in the Inspector and restart. **Save** preserves the project and starting values in the browser. Export JSON to move it to another machine. A reload starts play from the saved settings.

In **Extension designer → My components**, enter a library name and choose **Save component**. Search the local library, open a copy or insert one control or all controls into another component. Export a package to share it across browsers.

**Extension designer** previews a component, validates its manifest and can open it directly in Workshop. To add one to an existing project, use **Save JSON** then **Modules → Add component…**. The exported project includes the declarative component. The ZIP includes a playable example. Executable plug-ins still require trusted code and registration.

## All settings

Open **All settings** from the Content, Project, Logic, World or Develop shortcuts, or from **Tools**. Use the editor server with local writes enabled. Browser storage is scoped to a server origin. If you change ports, save or export your current project first.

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
4. In **Rule Lab**, insert a template. **Guided**, **Graph**, **Formula** and **Advanced JSON** edit the same trigger list. After editing JSON, update the blocks before leaving that view. Invalid code stays editable.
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
