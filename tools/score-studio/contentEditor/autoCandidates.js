// Candidate names and descriptions for a tag, built from its own content through templates in
// config. Each call gives a value not given before; once they run out the cycle starts over.
import config from './autoField.json' with { type: 'json' };
import { NamingSeed, PickNamingWord } from '../../../src/model/namingPools.js';

const TOKEN_PATTERN = /\{([a-zA-Z0-9]+)\}/g;
const ID_SPLIT = /[:.]/;
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g;
const WORD_GAP = config.wordGap;
const REPEATED_WORD = /\b(\w+) \1\b/i;
const FIRST_MEMBER = 0;
const SECOND_MEMBER = 1;
const POOL_KEY = config.poolKey;
const SECOND_POOL_KEY = config.secondPoolKey;

function capitalised(word)
{
    return word.charAt(FIRST_MEMBER).toUpperCase() + word.slice(SECOND_MEMBER);
}

/** A readable word group from a tag id or effect id: "maneuver:defendNow" gives "Defend Now". */
export function HumanizeId(id)
{
    const tail = String(id ?? '').split(ID_SPLIT).filter(Boolean).at(-1) ?? '';
    return tail
        .replace(CAMEL_BOUNDARY, (match, before, after) => before + WORD_GAP + after)
        .split(WORD_GAP)
        .filter(Boolean)
        .map(capitalised)
        .join(WORD_GAP);
}

function effectWord(effect)
{
    if (String(effect) === effect)
    {
        return effect;
    }
    return HumanizeId(effect?.status || effect?.op);
}

function triggerWord(trigger)
{
    return HumanizeId(trigger?.event || trigger?.when?.event || trigger?.on || trigger?.id);
}

/** The words a template may use, read from the draft tag; `roll` moves the pool words. */
export function TagTokens({
    draft,
    category,
    settings,
    roll,
    seedId,
})
{
    const members = (draft.relatedTags ?? draft.members ?? []).map(HumanizeId).filter(Boolean);
    const effects = (draft.effects ?? []).map(effectWord).filter(Boolean);
    const triggers = (draft.triggers ?? []).map(triggerWord).filter(Boolean);
    const seed = NamingSeed(seedId, roll);
    return {
        member1: members[FIRST_MEMBER],
        member2: members[SECOND_MEMBER],
        members: members.join(settings.listSeparator),
        effect: effects[FIRST_MEMBER],
        effects: effects.join(settings.listSeparator),
        trigger: triggers[FIRST_MEMBER],
        category: HumanizeId(category),
        word: PickNamingWord(settings.pool, seed, POOL_KEY),
        word2: PickNamingWord(settings.pool, seed, SECOND_POOL_KEY),
    };
}

// A template with a word the tag has no value for is skipped, not shown with a hole.
function fillTemplate(template, tokens)
{
    let complete = true;
    const text = template.replace(TOKEN_PATTERN, (match, name) =>
    {
        const value = tokens[name];
        if (!value)
        {
            complete = false;
        }
        return value ?? '';
    });
    const shown = text.trim();
    return complete && !REPEATED_WORD.test(shown)
        ? shown
        : '';
}

export class CandidateSource
{
    constructor({
        templates,
        tokensAt,
        maxTries,
    })
    {
        this.templates = templates;
        this.tokensAt = tokensAt;
        this.maxTries = maxTries;
        this.used = new Set();
        this.roll = 0;
    }

    Attempt()
    {
        const template = this.templates[this.roll % this.templates.length];
        const text = fillTemplate(template, this.tokensAt(this.roll));
        this.roll += 1;
        return text;
    }

    Fresh()
    {
        for (let tries = 0; tries < this.maxTries; tries += 1)
        {
            const text = this.Attempt();
            if (text && !this.used.has(text))
            {
                return text;
            }
        }
        return '';
    }

    /** A value not given before; when every one is used the cycle starts again. */
    Next()
    {
        const text = this.Fresh();
        if (text)
        {
            this.used.add(text);
            return text;
        }
        this.used.clear();
        const again = this.Fresh();
        this.used.add(again);
        return again;
    }
}
