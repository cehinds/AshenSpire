// tests/mg-scene-parity.test.mjs - AshenSpire's scene graph in game.json against main.js's flow.
// Every value is data in tests/fixtures/mg-scene-parity.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cases from './fixtures/mg-scene-parity.json' with { type: 'json' };
import gameSchema from '../engine/contracts/game.schema.json' with { type: 'json' };
import profileContract from '../engine/contracts/game-profile.json' with { type: 'json' };
import { SceneCommands } from '../engine/core/scenes/sceneCommands.js';
import { SceneGraphErrors } from '../engine/core/scenes/sceneGraph.js';
import { resolveGameAuthor, validateGameSchema } from '../engine/kernel/gameConfig.js';
import { loadGameProfileCatalog } from '../tools/game-config.mjs';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...cases.repoRootFromTests,
);
const LEGACY = cases.legacy;

function readRepoText(path)
{
    return readFileSync(join(ROOT, path), cases.fileEncoding);
}

const GAME = JSON.parse(readRepoText(cases.gameFile));

function isNoteKey(key)
{
    return key.startsWith(cases.notePrefix);
}

function functionBodies(source)
{
    const start = new RegExp(LEGACY.functionStart);
    const topLevel = new RegExp(LEGACY.topLevelLine);
    const bodies = {};
    let current = null;

    source.split(new RegExp(LEGACY.lineSplit)).forEach((line) =>
    {
        const opened = line.match(start);

        if (opened)
        {
            current = opened[1];
            bodies[current] = line;
            return;
        }

        current = topLevel.test(line)
            ? null
            : current;

        if (current)
        {
            bodies[current] = [
                bodies[current],
                line,
            ].join(LEGACY.lineJoin);
        }
    });

    return bodies;
}

function referencesOf(bodies)
{
    const names = Object.keys(bodies);
    const comment = new RegExp(LEGACY.lineComment, LEGACY.lineCommentFlags);
    const boundary = LEGACY.wordBoundary;

    return Object.fromEntries(names.map((name) =>
    {
        const code = bodies[name].replace(comment, cases.stepSeparator);
        const used = names.filter((other) =>
        {
            return other !== name && new RegExp(boundary + other + boundary).test(code);
        });

        return [name, used];
    }));
}

function reachedScenes(
    references,
    screenFunction,
    skipped,
)
{
    const screens = LEGACY.screenFunctions;
    const seen = new Set([
        screenFunction,
        ...skipped,
    ]);
    const queue = [...references[screenFunction]];
    const reached = new Set();

    while (queue.length > 0)
    {
        const name = queue.shift();

        if (seen.has(name))
        {
            continue;
        }

        seen.add(name);
        if (Object.hasOwn(screens, name))
        {
            reached.add(screens[name]);
            continue;
        }

        queue.push(...references[name] ?? []);
    }

    return reached;
}

function legacyEdges(skipped = [])
{
    const references = referencesOf(functionBodies(readRepoText(LEGACY.mainFile)));
    const edges = {};

    Object.entries(LEGACY.screenFunctions)
        .filter(([name]) =>
        {
            return !isNoteKey(name);
        })
        .forEach(([name, scene]) =>
        {
            edges[scene] = new Set([
                ...edges[scene] ?? [],
                ...reachedScenes(
                    references,
                    name,
                    skipped,
                ),
            ]);
        });

    return edges;
}

function parseStep(text)
{
    const [kind, transition] = text.split(cases.stepSeparator);

    return {
        kind,
        transition,
    };
}

function sceneSequence()
{
    const runner = SceneCommands(GAME);
    let state = runner.Start(structuredClone(cases.startState));
    const sequence = [state.scene.id];

    cases.script.map(parseStep).forEach((step) =>
    {
        state = runner.Run(
            state,
            cases.commandOf[step.kind],
            { [cases.transitionParam]: step.transition },
        );
        sequence.push(state.scene.id);
    });

    return sequence;
}

const FLOW_SEQUENCE = {
    [cases.flows.main]: () =>
    {
        return cases.legacySequence;
    },
    [cases.flows.scenes]: sceneSequence,
};

function withoutFlow(game)
{
    const rules = { ...game };

    const profileKeys = [
        ...profileContract.flowKeys,
        ...profileContract.hostKeys,
        ...profileContract.toolKeys,
        ...profileContract.pinKeys,
    ];

    profileKeys.forEach((key) =>
    {
        delete rules[key];
    });

    return rules;
}

test(cases.testName.schema, () =>
{
    validateGameSchema(GAME, gameSchema);
    assert.deepEqual(SceneGraphErrors(GAME), []);
});

test(cases.testName.profile, () =>
{
    const catalog = loadGameProfileCatalog();
    const withScenes = resolveGameAuthor(GAME, catalog);
    const rulesOnly = resolveGameAuthor(withoutFlow(GAME), catalog);

    assert.equal(withScenes.hash, rulesOnly.hash);
    assert.deepEqual(withScenes.author, withoutFlow(GAME));
});

test(cases.testName.modules, () =>
{
    const profile = resolveGameAuthor(GAME, loadGameProfileCatalog());
    const unknown = Object.values(GAME.scenes)
        .flatMap((scene) =>
        {
            return scene.modules ?? [];
        })
        .filter((moduleId) =>
        {
            return !profile.modules[moduleId];
        });

    assert.deepEqual(unknown, []);
});

test(cases.testName.legacyEdges, () =>
{
    const edges = legacyEdges();
    const missing = Object.entries(GAME.scenes).flatMap(([sceneId, scene]) =>
    {
        return Object.values(scene.transitions)
            .filter((target) =>
            {
                return !edges[sceneId]?.has(target);
            })
            .map((target) =>
            {
                return [sceneId, target];
            });
    });

    assert.deepEqual(missing, []);
});

function ownKeys(table)
{
    return Object.keys(table).filter((key) =>
    {
        return !isNoteKey(key);
    });
}

test(cases.testName.legacyCovered, () =>
{
    const edges = legacyEdges(ownKeys(LEGACY.jumpFunctions));
    const popReturns = ownKeys(LEGACY.popReturns);
    const uncovered = Object.entries(edges).flatMap(([sceneId, targets]) =>
    {
        const declared = Object.values(GAME.scenes[sceneId].transitions);

        return [...targets]
            .filter((target) =>
            {
                const edge = [
                    sceneId,
                    target,
                ].join(cases.stepSeparator);

                return target !== sceneId
                    && !declared.includes(target)
                    && !popReturns.includes(edge);
            })
            .map((target) =>
            {
                return [sceneId, target];
            });
    });

    assert.deepEqual(uncovered, []);
});

test(cases.testName.legacySequence, () =>
{
    const edges = legacyEdges();
    const steps = cases.script.map(parseStep);
    const missing = steps
        .map((step, index) =>
        {
            return [
                step.kind,
                cases.legacySequence[index],
                cases.legacySequence[index + 1],
            ];
        })
        .filter(([
            kind,
            from,
            to,
        ]) =>
        {
            return cases.checkedSteps.includes(kind) && !edges[from]?.has(to);
        });

    assert.deepEqual(missing, []);
});

test(cases.testName.coverage, () =>
{
    const sequence = sceneSequence();
    const visited = new Set(cases.script.map((text, index) =>
    {
        return [
            sequence[index],
            parseStep(text).transition,
        ].join(cases.stepSeparator);
    }));
    const unvisited = Object.entries(GAME.scenes).flatMap(([sceneId, scene]) =>
    {
        return Object.keys(scene.transitions)
            .map((transition) =>
            {
                return [
                    sceneId,
                    transition,
                ].join(cases.stepSeparator);
            })
            .filter((key) =>
            {
                return !visited.has(key);
            });
    });

    assert.deepEqual(unvisited, []);
});

test(cases.testName.parity, () =>
{
    const switches = JSON.parse(readRepoText(cases.switchesFile));
    const shipped = switches[cases.flowSwitch];

    assert.ok(Object.hasOwn(FLOW_SEQUENCE, shipped));
    assert.deepEqual(
        FLOW_SEQUENCE[cases.flows.scenes](),
        FLOW_SEQUENCE[cases.flows.main](),
    );
});

test(cases.testName.coreLoop, () =>
{
    const sequence = sceneSequence().join(cases.stepSeparator);

    assert.ok(sequence.includes(cases.coreLoop.join(cases.stepSeparator)));
});
