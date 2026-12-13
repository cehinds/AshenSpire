import { UiFormTemplate } from '../../../../../src/model/strings.js';
import config from './menuValidation.json' with { type: 'json' };

const { words } = config;
const list = Array.isArray;
const record = value => value && typeof value === typeof {} && !list(value);
const named = value => typeof value === typeof '' && Boolean(value.trim());
const unique = values => new Set(values).size === values.length;
const names = values => list(values) && values.every(named) && unique(values);
const selector = /^\.[a-zA-Z][\w-]*(?::not\(\.[a-zA-Z][\w-]*\))?(?: \.[a-zA-Z][\w-]*)?$/;

function checkEntries(entries, read, validate, message)
{
    if (!list(entries))
    {
        return [message];
    }
    const issues = [];
    const seen = new Set();
    entries.forEach((entry, index) =>
    {
        const name = read(entry);
        const reason = seen.has(name) ? words.duplicate : message;
        if (!named(name) || seen.has(name) || !validate(entry))
        {
            issues.push([name || index + 1, reason].join(config.join));
        }
        seen.add(name);
    });
    return issues;
}

function rowValid(row)
{
    if (row.family)
    {
        return config.families.includes(row.family)
            && names(row.order)
            && record(row.overrides)
            && record(row.defaults);
    }
    return named(row.cat)
        && (!row.type || config.types.includes(row.type))
        && (row.choices === undefined || list(row.choices))
        && (row.step === undefined || Number.isFinite(row.step) && row.step > 0)
        && !(row.min > row.max);
}

function screens(source)
{
    if (!record(source?.screens))
    {
        return [words.screens];
    }
    return Object.entries(source.screens).flatMap(([id, regions]) =>
    {
        const issues = checkEntries(regions, region => region?.name, region =>
            named(region.selector) && selector.test(region.selector)
            && typeof region.visible === typeof true && Number.isSafeInteger(region.order),
        words.screens);
        return issues.map(issue => [id, issue].join(config.join));
    });
}

function groups(source)
{
    const filing = source?.filing;
    const checks = [source?.categories, source?.general];
    if (!checks.every(values => names(values) && values.length)
        || !record(source.topics) || !record(source.custom)
        || !record(source.mounts) || !record(source.categoryLabels)
        || !list(filing?.direct) || !list(filing.rules) || !record(filing.sections)
        || !record(filing.modalTopics) || !record(filing.windowed)
        || !record(filing.topicOrder)
        || !list(source.advanced) || !source.advanced.some(group => group?.shown && group.release))
    {
        return [words.groups];
    }
    return checkEntries(source.advanced, group => group?.id, group => named(group.labelId),
        words.groups);
}

function validLabel(entry)
{
    const text = entry.labelId ? UiFormTemplate(entry.labelId) : entry.label;
    return named(text) && !/\{[^}]+\}/.test(text);
}

function title(source)
{
    if (!names(source?.focusOrder) || !source.focusOrder.every(value => /^[.#]?[\w-]+$/.test(value)))
    {
        return [words.focus];
    }
    if (!list(source.entries) || !source.entries.some(entry => entry?.shown) || !record(source.icons))
    {
        return [words.title];
    }
    return checkEntries(source.entries, entry => entry?.action, entry =>
        config.titleActions.includes(entry.action) && validLabel(entry),
    words.title);
}

function run(source)
{
    const actions = source?.footer?.actions;
    if (!record(source?.panels)
        || !Object.values(source.panels).every(value => config.panels.includes(value))
        || !config.panels.every(id => Object.hasOwn(source.panels, id))
        || !list(actions) || actions.filter(action => action?.shown && action.primary).length > 1)
    {
        return [words.run];
    }
    return checkEntries(actions, action => action?.control, action =>
        config.controls.includes(action.control) && named(action.label), words.run);
}

const checks = {
    title,
    groups,
    run,
    screens,
    rows: value => checkEntries(value?.rows, row => row?.family ?? row?.key, rowValid, words.rows),
    device: value => names(value?.deviceKeys) ? [] : [words.device],
    availability: value => list(value?.rules) && named(value.coreOnly?.module)
        && value.rules.every(rule => named(rule?.module) && names(rule.keys))
        ? []
        : [words.availability],
    inspector: value => names(value?.sectionOrder) && names(value.previewMeters)
        && value.sectionOrder.every(id => config.sections.includes(id) && named(value.titles?.[id]))
        && record(value.resourceWords)
        ? []
        : [words.inspector],
};

/**
 * Check authored menu options before writing the project.
 * @param {string} path Relative path of the source.
 * @param {object} source Parsed settings document.
 * @returns {string[]} Validation errors.
 */
export function MenuProblems(path, source)
{
    const name = Object.keys(config.suffixes).find(id => path.endsWith(config.suffixes[id]));
    return name ? checks[name](source) : [];
}
