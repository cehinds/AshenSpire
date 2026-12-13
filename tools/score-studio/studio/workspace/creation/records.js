import config from './creation.json' with { type: 'json' };
import loadout from '../../../loadoutStore.json' with { type: 'json' };
import { FreshCardId } from '../../../cardTemplates.js';
import { createCustomClass, createCustomDeck } from '../../../customDecks.js';
import { CreateCustomCharacterRecord } from '../character/characterFactory.js';
import { HydrateCharacter } from '../character/characterModel.js';
import { BlankCardDefaults } from '../../cardCommands.js';
import { NormalizeStudioCard, RefreshDerivedTags, ScoreCardEntry } from '../../cardModel.js';
import { TemplateCardProblem } from '../../cardJsonDialog.js';
import { TextFromEffects } from '../../effectText.js';
import { state } from '../../studioState.js';
import { RecordsOf } from '../kinds/kindRecords.js';
import { Properties } from './inheritance.js';

const { words, keys } = config;
const object = value => value && typeof value === typeof {} && !Array.isArray(value);

function checkField(key, value)
{
    if (key === keys.cost && value === config.variableCost)
    {
        return true;
    }
    if (config.numbers.includes(key))
    {
        return Number.isFinite(value) && value >= 0;
    }
    if (config.text.includes(key))
    {
        return typeof value === typeof '';
    }
    if (config.arrays.includes(key))
    {
        return Array.isArray(value);
    }
    return !config.record.includes(key) || object(value);
}

function validate(type, fields)
{
    for (const [key, value] of Object.entries(fields))
    {
        if (!type.keys.includes(key))
        {
            throw new Error([words.unknown, key].join(config.space));
        }
        if (!checkField(key, value))
        {
            throw new Error([words.badField, key].join(config.space));
        }
    }
}

function buildCard(values)
{
    const card = {
        ...BlankCardDefaults(),
        ...values,
        id: FreshCardId(state.cards),
    };
    const problem = TemplateCardProblem(card);
    if (problem)
    {
        throw new Error(problem);
    }
    NormalizeStudioCard(card);
    RefreshDerivedTags(card);
    if (values.textTemplate !== undefined)
    {
        card._autoText = false;
    }
    else
    {
        card.textTemplate = TextFromEffects(card);
    }
    return card;
}

function buildLoadout(values, taken)
{
    const slug = values.name.toLowerCase().replace(/[^a-z0-9]+/g, config.joiner)
        .replace(/^_+|_+$/g, '');
    const base = loadout.idPrefix + (slug || loadout.idFallbackSlug);
    let id = base;
    let suffix = loadout.firstDuplicateSuffix;
    while (taken.has(id))
    {
        id = [base, suffix].join(config.joiner);
        suffix += 1;
    }
    return {
        itemKeys: [],
        assignedClassId: null,
        notes: '',
        ...values,
        id,
    };
}

const builders = {
    card: buildCard,
    character: CreateCustomCharacterRecord,
    class: createCustomClass,
    deck: createCustomDeck,
    loadout: buildLoadout,
};

/** Removes record identity from a pasted definition and rejects unknown properties. */
export function ReadFields(type, text)
{
    const values = JSON.parse(text, (key, value) =>
    {
        if (keys.block.includes(key))
        {
            throw new Error(words.invalid);
        }
        return value;
    });
    if (!object(values))
    {
        throw new Error(words.invalid);
    }
    for (const key of keys.ignore)
    {
        delete values[key];
    }
    delete values.id;
    delete values.name;
    validate(type, values);
    return values;
}

/** Uses the same record factories and scoring engine as the galleries. */
export function PlanRecord(type, rawName, fields, records = RecordsOf(type.kind))
{
    const name = rawName.trim();
    if (!name)
    {
        throw new Error(words.nameMissing);
    }
    if (records.some(row => row.name?.toLowerCase() === name.toLowerCase()))
    {
        throw new Error(words.exists);
    }
    validate(type, fields);
    const taken = new Set(records.map(row => row.id));
    const build = builders[type.builder];
    const record = build({ ...structuredClone(fields), name }, taken);
    if (!record.id || taken.has(record.id))
    {
        throw new Error(words.exists);
    }
    const score = type.kind === keys.card
        ? ScoreCardEntry(structuredClone(record))
        : null;
    return { record, score };
}

/** Hydrates the summary records behind the character gallery before copying fields. */
export function SourceRecords(type)
{
    const rows = RecordsOf(type.kind);
    return type.kind === keys.character
        ? rows.map(row => ({ ...row, ...HydrateCharacter(row) }))
        : rows;
}

/** The template list contains saved mechanics and active gallery definitions. */
export function Sources(type, templates)
{
    const rows = SourceRecords(type);
    const existing = rows.map(row => ({
        id: row.id,
        label: row.name || row.id,
        value: row,
    }));
    const saved = templates && type.kind === keys.card
        ? (state.templates ?? []).map(entry => ({
            id: entry.id,
            label: [config.templateLabel, entry.name].join(config.split),
            value: entry.card,
        }))
        : [];
    return [...saved, ...existing];
}

/** Uses the schema's working blank object, including project-specific card defaults. */
export function BlankFields(type)
{
    const plan = PlanRecord(type, type.label, {}, []);
    return Properties(type, plan.record);
}
