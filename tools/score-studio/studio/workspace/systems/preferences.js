// Project settings have a single on-disk owner. Only keys declared in the
// field catalogue can cross the boundary between the editor and that file.
import shipped from '../../config/studioSettings.json' with { type: 'json' };
import worlds from '../worldStyles.json' with { type: 'json' };
import config from './systems.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import lab from '../ruleLab.json' with { type: 'json' };
import { SampleTuning } from './tuning.js';
import {
    BuiltInOptions,
    ExtensionOptions,
    RegisterProviders,
    StudioProviders,
} from './registry.js';

const { words } = config;
const fields = config.groups.flatMap(group => group.fields);
const defaults = {
    ...config.defaults,
    themes: worlds.previewScene,
    simulation: lab.provider,
};

RegisterProviders(StudioProviders, {
    history: {
        retain: limit => ({ limit, clearOnSave: false }),
        checkpoint: limit => ({ limit, clearOnSave: true }),
    },
    assets: {
        project: choices => choices,
        alphabetical: choices => choices.sort((a, b) => a.label.localeCompare(b.label)),
    },
    themes: Object.fromEntries(worlds.screenChoices.map(({ value }) => [value, () => value])),
});

export function FieldOptions(field)
{
    return [...BuiltInOptions(field), ...ExtensionOptions(field.slot)];
}

// Missing extensions must not prevent opening the settings editor for recovery.
// This fallback applies only to new sessions. Replays require the recorded version.
export function ActiveProvider(slot)
{
    const field = fields.find(candidate => candidate.slot === slot);
    if (!field)
    {
        throw new Error([words.invalid, slot].join(author.separator));
    }
    const saved = shipped.workbench;
    if (!saved || !compatible(saved))
    {
        return defaults[field.id];
    }
    const id = saved.choices?.[field.id];
    return StudioProviders.has(slot, id) ? id : defaults[field.id];
}

function compatible(saved)
{
    const version = saved.providerVersion ?? config.providerVersion;
    return version === config.providerVersion
        && (saved.version === config.version || saved.version === config.legacyVersion);
}

/** Migrate by filling new defaults. Opaque settings stay in the file, outside the draft. */
export function ProfileOf(source = shipped)
{
    const profile = { ...defaults };
    const choices = source.workbench?.choices ?? {};
    for (const field of fields)
    {
        if (field.path)
        {
            const [section, key] = field.path;
            profile[field.id] = source[section]?.[key];
        }
        else if (Object.hasOwn(choices, field.id))
        {
            profile[field.id] = choices[field.id];
        }
    }
    return profile;
}

export function ProfileIssues(profile)
{
    const problems = [];
    if (!profile || Array.isArray(profile) || Object.getPrototypeOf(profile) !== Object.prototype)
    {
        return [words.invalid];
    }
    for (const field of fields)
    {
        const value = profile[field.id];
        const valid = field.options
            ? FieldOptions(field).some(item => item.value === value)
            : Number.isFinite(value) && value >= field.min && value <= field.max
                && Number.isSafeInteger(value / (field.step ?? config.steps.unit));
        if (!valid)
        {
            problems.push([words.invalid, field.label].join(author.separator));
        }
    }
    for (const key of Object.keys(profile))
    {
        if (!fields.some(field => field.id === key))
        {
            problems.push([words.invalid, key].join(author.separator));
        }
    }
    return problems;
}

export function HistoryPolicy(limit, id = ActiveProvider(config.slots.history))
{
    const slot = config.slots.history;
    const strategy = StudioProviders.resolve(slot, id);
    const policy = strategy(limit);
    if (!Number.isSafeInteger(policy?.limit) || policy.limit < 1 || policy.limit > limit
        || typeof policy.clearOnSave !== typeof false)
    {
        throw new Error(config.words.invalidHistory);
    }
    return policy;
}

export function InitialScene(fallback, id = ActiveProvider(config.slots.themes))
{
    const slot = config.slots.themes;
    const select = StudioProviders.resolve(slot, id);
    const key = select(structuredClone(worlds.screenChoices), fallback);
    if (!worlds.screenChoices.some(item => item.value === key))
    {
        throw new Error(words.invalidScene);
    }
    return key;
}

export function SceneChoices(choices, id = ActiveProvider(config.slots.assets))
{
    const slot = config.slots.assets;
    const sort = StudioProviders.resolve(slot, id);
    const ordered = sort(structuredClone(choices));
    // Providers may reorder the catalogue. Identity, labels and assignments stay canonical.
    const byValue = new Map(choices.map(choice => [choice.value, choice]));
    if (!Array.isArray(ordered) || ordered.length !== choices.length)
    {
        throw new Error(words.invalidAssets);
    }
    return Array.from(ordered, choice =>
    {
        const item = byValue.get(choice?.value);
        if (!item)
        {
            throw new Error(words.invalidAssets);
        }
        byValue.delete(item.value);
        return item;
    });
}

export function ReadProfile(base)
{
    const source = JSON.parse(base);
    const saved = source.workbench;
    if (saved !== undefined && (!saved || !compatible(saved)))
    {
        throw new Error(words.unsupported);
    }
    if (saved && (saved.version === config.version || saved.choices !== undefined))
    {
        const { choices } = saved;
        if (!choices || Object.getPrototypeOf(choices) !== Object.prototype)
        {
            throw new Error(words.badProfile);
        }
    }
    return ProfileOf(source);
}

// Keep the unreadable provider identifiers in the saved side of the comparison.
// Repair only known slots. Unknown keys, numbers and future versions stay errors.
export function SuggestProfile(initial)
{
    const draft = { ...initial };
    for (const field of fields)
    {
        const { id } = field;
        if (field.slot
            && !FieldOptions(field).some(option => option.value === draft[id]))
        {
            draft[id] = defaults[id];
        }
    }
    const issues = ProfileIssues(draft);
    if (issues.length)
    {
        throw new Error(issues.join(config.line));
    }
    return draft;
}

function writeProfile(source, profile)
{
    const choices = { ...source.workbench?.choices };
    for (const { id, path } of fields)
    {
        if (path)
        {
            const [section, key] = path;
            source[section][key] = profile[id];
        }
        else
        {
            choices[id] = profile[id];
        }
    }
    source.workbench = {
        ...source.workbench,
        version: config.version,
        providerVersion: config.providerVersion,
        choices,
    };
}

/** Validate a full draft and exercise the same non-mutating policies used on save. */
export function TestProfile(profile)
{
    const issues = ProfileIssues(profile);
    if (issues.length)
    {
        throw new Error(issues.join(config.line));
    }
    const history = HistoryPolicy(profile.history, profile.undoPolicy);
    const [first] = SceneChoices(worlds.choices, profile.assets);
    const screen = InitialScene(worlds.previewScene, profile.themes);
    const { next, allowed } = SampleTuning(profile);
    const resource = config.resources.find(item => item.value === profile.resource);
    return {
        cost: [next, resource.label].join(author.space),
        review: allowed ? words.allowed : words.denied,
        history: history.limit,
        scene: worlds.sceneLabels[screen],
        artwork: first?.label ?? words.noPreview,
    };
}

/** Test and persist only against the exact file version opened by this editor. */
export async function SaveProfile(api, base, profile)
{
    ReadProfile(base);
    TestProfile(profile);
    const source = JSON.parse(base);
    writeProfile(source, profile);
    const next = JSON.stringify(source, null, config.indent) + config.line;
    const result = await api.SaveFile(config.path, next, base);
    if (await api.ReadFile(config.path) !== next)
    {
        throw new Error(words.failed);
    }
    writeProfile(shipped, ReadProfile(next));
    return { next, rebuildError: result.rebuildError };
}
