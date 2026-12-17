// tools/score-studio-projects.mjs: the Studio's project files, read and written by tools/serve.mjs.
//
// A project is one JSON file in ProjectDirectory. Reads work on any local server; a write needs
// --editor-write (the server checks) and goes through a temp file, so a failed write leaves the
// old project as it was. Every path is guarded to stay inside the repository.
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    unlinkSync,
} from 'node:fs';
import { writeFileAtomic } from './lib/write-atomic.mjs';
import {
    GuardedRepoPath,
    GuardedWritePath,
} from './lib/writeGuard.mjs';
import {
    DefaultProjectId,
    DefaultProjectRecord,
    IsProjectId,
    ParseProjectRecord,
    ProjectDirectory,
    ProjectFileExtension,
    ProjectMaxBytes,
    ProjectsLabel,
    ProjectSummary,
} from './score-studio/projects/projectFormat.js';
import { StudioText } from './score-studio/studioText.js';

const textEncoding = 'utf8';
const jsonIndent = 2;
const lineEnd = '\n';
const httpBadRequest = 400;
const httpNotFound = 404;
const httpTooLarge = 413;

function refuse(message, statusCode = httpBadRequest)
{
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function relativeFile(id)
{
    return `${ProjectDirectory}/${id}${ProjectFileExtension}`;
}

function projectIdOfFile(fileName)
{
    if (!fileName.endsWith(ProjectFileExtension))
    {
        return null;
    }
    const id = fileName.slice(0, -ProjectFileExtension.length);
    return IsProjectId(id)
        ? id
        : null;
}

function readRecordOrNull(path)
{
    try
    {
        return ParseProjectRecord(readFileSync(path, textEncoding));
    }
    catch
    {
        return null;
    }
}

/** The summaries of the stored projects; a file that does not parse is left out. */
export function ListStudioProjects(rootDir)
{
    const pathOf = GuardedRepoPath(rootDir, ProjectsLabel);
    const directory = pathOf(ProjectDirectory);
    if (!existsSync(directory))
    {
        return [];
    }
    const summaries = [];
    for (const fileName of readdirSync(directory))
    {
        const id = projectIdOfFile(fileName);
        const record = id
            ? readRecordOrNull(pathOf(relativeFile(id)))
            : null;
        if (record && record.id === id)
        {
            summaries.push(ProjectSummary(record));
        }
    }
    return summaries;
}

/** The default project exists before its first save, just as it does in ProjectStore. */
export function ReadStudioProject(rootDir, id)
{
    if (!IsProjectId(id))
    {
        throw refuse(StudioText('projects.error.badId'));
    }
    const pathOf = GuardedRepoPath(rootDir, ProjectsLabel);
    const path = pathOf(relativeFile(id));
    const stored = existsSync(path);
    if (!stored && id === DefaultProjectId)
    {
        return DefaultProjectRecord();
    }
    const record = stored ? readRecordOrNull(path) : null;
    if (!record)
    {
        throw refuse(
            StudioText('projects.error.notFound', { id }),
            httpNotFound,
        );
    }
    return record;
}

/** Writes the project of a { project } body whole, or leaves the old file as it was. */
export function SaveStudioProject(rootDir, body)
{
    const record = ParseProjectRecord(body?.project);
    if (!IsProjectId(body.project.id))
    {
        throw refuse(StudioText('projects.error.badId'));
    }
    const text = `${JSON.stringify(record, null, jsonIndent)}${lineEnd}`;
    if (Buffer.byteLength(text, textEncoding) > ProjectMaxBytes)
    {
        throw refuse(
            StudioText('projects.error.tooLarge'),
            httpTooLarge,
        );
    }
    const pathOf = GuardedWritePath(rootDir, ProjectsLabel);
    const target = pathOf(relativeFile(body.project.id));
    mkdirSync(
        pathOf(ProjectDirectory),
        { recursive: true },
    );
    writeFileAtomic(target, text);
    return {
        id: body.project.id,
        savedAt: record.savedAt,
    };
}

/** Deletes one stored project file; refuses the default Game project or missing files. */
export function DeleteStudioProject(rootDir, id)
{
    if (!IsProjectId(id))
    {
        throw refuse(StudioText('projects.error.badId'));
    }
    if (id === DefaultProjectId)
    {
        throw refuse(StudioText('projects.error.cannotDeleteDefault'));
    }
    const pathOf = GuardedWritePath(rootDir, ProjectsLabel);
    const target = pathOf(relativeFile(id));
    if (!existsSync(target))
    {
        throw refuse(
            StudioText('projects.error.notFound', { id }),
            httpNotFound,
        );
    }
    unlinkSync(target);
    return {
        id,
        deleted: true,
    };
}
