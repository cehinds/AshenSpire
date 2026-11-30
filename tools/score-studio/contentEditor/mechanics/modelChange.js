// What an edit to a feature's saved model means for old saves, without the DOM.
// It diffs the model before and after, proposes the step's ops, and writes that step.
import { FillTemplate } from '../../../../src/model/textTemplate.js';

const EXTENDS_KEY = 'extends';
const MODEL_KEY = 'model';
const MODEL_VERSION_KEY = 'modelVersion';
const MIGRATIONS_KEY = 'migrations';
const SAVED_AT_KEY = 'savedAt';
const TYPE_KEY = 'type';
const DEFAULT_KEY = 'default';
const PAIR_JOINER = '>';
const PATH_SEPARATOR = '.';
const SAVED_SIDE = 'saved';
const EDITED_SIDE = 'edited';
const MAX_TEMPLATE_DEPTH = 16;
const FIRST_MODEL_VERSION = 1;
const PAIR_SIDES = Object.freeze({
    from: 'from',
    to: 'to',
});
export const MODEL_OPS = Object.freeze({
    add: 'addField',
    rename: 'renameField',
    remove: 'removeField',
});
export const PAIR_CHOICES = Object.freeze({
    rename: 'rename',
    replace: 'replace',
});
export const HAND_WORK = Object.freeze({
    valueMap: 'valueMap',
    noPath: 'noPath',
    noDefault: 'noDefault',
    badPath: 'badPath',
    valueReset: 'valueReset',
    saveKey: 'saveKey',
    renameCycle: 'renameCycle',
});

// The feature and the templates it starts from, base first; stops at a missing or repeated name.
function layersOf(feature, templates)
{
    const layers = [feature];
    let name = feature?.[EXTENDS_KEY];
    while (name && templates?.[name] && layers.length <= MAX_TEMPLATE_DEPTH)
    {
        const template = templates[name];
        if (layers.includes(template))
        {
            break;
        }
        layers.unshift(template);
        name = template[EXTENDS_KEY];
    }
    return layers;
}

function mergeModel(model, layerModel)
{
    for (const [fieldName, field] of Object.entries(layerModel ?? {}))
    {
        model[fieldName] = {
            ...model[fieldName],
            ...field,
        };
    }
    return model;
}

// The feature's model and modelVersion with its templates merged in, as the catalog builds them.
export function ResolvedModel(feature, templates)
{
    const layers = layersOf(feature, templates);
    const model = layers.reduce((merged, layer) => mergeModel(merged, layer?.[MODEL_KEY]), {});
    const versions = layers
        .map((layer) => layer?.[MODEL_VERSION_KEY])
        .filter((version) => version !== undefined);
    const version = versions.length > 0
        ? versions[versions.length - 1]
        : FIRST_MODEL_VERSION;
    return {
        model,
        version,
    };
}

function filledAt(field, feature)
{
    const savedAt = field?.[SAVED_AT_KEY];
    return typeof savedAt === 'string'
        ? FillTemplate(savedAt, feature)
        : savedAt;
}

// The shape keys whose saved value moved, savedAt compared filled as the build compares it.
function movedKeys(
    fields,
    features,
    shapeKeys,
)
{
    return shapeKeys.filter((key) =>
    {
        const [before, after] = key === SAVED_AT_KEY
            ? [
                filledAt(fields.saved, features.saved),
                filledAt(fields.edited, features.edited),
            ]
            : [
                fields.saved?.[key],
                fields.edited?.[key],
            ];
        return JSON.stringify(before) !== JSON.stringify(after);
    });
}

export function PairKey(fromName, toName)
{
    return `${fromName}${PAIR_JOINER}${toName}`;
}

function handWork(field, reason)
{
    return {
        field,
        reason,
    };
}

// Where `field` is saved on the `side` feature.
// The loader fills tokens from the edited feature, so tokens stay only when both fill alike.
function savedPlace(
    field,
    features,
    side,
)
{
    const raw = field[SAVED_AT_KEY];
    const filled = FillTemplate(raw, features[side]);
    const alike = FillTemplate(raw, features.saved) === FillTemplate(raw, features.edited);
    return {
        path: alike
            ? raw
            : filled,
        filled,
        alike,
    };
}

function parentPath(path)
{
    return path.split(PATH_SEPARATOR).slice(0, -1).join(PATH_SEPARATOR);
}

// A rename whose target no other waiting rename still has to move out of.
// Paths are compared filled, as the loader runs them.
function nextRename(waiting)
{
    return waiting.find((entry) =>
    {
        return !waiting.some((other) => other !== entry && other.filledFrom === entry.filledTo);
    });
}

// The hand-work reason a field's savedAt gives, or null when it is a usable path.
function pathProblem(field)
{
    const savedAt = field[SAVED_AT_KEY];
    if (savedAt === undefined)
    {
        return HAND_WORK.noPath;
    }
    return typeof savedAt === 'string' && savedAt !== ''
        ? null
        : HAND_WORK.badPath;
}

// Collects ops and the hand work a step cannot guess while the diff walks the fields.
class ChangeBuilder
{
    constructor(features)
    {
        this.features = features;
        this.removes = [];
        this.renames = [];
        this.adds = [];
        this.handWork = [];
        this.pairs = [];
    }

    // Notes hand work and returns true when the field has no usable savedAt.
    PathRefused(fieldName, field)
    {
        const problem = pathProblem(field);
        if (problem)
        {
            this.handWork.push(handWork(fieldName, problem));
        }
        return Boolean(problem);
    }

    Remove(fieldName, field)
    {
        if (this.PathRefused(fieldName, field))
        {
            return;
        }
        this.removes.push({
            op: MODEL_OPS.remove,
            path: savedPlace(
                field,
                this.features,
                SAVED_SIDE,
            ).path,
        });
    }

    Add(fieldName, field)
    {
        if (this.PathRefused(fieldName, field))
        {
            return;
        }
        if (field[DEFAULT_KEY] === undefined)
        {
            this.handWork.push(handWork(fieldName, HAND_WORK.noDefault));
            return;
        }
        this.adds.push({
            op: MODEL_OPS.add,
            path: savedPlace(
                field,
                this.features,
                EDITED_SIDE,
            ).path,
            default: structuredClone(field[DEFAULT_KEY]),
        });
    }

    Rename(
        fieldName,
        fromField,
        toField,
    )
    {
        const places = this.RenamePlaces(
            fieldName,
            fromField,
            toField,
        );
        if (!places || places.source.filled === places.target.filled)
        {
            return;
        }
        // The loader renames only inside one object, as FeatureMigrationProblems requires.
        if (parentPath(places.source.filled) !== parentPath(places.target.filled))
        {
            this.handWork.push(handWork(fieldName, HAND_WORK.valueReset));
            this.Remove(fieldName, fromField);
            this.Add(fieldName, toField);
            return;
        }
        this.PushRename(
            fieldName,
            places.source,
            places.target,
        );
    }

    // Where a rename starts and ends, or null when hand work replaces it.
    RenamePlaces(
        fieldName,
        fromField,
        toField,
    )
    {
        const refused = [
            fromField,
            toField,
        ].some((field) => this.PathRefused(fieldName, field));
        if (refused)
        {
            return null;
        }
        const source = savedPlace(
            fromField,
            this.features,
            SAVED_SIDE,
        );
        const target = savedPlace(
            toField,
            this.features,
            EDITED_SIDE,
        );
        // A changed token in savedAt is a changed save key, such as a status id: never stepped.
        if (!source.alike || !target.alike)
        {
            this.handWork.push(handWork(fieldName, HAND_WORK.saveKey));
            return null;
        }
        return {
            source,
            target,
        };
    }

    // The build compares rename parents as written, so mixed token and plain paths go filled.
    PushRename(
        fieldName,
        source,
        target,
    )
    {
        const asWritten = parentPath(source.path) === parentPath(target.path);
        this.renames.push({
            field: fieldName,
            filledFrom: source.filled,
            filledTo: target.filled,
            op: {
                op: MODEL_OPS.rename,
                from: asWritten
                    ? source.path
                    : source.filled,
                to: asWritten
                    ? target.path
                    : target.filled,
            },
        });
    }

    // Removals run first, then renames after any rename out of their target, then adds.
    // Renames that wait on each other in a ring become hand work.
    Ops()
    {
        const waiting = [...this.renames];
        const ordered = [];
        let ready = nextRename(waiting);
        while (ready)
        {
            ordered.push(ready.op);
            waiting.splice(waiting.indexOf(ready), 1);
            ready = nextRename(waiting);
        }
        for (const ring of waiting)
        {
            this.handWork.push(handWork(ring.field, HAND_WORK.renameCycle));
        }
        return [
            ...this.removes,
            ...ordered,
            ...this.adds,
        ];
    }
}

function compareKept(
    builder,
    names,
    models,
    context,
)
{
    for (const fieldName of names)
    {
        const fields = {
            saved: models.saved[fieldName],
            edited: models.edited[fieldName],
        };
        const moved = movedKeys(
            fields,
            context.features,
            context.shapeKeys,
        );
        if (moved.includes(SAVED_AT_KEY))
        {
            builder.Rename(
                fieldName,
                fields.saved,
                fields.edited,
            );
        }
        checkValueShape(
            builder,
            fieldName,
            moved,
        );
    }
}

// A moved type or minimum may leave old values invalid; no op can guess their map.
function checkValueShape(
    builder,
    fieldName,
    moved,
)
{
    if (moved.some((key) => key !== SAVED_AT_KEY))
    {
        builder.handWork.push(handWork(fieldName, HAND_WORK.valueMap));
    }
}

// A removed field pairs with the first unpaired added field of the same type.
function pairUp(
    removed,
    added,
    models,
)
{
    const free = [...added];
    const pairs = [];
    for (const fromName of removed)
    {
        const type = models.saved[fromName]?.[TYPE_KEY];
        const index = free.findIndex((toName) => models.edited[toName]?.[TYPE_KEY] === type);
        if (index >= 0)
        {
            pairs.push({
                from: fromName,
                to: free[index],
            });
            free.splice(index, 1);
        }
    }
    return pairs;
}

function renamePair(
    builder,
    pair,
    models,
    context,
)
{
    const fields = {
        saved: models.saved[pair.from],
        edited: models.edited[pair.to],
    };
    builder.Rename(
        pair.to,
        fields.saved,
        fields.edited,
    );
    const moved = movedKeys(
        fields,
        context.features,
        context.shapeKeys,
    );
    checkValueShape(
        builder,
        pair.to,
        moved,
    );
}

function comparePaired(
    builder,
    pairs,
    models,
    context,
)
{
    const choices = context.choices;
    for (const pair of pairs)
    {
        const choice = choices[PairKey(pair.from, pair.to)] ?? PAIR_CHOICES.rename;
        builder.pairs.push({
            ...pair,
            choice,
        });
        if (choice === PAIR_CHOICES.rename)
        {
            renamePair(
                builder,
                pair,
                models,
                context,
            );
            continue;
        }
        builder.Remove(pair.from, models.saved[pair.from]);
        builder.Add(pair.to, models.edited[pair.to]);
    }
}

function fieldGroups(models)
{
    const savedNames = Object.keys(models.saved);
    const editedNames = Object.keys(models.edited);
    return {
        kept: savedNames.filter((name) => Object.hasOwn(models.edited, name)),
        removed: savedNames.filter((name) => !Object.hasOwn(models.edited, name)),
        added: editedNames.filter((name) => !Object.hasOwn(models.saved, name)),
    };
}

function unpaired(
    names,
    pairs,
    side,
)
{
    return names.filter((name) => !pairs.some((pair) => pair[side] === name));
}

function noChange(version)
{
    return {
        changed: false,
        fromVersion: version,
        ops: [],
        handWork: [],
        pairs: [],
    };
}

// Walks kept, paired, removed and added fields into the builder; returns the field groups.
function compareFields(
    builder,
    models,
    context,
)
{
    const groups = fieldGroups(models);
    const pairs = pairUp(
        groups.removed,
        groups.added,
        models,
    );
    compareKept(
        builder,
        groups.kept,
        models,
        context,
    );
    comparePaired(
        builder,
        pairs,
        models,
        context,
    );
    const removedOnly = unpaired(
        groups.removed,
        pairs,
        PAIR_SIDES.from,
    );
    const addedOnly = unpaired(
        groups.added,
        pairs,
        PAIR_SIDES.to,
    );
    removedOnly.forEach((fieldName) => builder.Remove(fieldName, models.saved[fieldName]));
    addedOnly.forEach((fieldName) => builder.Add(fieldName, models.edited[fieldName]));
    return groups;
}

function changeResult(
    builder,
    groups,
    version,
)
{
    // The runtime history hashes field names, so a renamed field needs a step even with no ops.
    const namesMoved = groups.removed.length > 0 || groups.added.length > 0;
    const ops = builder.Ops();
    return {
        changed: ops.length > 0 || builder.handWork.length > 0 || namesMoved,
        fromVersion: version,
        ops,
        handWork: builder.handWork,
        pairs: builder.pairs,
    };
}

// The save step an edit needs: { changed, fromVersion, ops, handWork, pairs }.
// `choices` maps a PairKey to a PAIR_CHOICES word; a pair renames unless told otherwise.
export function ModelChange({
    saved,
    edited,
    templates,
    shapeKeys,
    choices = {},
})
{
    const before = ResolvedModel(saved, templates);
    if (!saved || !edited)
    {
        return noChange(before.version);
    }
    const models = {
        saved: before.model,
        edited: ResolvedModel(edited, templates).model,
    };
    const context = {
        features: {
            saved,
            edited,
        },
        shapeKeys,
        choices,
    };
    const builder = new ChangeBuilder(context.features);
    const groups = compareFields(
        builder,
        models,
        context,
    );
    return changeResult(
        builder,
        groups,
        before.version,
    );
}

// The step old saves at `change.fromVersion` take to the edited model.
export function StepForChange(change, scope)
{
    return {
        from: change.fromVersion,
        to: change.fromVersion + 1,
        scope,
        ops: change.ops,
    };
}

function sameStep(written, step)
{
    return written?.from === step.from
        && written?.to === step.to
        && JSON.stringify(written?.ops) === JSON.stringify(step.ops);
}

// The feature's steps: its own, else its templates' (featureBase starts with none).
export function FeatureSteps(feature, templates)
{
    const layers = layersOf(feature, templates);
    const owner = [...layers].reverse().find((layer) => Array.isArray(layer?.[MIGRATIONS_KEY]));
    return structuredClone(owner?.[MIGRATIONS_KEY] ?? []);
}

// True when the edit changed the saved model and the feature does not yet carry its step.
export function NeedsStep(
    change,
    edited,
    { templates, scope },
)
{
    if (!change.changed)
    {
        return false;
    }
    const step = StepForChange(change, scope);
    const version = ResolvedModel(edited, templates).version;
    const written = FeatureSteps(edited, templates).find((found) => sameStep(found, step));
    return !(written && version === step.to);
}

// Writes `step` in place of a step with the same from and to, else last.
// It raises modelVersion to the step's end and returns the feature.
export function WriteStep(
    feature,
    step,
    templates,
)
{
    const steps = FeatureSteps(feature, templates);
    const written = structuredClone(step);
    const index = steps.findIndex((found) => SameEnds(found, step));
    feature[MIGRATIONS_KEY] = index < 0
        ? [
            ...steps,
            written,
        ]
        : steps.with(index, written);
    feature[MODEL_VERSION_KEY] = step.to;
    return feature;
}

// True when `found` is a step object with the same from and to as `step`.
export function SameEnds(found, step)
{
    const isStep = found !== null && typeof found === 'object' && !Array.isArray(found);
    return isStep && found.from === step.from && found.to === step.to;
}

// Takes `step` back out and restores the saved file's own modelVersion and migrations keys.
// It returns the feature.
export function DropStep(
    feature,
    step,
    saved,
    templates,
)
{
    const steps = FeatureSteps(feature, templates).filter((found) => !SameEnds(found, step));
    const keptKeys = [
        [
            MIGRATIONS_KEY,
            steps,
        ],
        [
            MODEL_VERSION_KEY,
            saved?.[MODEL_VERSION_KEY],
        ],
    ];
    for (const [key, value] of keptKeys)
    {
        if (Object.hasOwn(saved ?? {}, key))
        {
            feature[key] = value;
            continue;
        }
        delete feature[key];
    }
    return feature;
}
