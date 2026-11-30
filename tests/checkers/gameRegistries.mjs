// tests/checkers/gameRegistries.mjs — the profile and registries the game builds.
// Checkers compare these engine-built objects with the JSON the game reads; one build per profile.

import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../../src/model/gameProfile.js';
import { SingleData } from './load.mjs';

const FIRST_SEED = 1;

const builtByProfile = new Map();

function builtGame(profileSource)
{
    const profile = resolveGameProfile(profileSource);
    const content = applyGameProfileToContent(contentBundle, profile);
    return {
        profile,
        registries: bindGameProfileRegistries(createRegistries(content), profile),
    };
}

// The game's { profile, registries } for a profile id or author object, built once per text.
export function ProfileGame(profileSource)
{
    const key = JSON.stringify(profileSource);
    if (!builtByProfile.has(key))
    {
        builtByProfile.set(key, builtGame(profileSource));
    }
    return builtByProfile.get(key);
}

function gameFor(configs, name)
{
    return ProfileGame(SingleData(configs, name));
}

// The game's resolved profile for the profile source the named config holds.
export function GameProfile(configs, name)
{
    return gameFor(configs, name).profile;
}

// The game's registries for that profile, built once per profile text.
export function GameRegistries(configs, name)
{
    return gameFor(configs, name).registries;
}

// Every class a classUnlocks config names: the starting classes, then the unlock sequence.
export function UnlockClassIds(classUnlocks)
{
    return [
        ...classUnlocks.initial,
        ...classUnlocks.sequence,
    ];
}

// The seeds a checker draws with: 1 up to `count`.
export function SeedList(count)
{
    return Array.from({ length: count }, (unused, index) => FIRST_SEED + index);
}
