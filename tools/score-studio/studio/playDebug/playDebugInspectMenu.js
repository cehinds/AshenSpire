// The right-click menu over a game object, in the workspace's one menu. The model says what each
// entry is; the actions run it. The game only reports the hit and where the pointer was.
import kit from '../workspace/config/kit.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { InspectActions } from './playDebugInspectActions.js';
import { ShowMenuAt } from './playDebugPointMenu.js';
import { InspectMenuModel } from './playDebugInspectModel.js';
import { HideInspectHover, HitWords, PagePoint } from './playDebugOverlay.js';

const TEXT_ROOT = 'workspaceHosted.inspect';

function entryOf(model, hit)
{
    if (model.separator)
    {
        return kit.menu.separatorEntry;
    }
    const why = model.why
        ? StudioText(`${TEXT_ROOT}.why.${model.why}`, {
            kind: hit.kind,
            id: hit.id,
        })
        : undefined;
    return {
        label: StudioText(`${TEXT_ROOT}.menu.${model.id}`),
        run: () => InspectActions[model.id](hit),
        unavailable: why,
    };
}

/** The menu entries for a hit: its name first, then what Studio can do with it. */
export function InspectEntries(hit)
{
    const entries = InspectMenuModel(hit, CurrentExplorerFiles())
        .map((model) => entryOf(model, hit));
    return [{ head: HitWords(hit).title }, ...entries];
}

/** Opens the menu for an inspectMenu message. */
export function OpenInspectMenu(payload)
{
    const at = PagePoint(payload.viewport, payload.point);
    if (!at || !payload.hit)
    {
        return;
    }
    HideInspectHover();
    ShowMenuAt(at, InspectEntries(payload.hit));
}
