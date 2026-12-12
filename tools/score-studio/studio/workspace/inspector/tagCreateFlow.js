// Create tag from the picker: a dialog for the tag's fields, then the tag is written as a row of
// the tag tree (nodes.csv) through the Game rules store, so Save and the project-safety checks
// apply and the Tags section lists it.
import kit from '../config/kit.json' with { type: 'json' };
import tagCreate from '../config/tagCreate.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    ContentEditorStore,
    RedrawContentSection,
} from '../../../contentEditor/contentEditor.js';
import { CustomTagNodeDefaults, MasterTagCatalog } from '../../activeTags.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import { FormModal, Modal } from '../kit/modal.js';
import { FeatureEdits } from './featureEdits.js';
import {
    AddTagNode,
    FullTagId,
    GroupChoices,
    InitialValues,
    TagNodeFrom,
    TagTreeTarget,
    TagProblem,
    WeightOf,
} from './tagCreateModel.js';

const NO_WEIGHT = tagCreate.defaultWeight;
const SELECT_ROW = kit.modal.rowTypes.select;

function createWords(key, tokens)
{
    return StudioText([tagCreate.textRoot, key].join(tagCreate.keySeparator), tokens);
}

async function openStore()
{
    return (await ContentEditorStore()) ?? (await OpenGameRules(), ContentEditorStore());
}

function rowOf(spec, values, groups)
{
    const row = {
        key: spec.key,
        type: spec.type,
        label: createWords(spec.label),
        tip: createWords(spec.tip),
        value: values[spec.key],
    };
    if (spec.type === SELECT_ROW)
    {
        row.options = groups.map((group) => group.label);
        row.value = groups.find((group) => group.value === values.group)?.label;
    }
    return row;
}

function noteKeyFor(context)
{
    return tagCreate.noteContexts[context]
        ?? tagCreate.noteContexts[tagCreate.defaultNoteContext];
}

async function askValues(values, problem, context)
{
    const groups = GroupChoices();
    const answer = await FormModal({
        title: createWords(tagCreate.textKeys.title),
        text: problem || createWords(noteKeyFor(context)),
        confirm: createWords(tagCreate.textKeys.confirm),
        rows: tagCreate.rows.map((spec) => rowOf(spec, values, groups)),
    });
    if (!answer)
    {
        return null;
    }
    return {
        ...answer,
        group: groups.find((group) => group.label === answer.group)?.value ?? values.group,
    };
}

async function askUntilValid(typedText, existingIds, context)
{
    let values = InitialValues(typedText);
    let problem = '';
    for (;;)
    {
        const answer = await askValues(values, problem, context);
        if (!answer)
        {
            return null;
        }
        values = answer;
        problem = TagProblem(values, existingIds);
        if (!problem)
        {
            return values;
        }
    }
}

// Saved at once into the project, so the pickers list the new tag without a separate Save.
async function publishTag(store)
{
    await store.File(TagTreeTarget.file).Save();
    RedrawContentSection(TagTreeTarget.sectionId);
}

/**
 * Asks for the new tag's fields, writes it to the tag tree and stages its weight.
 * Resolves to the created tag's { id }, or null when the dialog was cancelled.
 */
export async function CreateTagNode(typedText, context = tagCreate.defaultNoteContext)
{
    const store = await openStore();
    if (!store)
    {
        await Modal({
            title: createWords(tagCreate.textKeys.title),
            text: createWords(tagCreate.textKeys.noStore),
            cancelLabel: '',
        });
        return null;
    }
    await store.Load(TagTreeTarget.file);
    const existingIds = MasterTagCatalog().map((entry) => entry.id);
    const values = await askUntilValid(typedText, existingIds, context);
    if (!values)
    {
        return null;
    }
    const record = TagNodeFrom(values, CustomTagNodeDefaults());
    await AddTagNode(store, record);
    await publishTag(store);
    const id = FullTagId(values);
    if (WeightOf(values) !== NO_WEIGHT)
    {
        FeatureEdits.setTagWeight(id, WeightOf(values));
    }
    return { id };
}
