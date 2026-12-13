# Project systems

Open **Tools → Project systems** to change Studio defaults. Changes stay in a draft until you save. Each change appears under its tool group with the saved and proposed values. Restore a single field, restore the current group or revert the whole draft. Undo also works after a single-field or group restore.

## Try a cost adjustment

1. Set **Starting formula** to **Change by percent**, **Starting resource** to mana and **Starting adjustment** to 25.
2. Set **Score review** to **Limit CP loss** and **Allowed CP loss** to 1.
3. Click **Test settings**. A cost of 4 becomes 5. The separate score test blocks a loss of 2 CP. Set the allowance to 2 and test again to see the boundary pass.
4. Save and open **Card tuning** on an editable Gallery card. Review the actual scores before applying a change to the draft.

The samples exercise cost math, rounding, bounds, approval, undo capacity, the initial preview screen and artwork order. They use no current card and perform no writes. They cannot guarantee how arbitrary extensions behave on every input. Rule Lab tests actual combat events. Open a new dialog to check layout and control changes.

## Extend the formula menu

Add a trusted module that imports `InstallExtension` from `tools/score-studio/studio/workspace/systems/registry.js`. Load it during Studio startup before opening the tool. A manifest can live in JSON.

```json
{
    "version": 1,
    "supplier": "Balance tools",
    "providers": [
        {
            "slot": "expression",
            "id": "minimumCost",
            "version": 1,
            "label": "Raise to minimum"
        }
    ]
}
```

```js
import { InstallExtension } from './registry.js';
import manifest from './minimumCost.json' with { type: 'json' };

const remove = InstallExtension(manifest, {
    minimumCost: (base, amount) => Math.max(base, amount),
});
```

An expression receives the current cost and adjustment. Return a finite number. Arithmetic rounds it and the selected resource policy enforces the Inspector range. Approval receives the signed CP change and configured allowance and must return a boolean. Keep handlers synchronous and free of side effects because Test, Save, Preview and Apply can each run them.

Use `requires` on an entry for exact dependencies, such as `[{"slot":"arithmetic","id":"up","version":1}]`. Dependencies ensure an implementation is installed. They do not change which implementation the user selected. Installation fails as a unit on conflicts, missing handlers, incompatible versions or cycles. Project systems shows supplier, version and direct dependencies in both directions. Call `remove()` to unload after dependent extensions have been removed.

## Add a command

Register a named command in trusted Studio startup code. This example assumes the module sits beside `registry.js` and your extension provides `openAudit`. Keep the manifest in data and the handler in code.

```js
import { InstallExtension } from './registry.js';
import { openAudit } from './myAudit.js';

const remove = InstallExtension({
    version: 1,
    supplier: 'Balance tools',
    providers: [
        { slot: 'command', id: 'reviewCosts', version: 1, label: 'Review costs' },
    ],
}, { reviewCosts: openAudit });
```

Search for **Review costs** in Workspace or the command finder. Star it to put it on the Favorites bar. Commands and providers can share one manifest and declare dependencies. If any entry fails validation the package stays uninstalled. Call `remove()` to unload it. Old command references cannot invoke an unloaded handler. Commands may open dialogs. Keep calculations used for live previews free of side effects.

## Compatibility

Workbench schema v2 keeps the provider contract at v1. Reading a v1 profile supplies defaults for new fields in memory. Saving after review writes v2 and preserves unrelated settings, including opaque choices. Profile JSON edits only known fields. Unknown keys entered there are rejected. Missing providers appear beside suggested replacements. Closing without saving preserves the file. Incompatible versions are refused. Install executable extensions through reviewed application code only.
