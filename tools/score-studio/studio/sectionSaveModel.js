// The pure side of saving one section: is it changed, what the save sends, and what the saved
// copy holds afterwards. A section owns one part of the data; every other part stays as saved.
import config from './sectionSaveModel.json' with { type: 'json' };
import { SingleAttributeSave } from './attributeSaveModel.js';

const SECTIONS = config.sections;
const FIELDS = config.fields;

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function formulasOf(data)
{
    return {
        [FIELDS.derivedStatRules]: data?.[FIELDS.derivedStatRules],
        [FIELDS.featureSwitches]: data?.[FIELDS.featureSwitches],
    };
}

function triggersOf(data, attributeId)
{
    const attribute = data?.[FIELDS.attributes]?.find(entry => entry.id === attributeId);
    return attribute?.[FIELDS.triggeredRules] ?? [];
}

/** True when the section's data differs from the saved copy. */
export function IsSectionDirty({
    saved,
    draft,
    section,
    attributeId,
})
{
    if (!saved)
    {
        return false;
    }
    if (section === SECTIONS.formulas)
    {
        return !sameValue(formulasOf(saved), formulasOf(draft));
    }
    if (section === SECTIONS.triggers)
    {
        return !sameValue(triggersOf(saved, attributeId), triggersOf(draft, attributeId));
    }
    return !sameValue(saved[FIELDS.attributes], draft[FIELDS.attributes]);
}

function withDraftTriggers(saved, draft, attributeId)
{
    const attribute = saved[FIELDS.attributes].find(entry => entry.id === attributeId);
    const draftTriggers = triggersOf(draft, attributeId);
    return attribute
        ? SingleAttributeSave(saved[FIELDS.attributes], {
            ...attribute,
            [FIELDS.triggeredRules]: draftTriggers,
        })
        : saved[FIELDS.attributes];
}

/** The saved copy with only this section's part replaced by the draft's. */
export function SectionSaveData({
    saved,
    draft,
    section,
    attributeId,
})
{
    if (section === SECTIONS.formulas)
    {
        return {
            ...saved,
            ...formulasOf(draft),
        };
    }
    if (section === SECTIONS.triggers)
    {
        return {
            ...saved,
            [FIELDS.attributes]: withDraftTriggers(saved, draft, attributeId),
        };
    }
    return {
        ...saved,
        [FIELDS.attributes]: draft[FIELDS.attributes],
    };
}

/** The draft with only this section's part put back to the saved copy's. */
export function SectionResetData({
    saved,
    draft,
    section,
    attributeId,
})
{
    if (section === SECTIONS.formulas)
    {
        return {
            ...draft,
            ...formulasOf(saved),
        };
    }
    if (section === SECTIONS.triggers)
    {
        return {
            ...draft,
            [FIELDS.attributes]: draft[FIELDS.attributes].map(entry => (
                entry.id === attributeId
                    ? {
                        ...entry,
                        [FIELDS.triggeredRules]: triggersOf(saved, attributeId),
                    }
                    : entry
            )),
        };
    }
    return {
        ...draft,
        [FIELDS.attributes]: saved[FIELDS.attributes],
    };
}
