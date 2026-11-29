// tests/helpers/test-registry.mjs — reads and rebuilds tests/registry.json, the test list.
// Pure functions only, so the runner, the registry tool and Score Studio share one reading.

import { ShardPlans } from './test-shards.mjs';

const TEST_CALL = new RegExp(
  [
    '(?<![\\w$.])(?:test|it|describe|suite)',
    '(?:\\.(?:skip|only|todo))?\\s*\\(\\s*',
    '([\'"`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1',
    '(\\s*\\+)?',
  ].join(''),
  'gs',
);
const TEMPLATE_PART = /\$\{(?:[^{}]|\{[^{}]*\})*\}/g;
const CONCAT_SUFFIX = ' + …';
const ANY_TEXT = '.*';
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const SIMPLE_ESCAPE = /\\(.)/gs;
const HEADER_LINE = /^\s*(?:\/\/+|\/?\*+)\s*(.*?)\s*\**\/?\s*$/;
const HEADER_PATH_PREFIX = /^[\w./-]+\.m?js\s*[—:-]\s*/;
const HEADER_MAX_LENGTH = 160;
const HEADER_SCAN_LINES = 6;
const DEFAULT_CATEGORY = 'general';
const QUOTE_TEMPLATE = '`';
const RUNNER_KEY = 'runner';
const NOTE_KEY = '$note';
const DOT_PREFIX = '.';
const RUNNER_COUNTS = [
  'shardLimitMinutes',
  'windowsTestConcurrency',
];
const RUNNER_LANES = [
  'slow',
  'isolatedTiming',
  'elsewhere',
];
const CONTROL_ESCAPES = {
  n: '\n',
  r: '\r',
  t: '\t',
};

function unescapeLiteral(text)
{
  return text.replace(SIMPLE_ESCAPE, (escape, character) =>
    CONTROL_ESCAPES[character] ?? character);
}

// Template keys keep `${…}` as wildcards; other escapes read as the runtime reads them.
function unescapeTemplate(text)
{
  return text.replace(/\\([`\\$nrt])/g, (escape, character) =>
    CONTROL_ESCAPES[character] ?? character);
}

function nameKey(quote, body, concatenated)
{
  const literal = quote === QUOTE_TEMPLATE
    ? unescapeTemplate(body)
    : unescapeLiteral(body);
  return concatenated
    ? `${literal}${CONCAT_SUFFIX}`
    : literal;
}

function escapePart(text)
{
  return text.replace(REGEX_SPECIAL, '\\$&');
}

function headerNote(source)
{
  const lines = source.split('\n').slice(0, HEADER_SCAN_LINES);
  for (const line of lines)
  {
    const match = HEADER_LINE.exec(line);
    const text = match?.[1]?.replace(HEADER_PATH_PREFIX, '') ?? '';
    if (text)
    {
      return text.slice(0, HEADER_MAX_LENGTH);
    }
  }
  return '';
}

function matchesCategory(category, path)
{
  const baseName = path.split('/').pop();
  const explicit = category.files ?? [];
  const prefixes = category.prefixes ?? [];
  const folders = category.folders ?? [];
  return explicit.includes(path)
    || prefixes.some(prefix => baseName.startsWith(prefix))
    || folders.some(folder => path.startsWith(folder));
}

function mergeTests(names, previousTests)
{
  const tests = {};
  for (const name of names)
  {
    tests[name] = previousTests?.[name] ?? true;
  }
  return tests;
}

function keptReasons(tests, previousReasons)
{
  const reasons = {};
  for (const [name, reason] of Object.entries(previousReasons ?? {}))
  {
    if (name in tests)
    {
      reasons[name] = reason;
    }
  }
  return reasons;
}

function rebuiltFile(path, source, previous, categories)
{
  const tests = mergeTests(ExtractTestNames(source), previous?.tests);
  const entry = {
    category: CategoryFor(categories, path),
    $note: headerNote(source),
    on: previous?.on ?? true,
    tests,
  };
  if (previous?.reason)
  {
    entry.reason = previous.reason;
  }
  const reasons = keptReasons(tests, previous?.reasons);
  if (Object.keys(reasons).length)
  {
    entry.reasons = reasons;
  }
  return entry;
}

function categoryRecord(registry, id)
{
  return (registry?.categories ?? []).find(category => category.id === id);
}

export function ExtractTestNames(source)
{
  const names = [];
  for (const match of source.matchAll(TEST_CALL))
  {
    const [, quote, body, concatenated] = match;
    names.push(nameKey(quote, body, Boolean(concatenated)));
  }
  return [...new Set(names)];
}

export function TestNamePattern(key)
{
  const concatenated = key.endsWith(CONCAT_SUFFIX);
  const literal = concatenated
    ? key.slice(0, -CONCAT_SUFFIX.length)
    : key;
  const pieces = literal.split(TEMPLATE_PART).map(escapePart);
  const tail = concatenated
    ? ANY_TEXT
    : '';
  return `^${pieces.join(ANY_TEXT)}${tail}$`;
}

export function CategoryFor(categories, path)
{
  const found = (categories ?? []).find(category => matchesCategory(category, path));
  return found?.id ?? DEFAULT_CATEGORY;
}

export function BuildRegistry(previous, sources)
{
  const categories = previous.categories ?? [];
  const files = {};
  for (const path of [...sources.keys()].sort())
  {
    files[path] = rebuiltFile(path, sources.get(path), previous.files?.[path], categories);
  }
  return {
    ...previous,
    files,
  };
}

export function FileSelection(registry, path)
{
  const entry = registry?.files?.[path];
  if (!entry)
  {
    return emptySelection();
  }
  // Category rules decide, so a rule edit applies before the next registry refresh.
  const categoryId = CategoryFor(registry.categories, path);
  const category = categoryRecord(registry, categoryId);
  const fileReason = category?.on === false
    ? category.reason ?? `category ${categoryId} is off`
    : entry.reason ?? '';
  const names = Object.keys(entry.tests ?? {});
  const fileOff = entry.on === false || category?.on === false;
  const off = names
    .filter(name => fileOff || entry.tests[name] === false)
    .map(name => ({ name, reason: entry.reasons?.[name] ?? fileReason }));
  const allOff = fileOff || (names.length > 0 && off.length === names.length);
  const testReasons = [...new Set(off.map(test => test.reason).filter(Boolean))];
  const reason = fileReason || testReasons.join(' ');
  return {
    listed: true,
    run: !allOff,
    off,
    total: names.length,
    reason,
  };
}

function emptySelection()
{
  return {
    listed: false,
    run: true,
    off: [],
    total: 0,
    reason: '',
  };
}

export function SkipPatternArgs(off)
{
  return off.flatMap(test => ['--test-skip-pattern', TestNamePattern(test.name)]);
}

export function DisabledNames(registry, path)
{
  const selection = FileSelection(registry, path);
  return new Map(selection.off.map(test => [test.name, test.reason]));
}

function skipsAny(patterns, names)
{
  return names.some(name => patterns.some(pattern => pattern.test(name)));
}

function sharesBatch(member, other)
{
  return !skipsAny(member.patterns, other.names) && !skipsAny(other.patterns, member.names);
}

// Skip patterns apply to a whole node --test run, so a file whose enabled test a pattern
// would also hide goes to another batch.
export function SkipBatches(files, selectionFor, enabledNamesFor)
{
  const batches = [];
  for (const file of files)
  {
    const member = {
      file,
      patterns: selectionFor(file).off.map(test => new RegExp(TestNamePattern(test.name))),
      names: enabledNamesFor(file),
    };
    const home = batches.find(batch => batch.every(other => sharesBatch(member, other)));
    if (home)
    {
      home.push(member);
    }
    else
    {
      batches.push([member]);
    }
  }
  return batches.map(batch => batch.map(member => member.file));
}

export function EnabledNames(registry, path)
{
  const entry = registry?.files?.[path];
  const off = DisabledNames(registry, path);
  return Object.keys(entry?.tests ?? {}).filter(name => !off.has(name));
}

function sortRunnable(files, registry)
{
  const sorted = {
    switchedOff: [],
    plain: [],
    partial: [],
  };
  for (const file of files)
  {
    const selection = FileSelection(registry, file);
    if (!selection.run)
    {
      sorted.switchedOff.push({ file, reason: selection.reason, count: selection.total });
    }
    else if (selection.off.length)
    {
      sorted.partial.push(file);
    }
    else
    {
      sorted.plain.push(file);
    }
  }
  return sorted;
}

function partialBatches(partial, registry, isolated)
{
  const alone = partial.filter(file => isolated.has(file)).map(file => [file]);
  const shared = SkipBatches(
    partial.filter(file => !isolated.has(file)),
    file => FileSelection(registry, file),
    file => EnabledNames(registry, file),
  );
  return [...alone, ...shared];
}

// The run plan for one discovered selection: plain batches as before, then files with some
// tests switched off, each batch carrying its own skip patterns.
export function RegistryPlan(files, registry, plainBatches, isolated)
{
  const sorted = sortRunnable(files, registry);
  const skipped = partialBatches(sorted.partial, registry, isolated);
  const skipArgs = new Map(skipped.map(batch => [
    batch,
    batch.flatMap(file => SkipPatternArgs(FileSelection(registry, file).off)),
  ]));
  const plain = sorted.plain.length
    ? plainBatches(sorted.plain)
    : [];
  return {
    batches: [...plain, ...skipped],
    skipArgs,
    switchedOff: sorted.switchedOff,
    partial: sorted.partial,
  };
}

export function SwitchedOffCount(registry, files)
{
  return files.reduce((count, file) => count + FileSelection(registry, file).off.length, 0);
}

function runnerError(detail)
{
  return new Error(`tests/registry.json ${RUNNER_KEY} block: ${detail}`);
}

function positiveCount(runner, field)
{
  const value = runner[field];
  if (!Number.isSafeInteger(value) || value < 1)
  {
    throw runnerError(`${field} must be a positive whole number`);
  }
  return value;
}

function textList(discovery, field)
{
  const list = discovery?.[field];
  if (!Array.isArray(list) || list.some(item => typeof item !== 'string'))
  {
    throw runnerError(`discovery.${field} must be a list of names`);
  }
  return new Set(list);
}

function discoverySettings(discovery)
{
  if (typeof discovery?.suffix !== 'string' || !discovery.suffix)
  {
    throw runnerError('discovery.suffix must name the test file ending');
  }
  return {
    suffix: discovery.suffix,
    skipDirs: textList(discovery, 'skipDirs'),
    keptDotDirs: textList(discovery, 'keptDotDirs'),
  };
}

function laneMap(lanes, lane)
{
  const entries = lanes?.[lane];
  if (!entries || typeof entries !== 'object' || Array.isArray(entries))
  {
    throw runnerError(`lanes.${lane} must map each file to its reason`);
  }
  return new Map(Object.entries(entries).filter(([file]) => file !== NOTE_KEY));
}

// Every runner setting comes from the registry, so a missing block fails here, never as defaults.
export function RunnerSettings(registry)
{
  const runner = registry?.[RUNNER_KEY];
  if (!runner)
  {
    throw runnerError('is missing; the runner will not guess its settings');
  }
  const lanes = Object.fromEntries(
    RUNNER_LANES.map(lane => [lane, laneMap(runner.lanes, lane)]),
  );
  const counts = Object.fromEntries(
    RUNNER_COUNTS.map(field => [field, positiveCount(runner, field)]),
  );
  return {
    discovery: discoverySettings(runner.discovery),
    ...counts,
    lanes,
    shards: ShardPlans(runner.shards),
  };
}

export function WalksDirectory(discovery, name)
{
  if (discovery.skipDirs.has(name))
  {
    return false;
  }
  return !name.startsWith(DOT_PREFIX) || discovery.keptDotDirs.has(name);
}

export function IsTestFile(discovery, name)
{
  return name.endsWith(discovery.suffix);
}
