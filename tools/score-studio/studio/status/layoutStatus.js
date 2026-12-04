// The name of the dock layout in use; empty when the dock is off.
import { DockLayoutName } from '../dock/dockWorkspace.js';

export function Provide()
{
    return DockLayoutName();
}
