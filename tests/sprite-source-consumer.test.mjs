import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBundleCompiler } from './helpers/production-bundle.mjs';
import fixture from './fixtures/sprite-source-consumer.json' with { type: 'json' };
import data from './fixtures/player-source-preview.json' with { type: 'json' };
import sourceData from './fixtures/player-source-context.json' with { type: 'json' };
import protocol from '../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/sprites/spriteStudioConfig.json' with {
    type: 'json',
};
import sourceConfig from '../tools/score-studio/studio/workspace/sprites/spriteSourcePreviewConfig.json' with {
    type: 'json',
};
import { rewardDom } from './helpers/dom.mjs';
import { RegisterGameContent } from '../tools/score-studio/studio/gameSource.js';
import classes from '../games/ashenspire/content/classes.json' with { type: 'json' };
import { alternativeCardAnimations } from '../src/content/alternativeCardAnimations.js';
import { alternativeSelectedStances } from '../src/content/alternativeSelectedStances.js';
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';
import { PlayerSourcePreview } from '../src/ui/services/PlayerSourcePreview.js';
import { PlaceSpriteStudioFrame } from '../src/ui/models/SpriteStudioPlacementModel.js';
import { ResolveSpriteRigSelection } from '../src/model/spriteRigOverrides.js';
import { ConfigureKit } from '../tools/score-studio/studio/workspace/kit/kitHost.js';
import { DomEvent } from '../tools/score-studio/studio/kit/dom.js';

function environment()
{
    ConfigureKit({ toastsEnabled: false });
    const saved = [...fixture.globals, fixture.FileReader, fixture.fetch]
        .map(key => [key, globalThis[key]]);
    const dom = rewardDom();
    const draws = new Map();
    const images = [];
    const timers = new Map();
    const readers = [];
    const uploads = [];
    let time = data.zero;
    let nextTimer = data.zero;
    let paintError = null;
    let creationError = null;
    let holdImages = false;
    const create = dom.document.createElement;
    const elementPrototype = Object.getPrototypeOf(dom.document.body);
    const remove = elementPrototype.remove;
    const replaceChildren = elementPrototype.replaceChildren;
    elementPrototype.remove = function()
    {
        if (this.isConnected && this.contains?.(dom.document.activeElement))
        {
            dom.document.activeElement = dom.document.body;
        }
        return remove.call(this);
    };
    elementPrototype.replaceChildren = function(...nodes)
    {
        const focused = dom.document.activeElement;
        if (
            this.isConnected && this.children.some(child => child.contains?.(focused))
            && !nodes.some(child => child.contains?.(focused))
        )
        {
            dom.document.activeElement = dom.document.body;
        }
        return replaceChildren.apply(this, nodes);
    };
    dom.document.createElement = tag =>
    {
        if (creationError)
        {
            throw creationError;
        }
        const node = create(tag);
        node.ownerDocument = dom.document;
        node.getClientRects = () => [node.getBoundingClientRect()];
        node.select = () =>
        {};
        node.contains = target =>
        {
            for (let current = target; current; current = current.parentNode)
            {
                if (current === node)
                {
                    return true;
                }
            }
            return false;
        };
        node.focus = () =>
        {
            dom.document.activeElement = node;
            node.dispatchEvent(new dom.Event(DomEvent.Focus));
        };
        if (tag === fixture.canvas)
        {
            draws.set(node, []);
            node.getContext = () =>
                new Proxy(
                    {},
                    {
                        get: (_target, method) =>
                            method === fixture.draw
                                ? (...args) =>
                                {
                                    if (paintError)
                                    {
                                        throw paintError;
                                    }
                                    draws.get(node).push(args);
                                }
                                : () => ({
                                    addColorStop()
                                    {},
                                }),
                    },
                );
            node.box = fixture.box;
        }
        return node;
    };
    dom.document.addEventListener = (...args) => dom.window.addEventListener(...args);
    dom.document.removeEventListener = (...args) => dom.window.removeEventListener(...args);
    dom.document.getElementById = id =>
        dom.document.body.querySelector(fixture.idPrefix + id);
    class ImageFixture
    {
        listeners = new Map();
        addEventListener(type, callback)
        {
            this.listeners.set(type, callback);
        }
        set src(path)
        {
            this.path = path;
            images.push(this);
            [this.naturalWidth, this.naturalHeight] = data.native;
            if (!holdImages)
            {
                queueMicrotask(() => this.listeners.get(fixture.load)?.());
            }
        }
    }
    class FileReaderFixture
    {
        listeners = new Map();
        addEventListener(type, callback)
        {
            this.listeners.set(type, callback);
        }
        readAsDataURL(file)
        {
            this.file = file;
            readers.push(this);
        }
        complete()
        {
            this.result = fixture.fileData;
            this.listeners.get(fixture.load)();
        }
    }
    Object.assign(globalThis, dom, {
        Image: ImageFixture,
        FileReader: FileReaderFixture,
        ResizeObserver: class
        {
            observe()
            {}
            disconnect()
            {}
        },
        fetch: async (...args) =>
        {
            uploads.push(args);
            return { ok: false };
        },
        location: new URL(fixture.url),
        localStorage: {
            getItem: () => null,
            setItem()
            {},
            removeItem()
            {},
        },
        performance: { now: () => time },
        setTimeout: (callback, duration) =>
        {
            const id = ++nextTimer;
            timers.set(id, { callback, deadline: time + duration });
            return id;
        },
        clearTimeout: id => timers.delete(id),
    });
    return {
        dom,
        draws,
        readers,
        uploads,
        images,
        timers,
        failDraw: error =>
        {
            paintError = error;
        },
        failCreate: error =>
        {
            creationError = error;
        },
        holdImages: () =>
        {
            holdImages = true;
        },
        advance: duration =>
        {
            time += duration;
        },
        restore: () =>
        {
            ConfigureKit({ toastsEnabled: true });
            saved.forEach(([key, value]) =>
            {
                if (value === undefined)
                {
                    delete globalThis[key];
                }
                else
                {
                    globalThis[key] = value;
                }
            });
        },
    };
}

function register(previews)
{
    let reads = data.zero;
    let finish;
    const waiting = new Promise(resolve =>
    {
        finish = resolve;
    });
    const released = new Map();
    const path = sourceData.candidate;
    const frame = playerFrameCalibration.frames[path];
    const inputs = {
        mode: protocol.modes.authoring,
        revision: sourceData.revisionA,
        calibration: playerFrameCalibration,
        rules: {
            ...playerPlacementRules,
            sourceSets: [{ id: sourceData.sourceSet, classId: data.rogue, members: [path] }],
            sourceSelections: { enabled: true, classes: { [data.rogue]: [sourceData.sourceSet] } },
        },
        availability: {
            sets: {
                [sourceData.sourceSet]: {
                    classId: data.rogue,
                    verified: true,
                    members: {
                        [path]: {
                            full: { path, sha256: frame.exportSha256 },
                            lite: {
                                path: frame.rasterVariants.lite.path,
                                sha256: frame.rasterVariants.lite.sha256,
                            },
                        },
                    },
                },
            },
        },
    };
    const load = async descriptor =>
    {
        const calibration = playerFrameCalibration.frames[descriptor.canonicalPath];
        const native = calibration
            ? descriptor.variant === data.full
                ? calibration.nativeReferenceSize
                : calibration.rasterVariants.lite.nativeSize
            : data.native;
        const resource = {
            image: {
                path: descriptor.path,
                naturalWidth: native[data.zero],
                naturalHeight: native[data.one],
            },
            descriptor,
        };
        return {
            resource,
            release: () => released.set(resource, (released.get(resource) || data.zero) + data.one),
        };
    };
    const content = {
        [config.contentKinds.classes]: classes,
        [config.contentKinds.cardAnimations]: alternativeCardAnimations,
        [config.contentKinds.selectedStances]: alternativeSelectedStances,
        [config.contentKinds.enemyArt]: { [fixture.enemy]: fixture.enemyArt },
        [config.contentKinds.equipmentAnimations]: {},
        [config.contentKinds.stockOverrides]: {
            actors: {},
            classes: { [config.classFilterEnemy]: fixture.enemyDefault },
        },
        [config.contentKinds.rigResolver]: ResolveSpriteRigSelection,
        [config.contentKinds.framePlacement]: PlaceSpriteStudioFrame,
        [sourceConfig.contentKind]: {
            ...PlayerSourcePreview,
            sourceFiles: fixture.uiFiles,
            Create: options =>
            {
                const preview = PlayerSourcePreview.Create({
                    ...options,
                    controllerOptions: {
                        readInputs: async () =>
                        {
                            reads += data.one;
                            return waiting;
                        },
                        resolveUrl: path => path,
                        loadOriginal: load,
                        createCandidateLoader: () => load,
                    },
                });
                previews.push(preview);
                return preview;
            },
        },
    };
    Object.entries(content).forEach(([kind, value]) => RegisterGameContent(kind, value));
    return {
        ready: () => finish(inputs),
        released,
        get reads()
        {
            return reads;
        },
    };
}

async function flush()
{
    await setImmediate();
    await setImmediate();
}

async function paneModule()
{
    // Navigation is outside this test. Run the exact pane body with its production UI/source
    // dependencies, bypassing only navigation's unrelated application-entry import cycle.
    const panePath = fileURLToPath(new URL(fixture.panePath, import.meta.url));
    const source = readFileSync(panePath, fixture.encoding);
    const imports = new RegExp(fixture.importPattern, fixture.patternFlags);
    const sandbox = { console, queueMicrotask, globalThis, document, window, performance };
    for (const [, clause, specifier] of source.matchAll(imports))
    {
        const stubs = fixture.navigationStubs[specifier];
        const module = stubs
            ? Object.fromEntries(stubs.map(name => [name, () =>
            {}]))
            : await import(
                new URL(specifier, pathToFileURL(panePath)).href,
                specifier.endsWith(fixture.jsonSuffix) ? fixture.jsonOptions : undefined
            );
        if (clause.trim().startsWith(fixture.namedImportOpen))
        {
            for (
                const name of clause.replace(/[{}]/g, fixture.empty).split(fixture.importSeparator)
            )
            {
                if (name.trim())
                {
                    sandbox[name.trim()] = module[name.trim()];
                }
            }
        }
        else
        {
            sandbox[clause.trim()] = module.default;
        }
    }
    sandbox.globalThis = sandbox;
    vm.runInNewContext(
        source.replace(imports, fixture.empty).replace(
            new RegExp(fixture.exportPattern, fixture.patternFlags),
            fixture.empty,
        ) + fixture.exposePane,
        sandbox,
        { filename: panePath },
    );
    return sandbox.api;
}

test(fixture.titles.pane, async () =>
{
    const env = environment();
    const previews = [];
    const controls = register(previews);
    const store = await import(
        '../tools/score-studio/studio/workspace/sprites/spriteStudioStore.js'
    );
    const { DrawSpriteStudioPane } = await paneModule();
    const { HostedElementOf } = await import(
        '../tools/score-studio/studio/workspace/hosted/hostElement.js'
    );
    const body = document.createElement(fixture.div);
    document.body.append(body);
    try
    {
        store.SelectSpriteActor(data.rogue, data.attack);
        store.ResetActorRig(data.rogue);
        store.PatchSpriteUi({ rasterTier: data.full });
        DrawSpriteStudioPane(body);
        await flush();
        store.PatchSpriteUi({ playing: true });
        await flush();
        assert.equal(env.timers.size, data.zero);
        controls.ready();
        await flush();
        assert.equal(env.timers.size, data.one);
        store.PatchSpriteUi({ previewOriginStance: data.offensive, playing: true });
        await flush();
        const firstTimer = [...env.timers.values()][data.zero];
        const stage = body.querySelector(fixture.canvas);
        assert.ok(stage);
        const oldContext = previews[data.zero].current;
        const bankImage = PlaceSpriteStudioFrame({
            ...store.ActiveSpriteGroup(data.rogue),
            actorId: data.rogue,
            classId: data.rogue,
            frameIndex: data.zero,
        }).image;
        assert.equal(bankImage.path, sourceData.candidate);
        assert.ok(env.draws.get(stage).some(args => args[data.zero] === bankImage));
        assert.equal(env.images.some(image => image.path === sourceData.candidate), false);
        env.advance((firstTimer.deadline - performance.now()) * fixture.half);
        store.PatchSpriteUi({ zoom: fixture.zoom });
        await flush();
        assert.equal([...env.timers.values()][data.zero].deadline, firstTimer.deadline);
        assert.equal(body.querySelector(fixture.canvas), stage);
        assert.equal(previews.length, data.one);
        const shell = HostedElementOf(config.paneId);
        DrawSpriteStudioPane(body);
        await flush();
        assert.equal(HostedElementOf(config.paneId), shell);
        assert.equal([...env.timers.values()][data.zero].deadline, firstTimer.deadline);
        const dock = document.createElement(fixture.div);
        document.body.append(dock);
        DrawSpriteStudioPane(dock);
        await flush();
        assert.equal(shell.parentNode, dock);
        assert.equal(dock.querySelector(fixture.canvas), stage);
        assert.equal([...env.timers.values()][data.zero].deadline, firstTimer.deadline);
        DrawSpriteStudioPane(body);
        await flush();
        assert.equal(shell.parentNode, body);
        store.PatchSpriteUi({ rasterTier: data.mobile });
        await flush();
        assert.equal(previews[data.zero].current, oldContext);
        stage.dispatchEvent(new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }));
        await flush();
        assert.equal(env.timers.size, data.zero);
        assert.equal(body.querySelector(fixture.canvas), stage);
        assert.equal(previews[data.zero].current, oldContext);
        window.dispatchEvent(new Event(fixture.pointermove, fixture.move));
        const dragPaint = env.draws.get(stage).at(-data.one).slice(data.one);
        await previews[data.zero].refresh(data.mobile);
        await flush();
        assert.deepEqual(env.draws.get(stage).at(-data.one).slice(data.one), dragPaint);
        window.dispatchEvent(new Event(fixture.pointerup));
        await flush();
        assert.notEqual(store.ActiveSpriteGroup(data.rogue).rig.anchorX, data.zero);
        assert.notEqual(previews[data.zero].current, oldContext);
        assert.equal(previews[data.zero].current.rasterTier, data.light);
        assert.equal((window.listeners.get(fixture.pointermove) || []).length, data.zero);
        shell.Dispose();
        assert.equal(env.timers.size, data.zero);
        assert.ok([...controls.released.values()].every(count => count === data.one));
    }
    finally
    {
        HostedElementOf(config.paneId)?.Dispose();
        env.restore();
    }
});

async function readyPane()
{
    const env = environment();
    const previews = [];
    const controls = register(previews);
    const store = await import(
        '../tools/score-studio/studio/workspace/sprites/spriteStudioStore.js'
    );
    const pane = await paneModule();
    const hosted = await import('../tools/score-studio/studio/workspace/hosted/hostElement.js');
    const body = document.createElement(fixture.div);
    document.body.append(body);
    store.SelectSpriteActor(data.rogue, data.attack);
    store.ResetActorRig(data.rogue);
    store.PatchSpriteUi({
        rasterTier: data.full,
        viewMode: config.viewModes.stage,
        compareStock: false,
        speed: data.one,
        zoom: data.one,
    });
    pane.DrawSpriteStudioPane(body);
    controls.ready();
    await flush();
    return {
        env,
        previews,
        controls,
        store,
        pane,
        body,
        hosted,
        close: () =>
        {
            hosted.HostedElementOf(config.paneId)?.Dispose();
            env.restore();
        },
    };
}

test(fixture.titles.lifecycle, async () =>
{
    const h = await readyPane();
    const { env, store, body, previews, controls, hosted, pane } = h;
    try
    {
        store.PatchSpriteUi({ playing: true });
        await flush();
        const timer = [...env.timers.values()][data.zero];
        const remaining = timer.deadline - performance.now();
        env.advance(remaining * fixture.half);
        store.PatchSpriteUi({ speed: fixture.speed });
        await flush();
        assert.ok(
            Math.abs(
                [...env.timers.values()][data.zero].deadline - performance.now()
                    - remaining * fixture.half / fixture.speed,
            ) < data.epsilon,
        );
        const reads = controls.reads;
        const event = () => new CustomEvent(sourceConfig.contentSyncEvent, {
            detail: {
                files: [{
                    path: fixture.uiFiles[data.zero],
                    text: fixture.saveText,
                    savedToDisk: true,
                    dirty: false,
                }],
            },
        });
        window.dispatchEvent(event());
        await flush();
        window.dispatchEvent(event());
        await flush();
        assert.equal(controls.reads, reads + data.one);
        const select = body.querySelector(fixture.profileSelector);
        select.value = data.raw;
        select.dispatchEvent(new Event(fixture.change));
        await flush();
        assert.equal(previews.length, data.two);
        assert.equal(env.timers.size, data.zero);
        assert.equal(
            body.querySelector(fixture.pairSelector).dataset.spriteWeaponProfile,
            fixture.empty,
        );
        store.SelectSpriteActor(data.reaver, data.attack);
        await flush();
        assert.equal(store.SpriteStudioState().previewProfileId, data.starter);
        assert.equal(
            body.querySelector(fixture.pairSelector).dataset.spriteWeaponProfile,
            data.pilot,
        );
        assert.equal(
            body.querySelector(fixture.pairSelector).dataset.spriteSmashProfile,
            fixture.empty,
        );
        const count = previews.length;
        store.PatchSpriteUi({ playing: true });
        await flush();
        store.PatchSpriteUi({ compareStock: true });
        await flush();
        assert.equal(previews.length, count);
        assert.equal(env.timers.size, data.one);
        const stage = body.querySelector(fixture.canvas);
        stage.dispatchEvent(new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }));
        await flush();
        const shell = hosted.HostedElementOf(config.paneId);
        assert.equal((window.listeners.get(fixture.pointermove) || []).length, data.one);
        shell.Dispose();
        assert.equal((window.listeners.get(fixture.pointermove) || []).length, data.zero);
        assert.equal((window.listeners.get(fixture.pointerup) || []).length, data.zero);
        const before = JSON.stringify(store.CurrentSpriteRigTable());
        window.dispatchEvent(new Event(fixture.pointermove, fixture.move));
        window.dispatchEvent(new Event(fixture.pointerup));
        assert.equal(JSON.stringify(store.CurrentSpriteRigTable()), before);
        pane.DrawSpriteStudioPane(body);
        await flush();
        store.PatchSpriteUi({ playing: true });
        await flush();
        const next = [...env.timers.values()][data.zero];
        shell.Dispose();
        assert.equal(env.timers.size, data.one);
        assert.equal([...env.timers.values()][data.zero], next);
        const closedReads = controls.reads;
        hosted.HostedElementOf(config.paneId).Dispose();
        window.dispatchEvent(event());
        await flush();
        assert.equal(controls.reads, closedReads);
        assert.equal(env.timers.size, data.zero);
        assert.ok([...controls.released.values()].every(value => value === data.one));
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.authoring, async () =>
{
    const h = await readyPane();
    const { env, store, body, previews } = h;
    try
    {
        const cardSelector = fixture.classPrefix + config.classes.frameCard;
        const card = body.querySelector(cardSelector);
        const input = card.querySelector(fixture.input);
        const expected = store.ActiveSpriteGroup(data.rogue).group.frames[data.zero].durationMs;
        input.dispatchEvent(new Event(fixture.change));
        await flush();
        const authored = store.CurrentSpriteRigTable().actors[data.rogue];
        assert.deepEqual(Object.keys(authored.groups), [data.attack]);
        assert.equal(authored.groups[data.attack].frames[data.zero].durationMs, expected);
        store.ResetActorRig(data.rogue);
        await flush();
        assert.equal(
            store.ActiveSpriteGroup(data.rogue).groupOrigin,
            sourceConfig.groupOrigins.virtual,
        );
        const oldImage = body.querySelectorAll(fixture.image)
            .find(image => image.src === data.oldOff);
        assert.ok(oldImage);
        const transfer = new Map();
        const dataTransfer = {
            getData: key => transfer.get(key) ?? fixture.empty,
            setData: (key, value) => transfer.set(key, value),
        };
        oldImage.parentNode.parentNode.dispatchEvent(
            new Event(fixture.dragstart, { dataTransfer }),
        );
        body.querySelector(cardSelector).dispatchEvent(
            new Event(fixture.drop, { dataTransfer, cancelable: true }),
        );
        await flush();
        const explicit = store.ActiveSpriteGroup(data.rogue);
        assert.equal(explicit.groupOrigin, sourceConfig.groupOrigins.actor);
        assert.equal(explicit.group.frames[data.zero].file, data.oldOff);
        assert.deepEqual(Object.keys(store.CurrentSpriteRigTable().actors[data.rogue].groups), [
            data.attack,
        ]);
        const activeCanvas = body.querySelector(fixture.canvas);
        env.draws.get(activeCanvas).length = data.zero;
        store.PatchSpriteUi({
            frameIndex: data.one,
            layers: { ...store.SpriteStudioState().layers, onion: true },
        });
        await flush();
        const onion = env.draws.get(activeCanvas).some(args =>
            args[data.zero].path === data.oldOff
        );
        const held = store.SpriteGroupSelection(data.rogue, fixture.heldGroup, {
            classId: data.rogue,
        });
        const heldImage = PlaceSpriteStudioFrame({
            ...held,
            actorId: data.rogue,
            classId: data.rogue,
            frameIndex: data.zero,
        }).image;
        assert.equal(heldImage.path, sourceData.candidate);
        for (const draws of env.draws.values())
        {
            draws.length = data.zero;
        }
        store.PatchSpriteUi({ viewMode: config.viewModes.lineup });
        await flush();
        const lineup = [...env.draws.values()].some(draws =>
            draws.some(args => args[data.zero] === heldImage)
        );
        assert.deepEqual({ onion, lineup }, { onion: true, lineup: true });
        store.ResetActorRig(data.rogue);
        store.PatchSpriteUi({
            viewMode: config.viewModes.lineup,
            previewOriginStance: data.offensive,
        });
        await flush();
        const context = previews[data.zero].current;
        const bankImage = PlaceSpriteStudioFrame({
            ...store.ActiveSpriteGroup(data.rogue),
            actorId: data.rogue,
            classId: data.rogue,
            frameIndex: data.zero,
        }).image;
        assert.equal(bankImage.path, sourceData.candidate);
        assert.ok(
            [...env.draws.values()].some(draws =>
                draws.some(args => args[data.zero] === bankImage)
            ),
        );
        assert.equal(env.images.some(image => image.path === sourceData.candidate), false);
        assert.equal(previews[data.zero].current, context);
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.failure, async () =>
{
    const h = await readyPane();
    const { env, previews, store, pane, body, hosted } = h;
    try
    {
        store.PatchSpriteUi({ playing: true });
        await flush();
        const oldContext = previews[data.zero].current;
        store.PatchSpriteUi({ rasterTier: data.mobile });
        await flush();
        assert.equal(previews[data.zero].current, oldContext);
        const failure = new Error(fixture.paintError);
        const stage = body.querySelector(fixture.canvas);
        env.failDraw(failure);
        assert.throws(
            () =>
                stage.dispatchEvent(
                    new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }),
                ),
            error => error === failure,
        );
        env.failDraw(null);
        assert.equal((window.listeners.get(fixture.pointermove) || []).length, data.zero);
        assert.equal((window.listeners.get(fixture.pointerup) || []).length, data.zero);
        await flush();
        assert.notEqual(previews[data.zero].current, oldContext);
        store.PatchSpriteUi({ playing: true, rasterTier: data.full });
        await flush();
        const beforeFailure = previews[data.zero].current;
        const root = body.querySelector(fixture.pickerInput)
            .closest(fixture.classPrefix + config.classes.toolbar).parentNode;
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.one);
        env.failDraw(failure);
        assert.throws(() => pane.DrawSpriteStudioPane(body), error => error === failure);
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.zero);
        env.failDraw(null);
        await flush();
        assert.notEqual(previews[data.zero].current, beforeFailure);
        pane.DrawSpriteStudioPane(body);
        await flush();
        assert.equal(env.timers.size, data.one);
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.one);
        env.holdImages();
        store.MutateActorRig(
            draft =>
            {
                draft.groups[data.attack].frames[data.zero].file = fixture.pendingPath;
            },
            data.rogue,
            { materializeGroupId: data.attack, classId: data.rogue },
        );
        await flush();
        const pending = env.images.find(image => image.path === fixture.pendingPath);
        assert.ok(pending);
        hosted.HostedElementOf(config.paneId).Dispose();
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.zero);
        const painted = new Map([...env.draws].map(([canvas, draws]) => [canvas, draws.length]));
        pending.listeners.get(fixture.load)();
        await flush();
        for (const [canvas, count] of painted)
        {
            assert.equal(env.draws.get(canvas).length, count);
        }
        assert.equal(env.timers.size, data.zero);
        assert.equal((window.listeners.get(fixture.pointermove) || []).length, data.zero);
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.cancel, async () =>
{
    const h = await readyPane();
    const { env, store, body, previews, pane } = h;
    try
    {
        store.PatchSpriteUi({ playing: true });
        await flush();
        const oldContext = previews[data.zero].current;
        store.PatchSpriteUi({ rasterTier: data.mobile });
        await flush();
        const before = JSON.stringify(store.CurrentSpriteRigTable());
        const stage = body.querySelector(fixture.canvas);
        stage.dispatchEvent(new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }));
        window.dispatchEvent(new Event(fixture.pointermove, fixture.move));
        window.dispatchEvent(new Event(fixture.pointercancel));
        await flush();
        const cancellation = {
            noListeners: (window.listeners.get(fixture.pointermove) || []).length === data.zero,
            noDraft: JSON.stringify(store.CurrentSpriteRigTable()) === before,
            published: previews[data.zero].current !== oldContext,
        };
        stage.dispatchEvent(new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }));
        window.dispatchEvent(new Event(fixture.pointermove, fixture.move));
        store.PatchSpriteUi({ groupId: fixture.heldGroup });
        window.dispatchEvent(new Event(fixture.pointerup));
        await flush();
        const noWrongCommit = JSON.stringify(store.CurrentSpriteRigTable()) === before;
        const active = body.querySelector(fixture.canvas);
        active.dispatchEvent(
            new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }),
        );
        store.PatchSpriteUi({ viewMode: config.viewModes.lineup });
        await flush();
        const oldPaints = env.draws.get(active).length;
        const detachedRetired =
            (active.listeners.get(fixture.pointerdown) || []).length === data.zero;
        active.dispatchEvent(
            new Event(fixture.pointerdown, { ...fixture.start, cancelable: true }),
        );
        window.dispatchEvent(new Event(fixture.pointermove, fixture.move));
        window.dispatchEvent(new Event(fixture.pointerup));
        assert.deepEqual(
            {
                ...cancellation,
                noWrongCommit,
                detachedRetired,
                noLatePaint: env.draws.get(active).length === oldPaints,
            },
            {
                noListeners: true,
                noDraft: true,
                published: true,
                noWrongCommit: true,
                detachedRetired: true,
                noLatePaint: true,
            },
        );
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.drop, async () =>
{
    const h = await readyPane();
    const { env, store, body, hosted, pane } = h;
    try
    {
        const before = JSON.stringify(store.CurrentSpriteRigTable());
        const file = { name: fixture.fileName };
        const dataTransfer = { getData: () => fixture.empty, files: [file] };
        body.querySelector(fixture.classPrefix + config.classes.frameCard).dispatchEvent(
            new Event(fixture.drop, { dataTransfer, cancelable: true }),
        );
        assert.equal(env.readers.length, data.one);
        hosted.HostedElementOf(config.paneId).Dispose();
        env.readers[data.zero].complete();
        await flush();
        const closed = JSON.stringify(store.CurrentSpriteRigTable()) === before;
        const noUpload = env.uploads.length === data.zero;
        store.ResetActorRig(data.rogue);
        store.SelectSpriteActor(data.rogue, data.attack);
        pane.DrawSpriteStudioPane(body);
        await flush();
        const initial = JSON.stringify(store.CurrentSpriteRigTable());
        const transfer = {
            getData: key =>
                key === config.dragMime.sprite
                    ? JSON.stringify({ file: data.oldOff })
                    : fixture.empty,
        };
        body.querySelector(fixture.classPrefix + config.classes.frameCard).dispatchEvent(
            new Event(fixture.drop, { dataTransfer: transfer, cancelable: true }),
        );
        store.SelectSpriteActor(data.reaver, data.attack);
        await flush();
        assert.deepEqual(
            {
                closed,
                noUpload,
                unchangedSelection: JSON.stringify(store.CurrentSpriteRigTable()) === initial,
            },
            { closed: true, noUpload: true, unchangedSelection: true },
        );
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.inheritance, async () =>
{
    const h = await readyPane();
    const { store, body } = h;
    try
    {
        store.SelectSpriteActor(fixture.enemy);
        await flush();
        const before = structuredClone(store.ActorRigOf(fixture.enemy, config.classFilterEnemy));
        const root = body.children[data.zero].children[data.zero];
        root.dispatchEvent(
            new Event(fixture.keyDown, { key: fixture.keyRight, bubbles: true, cancelable: true }),
        );
        await flush();
        const current = store.ActorRigOf(fixture.enemy, config.classFilterEnemy);
        assert.equal(current.combatScale, before.combatScale);
        assert.equal(current.anchorY, before.anchorY);
        assert.equal(current.anchorX, before.anchorX + config.shortcuts.stepPx);
        assert.deepEqual(current.groups, before.groups);
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.ready, async () =>
{
    const h = await readyPane();
    const { env, store, body } = h;
    try
    {
        store.MutateActorRig(
            draft =>
            {
                draft.groups[data.attack].frames[data.zero].file = data.oldOff;
            },
            data.rogue,
            { materializeGroupId: data.attack, classId: data.rogue },
        );
        await flush();
        env.holdImages();
        store.MutateActorRig(
            draft =>
            {
                draft.groups[data.attack].frames[data.one].file = fixture.pendingReadyPath;
            },
            data.rogue,
            { materializeGroupId: data.attack, classId: data.rogue },
        );
        store.PatchSpriteUi({ playing: true });
        await flush();
        assert.equal(env.timers.size, data.zero);
        const pending = env.images.find(image => image.path === fixture.pendingReadyPath);
        assert.ok(pending);
        pending.listeners.get(fixture.load)();
        await flush();
        assert.equal(env.timers.size, data.one);
    }
    finally
    {
        h.close();
    }
});

test(fixture.titles.bundle, () =>
{
    const compiler = loadBundleCompiler();
    const contextPath = fileURLToPath(new URL(fixture.contextFile, import.meta.url));
    const { body, exportedNames } = compiler.transformModule(
        fixture.contextPath,
        readFileSync(contextPath, fixture.encoding),
        contextPath,
    );
    assert.equal(exportedNames.includes(fixture.downExport), true);
    assert.ok(new vm.Script(fixture.compilePrefix + body + fixture.compileSuffix));
});

test(fixture.titles.toolbar, async () =>
{
    const env = environment();
    const previews = [];
    const controls = register(previews);
    const store = await import(
        '../tools/score-studio/studio/workspace/sprites/spriteStudioStore.js'
    );
    const { DrawSpriteStudioPane } = await paneModule();
    const { HostedElementOf } = await import(
        '../tools/score-studio/studio/workspace/hosted/hostElement.js'
    );
    const body = document.createElement(fixture.div);
    document.body.append(body);
    try
    {
        store.SelectSpriteActor(data.reaver, data.attack);
        store.ResetActorRig(data.reaver);
        store.PatchSpriteUi({ viewMode: config.viewModes.stage, compareStock: false });
        DrawSpriteStudioPane(body);
        await flush();
        const input = body.querySelector(fixture.pickerInput);
        input.focus();
        input.value = fixture.pickerQuery;
        input.dispatchEvent(new Event(DomEvent.Input));
        const toolbar = input.closest(fixture.classPrefix + config.classes.toolbar);
        const root = toolbar.parentNode;
        const list = body.querySelector(fixture.pickerList);
        assert.equal(list.hidden, false);
        assert.equal(document.activeElement === input, true);
        assert.equal(previews[data.zero].paintable, false);
        controls.ready();
        await flush();
        assert.equal(previews[data.zero].paintable, true);
        assert.equal(body.querySelector(fixture.pickerInput) === input, true);
        assert.equal(input.closest(fixture.classPrefix + config.classes.toolbar) === toolbar, true);
        assert.equal(toolbar.parentNode === root, true);
        assert.equal(input.isConnected, true);
        assert.equal(input.value, fixture.pickerQuery);
        assert.equal(document.activeElement === input, true);
        assert.equal(body.querySelector(fixture.pickerList) === list, true);
        assert.equal(list.hidden, false);
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.one);
        const label = classes.find(row => row.id === data.rogue).name;
        const option = list.querySelectorAll(fixture.pickerOption).find(node =>
            node.querySelectorAll(fixture.span).some(span => span.textContent === label)
        );
        assert.ok(option);
        option.click();
        await flush();
        assert.equal(store.SpriteStudioState().actorId, data.rogue);
        assert.equal(previews.length, data.two);
        const nextInput = body.querySelector(fixture.pickerInput);
        assert.equal(nextInput === input, false);
        assert.equal(
            nextInput.closest(fixture.classPrefix + config.classes.toolbar).parentNode === root,
            true,
        );
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.one);
    }
    finally
    {
        HostedElementOf(config.paneId)?.Dispose();
        env.restore();
    }
});

test(fixture.titles.keyboard, async () =>
{
    const h = await readyPane();
    const { env, store, pane, body, hosted } = h;
    const root = body.querySelector(fixture.pickerInput)
        .closest(fixture.classPrefix + config.classes.toolbar).parentNode;
    try
    {
        const before = JSON.stringify(store.CurrentSpriteRigTable());
        const rogueBefore = JSON.stringify(store.CurrentSpriteRigTable().actors[data.rogue]);
        store.SelectSpriteActor(data.reaver, data.attack);
        const failure = new Error(fixture.paintError);
        env.failCreate(failure);
        assert.throws(() => pane.DrawSpriteStudioPane(body), error => error === failure);
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.zero);
        root.dispatchEvent(new Event(DomEvent.KeyDown, {
            key: config.shortcuts.nudgeRight,
            cancelable: true,
        }));
        assert.equal(JSON.stringify(store.CurrentSpriteRigTable()), before);
        env.failCreate(null);
        await flush();
        pane.DrawSpriteStudioPane(body);
        await flush();
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.one);
        root.dispatchEvent(new Event(DomEvent.KeyDown, {
            key: config.shortcuts.nudgeRight,
            cancelable: true,
        }));
        await flush();
        assert.equal(
            store.CurrentSpriteRigTable().actors[data.reaver].anchorX,
            config.shortcuts.stepPx,
        );
        assert.equal(JSON.stringify(store.CurrentSpriteRigTable().actors[data.rogue]), rogueBefore);
        hosted.HostedElementOf(config.paneId).Dispose();
        assert.equal(root.listeners.get(DomEvent.KeyDown).length, data.zero);
    }
    finally
    {
        env.failCreate(null);
        h.close();
    }
});
