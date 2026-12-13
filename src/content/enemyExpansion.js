import frames from '../../games/ashenspire/tuning/enemyExpansion.json' with { type: 'json' };

function entries({ sizes, actions, poses })
{
    return Object.entries(sizes).map(([id, size]) =>
        [id, Object.freeze({ ...size, actions, poses })]);
}

export const conceptEnemyIds = Object.freeze(Object.keys(frames.concept.sizes));
export const enemyExpansion = Object.freeze(Object.fromEntries([
    ...entries(frames.regular),
    ...entries(frames.concept),
]));
