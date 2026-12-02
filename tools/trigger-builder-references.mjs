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
const { scripts, ...bundle } = configured;
parentPort.postMessage({ bundle, profileCore: profile.author.core, profile });
