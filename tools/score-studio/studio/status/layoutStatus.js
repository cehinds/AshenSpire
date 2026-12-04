// The name of the dock layout in use, with the star the Layouts menu shows once it was changed;
// empty when the dock is off.
import table from './statusItems.json' with { type: 'json' };
import { DockLayoutMenuState } from '../dock/dockWorkspace.js';

const NO_NAME = '';

export function Create({ text })
{
    return () =>
    {
        const current = DockLayoutMenuState()?.layouts.find((layout) => layout.isCurrent);
        if (!current)
        {
            return NO_NAME;
        }
        return current.isModified
            ? text(table.layout.modifiedNameKey, { name: current.name })
            : current.name;
    };
}
