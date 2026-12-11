// PLAYWRIGHT_MODULE=/path/to/playwright node tests/fixed-line-scale.browser.mjs
// With the box shrinking its text, a line set not to auto scale keeps its size and the rest shrink.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/fixed-line-scale-browser.json' with { type: 'json' };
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
        const host = await import(names.modules.host);
        const reveal = await import(names.modules.reveal);
        reveal.RevealRulesPane();
        await host.ShowGameRulesSection(names.sectionId);
        const pane = await import(names.modules.pane);
        for (const card of state.cards.slice(0, names.limit))
        {
            state.selectedCardId = card.id;
            pane.DrawCardPreview();
            await new Promise((done) => setTimeout(done, names.wait));
            if (document.querySelector(names.line))
            {
                return;
            }
        }
    }, {
        modules,
        sectionId: cases.sectionId,
        limit: cases.searchLimit,
        wait: cases.searchWaitMs,
        line: cases.lineSelector,
    });
}

function setup(page, setting, box)
{
    return page.evaluate(async (names) =>
    {
        const content = await import(names.modules.content);
        const store = await content.ContentEditorStore();
        const root = store.Root(names.file);
        const { rules } = root.textRules;
        const found = rules.find((rule) => rule.targets.sections.includes(names.fixedSection));
        const rule = found ?? names.newRule;
        rule[names.fitKey] = names.setting;
        if (!found)
        {
            rules.push(rule);
        }
        store.MarkChanged(names.file);
        const api = await import(names.modules.api);
        await api.WritePartFrame(names.boxPart, names.box);
        await new Promise((done) => setTimeout(done, names.wait));
    }, {
        modules,
        file: cases.file,
        fixedSection: cases.fixedSection,
        boxPart: cases.boxPart,
        fitKey: cases.fitKey,
        newRule: cases.newRule,
        setting,
        box,
        wait: cases.drawWaitMs,
    });
}

function lineSize(page)
{
    return page.evaluate((names) =>
    {
        const faces = [...document.querySelectorAll(names.faceSelector)];
        const face = faces.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
        const scale = names.design / face.getBoundingClientRect().width;
        const line = face.querySelector(names.line);
        return parseFloat(getComputedStyle(line).fontSize) * scale;
    }, { faceSelector: cases.faceSelector, design: cases.designWidthPx, line: cases.lineSelector });
}

async function sizesFor(page, setting)
{
    await setup(page, setting, cases.bigBox);
    const roomy = await lineSize(page);
    await setup(page, setting, cases.smallBox);
    const tight = await lineSize(page);

    return {
        what: cases.summary,
        before: roomy,
        after: tight,
    };
}

let exitCode = 0;
try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await openPreview(page);
    const auto = await sizesFor(page, cases.onSetting);
    const fixed = await sizesFor(page, cases.offSetting);
    assert.ok(auto.before - auto.after > cases.tolerancePx, Fill(cases.message, auto));
    assert.ok(Math.abs(fixed.before - fixed.after) < cases.tolerancePx, Fill(cases.message, fixed));
    console.log(cases.summary);
}
catch (failure)
{
    console.error(failure);
    exitCode = 1;
}
finally
{
    await browser.close();
    await server?.close?.();
}
process.exit(exitCode);
