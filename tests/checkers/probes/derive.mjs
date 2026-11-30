// tests/checkers/probes/derive.mjs — derive.* probes work an expected value out of JSON alone.
// Each declares the repo JSON files it reads, and sees only their data and its args.

import { LoadConfig, SingleData } from '../load.mjs';

function isTextList(value)
{
    return Array.isArray(value)
        && value.length > 0
        && value.every(path => typeof path === 'string' && path !== '');
}

function declaredData(root, reads)
{
    return Object.freeze(Object.fromEntries(reads.map(path =>
    {
        const configs = { [path]: LoadConfig(root, path) };
        return [path, SingleData(configs, path)];
    })));
}

/** Builds a derive probe; its Derive({ files, args }) never sees configs, root or engine. */
export function DeriveProbe({ reads, Derive })
{
    if (!isTextList(reads) || typeof Derive !== 'function')
    {
        throw new Error('a derive probe needs reads (repo JSON paths) and a Derive function');
    }
    const declared = Object.freeze([...reads]);
    const probe = ({ root, args }) =>
        Derive({
            files: declaredData(root, declared),
            args,
        });
    probe.reads = declared;
    return probe;
}

// Each port adds its derive probes here, built with DeriveProbe and declaring what they read.
export const DeriveProbes = Object.freeze({});
