// tools/score-studio-start-options.mjs: adds a start option to the New project dialog's list.
//
// One new file goes into the start options folder and its name is appended to the parent file's
// list; a failure leaves both as they were. Written by tools/serve.mjs, which checks
// --editor-write. Every path is guarded to stay inside the repository.
import {
    existsSync,
    readFileSync,
    unlinkSync,
} from 'node:fs';
import { writeFileAtomic } from './lib/write-atomic.mjs';
import { guardedRepoPath } from './score-studio-save.mjs';
import parent from './score-studio/projects/startOptions/startOptions.json' with { type: 'json' };
import {
    StartOptionProblems,
    WrapStartOption,
} from './score-studio/projects/startOptions/startOptions.js';
import { StudioText } from './score-studio/studioText.js';

const { save } = parent;
const textEncoding = 'utf8';
const jsonIndent = 2;
const lineEnd = '\n';
const httpBadRequest = 400;
const httpConflict = 409;
const httpTooLarge = 413;

function refuse(message, statusCode = httpBadRequest)
{
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function say(key, tokens)
{
    return StudioText(`projects.startOption.${key}`, tokens);
}

function jsonText(value)
{
    return `${JSON.stringify(value, null, jsonIndent)}${lineEnd}`;
}

function checkedOption(body)
{
    const fileName = typeof body?.fileName === 'string'
        ? body.fileName
        : '';
    const problems = StartOptionProblems(body?.option, fileName);
    if (problems.length)
    {
        throw refuse(problems.join(' '));
    }
    const option = WrapStartOption(body.option, fileName);
    const text = jsonText({
        $note: save.fileNote,
        ...option,
    });
    if (Buffer.byteLength(text, textEncoding) > save.maxBytes)
    {
        throw refuse(say('tooLarge'), httpTooLarge);
    }
    return {
        option,
        text,
    };
}

/**
 * Adds the option of a { option, fileName } body: its file, then its place in the parent's list.
 * Returns { id, file, files } where files is the parent's list now.
 */
export function AddStartOption(rootDir, body)
{
    const { option, text } = checkedOption(body);
    const file = `${option.id}${parent.fileExtension}`;
    const pathOf = guardedRepoPath(rootDir, save.label);
    const target = pathOf(`${save.folder}/${file}`);
    const parentPath = pathOf(`${save.folder}/${save.parentFile}`);
    const parentRecord = JSON.parse(readFileSync(parentPath, textEncoding));
    if (existsSync(target) || parentRecord.options.includes(file))
    {
        throw refuse(say('idTaken', { id: option.id }), httpConflict);
    }
    writeFileAtomic(target, text);
    try
    {
        parentRecord.options.push(file);
        writeFileAtomic(parentPath, jsonText(parentRecord));
    }
    catch (error)
    {
        unlinkSync(target);
        throw error;
    }
    return {
        id: option.id,
        file,
        files: parentRecord.options,
    };
}
