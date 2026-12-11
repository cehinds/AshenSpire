#!/usr/bin/env node
// tools/commands-doc.mjs - writes docs/reference/COMMANDS.md from every command registry.
// --check writes nothing and fails when the file has drifted.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './commands-doc/commandsDocConfig.json' with { type: 'json' };
import { RenderCommandsDoc } from './commands-doc/renderCommandsDoc.js';

const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    config.repoRootFromTool,
);
const OUTPUT = join(ROOT, config.output);

function readText(path)
{
    return readFileSync(path, config.encoding);
}

function sources()
{
    return config.registries.map((path) =>
    {
        return {
            path,
            registry: JSON.parse(readText(join(ROOT, path))),
        };
    });
}

function currentText()
{
    try
    {
        return readText(OUTPUT).replaceAll(config.carriageReturn, '');
    }
    catch
    {
        return null;
    }
}

function withCount(message, registries)
{
    const count = registries.reduce((total, source) =>
    {
        return total + Object.keys(source.registry.commands).length;
    }, 0);

    return message.replaceAll(config.countToken, String(count));
}

const registries = sources();
const rendered = RenderCommandsDoc(registries);

if (process.argv.includes(config.checkFlag))
{
    const current = currentText() === rendered;

    console.log(
        current
            ? withCount(config.messages.current, registries)
            : config.messages.drift,
    );
    if (!current)
    {
        process.exitCode = config.exitCode.failure;
    }
}
else
{
    mkdirSync(dirname(OUTPUT), { recursive: true });
    writeFileSync(OUTPUT, rendered);
    console.log(withCount(config.messages.written, registries));
}
