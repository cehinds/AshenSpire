// SPEC §13.4q class feats. Authored in games/ashenspire/content/classSkillFeats.json (notes
// in games/ashenspire/content/CONTENT-NOTES.md, "Class skill feats"); content-build compiles
// it to src/content/generated/classSkillFeats.js. Edit the JSON, not this file.
import { classSkillFeats as authoredClassSkillFeats } from './generated/classSkillFeats.js';
export const classSkillFeats = Object.freeze(authoredClassSkillFeats);
