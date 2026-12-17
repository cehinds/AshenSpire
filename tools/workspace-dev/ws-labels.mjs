// Regenerates the label aliases (config/labels.json), the mockup codes the live label registry
// keeps, from the mockup's own label data:
// the area notes (letter, title, parts) and the comparable choices (options). What the mockup does
// not say (selectors, tidy names, prose-only regions) comes from labelSeed.json.
// Usage: npm run ws:labels
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RepoRoot } from './shared.mjs';

const SEED_FILE = path.join(RepoRoot, 'tools', 'workspace-dev', 'labelSeed.json');
const NOTES_START = 'const notes = [';
const NOTES_END = '\n    ];';
const PARTS_START = 'const PARTS = [';
const GLOBALS_START = 'const GLOBALS = [';
const CHOICES_END = '\n  ];';
const CODE_PATTERN = /^([A-Z]\d+[a-z]?|P[a-z]|[A-Z])$/;
const SINGLE_LETTER = /^[A-Z]$/;
const JSON_INDENT = 2;
const REGION_OF = /^[A-Z]/;
const OPTION_ID = 0;
const OPTION_TEXT = 1;

const seed = JSON.parse(readFileSync(SEED_FILE, 'utf8'));
const mockupText = readFileSync(path.join(RepoRoot, seed.mockup), 'utf8');

function arrayAfter(start, end)
{
    const from = mockupText.indexOf(start) + start.length - 1;
    const to = mockupText.indexOf(end, from) + end.length - 1;
    return new Function(`return ${mockupText.slice(from, to)}`)();
}

function tidyName(rest)
{
    const cuts = seed.nameCuts
        .map((cut) => rest.indexOf(cut))
        .filter((at) => at > 0);
    const cut = cuts.length > 0
        ? Math.min(...cuts)
        : rest.length;
    return rest
        .slice(0, cut)
        .split(' ')
        .slice(0, seed.maxNameWords)
        .join(' ')
        .trim();
}

function optionsOf(choice)
{
    return choice.options.map((option) => ({
        id: option[OPTION_ID],
        text: option[OPTION_TEXT],
    }));
}

function choiceTable()
{
    const choices = [
        ...arrayAfter(PARTS_START, CHOICES_END),
        ...arrayAfter(GLOBALS_START, CHOICES_END),
    ];
    return new Map(choices.map((choice) => [choice.id, choice]));
}

function partFrom(text, choices)
{
    const [code, ...words] = text.split(' ');
    const rest = words.join(' ');
    const skipped = seed.skipStarts.some((start) => rest.startsWith(start));
    const wanted = !seed.skipCodes.includes(code) && !(skipped && !seed.names[code]);
    if (!CODE_PATTERN.test(code) || !wanted)
    {
        return null;
    }
    const choice = choices.get(code);
    const part = {
        code,
        name: seed.names[code] ?? choice?.name ?? tidyName(rest),
        selector: seed.selectors[code] ?? '',
        about: rest,
    };
    if (seed.parents[code])
    {
        part.parent = seed.parents[code];
    }
    if (choice)
    {
        part.options = optionsOf(choice);
    }
    return part;
}

function addPart(region, part)
{
    const known = part === null || region.parts.some((other) => other.code === part.code);
    if (!known)
    {
        region.parts.push(part);
    }
}

function regionFor(code, name)
{
    return {
        code,
        name,
        selector: seed.regionSelectors[code] ?? '',
        parts: [],
    };
}

function buildRegions()
{
    const choices = choiceTable();
    const regions = arrayAfter(NOTES_START, NOTES_END).map(([code, title, , parts]) =>
    {
        const region = regionFor(code, title);
        parts.forEach((text) => addPart(region, partFrom(text, choices)));
        return region;
    });
    return regions;
}

function promoteSingleLetters(regions)
{
    const promoted = [];
    regions.forEach((region) =>
    {
        const [single, others] = [
            region.parts.filter((part) => part && SINGLE_LETTER.test(part.code)),
            region.parts.filter((part) => part && !SINGLE_LETTER.test(part.code)),
        ];
        region.parts = others;
        single.forEach((part) =>
        {
            const known = regions.some((other) => other.code === part.code);
            if (!known)
            {
                promoted.push({ ...regionFor(part.code, part.name), parts: [] });
            }
        });
    });
    return [...regions, ...promoted];
}

function addExtras(regions)
{
    seed.extraRegions.forEach((extra) =>
    {
        if (!regions.some((region) => region.code === extra.code))
        {
            regions.push(regionFor(extra.code, extra.name));
        }
    });
    seed.extraParts.forEach((extra) =>
    {
        const region = regions.find((candidate) => candidate.code === extra.region);
        const part = {
            code: extra.code,
            name: extra.name,
            selector: seed.selectors[extra.code] ?? '',
            about: extra.about ?? extra.name,
        };
        if (extra.parent)
        {
            part.parent = extra.parent;
        }
        addPart(region, part);
    });
    return regions;
}

function dropRepeats(regions)
{
    const seen = new Set();
    regions.forEach((region) =>
    {
        region.parts = region.parts.filter((part) => !seen.has(part.code) && seen.add(part.code));
    });
    return regions;
}

function dropNull(regions)
{
    regions.forEach((region) =>
    {
        region.parts = region.parts.filter(Boolean);
    });
    return regions;
}

const regions = dropRepeats(addExtras(promoteSingleLetters(dropNull(buildRegions()))));
const output = {
    $note: 'The mockup labels, kept as aliases: the codes (A, A2, B6, E, P...) people already '
        + 'quote. The live label registry (debug/labels/) matches each selector to a real object '
        + 'and keeps its code; every other object gets a code from its key. Generated by '
        + 'tools/workspace-dev/ws-labels.mjs from the mockup.',
    source: seed.mockup,
    regions,
};
writeFileSync(path.join(RepoRoot, seed.output), `${JSON.stringify(output, null, JSON_INDENT)}\n`);
const partCount = regions.reduce((total, region) => total + region.parts.length, 0);
console.log(`ws:labels ${regions.length} regions, ${partCount} parts -> ${seed.output}`);
