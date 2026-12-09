import { contentBundle } from './src/content/index.js';
import { createRegistries } from './src/model/registries.js';
import { createRunState } from './src/model/state.js';
import { rollAbilityOffer } from './src/model/abilityOffers.js';
import { createRng } from './src/engine/rng.js';
const reg=createRegistries(contentBundle);
const run=createRunState({registries:reg,classId:'reaver',seed:3});
console.log(run.attributes);
run.attributes.mind=20;
for (const s of ['item:magic-focus','combatManeuvers']) { const o=rollAbilityOffer(reg,createRng(3),run,{skillId:s,level:4,offerId:'x'+s}); console.log(s,o&&o.intelligenceSnapshot);}
