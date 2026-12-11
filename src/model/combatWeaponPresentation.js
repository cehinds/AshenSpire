import { selectedWeaponProfileFor } from './selectedWeaponStances.js';
import { classSmashProfileFor } from './classSmashAnimations.js';

// Temporary presentation policy: retain authored weapon families for later use,
// but combat paints the class's default weapons regardless of active hands.
// Equipment still owns card prices, damage, effects and loadout eligibility.
export const DEFAULT_COMBAT_WEAPONS = true;
let studioPaintedEquipmentOverride = false;

export function SetStudioPaintedEquipmentOverride(enabled) {
  studioPaintedEquipmentOverride = Boolean(enabled);
}

export function IsStudioPaintedEquipmentEnabled() {
  return studioPaintedEquipmentOverride;
}

const starterHands = {
  reaver: {mode:'one',right:'greatsword',left:null},
  rogue: {mode:'one',right:'dagger',left:'buckler'},
  starseer: {mode:'one',right:'ashStaff',left:null},
  herald: {mode:'one',right:'boneSceptre',left:null},
};

/**
 * Resolves the real presentation policy, with an explicit policy choice for labelled Studio views.
 * @param {object} options Actor equipment and optional painted-equipment presentation policy.
 * @returns {object} Matching weapon and smash profile identities.
 */
export function combatWeaponProfilesFor({
    classId,
    armourId,
    grip,
    paintedEquipment = studioPaintedEquipmentOverride,
} = {})
{
    const useDefault = DEFAULT_COMBAT_WEAPONS && !paintedEquipment;
    const presentation = {
        classId,
        armourId: useDefault ? 'default' : armourId,
        grip: useDefault ? starterHands[classId] : grip,
    };
    return {
        weaponProfile: selectedWeaponProfileFor(presentation),
        smashProfile: classSmashProfileFor(presentation),
    };
}
