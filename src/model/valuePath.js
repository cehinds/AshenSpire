// The dot-path readers live in engine/runtime; these names stay for the game's callers.
import {
    LookUpPath as EngineLookUpPath,
    ValueAtPath as EngineValueAtPath,
} from '../../engine/runtime/valuePath.js';

export const LookUpPath = EngineLookUpPath;
export const ValueAtPath = EngineValueAtPath;
