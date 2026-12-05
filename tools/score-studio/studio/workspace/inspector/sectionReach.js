// Makes the clickable parts of a section's rows that are not buttons (a weight chip, the card
// text, its Auto or Custom mark) reachable with Tab and pressable with Enter or Space.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { IsSectionPane } from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';
import { MakeKeyboardOperable } from './sectionKeyboard.js';

const REACH_SELECTOR = tools.keyboard.reach.join(', ');
const REACH_IDS = new Set([
    ...Object.values(inspector.ids),
    ...inspector.studioSections.order,
]);

function holdsSections(id)
{
    return REACH_IDS.has(id) || IsSectionPane(GetPanels(), id);
}

function onNodeDrawn(node, id)
{
    if (!holdsSections(id))
    {
        return;
    }
    node.querySelectorAll(REACH_SELECTOR).forEach(MakeKeyboardOperable);
}

/** Registers the keyboard reach on the panels' draw hook; returns the function that removes it. */
export function InstallSectionReach()
{
    return OnPanelsHook(PanelsHooks.nodeDrawn, onNodeDrawn);
}
