// The Studio project record: its kind, ids, validation, summary and change signature.
// Headless: the browser Studio and tools/score-studio-projects.mjs both read it.
import formatTable from './projectFormat.json' with { type: 'json' };
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import { StableJson } from '../studioSaveFiles.js';
import { StudioText } from '../studioText.js';

const idPattern = new RegExp(formatTable.idPattern);
const objectType = 'object';
const stringType = 'string';
const nonAlphanumeric = /[^a-z0-9]+/g;
const edgeSeparators = /^-+|-+$/g;
const firstSuffix = 2;

export const ProjectKind = formatTable.kind;
export const ProjectFormatVersion = formatTable.formatVersion;
export const DefaultProjectId = formatTable.defaultProjectId;
export const DefaultProjectName = formatTable.defaultProjectName;
export const ProjectStorageNames = Object.freeze({ ...formatTable.storage });
export const ProjectEndpoint = formatTable.endpoint;
export const ProjectIdQueryKey = formatTable.idQueryKey;
export const ProjectDirectory = formatTable.directory;
export const ProjectFileExtension = formatTable.fileExtension;
export const ProjectsLabel = formatTable.projectsLabel;
export const ProjectMaxBytes = formatTable.maxBytes;

function isRecord(value)
{
    return Boolean(value) && typeof value === objectType && !Array.isArray(value);
}

function listLength(value)
{
    return Array.isArray(value)
        ? value.length
        : 0;
}

function projectError(key, tokens)
{
    return new Error(StudioText(`projects.error.${key}`, tokens));
}

// The same check the draft restore makes, so a project that would not restore is refused.
/** True when a snapshot carries scoring a project can open with. */
export function HasValidScoring(snapshot)
{
    const scoring = snapshot?.scoring;
    return isRecord(scoring) && ValidateScoringConfig(scoring).length === 0;
}

/** True for an id that is safe as a file name and a storage key. */
export function IsProjectId(id)
{
    return typeof id === stringType && idPattern.test(id);
}

/** A name trimmed and cut to its limit; empty when there is none. */
export function CleanProjectName(name)
{
    return String(name ?? '').trim().slice(0, formatTable.nameMaxLength);
}

function slugOf(name)
{
    const slug = CleanProjectName(name)
        .toLowerCase()
        .replace(nonAlphanumeric, formatTable.idSeparator)
        .replace(edgeSeparators, '')
        .slice(0, formatTable.idSlugLength)
        .replace(edgeSeparators, '');
    return slug || formatTable.idFallback;
}

/** An id made from the name that no taken id uses: base, base-2, base-3 and so on. */
export function ProjectIdFromName(name, takenIds = [])
{
    const taken = new Set([
        ...takenIds,
        DefaultProjectId,
    ]);
    const base = slugOf(name);
    let candidate = base;
    for (let suffix = firstSuffix; taken.has(candidate); suffix += 1)
    {
        candidate = `${base}${formatTable.idSeparator}${suffix}`;
    }
    return candidate;
}

/** The change signature of a workspace snapshot: equal workspaces give equal signatures. */
export function SnapshotSignature(snapshot)
{
    if (!isRecord(snapshot))
    {
        return null;
    }
    const kept = { ...snapshot };
    for (const key of formatTable.volatileSnapshotKeys)
    {
        delete kept[key];
    }
    return StableJson(kept);
}

/** The project record the stores keep; snapshot null means the game's own content. */
export function BuildProjectRecord(fields)
{
    const {
        id,
        name,
        snapshot = null,
        workingContext = null,
        createdAt = null,
        savedAt = null,
    } = fields;
    return {
        kind: ProjectKind,
        formatVersion: ProjectFormatVersion,
        id,
        name: CleanProjectName(name) || id,
        createdAt,
        savedAt,
        signature: SnapshotSignature(snapshot),
        snapshot,
        workingContext,
    };
}

/** The record from a project file's text or object, checked; throws a readable error. */
export function ParseProjectRecord(rawTextOrObject)
{
    const data = typeof rawTextOrObject === stringType
        ? JSON.parse(rawTextOrObject)
        : rawTextOrObject;
    if (!isRecord(data))
    {
        throw projectError('notObject');
    }
    if (data.kind !== ProjectKind)
    {
        throw projectError('wrongKind');
    }
    if (!(data.formatVersion <= ProjectFormatVersion))
    {
        throw projectError(
            'newerVersion',
            { version: data.formatVersion },
        );
    }
    const hasSnapshot = data.snapshot !== null && data.snapshot !== undefined;
    if (hasSnapshot && !HasValidScoring(data.snapshot))
    {
        throw projectError('badSnapshot');
    }
    const name = CleanProjectName(data.name);
    const id = IsProjectId(data.id)
        ? data.id
        : ProjectIdFromName(name);
    return BuildProjectRecord({
        id,
        name,
        snapshot: hasSnapshot
            ? data.snapshot
            : null,
        workingContext: isRecord(data.workingContext)
            ? data.workingContext
            : null,
        createdAt: data.createdAt ?? null,
        savedAt: data.savedAt ?? null,
    });
}

/** What a project list shows: id, name, save time and the counts for the row's hover. */
export function ProjectSummary(record)
{
    const snapshot = record.snapshot;
    return {
        id: record.id,
        name: record.name,
        savedAt: record.savedAt ?? null,
        isDefault: record.id === DefaultProjectId,
        edited: listLength(snapshot?.customCards),
        removed: listLength(snapshot?.removedCardIds),
        decks: listLength(snapshot?.customDecks),
    };
}

/** The project that stands for the game itself, before any Save stores it. */
export function DefaultProjectRecord()
{
    return BuildProjectRecord({
        id: DefaultProjectId,
        name: DefaultProjectName,
    });
}
