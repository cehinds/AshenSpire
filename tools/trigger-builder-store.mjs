import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import config from './score-studio/studio/triggerBuilder.json' with { type: 'json' };
import { FeatureFilePaths } from './lib/featureSources.mjs';
import { ParseCsvTable } from './score-studio/contentEditor/csvText.js';
import { FormatJsonLike } from './score-studio/contentEditor/jsonText.js';
import { ReactionAt, ReplaceReaction, ReactionProblems, ReactionVisualEvents }
    from './score-studio/studio/triggerBuilderModel.js';
import { SaveContentTransaction } from './content-editor-transaction.mjs';
import { RunPackCardsBuildStep, PackCardsBuildSteps } from './score-studio-pack-cards.mjs';
import packCardsConfig from './score-studio-pack-cards.json' with { type: 'json' };
import { CardReactionOwners, ReplaceCardReaction }
    from './score-studio/studio/triggerCardOwners.js';
import { CombatVisualBindingProblems } from '../src/model/combatVisualBindings.js';
import { validateTriggers, validateEffects } from '../src/model/validate/effectGrammar.js';
import { REGISTRY_TYPES } from '../src/model/schemas.js';

const ENCODING = 'utf8';
const SOURCE = 'content/source';
const JSON_EXTENSION = '.json';
const FEATURE_PREFIX = `${SOURCE}/`;

async function source(root, path, sources)
{
    sources[path] ??= await readFile(join(root, path), ENCODING);
    return JSON.parse(sources[path]);
}

function owner(kind, id, label, path, pointer, root, sharing = [])
{
    return {
        key: `${kind}:${id}:${pointer.join('.')}`,
        kind,
        id,
        label,
        path,
        pointer,
        sharing,
        rules: ReactionAt(root, pointer) || [],
    };
}

async function relicOwners(root, sources, bundle)
{
    const nodes = await source(root, config.paths.nodes, sources);
    const table = ParseCsvTable(await readFile(join(root, config.paths.tagging), ENCODING));
    const tags = table.rows.map((cells) => Object.fromEntries(table.columns.map((key, index) =>
    {
        return [key, cells[index]];
    })));
    const owners = [];
    for (const relic of bundle.relics || [])
    {
        const assigned = tags.filter((row) => row.family === 'relic'
            && row.objectId === relic.id && nodes[row.tagId]);
        for (const row of assigned)
        {
            const sharing = tags.filter((tag) => tag.tagId === row.tagId)
                .map((tag) => `${tag.family}:${tag.objectId}`);
            owners.push(owner('relic', relic.id, `${relic.name || relic.id} · ${row.tagId}`,
                config.paths.nodes, [row.tagId, 'triggers'], nodes, sharing));
        }
    }
    return owners;
}

async function statusOwners(root, sources)
{
    const statuses = await source(root, config.paths.statuses, sources);
    const features = new Map();
    for (const name of FeatureFilePaths(join(root, SOURCE)))
    {
        const path = FEATURE_PREFIX + name;
        const feature = await source(root, path, sources);
        features.set(feature.id, { path, feature });
    }
    return statuses.flatMap((status, index) =>
    {
        if (!status.$feature)
        {
            return [owner('status', status.id, status.name || status.id,
                config.paths.statuses, [index, 'hooks'], statuses)];
        }
        const provenance = features.get(status.$feature);
        const part = status.part;
        if (!provenance?.feature.parts?.[part])
        {
            return [];
        }
        return [owner('status', status.id, status.id, provenance.path,
            ['parts', part, 'hooks'], provenance.feature)];
    });
}

async function enemyOwners(root, sources)
{
    const names = await readdir(join(root, config.paths.enemies));
    const owners = [];
    for (const name of names.filter((entry) => entry.endsWith(JSON_EXTENSION)
        && !entry.startsWith('_')))
    {
        const path = `${config.paths.enemies}/${name}`;
        const sheet = await source(root, path, sources);
        owners.push(owner('enemy', sheet.id, sheet.name || sheet.id, path,
            ['behaviour', 'phases'], sheet));
    }
    return owners;
}

async function stanceOwners(root, sources, bundle)
{
    const stances = await source(root, config.paths.stances, sources);
    const ids = new Set((bundle.stances || []).map((row) => row.id));
    return stances.flatMap((stance, index) =>
    {
        if (!ids.has(stance.id) || stance.$feature)
        {
            return [];
        }
        return [owner('stance', stance.id, stance.name || stance.id,
            config.paths.stances, [index, 'hooks'], stances)];
    });
}

function references(bundle)
{
    const rows = {};
    for (const [kind, table] of Object.entries({
        card: 'cards', relic: 'relics', status: 'statuses', stance: 'stances', move: 'enemyMoves',
    }))
    {
        rows[kind] = (bundle[table] || []).map((entry) =>
        {
            return { id: entry.id, label: entry.name || entry.id };
        });
    }
    return rows;
}

function freshBundle(root)
{
    return new Promise((resolve, reject) =>
    {
        const worker = new Worker(new URL('./trigger-builder-references.mjs', import.meta.url), {
            workerData: { root },
            execArgv: [],
        });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', (code) =>
        {
            if (code !== 0)
            {
                reject(new Error(`Reference reader failed (${code}).`));
            }
        });
    });
}

export async function ReadTriggerCatalog(root)
{
    const { bundle, profileCore, profile } = await freshBundle(root);
    const sources = {};
    const owners = [
        ...CardReactionOwners(await source(root, config.paths.cards, sources)),
        ...await relicOwners(root, sources, bundle),
        ...await statusOwners(root, sources),
        ...await stanceOwners(root, sources, bundle),
        ...await enemyOwners(root, sources),
    ];
    const visuals = await source(root, config.paths.visuals, sources);
    return { owners, sources, visuals, references: references(bundle), bundle, profileCore, profile };
}

function grammarProblems(trigger, bundle, selected)
{
    const problems = [];
    const ids = Object.fromEntries(REGISTRY_TYPES.map((type) =>
    {
        return [type, new Set((bundle[type] || []).map((entry) => entry.id))];
    }));
    const context = {
        ids,
        bundle,
        tagIds: new Set((bundle.tags || []).map((tag) => tag.id)),
        nodeIds: new Set((bundle.nodes || []).map((node) => node.id)),
        skillIds: new Set(),
        err: (path, text) => problems.push(`${path}: ${text}`),
    };
    if (selected.kind === 'card')
    {
        validateEffects(trigger.do, 'effects', context);
    }
    else
    {
        validateTriggers([trigger], 'reaction', context);
    }
    return problems;
}

function validateDraft(selected, draft, catalog)
{
    const problems = [
        ...ReactionProblems(selected, draft.trigger, draft.source, catalog.references),
        ...grammarProblems(draft.trigger, catalog.bundle, selected),
    ];
    if (selected.kind === 'enemy' && draft.index < selected.rules.length
        && !selected.rules[draft.index].reactionId)
    {
        problems.push(config.text.readOnlyPhase);
    }
    if (draft.visuals?.length
        && !ReactionVisualEvents(draft.trigger).includes(draft.visualEvent))
    {
        problems.push(config.text.invalidVisualEvent);
    }
    if (problems.length)
    {
        throw new Error(problems.join(' '));
    }
}

function visualCatalog(catalog, selected, draft)
{
    const id = draft.trigger.reactionId;
    if (draft.remove)
    {
        return id ? catalog.visuals.filter((binding) =>
        {
            const sameOwner = binding.origin.kind === selected.kind
                && binding.origin.id === selected.id;
            const sharedProperty = selected.kind === 'relic'
                && binding.propertyTag === selected.pointer[0];
            return binding.reactionId !== id || !(sameOwner || sharedProperty);
        }) : catalog.visuals;
    }
    const previous = catalog.visuals.find((binding) => binding.reactionId === id
        && binding.origin.kind === selected.kind && binding.origin.id === selected.id
        && (!binding.profileCore || binding.profileCore === catalog.profileCore));
    const profileCore = previous ? previous.profileCore : catalog.profileCore;
    const bindings = catalog.visuals.filter((binding) => binding !== previous);
    if (draft.visuals?.length)
    {
        bindings.push({
            ...previous,
            id: previous?.id || `${selected.kind}:${selected.id}:${selected.kind === 'relic'
                ? selected.pointer[0] : ''}:${id}`,
            reactionId: id,
            ...(profileCore ? { profileCore } : {}),
            on: draft.visualEvent,
            origin: { kind: selected.kind, id: selected.id },
            visuals: draft.visuals,
            ...(selected.kind === 'relic' ? { propertyTag: selected.pointer[0] } : {}),
        });
    }
    const relevant = bindings.filter((binding) => !binding.profileCore
        || binding.profileCore === catalog.profileCore);
    const problems = CombatVisualBindingProblems(relevant, catalog.bundle, [{
        kind: selected.kind,
        id: selected.id,
        reactionId: id,
        propertyTag: selected.kind === 'relic' ? selected.pointer[0] : undefined,
    }]);
    if (problems.length)
    {
        throw new Error(problems.join(' '));
    }
    return bindings;
}

export async function SaveTriggerReaction(root, draft, options = {})
{
    const catalog = await (options.readCatalog || ReadTriggerCatalog)(root);
    const selected = catalog.owners.find((entry) => entry.key === draft.ownerKey);
    if (!selected)
    {
        throw new Error(config.text.noOwners);
    }
    const existing = selected.rules[draft.index];
    if (draft.remove && !existing)
    {
        throw new Error('Unknown reaction to delete.');
    }
    if (draft.remove && selected.kind === 'enemy' && !existing.reactionId)
    {
        throw new Error(config.text.readOnlyPhase);
    }
    draft.trigger.reactionId = draft.remove ? existing.reactionId
        : existing?.reactionId || selected.reactionId || randomUUID();
    if (!draft.remove)
    {
        validateDraft(selected, draft, catalog);
    }
    const original = JSON.parse(catalog.sources[selected.path]);
    if (selected.kind === 'card' && draft.index !== 0)
    {
        throw new Error(config.text.invalidEvent);
    }
    const changed = selected.kind === 'card'
        ? ReplaceCardReaction(original, selected, draft.trigger, draft.remove)
        : ReplaceReaction(original, selected, draft.index, draft.remove ? null : draft.trigger);
    const values = new Map([
        [selected.path, changed],
        [config.paths.visuals, visualCatalog(catalog, selected, draft)],
    ]);
    const changes = [...values].map(([path, value]) =>
    {
        return {
            path,
            text: FormatJsonLike(catalog.sources[path], value, config.defaults.indent),
            baseHash: draft.baseHashes?.[path],
        };
    });
    return SaveContentTransaction(root, changes, {
        outputs: {
            files: [...config.outputs.files, ...catalog.owners
                .filter((entry) => entry.kind === 'enemy').map((entry) => entry.path),
                ...packCardsConfig.buildOutputs.files, 'dist/build/ashenspire.build.json'],
            trees: [...config.outputs.trees, config.paths.enemies],
        },
        validate: async () =>
        {
            if (!draft.remove)
            {
                validateDraft(selected, draft, catalog);
            }
        },
        rebuild: options.rebuild || (async (lockEnvironment) =>
        {
            const steps = selected.kind === 'card'
                ? [config.buildSteps[1], ...PackCardsBuildSteps]
                : config.buildSteps;
            for (const step of steps)
            {
                RunPackCardsBuildStep(root, step, { ...process.env, ...lockEnvironment });
            }
            return steps.map((step) => step.join(' '));
        }),
    });
}
