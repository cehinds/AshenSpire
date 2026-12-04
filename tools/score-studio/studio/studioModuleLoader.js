// Loads the Score Studio modules named in studioModules.json and wires them in manifest order.
// The manifest sits beside this loader, so its module paths resolve against import.meta.url.
import { RegisterStudioModule } from './studioModuleRegistry.js';

const MANIFEST_FILE = './studioModules.json';
const WIRE_EXPORT = 'Wire';

const BOOT_WIRED_FIELD = 'wiredByBoot';

const loadedModules = new Map();
const moduleFlags = [];
const manifestOrder = [];
const bootWiredIds = [];
let lastWiredIndex = -1;

async function fetchManifest()
{
    const response = await fetch(new URL(MANIFEST_FILE, import.meta.url));
    if (!response.ok)
    {
        throw new Error(`Score Studio module manifest failed to load (${response.status}).`);
    }
    return response.json();
}

async function loadEntry(entry)
{
    const studioModule = await import(new URL(entry.path, import.meta.url).href);
    loadedModules.set(entry.id, studioModule);
    RegisterStudioModule(entry.id, studioModule);
}

/** { id, enabled } for each module in the manifest, for the feature registry. */
export function StudioModuleFlags()
{
    return [...moduleFlags];
}

/** Imports every enabled module in the manifest; boot awaits it before wiring any listener. */
export async function LoadStudioModules()
{
    const manifest = await fetchManifest();
    const entries = manifest.modules || [];
    manifestOrder.push(...entries.map(entry => entry.id));
    moduleFlags.push(...entries.map(entry => (
        {
            id: entry.id,
            enabled: entry.enabled !== false,
        }
    )));
    bootWiredIds.push(...entries.filter(entry => entry[BOOT_WIRED_FIELD]).map(entry => entry.id));
    const enabledEntries = entries.filter(entry => entry.enabled !== false);
    await Promise.all(enabledEntries.map(loadEntry));
}

/** Calls a module's Wire() where its listeners belong in boot; manifest order must match. */
export function WireStudioModule(id)
{
    const index = manifestOrder.indexOf(id);
    if (index < 0)
    {
        throw new Error(`Score Studio module "${id}" is not in studioModules.json.`);
    }
    if (index <= lastWiredIndex)
    {
        throw new Error(`Score Studio module "${id}" is wired out of manifest order.`);
    }
    lastWiredIndex = index;
    const studioModule = loadedModules.get(id);
    const wire = studioModule?.[WIRE_EXPORT];
    if (!wire)
    {
        return;
    }
    wire();
}

/** Wires every module the manifest marks wiredByBoot, in manifest order. */
export function WireBootModules()
{
    for (const id of bootWiredIds)
    {
        WireStudioModule(id);
    }
}
