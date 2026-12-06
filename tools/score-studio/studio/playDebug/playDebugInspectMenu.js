// The right-click menu over a game object, in the workspace's one menu. The model says what each
// entry is; the actions run it. The game only reports the hit and where the pointer was.
import kit from '../workspace/config/kit.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { AnchorMenu, ShowMenu } from '../workspace/kit/menu.js';
import { InspectActions } from './playDebugInspectActions.js';
import { InspectMenuModel } from './playDebugInspectModel.js';
import { HideInspectHover, HitWords, PagePoint } from './playDebugOverlay.js';

const TEXT_ROOT = 'workspaceHosted.inspect';
const NO_BOX = 0;
const NO_ATTRIBUTE = null;
const NO_CLASS_CHANGE = () => undefined;

// A zero-size box where the pointer was, so the menu opens at the point.
function pointAnchor(point)
{
    const box = {
        top: point.y,
        bottom: point.y,
        left: point.x,
        right: point.x,
        width: NO_BOX,
        height: NO_BOX,
    };
    return {
        id: '',
        isConnected: true,
        textContent: '',
        classList: {
            add: NO_CLASS_CHANGE,
            remove: NO_CLASS_CHANGE,
        },
        getAttribute: () => NO_ATTRIBUTE,
        getBoundingClientRect: () => box,
    };
}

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

/** Opens the menu for an inspectMenu message: the object's name first, then its entries. */
export function OpenInspectMenu(payload)
{
    const at = PagePoint(payload.viewport, payload.point);
    if (!at || !payload.hit)
    {
        return;
    }
    HideInspectHover();
    const entries = InspectMenuModel(payload.hit, CurrentExplorerFiles())
        .map((model) => entryOf(model, payload.hit));
    const anchor = pointAnchor(at);
    ShowMenu(anchor, [{ head: HitWords(payload.hit).title }, ...entries]);
    AnchorMenu(anchor);
}
