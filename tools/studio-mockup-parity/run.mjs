// Runs one parity comparison: opens both pages, compares layer 1, diffs layer 2.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CaptureSide, OpenPage, UnusableError } from './browser.mjs';
import { CompareFacts } from './compare.mjs';
import { Fill, ResolveEntries } from './config.mjs';
import { DiffImages } from './pageReaders.mjs';
import { DiffOptions, DiffRgba, IsBreach, PercentDiffering } from './pixelDiff.mjs';

const DATA_URL_PREFIX = 'data:image/png;base64,';
const BASE64 = 'base64';
const MOCKUP_SIDE = 'mockup';
const STUDIO_SIDE = 'studio';

function buildRequest(areas, config)
{
  const entries = ResolveEntries(config).filter((entry) => areas.includes(entry.area));
  const areaSelectors = {};
  Object.entries(config.areas)
    .filter(([name]) => areas.includes(name))
    .forEach(([name, area]) =>
    {
      areaSelectors[name] = area.selector;
    });
  return { entries, areaSelectors };
}

function assertReference(request, mockup, config)
{
  const absentEntry = request.entries.find((entry, index) => mockup.facts[index] === null);
  if (absentEntry !== undefined)
  {
    const selector = absentEntry.selector;
    throw new UnusableError(Fill(config.text.referenceSelectorAbsent, { selector }));
  }
  const absentName = Object.keys(request.areaSelectors)
    .find((name) => mockup.boxes[name] === null);
  if (absentName !== undefined)
  {
    const selector = request.areaSelectors[absentName];
    throw new UnusableError(Fill(config.text.referenceSelectorAbsent, { selector }));
  }
}

async function diffArea(page, name, mockupShot, studioShot, config)
{
  const input = {
    first: DATA_URL_PREFIX + mockupShot.toString(BASE64),
    second: DATA_URL_PREFIX + studioShot.toString(BASE64),
    source: DiffRgba.toString(),
    options: DiffOptions(config),
  };
  return page.evaluate(DiffImages, input);
}

function layer2Row(name, diff, clip, config)
{
  const budget = config.areas[name].budgetPercent ?? config.pixelBudgetPercent;
  if (diff.mismatch)
  {
    const total = clip.width * clip.height;
    const note = Fill(config.text.sizeMismatch, {
      mockup: diff.first.join('x'),
      studio: diff.second.join('x'),
    });
    return { area: name, differing: total, total, percent: 100, budget, breach: true, note };
  }
  const percent = PercentDiffering(diff.differing, diff.total);
  return {
    area: name,
    differing: diff.differing,
    total: diff.total,
    percent,
    budget,
    breach: IsBreach(percent, budget),
  };
}

function writeArea(outDir, name, mockupShot, studioShot, diff)
{
  writeFileSync(join(outDir, `${name}.mockup.png`), mockupShot);
  writeFileSync(join(outDir, `${name}.studio.png`), studioShot);
  if (diff.png !== undefined)
  {
    const encoded = diff.png.slice(DATA_URL_PREFIX.length);
    writeFileSync(join(outDir, `${name}.diff.png`), Buffer.from(encoded, BASE64));
  }
}

async function layer2(browser, mockup, studio, outDir, config)
{
  const page = await browser.newPage();
  const rows = [];
  for (const name of Object.keys(mockup.shots))
  {
    const diff = await diffArea(page, name, mockup.shots[name], studio.shots[name], config);
    writeArea(outDir, name, mockup.shots[name], studio.shots[name], diff);
    rows.push(layer2Row(name, diff, mockup.clips[name], config));
  }
  await page.close();
  return rows;
}

// Throws UnusableError when a page or a mockup selector is missing; otherwise returns the result.
export async function RunParity(context)
{
  const { browser, config, areas, urls, outDir } = context;
  const request = buildRequest(areas, config);
  const mockupProfile = config.mockup;
  const studioProfile = context.self ? mockupProfile : config.studio;
  const mockupPage = await OpenPage(browser, mockupProfile, urls.mockup, MOCKUP_SIDE, config);
  const mockup = await CaptureSide(mockupPage, request, config);
  assertReference(request, mockup, config);
  const studioPage = await OpenPage(browser, studioProfile, urls.studio, STUDIO_SIDE, config);
  const studio = await CaptureSide(studioPage, { ...request, clips: mockup.clips }, config);
  mkdirSync(outDir, { recursive: true });
  const compared = CompareFacts(request.entries, mockup.facts, studio.facts, config);
  const pixels = await layer2(browser, mockup, studio, outDir, config);
  return {
    mockupUrl: urls.mockup,
    studioUrl: urls.studio,
    areas,
    layer1: { checked: compared.checked, breaches: compared.breaches },
    layer2: pixels,
  };
}
