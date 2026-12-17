// Command-line parsing for tools/studio-mockup-parity.mjs.

import { Fill } from './config.mjs';

const VALUE_FLAGS = {
  '--areas': 'areas',
  '--studio': 'studio',
  '--mockup': 'mockup',
  '--browser': 'browser',
  '--out': 'out',
};
const SELF_FLAG = '--self';
const HELP_FLAG = '--help';
const AREA_SEPARATOR = ',';

function splitAreas(value)
{
  return value
    .split(AREA_SEPARATOR)
    .map((area) => area.trim())
    .filter((area) => area !== '');
}

function readValue(argv, index, flag, text)
{
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--'))
  {
    throw new Error(Fill(text.flagNeedsValue, { flag }));
  }
  return value;
}

export function ParseArgs(argv, text)
{
  const options = { self: false, help: false, areas: [] };
  for (let index = 0; index < argv.length; index += 1)
  {
    const flag = argv[index];
    if (flag === SELF_FLAG)
    {
      options.self = true;
    }
    else if (flag === HELP_FLAG)
    {
      options.help = true;
    }
    else if (VALUE_FLAGS[flag] !== undefined)
    {
      options[VALUE_FLAGS[flag]] = readValue(argv, index, flag, text);
      index += 1;
    }
    else
    {
      throw new Error(Fill(text.unknownFlag, { flag }));
    }
  }
  if (typeof options.areas === 'string')
  {
    options.areas = splitAreas(options.areas);
  }
  return options;
}

export function CheckAreas(requested, known, text)
{
  const unknown = requested.find((area) => !known.includes(area));
  if (unknown !== undefined)
  {
    throw new Error(Fill(text.unknownArea, { area: unknown, known: known.join(', ') }));
  }
}
