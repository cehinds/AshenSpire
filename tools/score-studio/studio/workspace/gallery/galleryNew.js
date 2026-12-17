// The + New tile: one button per kind, stacked and centred, and the menu of the kinds a section
// can make. A kind Studio cannot make yet shows its button disabled with the not-wired tip.
import gallery from '../config/galleryConfig.js';
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { NewActions } from './galleryActions.js';

const { classes, newTiles } = gallery;
const DISABLED_VALUE = true;

function newText(kind, part)
{
    return StudioText(`workspaceGallery.new.${kind}${part}`);
}

/** What the + New control of a kind runs, or undefined when Studio cannot make one yet. */
export function NewRunnerOf(kind)
{
    const actionId = newTiles[kind];
    return actionId
        ? NewActions[actionId]
        : undefined;
}

function buttonLabel(kind, single)
{
    const label = newText(kind, 'Label');
    return single
        ? StudioText('workspaceGallery.new.single', { label: label.toLowerCase() })
        : StudioText('workspaceGallery.new.several', { label });
}

function buttonTip(kind)
{
    return StudioText(
        'workspaceGallery.new.singleTip',
        {
            label: newText(kind, 'Label').toLowerCase(),
            tip: newText(kind, 'Tip'),
        },
    );
}

function newButton(kind, single)
{
    const button = El(DomTag.Button, classes.newButton, buttonLabel(kind, single));
    button.type = InputType.button;
    button.title = buttonTip(kind);
    const run = NewRunnerOf(kind);
    if (!run)
    {
        button.disabled = DISABLED_VALUE;
        button.title = StudioText(kit.textKeys.notWired);
        return button;
    }
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        run();
    });
    return button;
}

/** The New tile for the kinds a section makes; one kind reads "+ New deck", several "+ Deck". */
export function NewTile(kindList)
{
    const tile = El(DomTag.Div, classes.newTile);
    const stack = El(DomTag.Div, classes.newStack);
    const single = kindList.length === 1;
    kindList.forEach(kind => stack.append(newButton(kind, single)));
    tile.append(stack);
    return tile;
}
