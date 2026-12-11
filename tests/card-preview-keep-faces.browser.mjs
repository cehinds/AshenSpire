// PLAYWRIGHT_MODULE=/path/to/playwright node tests/card-preview-keep-faces.browser.mjs
// A change of config redraws the Card preview without replacing a face or an image, and the
// size watcher never loops.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/card-preview-keep-faces-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, modules } = cases;
const { chromium } = createRequire(import.meta.url)(process.env[env.playwright] || cases.defaultPlaywright);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });

function Fill(template, values)
{
    const token = new RegExp(cases.tokenPattern, cases.tokenFlags);
    return template.replace(token, (whole, key) => values[key]);
}

async function openPreview(page)
{
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    await page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        state.selectedCardId = state.cards[0].id;
        const host = await import(names.modules.host);
        const reveal = await import(names.modules.reveal);
        reveal.RevealRulesPane();
        await host.ShowGameRulesSection(names.sectionId);
    }, { modules, sectionId: cases.sectionId });
    await page.waitForTimeout(cases.drawWaitMs);
}

function drawWithChanges(page)
{
    return page.evaluate(async (names) =>
    {
        const { gameBalance } = await import(names.modules.engine);
        const pane = await import(names.modules.pane);
        const root = document.querySelector(names.rootSelector);
        const bar = root.querySelector(names.toolbarSelector);
        const watched = { replaced: 0, loops: 0 };
        const isFaceOrImage = (node) => node.nodeType === Node.ELEMENT_NODE
            && (node.matches(names.faceSelector)
                || node.tagName === names.imageTag
                || node.querySelector([names.faceSelector, names.imageTag].join(names.joiner)));
        const watcher = new MutationObserver((records) =>
        {
            records
                .filter((record) => record.type === names.childListType)
                .forEach((record) => [...record.addedNodes, ...record.removedNodes]
                    .filter(isFaceOrImage)
                    .forEach(() => { watched.replaced += 1; }));
        });
        watcher.observe(root, { subtree: true, childList: true });
        window.addEventListener(names.errorEvent, (event) =>
        {
            if (event.message?.includes(names.resizeMessage))
            {
                watched.loops += 1;
            }
        });
        const rule = gameBalance.illustratedCard.textRules.rules[names.rule.index];
        for (let index = 0; index < names.draws; index += 1)
        {
            rule[names.rule.key] = names.rule.values[index % names.rule.values.length];
            window.dispatchEvent(new CustomEvent(names.syncEvent));
            pane.DrawCardPreview();
            root.style.width = names.widths[index % names.widths.length] + names.unit;
            await new Promise((done) => setTimeout(done, names.wait));
        }
        watcher.disconnect();
        return {
            ...watched,
            toolbarKept: root.querySelector(names.toolbarSelector) === bar,
        };
    }, {
        modules,
        rootSelector: cases.rootSelector,
        faceSelector: cases.faceSelector,
        imageTag: cases.imageTag,
        joiner: cases.selectorJoiner,
        childListType: cases.childListType,
        errorEvent: cases.errorEvent,
        resizeMessage: cases.resizeMessage,
        syncEvent: cases.syncEvent,
        toolbarSelector: cases.toolbarSelector,
        rule: cases.rule,
        draws: cases.draws,
        widths: cases.resizeWidths,
        wait: cases.drawWaitMs,
        unit: cases.unit,
    });
}

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await openPreview(page);
    const result = await drawWithChanges(page);
    assert.equal(
        result.replaced,
        0,
        Fill(cases.messages.replaced, { count: result.replaced, draws: cases.draws }),
    );
    assert.equal(result.loops, 0, Fill(cases.messages.loop, { count: result.loops }));
    assert.ok(result.toolbarKept, cases.messages.toolbar);
    console.log(Fill(cases.summary, { draws: cases.draws }));
}
finally
{
    await browser.close();
    await server?.close?.();
}
