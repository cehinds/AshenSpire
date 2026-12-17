// Everything the panels do under a pointer, installed in one call: dragging by heads, tabs, edge
// tabs and dock bars, the floating window chrome, and the splitters.
import { InstallPanelDrag } from './panelsDrag.js';
import { InstallEdgeDrag } from './panelsEdgeDrag.js';
import { InstallFloats } from './panelsFloat.js';
import { InstallSplitters } from './panelsSplitters.js';

/** Registers every panels interaction on the renderer's hooks; returns its remover. */
export function InstallPanelsInteraction()
{
    const removers = [
        InstallPanelDrag(),
        InstallEdgeDrag(),
        InstallFloats(),
        InstallSplitters(),
    ];
    return () => removers.forEach((remove) => remove());
}
