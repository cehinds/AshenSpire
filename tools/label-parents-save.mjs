// Saves the label parent mapping Score Studio's Labels window sends: where each label sits and
// the groups the user made. It writes one config file and nothing else.
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import {
  dirname,
  resolve,
} from 'node:path';
import rules from './score-studio/studio/workspace/config/labelRules.json' with { type: 'json' };

export const LabelParentsEndpoint = rules.storage.parentsEndpoint;
const jsonIndent = 2;

function isText(value)
{
  return typeof value === 'string' && value.length <= rules.storage.maxTextChars;
}

function checkMapping({ parents, groups })
{
  const parentEntries = parents && typeof parents === 'object' ? Object.entries(parents) : null;
  if (!parentEntries || parentEntries.length > rules.storage.maxKeys)
  {
    throw new Error('The label parents must be an object of keys.');
  }
  if (!parentEntries.every(([key, value]) => isText(key) && isText(value)))
  {
    throw new Error('Every label key and parent must be short text.');
  }
  if (!Array.isArray(groups) || !groups.every((group) => isText(group?.key) && isText(group?.name)))
  {
    throw new Error('Every label group needs a key and a name.');
  }
}

function sortedEntries(parents)
{
  return Object.entries(parents).sort(([left], [right]) => left.localeCompare(right));
}

/** Writes the mapping into the label parents config file; returns what was kept. */
export function SaveLabelParents(rootDir, body)
{
  checkMapping(body);
  const target = resolve(rootDir, rules.storage.parentsFile);
  const current = JSON.parse(readFileSync(target, 'utf8'));
  const next = {
    $note: current.$note,
    parents: Object.fromEntries(sortedEntries(body.parents)),
    groups: body.groups.map(({ key, name }) => ({ key, name })),
  };
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(next, null, jsonIndent)}\n`, 'utf8');
  return {
    parents: Object.keys(next.parents).length,
    groups: next.groups.length,
  };
}
