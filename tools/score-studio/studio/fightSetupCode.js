// A Fight setup as JSON in the Code view: opening it there, and applying its edits back to the form.
import explorer from './workspace/config/explorer.json' with { type: 'json' };
import setupConfig from './playSetup.json' with { type: 'json' };
import { ValidateStoredSetup } from '../../../src/dev/fightSetup.js';
import { StudioText } from '../studioText.js';
import { OpenTab } from './workspace/code/codeState.js';
import { RevealPane } from './workspace/hosted/revealPane.js';
import { WorkspaceToast } from './workspace/kit/toast.js';
import {
    RefreshKnownSetups,
    ReplaceSetup,
    SetupById,
} from './fightSetupStore.js';

const { kinds, paths, panes } = explorer;
const TEXT_ROOT = 'fightSetups.code';
const NO_TOAST_ACTION = null;
const PROBLEM_JOIN = ' ';

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function codeFile(setup)
{
    const id = setup[setupConfig.idKey];
    const name = `${id}${paths.extension}`;
    return {
        path: `${paths.folders.fight}${paths.separator}${name}`,
        name,
        label: setup[setupConfig.nameKey] || '',
        kind: kinds.fight,
        ref: id,
        changed: false,
        generated: false,
    };
}

/** The Code view's source for a setup: how to find it, show it and apply its edited text. */
export const FightSetupCodeSource = Object.freeze({
    find: (id) => SetupById(id),
    apply: ApplyFightSetupJsonText,
});

/** Applies edited setup JSON to the saved setup `id`; { problem ('' when applied), name }. */
export function ApplyFightSetupJsonText(id, text)
{
    const next = JSON.parse(text);
    if (next?.[setupConfig.idKey] !== id)
    {
        return { problem: words('idChanged', { id }) };
    }
    const problems = ValidateStoredSetup(next);
    if (problems.length > 0)
    {
        return { problem: problems.join(PROBLEM_JOIN) };
    }
    ReplaceSetup(id, next);
    return {
        problem: '',
        name: next[setupConfig.nameKey],
    };
}

/** Opens the setup's JSON in the Code view. */
export async function OpenFightSetupInCode(context)
{
    await RefreshKnownSetups();
    const setup = context.entry.Read();
    OpenTab(codeFile(setup));
    RevealPane(panes.code);
    const name = setup[setupConfig.nameKey];
    WorkspaceToast(words('opened', { name }), NO_TOAST_ACTION);
    context.setStatus(words('opened', { name }));
}
