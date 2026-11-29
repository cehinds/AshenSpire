// tests/checkers/gameRegistries.mjs — the profile and registries the game builds for a profile config.
// Checkers compare these engine-built objects with the JSON the game reads; one build per profile.

import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
  applyGameProfileToContent,
  bindGameProfileRegistries,
  resolveGameProfile,
} from '../../src/model/gameProfile.js';
import { SingleData } from './load.mjs';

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

function gameFor(configs, name)
{
  const profileSource = SingleData(configs, name);
  const key = JSON.stringify(profileSource);
  if (!builtByProfile.has(key))
  {
    builtByProfile.set(key, builtGame(profileSource));
  }
  return builtByProfile.get(key);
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
