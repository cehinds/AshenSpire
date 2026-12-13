import { ENEMY_POSES } from './enemyArt.js';

import enemyStances from '../../games/ashenspire/tuning/enemyStances.json' with { type: 'json' };

export const ENEMY_STANCE_FAMILIES = Object.freeze(enemyStances.families);
const { selections } = enemyStances;
export const enemyStanceSprites = Object.freeze(Object.fromEntries(
    ENEMY_POSES.map(id => [id, Object.freeze(selections[id])]),
));

function assetsFor(id)
{
    const entries = Object.entries(enemyStanceSprites[id]);
    return Object.freeze(Object.fromEntries(entries.map(([category, pose]) =>
        [category, `assets/enemy-poses/expansion/${id}/${pose}.webp`],
    )));
}

export const enemyStanceAssets = Object.freeze(Object.fromEntries(
    ENEMY_POSES.map(id => [id, assetsFor(id)]),
));
