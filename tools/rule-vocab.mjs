#!/usr/bin/env node
// Compiles the game's rule vocabularies (events, conditions, values, operators, actions) into one
// importable module. `node tools/rule-vocab.mjs` writes it; `--check` fails when it is stale.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WriteIfChanged } from './lib/writeIfChanged.mjs';
import { ValidateVocabulary } from '../src/model/ruleVocabCheck.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_RELATIVE_PATH = 'tools/rule-vocab.config.json';
const CONFIG_PATH = resolve(ROOT, CONFIG_RELATIVE_PATH);
const CARRIAGE_RETURN_PATTERN = /\r/g;
const NO_TEXT = '';
const CHECK_FLAG = '--check';
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 2;

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

/** The vocabularies the config names, read from the game directory and structurally validated. */
export function ReadVocabularies(config = readJson(CONFIG_PATH), root = ROOT)
{
    const vocabularies = {};
    const problems = [];
    for (const [kind, fileName] of Object.entries(config.vocabularies))
    {
        const path = resolve(root, config.gameDirectory, fileName);
        const entries = readJson(path).entries;
        vocabularies[kind] = entries;
        problems.push(...ValidateVocabulary(kind, entries).map((problem) => `${fileName}: ${problem}`));
    }
    if (problems.length > 0)
    {
        throw new Error(`Rule vocabulary problems:\n${problems.join('\n')}`);
    }
    return vocabularies;
}

/** The generated module's text for a set of vocabularies. */
export function VocabularyModuleText(vocabularies, config = readJson(CONFIG_PATH))
{
    const body = JSON.stringify(vocabularies, null, JSON_INDENT);
    return `${config.header}export const ${config.export} = ${body};\n`;
}

/** Write the generated module, or in check mode throw when it is stale. */
export function CompileRuleVocab({ check = false, root = ROOT } = {})
{
    const config = readJson(resolve(root, CONFIG_RELATIVE_PATH));
    const text = VocabularyModuleText(ReadVocabularies(config, root), config);
    const output = resolve(root, config.generatedModule);
    if (!check)
    {
        WriteIfChanged(output, text);
        return;
    }
    const current = existsSync(output) ? readFileSync(output, TEXT_ENCODING) : null;
    if (current === null || current.replace(CARRIAGE_RETURN_PATTERN, NO_TEXT) !== text)
    {
        throw new Error(`Stale ${config.generatedModule}: run node tools/rule-vocab.mjs`);
    }
}

function main(args)
{
    CompileRuleVocab({ check: args.includes(CHECK_FLAG) });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    main(process.argv.slice(2));
}
