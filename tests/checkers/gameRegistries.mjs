// tests/checkers/gameRegistries.mjs — the registries the game builds for a game profile config.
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

function builtRegistries(profileSource)
{
  const profile = resolveGameProfile(profileSource);
  const content = applyGameProfileToContent(contentBundle, profile);
  return bindGameProfileRegistries(createRegistries(content), profile);
}

// The game's registries for the profile the named config holds, built once per profile text.
export function GameRegistries(configs, name)
{
  const profileSource = SingleData(configs, name);
  const key = JSON.stringify(profileSource);
  if (!builtByProfile.has(key))
  {
    builtByProfile.set(key, builtRegistries(profileSource));
  }
  return builtByProfile.get(key);
}
