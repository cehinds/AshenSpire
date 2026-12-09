// tools/mechanics/readmeCounts.js - count mechanics by portability and write the README block.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './readmeCountsConfig.json' with { type: 'json' };

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromModule,
);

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
        throw new Error(FillTemplate(config.message.missingMarkers, {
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
 * Fill the {token} slots of a template.
 * @param {string} template Text with {token} slots.
 * @param {Record<string, string | number>} values Values keyed by token name.
 * @returns {string} The filled text.
 */
export function FillTemplate(template, values)
{
    return Object.entries(values).reduce((text, [key, value]) =>
    {
        const token = config.tokenOpen + key + config.tokenClose;
        return text.replaceAll(token, String(value));
    }, template);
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
            throw new Error(FillTemplate(config.message.unknownPortability, {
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
        return FillTemplate(config.part, {
            count: counts[portability],
            portability,
        });
    });
    const total = Object.values(counts).reduce((sum, count) =>
    {
        return sum + count;
    }, 0);
    return FillTemplate(config.sentence, {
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
export function PlanReadme(root = ROOT)
{
    const indexText = readFileSync(resolve(root, config.indexPath), config.encoding);
    const current = readFileSync(resolve(root, config.readmePath), config.encoding);
    const sentence = RenderCountsSentence(CountByPortability(JSON.parse(indexText)));
    return {
        current,
        wanted: ReplaceCountsBlock(current, sentence),
        sentence,
    };
}

/**
 * Compare the README block with the index without writing anything.
 * @param {string} root Repository root.
 * @returns {{ ok: boolean, line: string }} The verdict and its PASS or FAIL line.
 */
export function CheckReadme(root = ROOT)
{
    try
    {
        const plan = PlanReadme(root);
        const ok = plan.current === plan.wanted;
        const template = ok
            ? config.message.current
            : config.message.drift;
        return {
            ok,
            line: FillTemplate(template, {
                path: config.readmePath,
                sentence: plan.sentence,
            }),
        };
    }
    catch (error)
    {
        return {
            ok: false,
            line: FillTemplate(config.message.error, {
                path: config.readmePath,
                reason: error.message,
            }),
        };
    }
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
