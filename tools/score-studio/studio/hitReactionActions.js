// What the Combat feel section's buttons do: play a rule on the Effects page's figures, copy it,
// or move it up or down the order the rules play in. Registered once with the section actions.
import { FillTemplate } from '../engineAdapter.js';
import { RegisterSectionAction } from '../contentEditor/sectionActions.js';
import config from './hitReactionActions.json' with { type: 'json' };
import { RevealPane } from './workspace/hosted/revealPane.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

const { files, keys, words, handlers, effects, preview, step } = config;
const FIRST_COPY = 1;
const NOT_FOUND = -1;
const [UP_WORD, DOWN_WORD] = Object.keys(step);

function rulesOf(context)
{
    return context.store.Root(files.rules)[keys.rules];
}

function sleep(ms)
{
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function effectsFrame()
{
    return document.getElementById(effects.frameId);
}

function revealEffects()
{
    if (IsWorkspaceOn())
    {
        RevealPane(effects.pane);
    }
    else
    {
        document.querySelector(effects.tabSelector)?.click();
    }
    const frame = effectsFrame();
    if (frame && !frame.hasAttribute(effects.srcAttribute))
    {
        frame.src = frame.dataset.src;
    }
}

// The Effects page's player once its figures are drawn, or null when it never comes up.
async function waitForPlayer()
{
    const deadline = Date.now() + effects.timeoutMs;
    while (Date.now() < deadline)
    {
        const player = effectsFrame()?.contentWindow?.integrationQA?.playHitReaction;
        if (player)
        {
            return player;
        }
        await sleep(effects.pollMs);
    }
    return null;
}

// A hit the rule applies to: its own conditions, filled up to the smallest hit that meets them.
function hitFor(rule)
{
    const when = rule[keys.when] ?? {};
    const fromShare = Math.ceil((when.minShare ?? 0) * preview.maxHp);
    const isPlayer = when.side === preview.sides.player;
    return {
        recipient: isPlayer
            ? preview.playerId
            : preview.enemyId,
        hpLost: Math.max(preview.hpLost, when.minHp ?? 0, fromShare),
        maxHp: preview.maxHp,
        crit: when.crit ?? false,
        blocked: when.blocked
            ? 1
            : 0,
        palette: when.palette ?? '',
        damageType: when.damageType ?? '',
    };
}

/** The rules that play up to and including `rule`, so a later rule never overrides its preview. */
export function RulesUpTo(rules, rule)
{
    const index = rules.indexOf(rule);
    return index < 0
        ? rules
        : rules.slice(0, index + 1);
}

// The selected entry when it is one of the rules; other Combat feel entries (Hit sizes) are not.
function selectedRule(context)
{
    const rules = rulesOf(context);
    const rule = context.entry.Read();
    if (rules.indexOf(rule) === NOT_FOUND)
    {
        context.setStatus(words.notRule, true);
        return null;
    }
    return rule;
}

async function previewRule(context)
{
    const rule = selectedRule(context);
    if (!rule)
    {
        return;
    }
    await context.store.Load(files.catalog);
    revealEffects();
    const player = await waitForPlayer();
    if (!player)
    {
        context.setStatus(words.noPreview, true);
        return;
    }
    const catalog = context.store.Root(files.catalog)[keys.catalogPath];
    const result = await player(RulesUpTo(rulesOf(context), rule), hitFor(rule), catalog);
    const blocks = result.played.join(words.joiner) || words.noBlocks;
    const gated = result.gated.length
        ? FillTemplate(words.gated, { blocks: result.gated.join(words.joiner) })
        : '';
    context.setStatus(`${FillTemplate(words.played, {
        id: rule[keys.id],
        blocks,
    })}${gated}`);
}

function uniqueId(rules, base)
{
    const taken = new Set(rules.map((rule) => rule[keys.id]));
    let copy = FIRST_COPY;
    let candidate = `${base}${words.copyWord ?? config.copyWord}`;
    while (taken.has(candidate))
    {
        copy += 1;
        candidate = `${base}${config.copyWord}${copy}`;
    }
    return candidate;
}

function duplicateRule(context)
{
    const rule = selectedRule(context);
    if (!rule)
    {
        return undefined;
    }
    const rules = rulesOf(context);
    const copy = structuredClone(rule);
    copy[keys.id] = uniqueId(rules, rule[keys.id]);
    rules.splice(rules.indexOf(rule) + 1, 0, copy);
    context.store.MarkChanged(files.rules);
    context.setStatus(FillTemplate(words.duplicated, {
        id: copy[keys.id],
        from: rule[keys.id],
    }));
    return context.reload();
}

function moveRule(context, direction, wordKey)
{
    const rules = rulesOf(context);
    const rule = context.entry.Read();
    const from = rules.indexOf(rule);
    const to = from + direction;
    const id = rule[keys.id];
    if (from === NOT_FOUND || to < 0 || to >= rules.length)
    {
        context.setStatus(FillTemplate(words.edge, {
            id,
            edge: words.edges[wordKey],
        }));
        return undefined;
    }
    [rules[from], rules[to]] = [rules[to], rules[from]];
    context.store.MarkChanged(files.rules);
    context.setStatus(FillTemplate(words.moved, {
        id,
        direction: words.directions[wordKey],
    }));
    return context.reload();
}

/** Registers the Combat feel buttons' handlers. */
export function RegisterHitReactionActions()
{
    RegisterSectionAction(handlers.preview, previewRule);
    RegisterSectionAction(handlers.duplicate, duplicateRule);
    RegisterSectionAction(handlers.moveUp, (context) => moveRule(context, step.up, UP_WORD));
    RegisterSectionAction(handlers.moveDown, (context) => moveRule(context, step.down, DOWN_WORD));
}
