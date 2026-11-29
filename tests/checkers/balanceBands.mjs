// tests/checkers/balanceBands.mjs — reports each class's runsim win rate over criteria.seeds.
// Report only until criteria.bands names a class: then a rate outside its [min, max] percent fails.

import { SingleData } from './load.mjs';
import { RunsimFleet, RunsimPath } from './runsimFleet.mjs';

const CLASSES_CONFIG = 'classes';
const PERCENT = 100;
const RATE_DECIMALS = 1;
const BAND_SIZE = 2;

function isValidBand(band)
{
  if (!Array.isArray(band) || band.length !== BAND_SIZE)
  {
    return false;
  }
  const [min, max] = band;
  return Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max <= PERCENT && min <= max;
}

// Every band names a known class and is [min, max] percent; a class with no band is report only.
function validatedBands(bands, classes)
{
  const ids = new Set(classes.map(entry => entry.id));
  for (const [classId, band] of Object.entries(bands ?? {}))
  {
    if (!ids.has(classId))
    {
      throw new Error(`band names ${classId}, which is not a class`);
    }
    if (!isValidBand(band))
    {
      throw new Error(`band for ${classId} must be [min, max] percent within 0-100`);
    }
  }
  return bands ?? {};
}

function isPositiveWhole(value)
{
  return Number.isSafeInteger(value) && value > 0;
}

function validatedFleet(criteria)
{
  if (!isPositiveWhole(criteria.seeds))
  {
    throw new Error('criteria.seeds must be a positive whole number of runs per class');
  }
  if (!isPositiveWhole(criteria.timeoutSeconds))
  {
    throw new Error('criteria.timeoutSeconds must be a positive whole number');
  }
  return criteria;
}

function rateDetail(rate, runs, band)
{
  const measured = `win rate ${rate.toFixed(RATE_DECIMALS)}% over ${runs} runs`;
  return band
    ? `${measured}, band ${band[0]}-${band[1]}%`
    : measured;
}

function classResult(entry, row, band)
{
  if (!row)
  {
    return {
      name: entry.id,
      ok: false,
      detail: `${RunsimPath} printed no wins line for ${entry.name}`,
    };
  }
  const rate = (row.wins / row.runs) * PERCENT;
  const inBand = !band || (rate >= band[0] && rate <= band[1]);
  return {
    name: entry.id,
    ok: inBand,
    detail: rateDetail(rate, row.runs, band),
  };
}

export function Check({ configs, criteria, root })
{
  const classes = SingleData(configs, CLASSES_CONFIG);
  const bands = validatedBands(criteria.bands, classes);
  const fleet = validatedFleet(criteria);
  const rows = RunsimFleet(root, fleet.seeds, fleet.timeoutSeconds);
  return classes.map(entry => classResult(entry, rows.get(entry.name), bands[entry.id]));
}
