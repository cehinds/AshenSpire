// The workspace CSS is the mockup's CSS: contiguous ranges in order, minus the annotation
// layer, with recorded rewrites. Live Studio additions have their own ranges.
import test from 'node:test';
import cases from './fixtures/score-studio-systems.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CSS_DIR = fileURLToPath(
    new URL('../tools/score-studio/studio/workspace/css/', import.meta.url),
);
const ORDER_FILE = 'order.json';
const CSS_EXTENSION = '.css';
const LINE_BREAK = '\n';
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

const order = JSON.parse(readFileSync(CSS_DIR + ORDER_FILE, 'utf8'));
const mockupLines = readFileSync(REPO_ROOT + order.source, 'utf8').split(/\r?\n/);

function IsExcluded(lineNumber)
{
    return order.excluded.some((range) => lineNumber >= range.from && lineNumber <= range.to);
}

function RewriteFor(fileName, lineNumber)
{
    return order.rewrites.find((rewrite) => rewrite.file === fileName && rewrite.line === lineNumber);
}

function ExpectedLines(entry)
{
    const lines = [];
    for (let lineNumber = entry.from; lineNumber <= entry.to; lineNumber++)
    {
        if (IsExcluded(lineNumber))
        {
            continue;
        }
        const original = mockupLines[lineNumber - 1];
        const rewrite = RewriteFor(entry.file, lineNumber);
        lines.push(...(rewrite ? rewrite.after : original).split(LINE_BREAK));
    }
    return lines;
}

function ReadCssLines({ file, additions = [] })
{
    const text = readFileSync(CSS_DIR + file, 'utf8').replaceAll('\r\n', LINE_BREAK);
    const lines = text.replace(/\n$/, '').split(LINE_BREAK);
    let previous = 0;
    for (const { start, end } of additions)
    {
        assert.ok(start > previous && end >= start && end <= lines.length, file);
        previous = end;
    }
    return lines.filter((_, i) => !additions.some(r => i + 1 >= r.start && i + 1 <= r.end));
}

test(cases.cssManifest, () =>
{
    const onDisk = readdirSync(CSS_DIR).filter((name) => name.endsWith(CSS_EXTENSION)).sort();
    const listed = order.files.map((entry) => entry.file).concat(order.extensions);
    const html = readFileSync(REPO_ROOT + 'tools/score-studio/index.html', 'utf8');
    const links = [...html.matchAll(/workspace\/css\/([^"]+\.css)"/g)].map(match => match[1]);
    assert.deepEqual(links, listed);
    listed.sort();
    assert.deepEqual(onDisk, listed);
});

test(cases.cssRanges, () =>
{
    let nextLine = order.first;
    for (const entry of order.files)
    {
        assert.equal(entry.from, nextLine, `${entry.file} starts where the previous file ended`);
        nextLine = entry.to + 1;
    }
    assert.equal(nextLine, order.last + 1);
});

test(cases.cssPort, () =>
{
    for (const entry of order.files)
    {
        assert.deepEqual(ReadCssLines(entry), ExpectedLines(entry), entry.file);
    }
});

test(cases.cssTotal, () =>
{
    const joined = order.files.flatMap((entry) => ReadCssLines(entry));
    const expected = order.files.flatMap((entry) => ExpectedLines(entry));
    assert.deepEqual(joined, expected);
    const keptCount = order.last - order.first + 1
        + order.rewrites.reduce((sum, r) => sum + r.after.split(LINE_BREAK).length - 1, 0)
        - order.excluded.reduce((total, range) => total + (range.to - range.from + 1), 0);
    assert.equal(joined.length, keptCount);
});

test('each recorded rewrite starts from the exact mockup line and changes it', () =>
{
    for (const rewrite of order.rewrites)
    {
        assert.equal(mockupLines[rewrite.line - 1], rewrite.before, `${rewrite.file}:${rewrite.line}`);
        assert.notEqual(rewrite.before, rewrite.after);
        assert.equal(IsExcluded(rewrite.line), false);
    }
});

test('excluded ranges sit inside the stylesheet and do not overlap', () =>
{
    let previousEnd = order.first - 1;
    for (const range of order.excluded)
    {
        assert.ok(range.from > previousEnd, `exclusion ${range.from} is ordered`);
        assert.ok(range.to >= range.from && range.to <= order.last);
        previousEnd = range.to;
    }
});

const DOCK_ZONES_FILE = '70-dock-zones.css';
const IMPORTANT_FLEX = /#zone-[a-z]+\s*>\s*\.node\s*\{[^}]*\bflex\s*:[^;}]*!important/;

test('a dock zone never forces its panes\' flex, so the splitters can resize them', () =>
{
    const zoneCss = readFileSync(CSS_DIR + DOCK_ZONES_FILE, 'utf8');
    assert.equal(IMPORTANT_FLEX.test(zoneCss), false);
});
