// A content bundle on the eight-point lean span (tests/fixtures/eight-point-lean-span.json), for tests of
// the creation dials that need room the shipped one-point span does not have.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/eight-point-lean-span.json', import.meta.url));
export const EIGHT_POINT_LEAN = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

function offeredMode(row)
{
  return EIGHT_POINT_LEAN.offeredModes.includes(row.id)
    ? { ...row, ...EIGHT_POINT_LEAN.mode }
    : row;
}

function eightPointRequirement(row)
{
  return row.itemId in EIGHT_POINT_LEAN.requirements
    ? { ...row, minimum: EIGHT_POINT_LEAN.requirements[row.itemId] }
    : row;
}

// The copy of the minimum each piece carries moves with the table.
function eightPointPiece(piece)
{
  const minimum = EIGHT_POINT_LEAN.requirements[piece.id];
  const attributes = piece.requirements?.attributes;
  if (minimum === undefined || !attributes)
  {
    return piece;
  }
  const scaled = Object.fromEntries(Object.keys(attributes).map((id) => [id, minimum]));
  return { ...piece, requirements: { ...piece.requirements, attributes: scaled } };
}

export function EightPointLeanBundle(bundle)
{
  const presets = Object.fromEntries(EIGHT_POINT_LEAN.offeredModes.map((id) => [id, structuredClone(EIGHT_POINT_LEAN.presets)]));
  return {
    ...bundle,
    creationModes: bundle.creationModes.map(offeredMode),
    attributeRules: {
      ...bundle.attributeRules,
      presets: {
        ...bundle.attributeRules.presets,
        ...presets,
      },
    },
    equipment: {
      ...bundle.equipment,
      equipmentRequirements: bundle.equipment.equipmentRequirements.map(eightPointRequirement),
      armaments: (bundle.equipment.armaments || []).map(eightPointPiece),
      armour: (bundle.equipment.armour || []).map(eightPointPiece),
    },
  };
}
