// PLAYWRIGHT_MODULE=/path/to/playwright node tests/face-gestures.browser.mjs
// Real mouse drags on the Rules text box in the Card preview, at a fractional device pixel ratio.
// While dragging the element follows the pointer; after release it stays there with one outline
// on it and no clipped text; Ctrl+Z puts it back exactly.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/face-gestures-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, selectors, messages, tolerancePx } = cases;
const { chromium } = createRequire(import.meta.url)(
    process.env[env.playwright] || cases.defaultPlaywright,
);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });
const SIDES = ['left', 'top', 'width', 'height'];

function Fill(template, values)
{
    return template.replace(/\{(\w+)\}/g, (whole, key) => values[key]);
}

function near(first, second)
{
    return SIDES.every((side) => Math.abs(first[side] - second[side]) <= tolerancePx);
}

function show(rect)
{
    return SIDES.map((side) => rect[side].toFixed(1)).join(',');
}

async function openRules(page)
{
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    await page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        state.selectedCardId = state.cards[0].id;
        const reveal = await import(names.modules.reveal);
        reveal.RevealRulesPane();
        const host = await import(names.modules.host);
        await host.ShowGameRulesSection(names.sectionId);
    }, cases);
    await page.waitForTimeout(cases.settleMs);
    await page.evaluate(async (names) =>
    {
        const selection = await import(names.modules.selection);
        const element = document.querySelector(names.selectors.text);
        selection.SetFaceSelection([selection.PartOfElement(element)]);
    }, cases);
    await page.waitForTimeout(cases.settleMs);
}

const rectOf = (page, selector) => page.evaluate((query) =>
{
    const found = document.querySelector(query);
    if (!found)
    {
        return null;
    }
    const { left, top, width, height } = found.getBoundingClientRect();
    return { left, top, width, height };
}, selector);

const frames = (page) => page.evaluate(() => new Promise((done) =>
{
    requestAnimationFrame(() => requestAnimationFrame(done));
}));

function checkPreview(gesture, step, start, now, pointer, grab)
{
    const axes = grab === 'handle'
        ? { width: pointer.x, height: pointer.y }
        : { left: pointer.x, top: pointer.y };
    Object.entries(axes).forEach(([axis, delta]) =>
    {
        const moved = now[axis] - start[axis];
        assert.ok(
            Math.abs(moved - delta) <= tolerancePx,
            Fill(messages.preview, { gesture, step, moved: moved.toFixed(2), pointer: delta, axis }),
        );
    });
}

// Between the press and the release the page keeps its nodes and each frame stays short.
function startRecording()
{
    const record = {
        mutations: 0,
        sample: [],
        gaps: [],
        last: performance.now(),
        running: true,
    };
    record.observer = new MutationObserver((list) =>
    {
        const lists = list.filter((entry) => entry.type === 'childList');
        record.mutations += lists.length;
        lists.slice(0, 6).forEach((entry) => record.sample.push(`${entry.target.className || entry.target.tagName}+${[...entry.addedNodes].map((node) => node.className || node.nodeName)}-${[...entry.removedNodes].map((node) => node.className || node.nodeName)}`));
    });
    record.observer.observe(document, { subtree: true, childList: true });
    const tick = (now) =>
    {
        record.gaps.push(now - record.last);
        record.last = now;
        if (record.running)
        {
            requestAnimationFrame(tick);
        }
    };
    requestAnimationFrame(tick);
    window.__recording = record;
}

function stopRecording()
{
    const record = window.__recording;
    record.running = false;
    record.observer.disconnect();
    const sorted = record.gaps.slice(1).sort((first, second) => first - second);
    return {
        mutations: record.mutations,
        sample: record.sample.slice(0, 8).join(' | '),
        p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
        frames: sorted.length,
    };
}

function checkRecorded(gesture, recorded)
{
    assert.equal(recorded.mutations, 0, Fill(messages.mutations, {
        gesture: gesture.name,
        count: `${recorded.mutations} (${recorded.sample})`,
    }));
    assert.ok(recorded.p95 <= cases.frameBudgetMs, Fill(messages.frames, {
        gesture: gesture.name,
        p95: recorded.p95.toFixed(1),
        budget: cases.frameBudgetMs,
    }));
}

async function drag(page, gesture, start)
{
    const target = await rectOf(page, selectors[gesture.grab]);
    const from = {
        x: target.left + target.width / 2,
        y: target.top + target.height / 2,
    };
    const snapOff = gesture.grab === 'handle'
        ? cases.resizeSnapOffKey
        : cases.snapOffKey;
    await page.keyboard.down(snapOff);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.evaluate(startRecording);
    const perStep = Math.max(1, Math.floor(cases.dragSteps / cases.checkpoints));
    let preview = start;
    for (let step = 1; step <= cases.checkpoints; step += 1)
    {
        const pointer = {
            x: gesture.dx * step / cases.checkpoints,
            y: gesture.dy * step / cases.checkpoints,
        };
        await page.mouse.move(from.x + pointer.x, from.y + pointer.y, { steps: perStep });
        await frames(page);
        preview = await rectOf(page, selectors.layer);
        if (!gesture.clamped)
        {
            checkPreview(gesture.name, step, start, preview, pointer, gesture.grab);
        }
    }
    const recorded = await page.evaluate(stopRecording);
    checkRecorded(gesture, recorded);
    await page.mouse.up();
    await page.keyboard.up(snapOff);
    await page.waitForTimeout(cases.settleMs);
    return preview;
}

// A clamped gesture ends inside the card face with a size above the minimum, never flipped.
async function checkBounds(page, gesture)
{
    const rect = await rectOf(page, selectors.layer);
    const face = await rectOf(page, selectors.face);
    const inside = rect.left >= face.left - tolerancePx
        && rect.top >= face.top - tolerancePx
        && rect.left + rect.width <= face.left + face.width + tolerancePx
        && rect.top + rect.height <= face.top + face.height + tolerancePx;
    assert.ok(inside, Fill(messages.bounds, { gesture: gesture.name, rect: show(rect) }));
    assert.ok(
        rect.width >= cases.minSizePx && rect.height >= cases.minSizePx,
        Fill(messages.bounds, { gesture: gesture.name, rect: show(rect) }),
    );
}

async function checkAfterRelease(page, gesture, preview)
{
    const rect = await rectOf(page, selectors.layer);
    assert.ok(near(rect, preview), Fill(messages.release, {
        gesture: gesture.name,
        rect: show(rect),
        preview: show(preview),
    }));
    if (gesture.clamped)
    {
        await checkBounds(page, gesture);
    }
    const frame = await rectOf(page, selectors.frame);
    assert.ok(near(frame, rect), Fill(messages.frame, {
        gesture: gesture.name,
        frame: show(frame),
        rect: show(rect),
    }));
    const outlines = await page.locator(selectors.outline).count();
    assert.equal(outlines, 1, Fill(messages.outlines, {
        gesture: gesture.name,
        count: outlines,
        expected: 1,
    }));
    const outline = await rectOf(page, selectors.outline);
    assert.ok(near(outline, rect), Fill(messages.frame, {
        gesture: gesture.name,
        frame: show(outline),
        rect: show(rect),
    }));
    const reach = await page.evaluate((query) =>
    {
        const edge = document.querySelector(query.layer).getBoundingClientRect().right;
        const right = Math.max(...[...document.querySelectorAll(query.textNodes)]
            .map((node) => node.getBoundingClientRect().right));
        return { edge, right };
    }, selectors);
    assert.ok(reach.right <= reach.edge + tolerancePx, Fill(messages.clipped, {
        gesture: gesture.name,
        right: reach.right.toFixed(1),
        edge: reach.edge.toFixed(1),
    }));
}

const looks = (page) => page.evaluate((query) => ({
    layer: (() =>
    {
        const { width, height } = document.querySelector(query.layer).getBoundingClientRect();
        return { width, height };
    })(),
    sizes: [...document.querySelectorAll(query.textNodes)].map((node) =>
    {
        const { width, height } = node.getBoundingClientRect();
        return { width, height, font: getComputedStyle(node).fontSize };
    }),
}), selectors);

function checkKept(gesture, before, after)
{
    assert.equal(after.sizes.length, before.sizes.length, gesture.name);
    const same = (first, second) => Math.abs(first - second) <= cases.keptTolerancePx;
    assert.ok(
        same(before.layer.width, after.layer.width) && same(before.layer.height, after.layer.height),
        Fill(messages.kept, { gesture: gesture.name, what: 'box size' }),
    );
    before.sizes.forEach((size, index) =>
    {
        const next = after.sizes[index];
        assert.ok(
            same(size.width, next.width) && same(size.height, next.height) && size.font === next.font,
            Fill(messages.kept, { gesture: gesture.name, what: `line ${index}` }),
        );
    });
}

// Sets a field of the open art draft, as the part panel does, so a gesture runs in that state.
async function setDraft(page, edit)
{
    await page.evaluate(async (change) =>
    {
        const editor = await import(change.module);
        const store = await editor.ContentEditorStore();
        const root = store.Root(change.file);
        const parent = change.path.slice(0, -1).reduce((node, key) => node[key], root);
        parent[change.path.at(-1)] = change.value;
        store.MarkChanged(change.file);
    }, edit);
    await page.waitForTimeout(cases.settleMs);
}

function checkFont(gesture, before, after)
{
    const same = before.sizes.every((size, index) => size.font === after.sizes[index]?.font);
    assert.ok(same, Fill(messages.font, { gesture: gesture.name }));
}

async function runGesture(page, gesture)
{
    if (gesture.draft)
    {
        await setDraft(page, { ...cases.draftFile, ...gesture.draft });
    }
    const start = await rectOf(page, selectors.layer);
    const before = await looks(page);
    const preview = await drag(page, gesture, start);
    await checkAfterRelease(page, gesture, preview);
    if (gesture.keepsSize)
    {
        checkKept(gesture, before, await looks(page));
    }
    if (gesture.keepsFont)
    {
        checkFont(gesture, before, await looks(page));
    }
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    const restored = await rectOf(page, selectors.layer);
    assert.ok(near(restored, start), Fill(messages.undo, {
        gesture: gesture.name,
        rect: show(restored),
        start: show(start),
    }));
}

let failed = false;
try
{
    const context = await browser.newContext({
        viewport: cases.viewport,
        deviceScaleFactor: cases.deviceScaleFactor,
    });
    const page = await context.newPage();
    await openRules(page);
    for (const gesture of cases.gestures)
    {
        await runGesture(page, gesture);
    }
    await setDraft(page, { ...cases.draftFile, ...cases.restoreDraft });
    console.log(Fill(messages.passed, { count: cases.gestures.length }));
}
catch (error)
{
    failed = true;
    console.error(error);
}
finally
{
    await browser.close();
    await server?.close?.();
}
process.exit(failed ? 1 : 0);
