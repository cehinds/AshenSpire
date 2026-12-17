// View > Toolbars shares the workspace visibility dialog with Layouts. Reset puts
// every toolbar back where the default layout has it; the dock keeps the rest of the layout.
import config from '../config/toolbarContext.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { FormModal } from '../kit/modal.js';
import { SaveToolbarWorkspace, ToolbarWorkspace } from './toolbarContext.js';
import { RefitFloats, SyncBarVisibility } from './toolbarsRender.js';
import rowB from '../config/rowBConfig.js';
import { StudioText } from '../../../studioText.js';
import { WorkspaceToast } from '../kit/toast.js';
import { RegisterMenuSection } from '../menus/menubar.js';
import { MutatePanels } from '../panels/panelsStore.js';
import { DefaultToolbarPlacement } from './toolbarsModel.js';

const { textKeys, menuSection } = rowB.toolbars;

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

async function customizeWorkspace()
{
    const { mode, label, value } = ToolbarWorkspace();
    const rows = rowB.toolbars.groups.map(({ id }) => ({
        key: id,
        type: kit.modal.rowTypes.select,
        label: StudioText(textKeys.namePrefix + id),
        options: Object.values(config.choices),
        value: value(id),
    }));
    const values = await FormModal({
        title: [config.title, label].join(config.divider),
        text: config.intro,
        confirm: config.save,
        rows,
    });
    if (!values)
    {
        return;
    }
    if (!SaveToolbarWorkspace(mode, values))
    {
        WorkspaceToast(config.failed);
        return;
    }
    SyncBarVisibility();
    RefitFloats();
}

/** A shared entry for the task toolbar preferences. */
export function ToolbarSettingsRow()
{
    return {
        label: config.title,
        tip: config.tip,
        run: customizeWorkspace,
    };
}

/** Adds the workspace visibility and reset rows to View > Toolbars. */
export function InstallToolbarsMenu()
{
    RegisterMenuSection(menuSection, () => [ToolbarSettingsRow(), resetRow()]);
}
