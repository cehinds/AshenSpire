// The kernel's dataClone without its per-node path strings. Anything it would refuse
// falls back to dataClone itself, so the error and its path stay exactly the same.
import { dataClone } from '../../engine/kernel/gameConfig.js';

const CommentKey = '$comment';
const ReservedKeys = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);
const Refused = Symbol('refused');

function IsPlainPrototype(value)
{
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype
    || prototype === Array.prototype
    || prototype === null;
}

function CloneArray(value, ancestors)
{
  // Filled by push so the copy stays a packed array, as Array.map makes it.
  const out = [];
  for (let index = 0; index < value.length; index += 1)
  {
    const item = CloneValue(value[index], ancestors);
    if (item === Refused)
    {
      return Refused;
    }
    out.push(item);
  }
  return out;
}

function CloneRecord(value, ancestors)
{
  const out = {};
  const ownKeys = Object.keys(value);
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1)
  {
    const key = ownKeys[keyIndex];
    if (ReservedKeys.has(key))
    {
      return Refused;
    }
    const item = CloneValue(value[key], ancestors);
    if (item === Refused)
    {
      return Refused;
    }
    if (key !== CommentKey)
    {
      out[key] = item;
    }
  }
  return out;
}

function CloneValue(value, ancestors)
{
  if (value === null || typeof value === 'boolean' || typeof value === 'string')
  {
    return value;
  }
  if (typeof value === 'number')
  {
    return Number.isFinite(value)
      ? value
      : Refused;
  }
  if (typeof value !== 'object' || ancestors.includes(value) || !IsPlainPrototype(value))
  {
    return Refused;
  }
  ancestors.push(value);
  const out = Array.isArray(value)
    ? CloneArray(value, ancestors)
    : CloneRecord(value, ancestors);
  ancestors.pop();
  return out;
}

export function FastDataClone(value)
{
  const out = CloneValue(value, []);
  return out === Refused
    ? dataClone(value)
    : out;
}
