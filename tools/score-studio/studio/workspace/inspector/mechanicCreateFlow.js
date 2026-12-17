// New mechanic from the picker: the same entry the Mechanics section's New makes (a variant that
// extends a base and holds only its tweaks), in the file of its base, then its keyword is staged.
import editorConfig from '../../../contentEditor/contentEditor.json' with { type: 'json' };
import contentApi from '../../../contentEditor/contentApi.json' with { type: 'json' };
import mechanicsSection from '../../../contentEditor/sections/mechanics.json'
    with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import mechanicCreate from '../config/mechanicCreate.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    ContentEditorStore,
    RedrawContentSection,
} from '../../../contentEditor/contentEditor.js';
import { LoadSelfTemplates } from '../../../contentEditor/entryTemplates.js';
import { SectionIdForFile } from '../../../contentEditor/fileSections.js';
import fileSectionKeys from '../../../contentEditor/fileSections.json' with { type: 'json' };
import { CreateFromTemplate } from '../../../contentEditor/newEntry.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import { FormModal, Modal } from '../kit/modal.js';
import {
    FileHolding,
    MechanicDefaults,
} from './mechanicCreateModel.js';
import { RegisterMechanicKeyword } from './mechanicKeyword.js';

const SELECT_ROW = kit.modal.rowTypes.select;
const templateSource = {
    ...editorConfig.templates,
    extension: contentApi.listExtension,
};

function createWords(key, tokens)
{
    return StudioText([mechanicCreate.textRoot, key].join(mechanicCreate.keySeparator), tokens);
}

async function openStore()
{
    return (await ContentEditorStore()) ?? (await OpenGameRules(), ContentEditorStore());
}

function rowOf(spec, values, baseIds)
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
        row.options = baseIds;
    }
    return row;
}

async function askValues(values, baseIds, problem)
{
    return FormModal({
        title: createWords(mechanicCreate.textKeys.title),
        text: problem || createWords(mechanicCreate.textKeys.note),
        confirm: createWords(mechanicCreate.textKeys.confirm),
        rows: mechanicCreate.rows.map((spec) => rowOf(spec, values, baseIds)),
    });
}

// The files of the mechanics folder, loaded, with the first as the section stand-in.
async function openTable(store)
{
    const paths = (await store.FolderFiles(mechanicsSection.filesIn))
        .filter((path) => path.endsWith(contentApi.listExtension));
    const standIn = { [fileSectionKeys.keys.siblingFolder]: mechanicsSection.filesIn };
    const templates = await LoadSelfTemplates(standIn, templateSource, store);
    const roots = new Map(paths.map((path) => [path, store.Root(path)]));
    return {
        templates,
        roots,
    };
}

function addTo(store, table, values)
{
    const base = values[mechanicCreate.baseRowKey];
    const file = FileHolding(table.roots, base);
    return CreateFromTemplate({
        section: {
            ...mechanicCreate.section,
            file,
        },
        store,
        templates: table.templates,
        entries: [],
        templateId: base,
        id: values[mechanicCreate.idRowKey],
        extension: contentApi.listExtension,
    });
}

// The Mechanics section of the file the entry went to, so an open one shows it.
function redrawFileSection(file)
{
    return RedrawContentSection(SectionIdForFile(mechanicsSection, file));
}

async function askUntilAdded(store, table, typedText)
{
    const baseIds = table.templates.TemplateIds();
    let values = MechanicDefaults(typedText, baseIds);
    let problem = '';
    for (;;)
    {
        const answer = await askValues(values, baseIds, problem);
        if (!answer)
        {
            return null;
        }
        values = answer;
        const result = addTo(store, table, values);
        if (!result.problem)
        {
            redrawFileSection(FileHolding(table.roots, values[mechanicCreate.baseRowKey]));
            return {
                ...result,
                values,
            };
        }
        problem = result.problem;
    }
}

/**
 * Asks for a base and an id, adds the variant to the base's file and stages its keyword.
 * Resolves to { id, values }, or null when the dialog was cancelled.
 */
export async function CreateMechanic(typedText)
{
    const store = await openStore();
    if (!store)
    {
        await Modal({
            title: createWords(mechanicCreate.textKeys.title),
            text: createWords(mechanicCreate.textKeys.noStore),
            cancelLabel: '',
        });
        return null;
    }
    const table = await openTable(store);
    const added = await askUntilAdded(store, table, typedText);
    if (!added)
    {
        return null;
    }
    await RegisterMechanicKeyword(store, added.id, added.values[mechanicCreate.whyRowKey]);
    return added;
}
