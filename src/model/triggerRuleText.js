// src/model/triggerRuleText.js — a triggered rule as one line of text with {keywords}, the way
// the passive-stat formula box reads: FormatRuleText writes it, ParseRuleText reads it back,
// SuggestRuleTokens lists the keywords after a {. Pure; words and signs live in config.

export { FormatRuleNode, FormatRuleText } from './triggerRuleTextFormat.js';
export { ParseRuleNode, ParseRuleText } from './triggerRuleTextParse.js';
export { SuggestRuleTokens } from './triggerRuleTextSuggest.js';
export { NormalizeTriggerRule } from './triggerRuleTextForm.js';
export { TriggerRuleVocab } from './triggerRuleVocab.js';
export { RuleTextGaps } from './triggerRuleTextGaps.js';
