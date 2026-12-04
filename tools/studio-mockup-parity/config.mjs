// Loads and checks tools/studio-mockup-parity.json and turns its selector rows into plain entries.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(HERE, '..', 'studio-mockup-parity.json');
const BOX_KEYS = ['x', 'y', 'w', 'h'];
const REQUIRED_SECTIONS = [
  'viewport',
  'outputDir',
  'reportFiles',
  'mockup',
  'studio',
  'maskCss',
  'areas',
  'styleGroups',
  'presets',
  'selectors',
  'exitCodes',
  'text',
];

function checkSelectorRow(config, row, index)
{
  const where = `selectors[${index}]`;
  const problems = [];
  const preset = config.presets[row.preset];
  if (typeof row.selector !== 'string' || row.selector === '')
  {
    problems.push(`${where} has no selector`);
  }
  if (row.preset !== undefined && preset === undefined)
  {
    problems.push(`${where} uses unknown preset "${row.preset}"`);
  }
  if (typeof row.area !== 'string' || row.area === '')
  {
    problems.push(`${where} has no area`);
  }
  const compare = row.compare ?? preset?.compare ?? [];
  const badKeys = compare.filter((key) => !BOX_KEYS.includes(key));
  if (badKeys.length > 0)
  {
    problems.push(`${where} compares unknown box keys ${badKeys.join(', ')}`);
  }
  const styles = row.styles ?? preset?.styles ?? [];
  if (compare.length === 0 && styles.length === 0)
  {
    problems.push(`${where} compares nothing`);
  }
  return problems;
}

export function LoadConfig(path = CONFIG_PATH)
{
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function ValidateConfig(config)
{
  const problems = REQUIRED_SECTIONS
    .filter((section) => config?.[section] === undefined)
    .map((section) => `missing section "${section}"`);
  if (problems.length > 0)
  {
    return problems;
  }
  const rowProblems = config.selectors.flatMap((row, index) =>
  {
    return checkSelectorRow(config, row, index);
  });
  const areaProblems = Object.entries(config.areas)
    .filter(([, area]) => typeof area.selector !== 'string' || area.selector === '')
    .map(([name]) => `area "${name}" has no selector`);
  return [...rowProblems, ...areaProblems];
}

export function ExpandStyles(styles, groups)
{
  return styles.flatMap((name) => groups[name] ?? [name]);
}

export function ResolveEntries(config)
{
  return config.selectors.map((row) =>
  {
    const preset = config.presets[row.preset] ?? {};
    return {
      area: row.area,
      selector: row.selector,
      compare: row.compare ?? preset.compare ?? [],
      styles: ExpandStyles(row.styles ?? preset.styles ?? [], config.styleGroups),
      dataDriven: row.dataDriven ?? null,
    };
  });
}

export function AreaNames(config)
{
  const names = new Set([
    ...Object.keys(config.areas),
    ...config.selectors.map((row) => row.area),
  ]);
  return [...names];
}

export function Fill(template, values)
{
  return template.replace(/\{(\w+)\}/g, (whole, key) =>
  {
    return values[key] === undefined ? whole : String(values[key]);
  });
}
