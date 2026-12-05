// Reset toolbars: a row beside Customize gallery toolbar in the menus' Show section. It puts
// every toolbar back where the default layout has it; the dock keeps the rest of the layout.
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RegisterShowRows } from '../menus/menuChrome.js';
import { MutatePanels } from '../panels/panelsStore.js';
import { DefaultToolbarPlacement } from './toolbarsModel.js';

const { textKeys } = rowB.toolbars;

/** Puts every toolbar back in its default place. */
export function ResetToolbars()
{
    MutatePanels((panels) =>
    {
        panels.toolbars = DefaultToolbarPlacement();
    });
    WorkspaceToast(StudioText(textKeys.resetDone));
}

function resetRow()
{
    return {
        label: StudioText(textKeys.resetLabel),
        tip: StudioText(textKeys.resetTip),
        run: ResetToolbars,
    };
}

/** Adds the Reset toolbars row to the menus' Show section. */
export function InstallToolbarsMenu()
{
    RegisterShowRows(() => [resetRow()]);
}
