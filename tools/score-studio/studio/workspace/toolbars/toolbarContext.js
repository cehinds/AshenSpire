// Auto follows the active documents. Explicit choices apply to one task workspace,
// independently of layouts, control ordering and the gallery's global hidden parts.
import config from '../config/toolbarContext.json' with { type: 'json' };
import desk from '../desk/desk.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { AllGroups } from '../panels/panelsModelWell.js';
import { GetPanels } from '../panels/panelsStore.js';

let mode = desk.defaultMode;
const { choices } = config;

/** Use the same mode as the visible task switcher. */
export function SelectToolbarWorkspace(next)
{
    mode = next;
}

/** The workspace and the validated overrides for its toolbar groups. */
export function ToolbarWorkspace()
{
    const label = desk.sets.find(set => set.id === mode)?.label ?? desk.words.pins;
    const saved = ReadStoredJson(config.storage, {})[mode];
    const value = id => Object.hasOwn(choices, saved?.[id])
        ? choices[saved[id]]
        : choices.auto;
    return { mode, label, value };
}

/** Retain other workspaces and persist choice keys independently of their translated labels. */
export function SaveToolbarWorkspace(id, values)
{
    const saved = ReadStoredJson(config.storage, {});
    const keys = Object.keys(choices);
    const next = Object.fromEntries(Object.entries(values).map(([key, label]) =>
        [key, keys.find(name => choices[name] === label)]));
    WriteStoredJson(config.storage, { ...saved, [id]: next });
    return JSON.stringify(ReadStoredJson(config.storage, {})[id]) === JSON.stringify(next);
}

/** Evaluate once per redraw. Keep manually docked and floating bars available in Auto. */
export function ToolbarFilter()
{
    const { value } = ToolbarWorkspace();
    const active = new Set(AllGroups(GetPanels()).map(group => group.active));
    const absent = config.contexts
        .filter(rule => !active.has(rule.tab) && !(rule.pane && document.querySelector(rule.pane)))
        .flatMap(rule => rule.groups);
    return (id, onTop) =>
    {
        const choice = value(id);
        return choice === choices.show || (choice === choices.auto && (!onTop || !absent.includes(id)));
    };
}
