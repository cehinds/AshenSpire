import formationPositioning from '../../games/ashenspire/tuning/formationPositioning.json' with { type: 'json' };

export const FORMATION_POSITIONING_PRESETS = formationPositioning;

export function suppliedFormationPositioning(layout) {
  const source = FORMATION_POSITIONING_PRESETS[layout]?.presentation;
  return source ? { ...source, formationGroups: JSON.stringify(source.formationGroups) } : null;
}
