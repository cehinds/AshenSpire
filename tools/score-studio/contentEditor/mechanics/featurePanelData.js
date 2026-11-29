// What the Mechanics panels show, without the DOM: the built catalog and one feature's mistakes,
// its filled engine parts, the cards that use its status, and the New and Remove checks.
import {
    BuildFeatureCatalog,
    FeatureProblemText,
} from '../../../../src/model/features/featureCatalog.js';
import { GetFieldValue } from '../fieldPaths.js';

const PATH_SEPARATOR = '.';
const FOLDER_SEPARATOR = '/';
const EXTENDS_KEY = 'extends';
const REQUIRES_KEY = 'requires';
export const NEW_ID_PROBLEMS = Object.freeze({
    badId: 'newBadId',
    exists: 'newExists',
});

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function joinPath(parentPath, key)
{
    return parentPath
        ? `${parentPath}${PATH_SEPARATOR}${key}`
        : String(key);
}

// The catalog of every feature in `features`, or the error that stopped it as one problem.
export function BuildSectionCatalog({ parent, templates, methods, features })
{
    try
    {
        return BuildFeatureCatalog({
            parent,
            templates,
            methods,
            features: features.filter(isPlainObject),
        });
    }
    catch (error)
    {
        return {
            catalog: null,
            problems: [],
            error: error.message,
        };
    }
}

// One feature's mistakes as { path, text, warning }, warnings last; `warningCodes` do not block.
export function FeatureMistakes(built, featureId, warningCodes = [])
{
    if (!built.catalog)
    {
        return [];
    }
    const mistakes = built.problems
        .filter((found) => found.feature === featureId)
        .map((found) =>
        {
            return {
                path: found.path,
                text: FeatureProblemText(built.catalog, found),
                warning: warningCodes.includes(found.code),
            };
        });
    return [
        ...mistakes.filter((mistake) => !mistake.warning),
        ...mistakes.filter((mistake) => mistake.warning),
    ];
}

// Every leaf of the filled engine parts as { path, value }, in file order.
export function FilledPartLines(parts, parentPath = '')
{
    if (!isPlainObject(parts) && !Array.isArray(parts))
    {
        return [
            {
                path: parentPath,
                value: parts,
            },
        ];
    }
    return Object.entries(parts).flatMap(([key, value]) =>
    {
        return FilledPartLines(value, joinPath(parentPath, key));
    });
}

function itemUses(item, usage, statusId)
{
    return usage.listPaths.some((listPath) =>
    {
        const list = GetFieldValue(item, listPath);
        return Array.isArray(list) && list.some((effect) => effect?.[usage.statusKey] === statusId);
    });
}

// The cards in `usageRoots` ([{ file, root }]) with an effect whose status is `statusId`.
export function StatusUses(usageRoots, usage, statusId)
{
    if (!statusId)
    {
        return [];
    }
    return usageRoots.flatMap(({ file, root }) =>
    {
        const items = Array.isArray(root)
            ? root
            : [];
        return items
            .filter((item) => itemUses(item, usage, statusId))
            .map((item) =>
            {
                return {
                    file,
                    name: item[usage.nameKey] ?? item.id,
                };
            });
    });
}

// The names of the features that list `featureId` in their `requires`.
export function NeededBy(features, featureId)
{
    return features
        .filter((feature) => (feature?.[REQUIRES_KEY] || []).includes(featureId))
        .map((feature) => feature.name ?? feature.id);
}

// Which NEW_ID_PROBLEMS word says why a new id cannot be used, or null when it can.
export function NewIdProblem(featureId, pattern, existingIds)
{
    if (!new RegExp(pattern).test(featureId))
    {
        return NEW_ID_PROBLEMS.badId;
    }
    return existingIds.includes(featureId)
        ? NEW_ID_PROBLEMS.exists
        : null;
}

// The repo path and first value of a new feature file made from `templateName`.
export function NewFeatureFile({ folder, extension, featureId, templateName })
{
    return {
        file: `${folder}${FOLDER_SEPARATOR}${featureId}${extension}`,
        value: {
            id: featureId,
            name: featureId,
            [EXTENDS_KEY]: templateName,
        },
    };
}
