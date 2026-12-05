// A Fight setup as JSON in the Code view: opening it there.
// Its edits apply back to the form.
import explorer from './workspace/config/explorer.json' with { type: 'json' };
import setupConfig from './playSetup.json' with { type: 'json' };
import studioConfig from './fightSetupStudio.json' with { type: 'json' };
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
const { words: wordKeys, problemJoin, textRoot } = studioConfig;
const NO_TOAST_ACTION = null;

function words(key, tokens)
{
    return StudioText(`${textRoot}.${key}`, tokens);
}

function codeFile(setup)
{
    const id = setup[setupConfig.idField];
    const name = `${id}${paths.extension}`;
    return {
        path: `${paths.folders.fight}${paths.separator}${name}`,
        name,
        label: setup[setupConfig.nameField] || '',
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
    if (next?.[setupConfig.idField] !== id)
    {
        return { problem: words(wordKeys.idChanged, { id }) };
    }
    const problems = ValidateStoredSetup(next);
    if (problems.length)
    {
        return { problem: problems.join(problemJoin) };
    }
    ReplaceSetup(id, next);
    return {
        problem: studioConfig.empty,
        name: next[setupConfig.nameField],
    };
}

/** Opens the setup's JSON in the Code view. */
export async function OpenFightSetupInCode(context)
{
    await RefreshKnownSetups();
    const setup = context.entry.Read();
    OpenTab(codeFile(setup));
    RevealPane(panes.code);
    const name = setup[setupConfig.nameField];
    WorkspaceToast(words(wordKeys.opened, { name }), NO_TOAST_ACTION);
    context.setStatus(words(wordKeys.opened, { name }));
}
