// The name of the dock layout in use, with the star the Layouts menu shows once it was changed;
// empty when the dock is off.
import {
    DockLayoutModified,
    DockLayoutName,
} from '../dock/dockWorkspace.js';

const MODIFIED_NAME_KEY = 'dock.layouts.modifiedName';

export function Create({ text })
{
    return () =>
    {
        const name = DockLayoutName();
        return name && DockLayoutModified()
            ? text(MODIFIED_NAME_KEY, { name })
            : name;
    };
}
