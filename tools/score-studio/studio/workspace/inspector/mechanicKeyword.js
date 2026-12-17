// A new mechanic is a keyword too: a row in the keywords file and a scoring entry staged like a
// weight edit, so the tag picker lists it at once. The Mechanics section's New runs this too.
import mechanicCreate from '../config/mechanicCreate.json' with { type: 'json' };
import { RegisterCreateHook } from '../../../contentEditor/createHooks.js';
import { WordsOf } from '../../../contentEditor/fileSections.js';
import { PopulateAddFeatureDropdown } from '../../addFeatureList.js';
import { state } from '../../studioState.js';
import { ApplyWeightEdit } from '../../weightStaging.js';
import { KeywordRow, KeywordScoringEntry } from './mechanicCreateModel.js';

async function addKeywordRow(store, id, why)
{
    const rows = await store.Load(mechanicCreate.keywordsFile);
    const known = rows.some((row) => row[mechanicCreate.keywordRowKeys.id] === id);
    if (known)
    {
        return;
    }
    rows.push(KeywordRow(id, WordsOf(id), why));
    store.MarkChanged(mechanicCreate.keywordsFile);
}

/** Makes `id` a keyword: its row in the keywords file and its staged scoring entry. */
export async function RegisterMechanicKeyword(store, id, why = '')
{
    await addKeywordRow(store, id, why);
    ApplyWeightEdit(() =>
    {
        state.scoring.keywords ??= {};
        state.scoring.keywords[id] ??= KeywordScoringEntry();
    });
    PopulateAddFeatureDropdown();
}

RegisterCreateHook(mechanicCreate.hookName, ({ id, store }) => RegisterMechanicKeyword(store, id));
