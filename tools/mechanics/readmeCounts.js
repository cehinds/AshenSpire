// tools/mechanics/readmeCounts.js - count mechanics by portability and write the README block.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import config from './readmeCountsConfig.json' with { type: 'json' };

function fillTemplate(template, values)
{
    return Object.entries(values).reduce((text, [key, value]) =>
    {
        return text.replaceAll(`{${key}}`, String(value));
    }, template);
}

function emptyCounts()
{
    return Object.fromEntries(config.portabilityOrder.map((portability) =>
    {
        return [portability, 0];
    }));
}

function lineBreakOf(text)
{
    return text.includes(config.windowsLineBreak)
        ? config.windowsLineBreak
        : config.lineBreak;
}

function blockBounds(text)
{
    const start = text.indexOf(config.startMarker);
    const end = text.indexOf(config.endMarker);
    if (start === -1 || end < start)
    {
        throw new Error(fillTemplate(config.message.missingMarkers, {
            path: config.readmePath,
            start: config.startMarker,
            end: config.endMarker,
        }));
    }
    return {
        bodyStart: start + config.startMarker.length,
        bodyEnd: end,
    };
}

/**
 * Count the mechanics of an index by portability.
 * @param {{ mechanics: { portability: string }[] }} index The parsed mechanics index.
 * @returns {Record<string, number>} Counts keyed in portabilityOrder.
 */
export function CountByPortability(index)
{
    const counts = emptyCounts();
    for (const mechanic of index.mechanics)
    {
        if (!(mechanic.portability in counts))
        {
            throw new Error(fillTemplate(config.message.unknownPortability, {
                path: config.indexPath,
                portability: mechanic.portability,
            }));
        }
        counts[mechanic.portability] += 1;
    }
    return counts;
}

/**
 * Render the counts sentence the README carries between its markers.
 * @param {Record<string, number>} counts Counts keyed by portability.
 * @returns {string} The sentence.
 */
export function RenderCountsSentence(counts)
{
    const parts = config.portabilityOrder.map((portability) =>
    {
        return fillTemplate(config.part, {
            count: counts[portability],
            portability,
        });
    });
    const total = Object.values(counts).reduce((sum, count) =>
    {
        return sum + count;
    }, 0);
    return fillTemplate(config.sentence, {
        total,
        parts: parts.join(config.partSeparator),
    });
}

/**
 * Replace the text between the counts markers with a new body.
 * @param {string} text The README text.
 * @param {string} body The new body, without line breaks around it.
 * @returns {string} The README text with the block replaced.
 */
export function ReplaceCountsBlock(text, body)
{
    const bounds = blockBounds(text);
    const before = text.slice(0, bounds.bodyStart);
    const after = text.slice(bounds.bodyEnd);
    return [
        before,
        body,
        after,
    ].join(lineBreakOf(text));
}

/**
 * Build the README text the index implies, next to the text on disk.
 * @param {string} root Repository root.
 * @returns {{ current: string, wanted: string, sentence: string }} Both texts and the sentence.
 */
export function PlanReadme(root)
{
    const index = JSON.parse(readFileSync(resolve(root, config.indexPath), config.encoding));
    const current = readFileSync(resolve(root, config.readmePath), config.encoding);
    const sentence = RenderCountsSentence(CountByPortability(index));
    return {
        current,
        wanted: ReplaceCountsBlock(current, sentence),
        sentence,
    };
}

/**
 * Write the planned README text.
 * @param {string} root Repository root.
 * @param {string} text The README text.
 * @returns {void}
 */
export function WriteReadme(root, text)
{
    const readmePath = resolve(root, config.readmePath);
    writeFileSync(
        readmePath,
        text,
        config.encoding,
    );
}

/**
 * Fill a message template from the config.
 * @param {string} key Key under config.message.
 * @param {Record<string, string>} values Values for the template tokens.
 * @returns {string} The message.
 */
export function Message(key, values)
{
    return fillTemplate(config.message[key], values);
}
