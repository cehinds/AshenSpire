// A hash of the repo folders an overlay copies, so an overlay built from an older copy of the
// game can be told from a current one. The words and limits come from the overlay registry.
import { createHash } from 'node:crypto';
import {
    existsSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import {
    join,
    sep,
} from 'node:path';
import { OverlayRegistry } from '../project-overlay-config.mjs';

const {
    fingerprint: settings,
    words,
} = OverlayRegistry;
const { pathSeparator } = words;

const cache = new Map();

function withoutTrailingSeparator(prefix)
{
    return prefix.endsWith(pathSeparator)
        ? prefix.slice(0, -1)
        : prefix;
}

function sortedEntries(folder)
{
    return readdirSync(folder, { withFileTypes: true })
        .sort((left, right) => left.name.localeCompare(right.name));
}

function* filesUnder(root, relativePath)
{
    const absolute = join(root, ...relativePath.split(pathSeparator));
    if (!existsSync(absolute))
    {
        return;
    }
    for (const entry of sortedEntries(absolute))
    {
        const childPath = `${relativePath}${pathSeparator}${entry.name}`;
        if (entry.isDirectory())
        {
            yield* filesUnder(root, childPath);
        }
        else if (entry.isFile())
        {
            yield childPath;
        }
    }
}

/**
 * Hashes the names and bytes of every file under the shadowed prefixes of the repository.
 * @param {string} root The repository root.
 * @param {string[]} shadowPrefixes The expanded shadow prefixes.
 * @returns {string} The digest.
 */
export function ShadowFingerprint(root, shadowPrefixes)
{
    const hash = createHash(settings.algorithm);
    for (const prefix of shadowPrefixes)
    {
        for (const file of filesUnder(root, withoutTrailingSeparator(prefix)))
        {
            hash.update(file);
            hash.update(settings.separator);
            hash.update(readFileSync(join(root, ...file.split(pathSeparator))));
            hash.update(settings.separator);
        }
    }
    return hash.digest(settings.digest);
}

/**
 * The same hash, reused for a short while so a page load's many requests hash the folders once.
 * @param {string} root The repository root.
 * @param {string[]} shadowPrefixes The expanded shadow prefixes.
 * @param {number} [now] The clock, for tests.
 * @returns {string} The digest.
 */
export function CurrentShadowFingerprint(root, shadowPrefixes, now = Date.now())
{
    const key = `${root}${sep}${shadowPrefixes.join(settings.separator)}`;
    const kept = cache.get(key);
    if (kept && now - kept.at < settings.cacheMs)
    {
        return kept.value;
    }
    const value = ShadowFingerprint(root, shadowPrefixes);
    cache.set(key, {
        at: now,
        value,
    });
    return value;
}

/** Forgets the reused hashes, so the next read hashes again. */
export function ForgetShadowFingerprints()
{
    cache.clear();
}

function stampPath(baseFolder)
{
    return join(baseFolder, settings.stampFile);
}

/**
 * Records the hash an overlay was built from, inside the overlay's folder.
 * @param {string} baseFolder The overlay folder (or its in-progress twin).
 * @param {string} fingerprint The hash taken before the copy.
 * @returns {void}
 */
export function WriteOverlayStamp(baseFolder, fingerprint)
{
    writeFileSync(
        stampPath(baseFolder),
        JSON.stringify({ [settings.stampField]: fingerprint }),
        words.encoding,
    );
}

function readStamp(baseFolder)
{
    const file = stampPath(baseFolder);
    if (!existsSync(file))
    {
        return null;
    }
    try
    {
        return JSON.parse(readFileSync(file, words.encoding))[settings.stampField] ?? null;
    }
    catch
    {
        return null;
    }
}

/**
 * True when an overlay was not built from the repository as it is now.
 * @param {string} root The repository root.
 * @param {string} baseFolder The overlay folder.
 * @param {string[]} shadowPrefixes The expanded shadow prefixes.
 * @returns {boolean} Whether to leave the overlay unserved and rebuild it.
 */
export function OverlayIsStale(root, baseFolder, shadowPrefixes)
{
    const stamped = readStamp(baseFolder);
    return stamped !== CurrentShadowFingerprint(root, shadowPrefixes);
}
