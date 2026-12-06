// The right-click menu over a game object, in the workspace's one menu. The model says what each
// entry is; the actions run it. The game only reports the hit and where the pointer was.
import kit from '../workspace/config/kit.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { CurrentExplorerFiles } from '../workspace/explorer/explorerSource.js';
import { InspectActions } from './playDebugInspectActions.js';
import { ShowMenuAt } from './playDebugPointMenu.js';
import { InspectMenuModel } from './playDebugInspectModel.js';
import { RunActionFlow, ChoiceSources } from './playActionsFlow.js';
import { ActionMenuModel } from './playActionsModel.js';
import { PlayDebugState } from './playDebugChannel.js';
import { HideInspectHover, HitWords, PagePoint } from './playDebugOverlay.js';

const TEXT_ROOT = 'workspaceHosted.inspect';
const ACT_ROOT = 'workspaceHosted.act';
const NO_ENTRIES = 0;
const NO_LIST = [];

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

function actEntry(model, hit)
{
    return {
        label: StudioText(`${ACT_ROOT}.menu.${model.id}`),
        run: () => RunActionFlow(model.id, hit),
        unavailable: model.why
            ? StudioText(`${ACT_ROOT}.why.${model.why}`)
            : undefined,
    };
}

// What can be done to the fight itself: after the Studio entries, set apart by a separator.
function actEntries(hit)
{
    const models = ActionMenuModel(hit, {
        ready: PlayDebugState().ready,
        choices: Object.fromEntries(
            Object.entries(ChoiceSources(hit))
                .map(([name, list]) => [name, list.length]),
        ),
    });
    return models.length === NO_ENTRIES
        ? NO_LIST
        : [kit.menu.separatorEntry, ...models.map((model) => actEntry(model, hit))];
}

/**
 * The menu entries for a hit: its name first, then what Studio can do with it and with the
 * fight.
 */
export function InspectEntries(hit)
{
    const entries = InspectMenuModel(hit, CurrentExplorerFiles())
        .map((model) => entryOf(model, hit));
    return [{ head: HitWords(hit).title }, ...entries, ...actEntries(hit)];
}

/** Opens the same menu at a page point for an object found in Studio (a Watch row). */
export function OpenActMenuAt(point, hit)
{
    ShowMenuAt(point, InspectEntries(hit));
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
