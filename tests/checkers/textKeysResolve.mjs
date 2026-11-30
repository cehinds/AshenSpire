// tests/checkers/textKeysResolve.mjs — every text key the game looks up has a row in the strings
// table. The folders, file kinds and lookup names come from criteria; a built key is dynamic.

import { readdirSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { ParseCsv } from '../../tools/owner/csvTable.mjs';
import { SingleData } from './load.mjs';

const STRINGS_CONFIG = 'uiStrings';
const ID_COLUMN = 'id';
const TEXT_ENCODING = 'utf8';
const POSIX_SEPARATOR = '/';
const WINDOWS_SEPARATOR = /\\/g;
const NAME_SEPARATOR = ' › ';
const DYNAMIC_SUFFIX = 'dynamic';
const SAMPLE_JOINER = ', ';
const QUOTES = [
  '\'',
  '"',
  '`',
];
const TEMPLATE_QUOTE = '`';
const TEMPLATE_HOLE = '${';
const CALL_CLOSE = ')';
const LINE_BREAK = '\n';
const SAMPLE_LENGTH = 40;
const SAMPLES_SHOWN = 3;
const IMPORT_LIST = /import\s*\{([^}]*)\}\s*from/g;
const IMPORT_SEPARATOR = ',';
const ALIAS_KEYWORD = /\s+as\s+/;
const ALIAS_PARTS = 2;
const CONSTANT_STRING = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(['"])([^'"\n]*)\2\s*;/g;
const CONSTANT_OBJECT = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*\{([^{}]*)\};/g;
const OBJECT_ENTRY = /([A-Za-z_$][\w$]*)\s*:\s*(['"])([^'"\n]*)\2/g;
const CONSTANT_REFERENCE = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\s*[,)]/;
const MEMBER_SEPARATOR = '.';

function lookupPattern(lookups)
{
  const names = lookups.join('|');
  return new RegExp(`(?<![\\w$.])(?<!function\\s)(?:${names})\\(\\s*`, 'g');
}

function quotedKey(text, start)
{
  const quote = text[start];
  const end = text.indexOf(quote, start + 1);
  if (end < 0)
  {
    return null;
  }
  const key = text.slice(start + 1, end);
  const isTemplateHole = quote === TEMPLATE_QUOTE && key.includes(TEMPLATE_HOLE);
  return isTemplateHole
    ? null
    : key;
}

// Same-file string constants and flat objects of string constants, as NAME or NAME.member.
function fileConstants(text)
{
  const constants = new Map();
  for (const [, name, , value] of text.matchAll(CONSTANT_STRING))
  {
    constants.set(name, value);
  }
  for (const [, name, body] of text.matchAll(CONSTANT_OBJECT))
  {
    for (const [, member, , value] of body.matchAll(OBJECT_ENTRY))
    {
      constants.set(`${name}${MEMBER_SEPARATOR}${member}`, value);
    }
  }
  return constants;
}

function constantKey(text, start, constants)
{
  const reference = text.slice(start).match(CONSTANT_REFERENCE)?.[1];
  return constants.get(reference) ?? null;
}

// One lookup call: { key } for a literal or same-file constant key, { dynamic } for a built one.
function lookupCall(text, start, constants)
{
  const key = QUOTES.includes(text[start])
    ? quotedKey(text, start)
    : constantKey(text, start, constants);
  if (key !== null)
  {
    return { key };
  }
  const sample = text.slice(start, start + SAMPLE_LENGTH).split(LINE_BREAK)[0];
  return { dynamic: sample };
}

// Local names a file gives a lookup with `import { t as name }`, so aliased calls are scanned too.
function importAliases(text, lookups)
{
  return [...text.matchAll(IMPORT_LIST)]
    .flatMap(match => match[1].split(IMPORT_SEPARATOR))
    .map(entry => entry.trim().split(ALIAS_KEYWORD))
    .filter(parts => parts.length === ALIAS_PARTS && lookups.includes(parts[0]))
    .map(parts => parts[1]);
}

function filePattern(text, lookups)
{
  const names = new Set([
    ...lookups,
    ...importAliases(text, lookups),
  ]);
  return lookupPattern([...names]);
}

// A call with no argument (a comment naming the lookup) is not a lookup.
function lookupCalls(text, pattern)
{
  const constants = fileConstants(text);
  return [...text.matchAll(pattern)]
    .map(match => match.index + match[0].length)
    .filter(start => text[start] !== CALL_CLOSE)
    .map(start => lookupCall(text, start, constants));
}

function folderFiles(root, folder, extensions)
{
  const paths = readdirSync(resolve(root, folder), { recursive: true });
  return paths
    .map(path => `${folder}${POSIX_SEPARATOR}${path.replace(WINDOWS_SEPARATOR, POSIX_SEPARATOR)}`)
    .filter(path => extensions.includes(extname(path)));
}

function sourceFiles(root, folders, extensions)
{
  return folders.flatMap(folder => folderFiles(root, folder, extensions)).sort();
}

function collectUses(root, criteria)
{
  const keys = new Map();
  const dynamic = new Map();
  for (const file of sourceFiles(root, criteria.folders, criteria.extensions))
  {
    const text = readFileSync(resolve(root, file), TEXT_ENCODING);
    for (const call of lookupCalls(text, filePattern(text, criteria.lookups)))
    {
      addUse(call, file, keys, dynamic);
    }
  }
  return {
    keys,
    dynamic,
  };
}

function addUse(call, file, keys, dynamic)
{
  const target = call.key === undefined
    ? dynamic
    : keys;
  const name = call.key ?? file;
  const uses = target.get(name) ?? [];
  uses.push(call.key === undefined
    ? call.dynamic
    : file);
  target.set(name, uses);
}

function tableIds(configs)
{
  const rows = ParseCsv(SingleData(configs, STRINGS_CONFIG));
  return new Set(rows.map(row => row[ID_COLUMN]));
}

function keyResult(key, files, ids)
{
  return {
    name: key,
    ok: ids.has(key),
    detail: `used in ${files[0]}; no ${ID_COLUMN} row in the strings table`,
  };
}

function dynamicResult(file, samples)
{
  const shown = [...new Set(samples)].slice(0, SAMPLES_SHOWN).join(SAMPLE_JOINER);
  return {
    name: `${file}${NAME_SEPARATOR}${DYNAMIC_SUFFIX}`,
    ok: false,
    detail: `${samples.length} lookups build their key at run time: ${shown}`,
  };
}

export function Check({ configs, criteria, root })
{
  const ids = tableIds(configs);
  const uses = collectUses(root, criteria);
  return [
    ...[...uses.keys].map(([key, files]) => keyResult(key, files, ids)),
    ...[...uses.dynamic].map(([file, samples]) => dynamicResult(file, samples)),
  ];
}
