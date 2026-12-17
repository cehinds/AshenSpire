// The Weights tab's categories and saved defaults, as plain data with no page or state.
// Each change returns a new settings object; the caller stores it.
import settingsConfig from './weightSettings.json' with { type: 'json' };

const NON_ID_RUN = /[^a-z0-9]+/;

export const FallbackCategoryId = settingsConfig.fallbackCategory.id;
export const FallbackCategoryLabelKey = settingsConfig.fallbackCategory.labelKey;
export const GroupLabelPrefix = settingsConfig.groupLabelPrefix;

function isPlainObject(value)
{
    return value === Object(value) && !Array.isArray(value);
}

function isText(value)
{
    return String(value) === value && value.length > 0;
}

function hasCategory(settings, id)
{
    return settings.categories.some((category) => category.id === id);
}

function slugOf(label)
{
    const words = label.toLowerCase().split(NON_ID_RUN).filter(Boolean);
    return words.join(settingsConfig.idSeparator) || settingsConfig.emptyIdBase;
}

function uniqueCategoryId(settings, label)
{
    const base = slugOf(label);
    let id = base;
    let count = settingsConfig.firstDuplicateCount;
    while (hasCategory(settings, id))
    {
        id = `${base}${settingsConfig.idSeparator}${count}`;
        count += 1;
    }
    return id;
}

function validCategories(rawCategories)
{
    const seen = new Set();
    const categories = [];
    const rawList = Array.isArray(rawCategories)
        ? rawCategories
        : [];
    for (const category of rawList)
    {
        const valid = isPlainObject(category) && isText(category.id) && isText(category.label);
        if (!valid || seen.has(category.id))
        {
            continue;
        }
        seen.add(category.id);
        categories.push({
            id: category.id,
            label: category.label,
        });
    }
    return categories;
}

function entriesWhere(raw, keep)
{
    const entries = isPlainObject(raw)
        ? Object.entries(raw)
        : [];
    return Object.fromEntries(entries.filter(([, value]) => keep(value)));
}

function withFallback(categories, fallbackLabel)
{
    if (categories.some((category) => category.id === FallbackCategoryId))
    {
        return categories;
    }
    return [
        ...categories,
        {
            id: FallbackCategoryId,
            label: fallbackLabel,
        },
    ];
}

/** The starting settings: one category per weight group ({ id, label }), then the fallback. */
export function StartingWeightSettings(groupCategories, fallbackLabel)
{
    return {
        categories: withFallback(validCategories(groupCategories), fallbackLabel),
        assignments: {},
        defaults: {},
    };
}

/** Valid settings from stored ones; anything not settings-shaped gives the starting ones. */
export function NormalizeWeightSettings(raw, starting)
{
    if (!isPlainObject(raw) || !Array.isArray(raw.categories))
    {
        return structuredClone(starting);
    }
    const fallback = starting.categories.find((category) => category.id === FallbackCategoryId);
    return {
        categories: withFallback(validCategories(raw.categories), fallback?.label),
        assignments: entriesWhere(raw.assignments, isText),
        defaults: entriesWhere(raw.defaults, Number.isFinite),
    };
}

/** A row's category: its own if that exists, else its group's if that exists, else the fallback. */
export function CategoryOf(
    settings,
    groupKey,
    weightKey,
)
{
    const assigned = settings.assignments[weightKey];
    if (assigned && hasCategory(settings, assigned))
    {
        return assigned;
    }
    return hasCategory(settings, groupKey)
        ? groupKey
        : FallbackCategoryId;
}

/** A row's default: the saved one, else the game's value. */
export function DefaultOf(
    settings,
    row,
    weightKey,
)
{
    const saved = settings.defaults[weightKey];
    return Number.isFinite(saved)
        ? saved
        : row.base;
}

export function CategoryLabel(settings, id)
{
    return settings.categories.find((category) => category.id === id)?.label ?? id;
}

/** How many of entries ({ groupKey, key }) sit in the category. */
export function CountInCategory(
    settings,
    entries,
    categoryId,
)
{
    return entries.filter((entry) =>
        CategoryOf(
            settings,
            entry.groupKey,
            entry.key,
        ) === categoryId
    ).length;
}

/** Adds a category named label; gives the new settings and the new id. */
export function CreateCategory(settings, label)
{
    const next = structuredClone(settings);
    const id = uniqueCategoryId(next, label);
    next.categories.push({
        id,
        label,
    });
    return {
        settings: next,
        id,
    };
}

export function RenameCategory(
    settings,
    id,
    label,
)
{
    const next = structuredClone(settings);
    const category = next.categories.find((entry) => entry.id === id);
    if (category && isText(label))
    {
        category.label = label;
    }
    return next;
}

/** Removes a category and the rows' moves into it; the fallback is never removed. */
export function DeleteCategory(settings, id)
{
    const next = structuredClone(settings);
    if (id === FallbackCategoryId)
    {
        return next;
    }
    next.categories = next.categories.filter((category) => category.id !== id);
    next.assignments = entriesWhere(next.assignments, (assigned) => assigned !== id);
    return next;
}

export function AssignCategory(
    settings,
    weightKeys,
    categoryId,
)
{
    const next = structuredClone(settings);
    if (!hasCategory(next, categoryId))
    {
        return next;
    }
    for (const weightKey of weightKeys)
    {
        next.assignments[weightKey] = categoryId;
    }
    return next;
}

/** Stores each finite value of valuesByKey ({ weightKey: number }) as that row's default. */
export function SetDefaults(settings, valuesByKey)
{
    const next = structuredClone(settings);
    Object.assign(next.defaults, entriesWhere(valuesByKey, Number.isFinite));
    return next;
}

/** Adds imported categories not yet known and lays imported moves and defaults over these. */
export function MergeWeightSettings(settings, incoming)
{
    const next = structuredClone(settings);
    for (const category of validCategories(incoming?.categories))
    {
        if (!hasCategory(next, category.id))
        {
            next.categories.push(category);
        }
    }
    Object.assign(next.assignments, entriesWhere(incoming?.assignments, isText));
    Object.assign(next.defaults, entriesWhere(incoming?.defaults, Number.isFinite));
    return next;
}
