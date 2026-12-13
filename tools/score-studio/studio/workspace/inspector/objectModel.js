// Each tab owns one snapshot. Only the on-Apply path borrows the gallery selection.
import config from './objectDocument.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import character from '../character/characterConfig.json' with { type: 'json' };
import { GalleryKind } from '../../../workingContext.js';
import { state, StudioUi } from '../../studioState.js';
import { GalleryClasses } from '../../galleryClasses.js';
import { AttributeLabel } from '../../dynamicChoices.js';
import { TemplateCardProblem } from '../../cardJsonDialog.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { HydrateCharacter, PatchCharacter } from '../character/characterModel.js';
import { GetLayoutName } from '../panels/panelsStore.js';
import { BasicsRows, FieldValue } from './cardViewModel.js';
import { SetDraftField, WithCardSelected } from './cardFieldEdits.js';
import { InspectorMode, VisibleProperties } from './designerModel.js';
import { LayoutFor } from './propertyLayoutModel.js';

const { words, types } = config;
const { defaults } = character;
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const number = (min, max) => ({ type: types.number, range: { min, max } });
const read = (record, id) => id.split(config.path).reduce((data, key) => data[key], record);

function live({ kind, id })
{
    if (kind === config.card)
    {
        return state.cards.find(row => row.id === id);
    }
    return kind === config.character ? HydrateCharacter(id) : null;
}

/** Captures exactly one current record, including character overrides and project identity. */
export function ObjectSnapshot({ kind, id })
{
    const original = structuredClone(live({ kind, id }));
    return original ? { id, kind, original, project: StudioUi.projectSession?.Id } : null;
}

/** Changes elsewhere in the same project are harmless. A changed target needs a fresh edit. */
export function ObjectIsCurrent(snapshot)
{
    return snapshot.project === StudioUi.projectSession?.Id
        && same(snapshot.original, live(snapshot));
}

function characterField(draft, spec)
{
    const value = read(draft, spec.id);
    const field = { ...spec, value };
    if (spec.id === config.classKey)
    {
        const classes = GalleryClasses().map(row => ({ value: row.id, label: row.name }));
        field.choices = [{ value: '', label: words.noClass }, ...classes];
    }
    else if (spec.options)
    {
        field.choices = character[spec.options].map(value => ({ value, label: value }));
    }
    else if (spec.id === config.tagsKey)
    {
        field.value = value.join(config.comma);
    }
    else if (spec.type === types.number)
    {
        field.range = { min: defaults.minLevel, max: defaults.maxLevel };
    }
    return field;
}

function characterGroups(draft)
{
    const groups = config.groups.map(group => ({
        label: group.label,
        fields: group.fields.filter(spec => spec.enemy === undefined || spec.enemy === draft.enemy)
            .map(spec => characterField(draft, spec)),
    }));
    const fields = Object.entries(draft.attributes).map(([key, value]) => ({
        id: [config.attributesKey, key].join(config.path),
        label: AttributeLabel(key),
        value,
        ...number(defaults.attrMin, defaults.attrMax),
    }));
    return [...groups, { label: words.attributes, fields }];
}

function cardGroups(draft, all)
{
    const saved = LayoutFor(GetLayoutName(), GalleryKind.Cards).design;
    const prefs = all ? null : saved?.groups?.[layout.scopes.fields];
    const ids = prefs?.filter(row => !row.hidden) ?? inspector.basics.fields;
    const basics = BasicsRows(draft, ids.map(row => row.id));
    const rows = prefs
        ? VisibleProperties(basics, prefs, InspectorMode(), id => FieldValue(id, draft).value)
        : basics;
    const groups = [{ label: words.details, fields: [] }];
    const sections = new Map();
    for (const section of saved?.sections ?? [])
    {
        const group = { label: section.label, fields: [] };
        sections.set(section.id, group);
        groups.push(group);
    }
    for (const row of rows)
    {
        const group = sections.get(row.display?.section) ?? groups[0];
        group.fields.push({
            ...row,
            choices: row.allowNumber ? null : row.choices,
            type: row.display?.control || row.kind,
        });
    }
    return groups.filter(group => group.fields.length);
}

/** Rebuilds visible rows from the draft so changes to cost rules and conditions resolve locally. */
export function ObjectGroups(snapshot, draft, all = false)
{
    return snapshot.kind === config.card ? cardGroups(draft, all) : characterGroups(draft);
}

function checked(field, value)
{
    if (field.locked)
    {
        throw new Error(words.blocked);
    }
    if (field.range)
    {
        const { min, max } = field.range;
        const parsed = Number(value);
        if (value === '' || !Number.isInteger(parsed) || parsed < min || parsed > max)
        {
            throw new Error([field.label, words.range, min, max].join(config.join));
        }
        return parsed;
    }
    if (field.choices)
    {
        const choice = field.choices.find(row => String(row.value) === value);
        if (!choice)
        {
            throw new Error([field.label, words.invalid].join(config.join));
        }
        return choice.value;
    }
    if (field.id === config.tintKey && value
        && !new RegExp(character.strings.hexColorPattern).test(value))
    {
        throw new Error(words.color);
    }
    if (field.id === config.tagsKey)
    {
        return [...new Set(value.split(config.separator).map(tag => tag.trim()).filter(Boolean))];
    }
    return value;
}

function assign(record, field, value)
{
    const parts = field.id.split(config.path);
    const key = parts.pop();
    const target = parts.reduce((obj, key) => obj[key], record);
    target[key] = value;
    if (field.id === config.levelKey)
    {
        record.levelProfile = { min: value, max: value };
    }
    if (record.enemy)
    {
        record.level = record.levelProfile.min;
    }
}

function apply(record, changes, card)
{
    for (const { field, value } of changes)
    {
        if (field.id === config.nameKey)
        {
            record.name = value;
            if (card)
            {
                record._autoName = false;
            }
        }
        else if (card)
        {
            SetDraftField(record, field.id, value);
        }
        else
        {
            assign(record, field, value);
        }
    }
}

/** Replay edits on a detached object using the same field setters as the docked Inspector. */
export function ObjectPlan(snapshot, edits)
{
    const card = snapshot.kind === config.card;
    const draft = structuredClone(snapshot.original);
    const changes = [];
    for (const [id, raw] of edits)
    {
        const row = id === config.nameKey
            ? { id }
            : ObjectGroups(snapshot, draft, true).flatMap(group => group.fields)
                .find(entry => entry.id === id);
        if (!row || typeof raw !== typeof '')
        {
            throw new Error(words.invalid);
        }
        const value = id === config.nameKey ? raw.trim() : checked(row, raw);
        if (id === config.nameKey && !value)
        {
            throw new Error(words.unnamed);
        }
        const edit = { field: row, value };
        apply(draft, [edit], card);
        changes.push(edit);
    }
    if (card)
    {
        const issue = TemplateCardProblem(draft);
        if (issue)
        {
            throw new Error(issue);
        }
    }
    else if (draft.levelProfile.min > draft.levelProfile.max)
    {
        throw new Error(words.order);
    }
    const score = card ? ScoreCardEntry(structuredClone(draft)) : null;
    return { changes, score, draft, dirty: !same(snapshot.original, draft) };
}

/** One native history entry. Cancel, invalid fields and conflicts never enter this path. */
export function CommitObject(snapshot, edits)
{
    if (!ObjectIsCurrent(snapshot))
    {
        throw new Error(words.stale);
    }
    const { changes, dirty, draft } = ObjectPlan(snapshot, edits);
    if (!dirty)
    {
        return;
    }
    if (snapshot.kind === config.card)
    {
        const autoName = snapshot.original.name === draft.name;
        WithCardSelected(snapshot.id, () => MutateSelectedCard(
            record => apply(record, changes, true),
            { autoName },
        ));
    }
    else
    {
        PatchCharacter(snapshot.id, record => apply(record, changes, false));
    }
}
