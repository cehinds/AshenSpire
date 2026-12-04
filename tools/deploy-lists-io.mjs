// Shared file helpers for the deployable-lists tools: the config, JSON read and write.
import {
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const DEPLOY_CONFIG_FILE = 'deploy-lists.json';
const TEXT_ENCODING = 'utf8';
const JSON_INDENT = 2;
const LINE_END = '\n';
const WINDOWS_LINE_END = /\r\n/g;

export const RepositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function LoadDeployConfig()
{
    const configPath = join(RepositoryRoot, 'tools', DEPLOY_CONFIG_FILE);
    return JSON.parse(readFileSync(configPath, TEXT_ENCODING));
}

export function JsonText(value)
{
    return JSON.stringify(value, null, JSON_INDENT) + LINE_END;
}

export function ReadJsonFile(absolutePath)
{
    const text = readFileSync(absolutePath, TEXT_ENCODING).replace(WINDOWS_LINE_END, LINE_END);
    return JSON.parse(text);
}

export function ReadJsonFileOr(absolutePath, fallback)
{
    if (!existsSync(absolutePath))
    {
        return fallback;
    }
    return ReadJsonFile(absolutePath);
}

export function WriteJsonFile(absolutePath, value)
{
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, JsonText(value));
}

export function CloneJson(value)
{
    return JSON.parse(JSON.stringify(value));
}
