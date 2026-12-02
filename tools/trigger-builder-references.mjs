import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const { contentBundle } = await import(pathToFileURL(
    join(workerData.root, 'src/content/index.js'),
).href);
const { resolveGameProfile, applyGameProfileToContent } = await import(pathToFileURL(
    join(workerData.root, 'src/model/gameProfile.js'),
).href);
const profile = resolveGameProfile();
const configured = applyGameProfileToContent(contentBundle, profile);
const tables = Object.fromEntries(Object.entries(configured).filter(([, value]) =>
{
    return Array.isArray(value);
}));
parentPort.postMessage({ bundle: tables, profileCore: profile.author.core });
