// The `fightSetup` field check: the Fight setups section shows what stops a setup from running on
// the field that holds it. Which ids are known comes from the section's `knownIds` sources.
import { StoredSetupProblems } from '../../../../src/dev/fightSetup.js';
import { RegisterFieldCheck } from './fieldChecks.js';
import {
    SourceFiles,
    SourceFolders,
    SourceOptions,
} from './optionSource.js';

export const FIGHT_SETUP_CHECK = 'fightSetup';
const NO_ENTRY = {};

function sourcesOf(context)
{
    return Object.values(context.section.knownIds || NO_ENTRY);
}

function knownIdLists(context)
{
    const lists = Object.entries(context.section.knownIds || NO_ENTRY).map(([name, source]) => [
        name,
        SourceOptions(source, {
            store: context.store,
            sections: context.sections,
            entryValue: NO_ENTRY,
        }),
    ]);
    return Object.fromEntries(lists);
}

async function loadKnownIds(context)
{
    const sources = sourcesOf(context);
    const files = sources.flatMap((source) => SourceFiles(source, context.sections));
    const folders = sources.flatMap((source) => SourceFolders(source, context.sections));
    const listed = await Promise.all(folders.map((folder) => context.store.FolderFiles(folder)));
    const all = new Set([
        ...files,
        ...listed.flat(),
    ]);
    await Promise.all([...all].map((file) => context.store.Load(file)));
}

RegisterFieldCheck(
    FIGHT_SETUP_CHECK,
    (entryValue, context) => StoredSetupProblems(entryValue, knownIdLists(context)),
    loadKnownIds,
);
