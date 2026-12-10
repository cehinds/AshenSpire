// src/model/triggerRulePaths.js — how a path to a part of a triggered rule is written, for
// validation errors and for the parts the text form cannot carry. Pure.
import { triggerRuleShapeConfig } from '../content/generated/triggerRuleShapeConfig.js';

const { path: PATH } = triggerRuleShapeConfig;

/** The path to a named field under `path`. */
export function FieldPath(path, field)
{
    return `${path}${PATH.field}${field}`;
}

/** The path to an item of a list at `path`. */
export function IndexPath(path, index)
{
    return `${path}${PATH.indexOpen}${index}${PATH.indexClose}`;
}
