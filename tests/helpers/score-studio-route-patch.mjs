// Serves Score Studio modules with test-only patches.
// Each patch is applied to the one file that holds its marker.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STUDIO_ROOT = join(REPO_ROOT, 'tools/score-studio');
const STUDIO_URL_SEGMENT = '/tools/score-studio/';
const MODULE_EXTENSION = '.js';

function studioModuleFiles(directory)
{
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
    {
        const path = join(directory, entry.name);
        if (entry.isDirectory())
        {
            return studioModuleFiles(path);
        }
        return entry.name.endsWith(MODULE_EXTENSION)
            ? [path]
            : [];
    });
}

// A predicate, because the glob **/score-studio/**/*.js skips files directly in score-studio/.
function isStudioModuleUrl(url)
{
    return url.pathname.includes(STUDIO_URL_SEGMENT) && url.pathname.endsWith(MODULE_EXTENSION);
}

function publicPath(path)
{
    return relative(REPO_ROOT, path).replaceAll('\\', '/');
}

// Each patch is { find, replace } or { find, append }; find must occur in exactly one module.
function patchOwners(patches)
{
    const files = studioModuleFiles(STUDIO_ROOT).map(path => ({
        path: publicPath(path),
        text: readFileSync(path, 'utf8'),
    }));
    return patches.map(patch =>
    {
        const owners = files.filter(file => file.text.includes(patch.find));
        if (owners.length !== 1)
        {
            throw new Error(
                `Patch marker is in ${owners.length} Score Studio files: ${patch.find}`,
            );
        }
        return {
            ...patch,
            path: owners[0].path,
        };
    });
}

function applyPatch(text, patch)
{
    if (Object.hasOwn(patch, 'append'))
    {
        return `${text}\n${patch.append}`;
    }
    return text.replace(patch.find, () => patch.replace);
}

/** Routes the page's Score Studio modules through the patches; returns once the route is set. */
export async function RouteStudioPatches(page, patches)
{
    const ownedPatches = patchOwners(patches);
    await page.route(isStudioModuleUrl, async route =>
    {
        const requestPath = new URL(route.request().url()).pathname;
        const filePatches = ownedPatches.filter(patch => requestPath.endsWith(`/${patch.path}`));
        if (!filePatches.length)
        {
            await route.continue();
            return;
        }
        const response = await route.fetch();
        const body = filePatches.reduce(applyPatch, await response.text());
        await route.fulfill({
            response,
            body,
        });
    });
}
