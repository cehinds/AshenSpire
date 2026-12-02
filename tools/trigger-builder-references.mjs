import { parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const { contentBundle } = await import(pathToFileURL(
    join(workerData.root, 'src/content/index.js'),
).href);
const tables = Object.fromEntries(Object.entries(contentBundle).filter(([, value]) =>
{
    return Array.isArray(value);
}));
parentPort.postMessage(tables);
