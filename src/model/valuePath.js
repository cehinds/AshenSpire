// The dot-path readers live in engine/foundation; these names stay for the game's callers.
import {
    LookUpPath as EngineLookUpPath,
    ValueAtPath as EngineValueAtPath,
} from '../../engine/foundation/valuePath.js';

export const LookUpPath = EngineLookUpPath;
export const ValueAtPath = EngineValueAtPath;
