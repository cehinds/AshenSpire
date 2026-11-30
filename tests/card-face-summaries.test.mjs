import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { applyCardTraits } from '../src/content/traitProjection.js';
import { applyCombatExpansionCard } from '../src/content/combatExpansionCards.js';
import { renderCard } from '../src/ui/components/card.js';
import { playingCardDefinition, staticCardTokens } from '../src/model/playingCard.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';
import { cardFaceProjection, statusApplied, statusNamed } from '../src/model/cardFaceProjection.js';
import { spellDefenseSplit } from '../src/model/spellDefense.js';
import { tokenRe } from '../src/model/validate.js';
import { withKitDom } from './helpers/dom.mjs';

// Owner, 2026-11-01: "inspect full effect shouldn't be there all the time". A face that cannot say its
// effect in five-word clauses carries the card's authored `faceTemplate` instead of the Inspect cue.
const CUE = 'Inspect full effect';
const wordsIn = text => text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
// Owner, 2026-11-17: the face box holds four lines of 20-25 characters, and Reframe reads "Change 1 card's stance to
// Smash this combat." A face line is five words or fewer, or one summary line that fills at most two box lines.
const FACE_LINE_SHORT = line => wordsIn(line) <= 5 || line.length <= 2 * 25;

// Every face line the real card renderer prints, as plain text.
function facesOf(dom, registries, ref, rules)
{
    const proto = Object.getPrototypeOf(dom.document.body),
        descriptor = Object.getOwnPropertyDescriptor(proto, 'innerHTML'),
        markup = new WeakMap();
    Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        set(value)
        {
            markup.set(this, value);
            descriptor.set.call(this, value);
        },
    });
    try
    {
        const el = renderCard(registries, ref, { inspection: false, rules });
        return (markup.get(el) || '').split('<span class="face-line"').slice(1)
            .map(part =>
                part.slice(part.indexOf('>') + 1).split(/<template|<\/div>/)[0].replace(
                    /<span data-face-fallback[\s\S]*/,
                    '',
                ).replace(/<[^>]+>/g, '').trim()
            );
    }
    finally
    {
        delete proto.innerHTML;
        Object.defineProperty(proto, 'innerHTML', descriptor);
    }
}

const profiles = async () =>
{
    const { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } =
        await import('../src/model/gameProfile.js');
    const core = resolveGameProfile('core');
    return [
        {
            name: 'default',
            registries: createRegistries(contentBundle),
            rules: { combatExpansionVersion: 2 },
        },
        {
            name: 'core',
            registries: bindGameProfileRegistries(
                createRegistries(applyGameProfileToContent(contentBundle, core)),
                core,
            ),
            rules: { combatExpansionVersion: 2, gameProfile: core },
        },
    ];
};

test('no card face in the registry shows the Inspect placeholder', async () =>
{
    for (const { name, registries, rules } of await profiles())
    {
        withKitDom(dom =>
        {
            let checked = 0;
            for (const card of registries.cards.all())
            {
                for (
                    const extra of [{}, { upgraded: true }, { abilityRank: 1 }, { abilityRank: 5 }]
                )
                {
                    const lines = facesOf(dom, registries, { cardId: card.id, ...extra }, rules),
                        label = `${name}: ${card.id} ${JSON.stringify(extra)}`;
                    assert.ok(
                        lines.length >= 1 && lines.length <= 3,
                        `${label}: ${lines.join(' | ')}`,
                    );
                    assert.ok(
                        lines.every(line => !line.includes(CUE) && !/[{}]/.test(line)),
                        `${label}: ${lines.join(' | ')}`,
                    );
                    if (
                        !(card.id === 'backstep' && extra.abilityRank === 5)
                        && card.id !== 'core.hitAndRun'
                    )
                    {
                        assert.ok(
                            lines.every(FACE_LINE_SHORT),
                            `${label}: a face line longer than five words or two box lines in ${
                                lines.join(' | ')
                            }`,
                        ); // rogue Backstep gained Exhaust (owner 2026-11-19); its rank-5 extras make one line long
                    }
                    checked++;
                }
            }
            assert.ok(checked >= registries.cards.all().length * 4);
        });
    }
});

test('Nightstep keeps its effects and both per-family caps on the compact face', async () =>
{
    for (const { registries, rules } of await profiles())
    {
        withKitDom(dom =>
        {
            const ref = { cardId: 'progression-nightstep', abilityRank: 5 };
            assert.deepEqual(facesOf(dom, registries, ref, rules), [
                '+1 Block once per family/turn.',
                'Evade 2, +1 INT (turn).',
                'Draw 1 once per family/turn.',
            ]);
            const def = playingCardDefinition(registries, ref, { rules });
            const detail = cardFaceLines(def, null, registries, rules).map((line) => line.html)
                .join(' ');
            assert.equal(detail.match(/once per turn per family/g)?.length, 2);
            assert.match(detail, /INT this turn/);
        });
    }
});

test('a face says the effect after a selection prompt, never the prompt alone', () =>
    withKitDom(dom =>
    {
        // Owner, 2026-11-17: Reframe's face said only "Choose a hand card." while its rules change that card's stance.
        const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
        assert.deepEqual(facesOf(dom, reg, { cardId: 'base.modify-card-stance' }, rules), [
            "Change 1 card's stance to Smash this combat.",
        ]);
        assert.deepEqual(facesOf(dom, reg, { cardId: 'base.modify-card-range' }, rules), [
            "Change 1 card's range to Reach this combat.",
        ]);
        // A plain second sentence too long for a clause no longer vanishes behind a short first one.
        assert.deepEqual(facesOf(dom, reg, { cardId: 'base.hide-cards' }, rules), [
            'Gain 2 Conceal.',
            'Hide that many cards.',
            'For that many turns.',
        ]);
        assert.deepEqual(facesOf(dom, reg, { cardId: 'mindSpike' }, rules), [
            'Deal 5 damage.',
            'Target becomes Confused.',
        ]);
    }));

test('Foresight draws and Exile Recovery says what it returns', () => withKitDom(dom =>
{
    const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
    assert.deepEqual(facesOf(dom, reg, { cardId: 'base.foresight' }, rules), ['Draw 3.']); // #2936: Foresight draws 3, no status
    assert.deepEqual(facesOf(dom, reg, { cardId: 'base.recover-exile' }, rules), [
        'Return 1 exhausted card.',
    ]);
    assert.deepEqual(facesOf(dom, reg, { cardId: 'base.greased' }, rules), ['Apply Greased 3.']);
}));

test('an authored face keeps a downside the card pays and carries every rank', () =>
    withKitDom(dom =>
    {
        const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
        const lines = facesOf(dom, reg, { cardId: 'warSurgeon' }, rules);
        assert.ok(lines.some(line => /Exhaust/.test(line)), lines.join(' | '));
        assert.ok(lines.some(line => /Heal/.test(line)), lines.join(' | '));
        assert.ok(
            facesOf(dom, reg, { cardId: 'kickOff', abilityRank: 5 }, rules).every(line =>
                !line.includes(CUE)
            ),
        );
    }));

test('a summary that replaces the cue keeps every downside the computed face reserved', () =>
    withKitDom(dom =>
    {
        const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
        const silent = facesOf(
            dom,
            reg,
            { cardId: 'progression-silent-exchange', abilityRank: 4 },
            rules,
        );
        assert.ok(silent.some(line => /discard/i.test(line)), silent.join(' | '));
        const norm = text => text.replace(/<[^>]+>/g, '').replace(/[.\s]+$/g, '').trim();
        let kept = 0;
        for (const card of reg.cards.all())
        {
            for (
                const extra of [
                    {},
                    { upgraded: true },
                    { abilityRank: 1 },
                    { abilityRank: 4 },
                    { abilityRank: 5 },
                ]
            )
            {
                const def = playingCardDefinition(reg, { cardId: card.id, ...extra }, { rules });
                const tokens = staticCardTokens(def);
                const authoredHtml = def.textTemplate.replace(tokenRe(), (m, k) => tokens[k] ?? m);
                const computed = cardFaceProjection(
                    { ...def, faceTemplate: undefined },
                    {
                        lines: card.id.startsWith('base.') ? null : cardFaceLines(def, null, reg),
                        authoredHtml,
                        registries: reg,
                        effects: def.effects,
                    },
                );
                const reserved = computed.clauses.filter(clause =>
                    clause.downside && clause.kind !== 'detail'
                );
                if (!reserved.length || !computed.clauses.some(clause => clause.kind === 'detail'))
                {
                    continue;
                }
                const face = facesOf(dom, reg, { cardId: card.id, ...extra }, rules);
                for (const clause of reserved)
                {
                    assert.ok(
                        face.some(line =>
                            norm(line).includes(norm(clause.html).replace(/ card\(s\)/, ''))
                        ),
                        `${card.id} ${JSON.stringify(extra)}: lost "${norm(clause.html)}" in ${
                            face.join(' | ')
                        }`,
                    );
                    kept++;
                }
                assert.ok(
                    face.length <= 3 && face.every(line => wordsIn(line) <= 5),
                    `${card.id}: ${face.join(' | ')}`,
                );
            }
        }
        assert.ok(kept > 0);
    }));

test('an upgraded card summary never states a base-only number', () => withKitDom(dom =>
{
    const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
    const up = id => facesOf(dom, reg, { cardId: id, upgraded: true }, rules).join(' | ');
    assert.match(up('crimsonRite'), /Heal 3 per Stamina spent/);
    assert.doesNotMatch(up('blightNova'), /twice|\b2\b/);
    assert.doesNotMatch(up('warSurgeon'), /per 4/);
    for (const abilityRank of [4, 5])
    {
        const face = facesOf(
            dom,
            reg,
            { cardId: 'progression-silent-exchange', abilityRank },
            rules,
        );
        assert.ok(
            face.some(line => /discard/i.test(line)),
            `rank ${abilityRank}: ${face.join(' | ')}`,
        );
    }
}));

test('a summary that does not name a payment the face could not carry leaves the real rules text', () =>
{
    const lines = [
        { kind: 'cost', html: 'Pay 2 HP. Discard 1. Offer 1 HP' },
        { kind: 'damage', html: 'Inflict 9 Fire damage' },
    ];
    assert.deepEqual(
        cardFaceProjection({}, { lines, faceHtml: ['Deal 9 Fire damage'] }).clauses.map(line =>
            line.html
        ),
        ['Pay 2 HP. Discard 1. Offer 1 HP', 'Deal 9 Fire damage'],
    );
    // A summary that says the payments itself replaces the real text.
    const named = cardFaceProjection(
        {},
        { lines, faceHtml: ['Pay 2 HP, discard 1, offer 1 HP', 'Deal 9 Fire damage'] },
    );
    assert.ok(named.clauses.every(line => line.kind !== 'detail'));
});

test('a summary reads uneven hit damage from the preview, not the base number', () =>
    withKitDom(dom =>
    {
        const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
        const proto = Object.getPrototypeOf(dom.document.body),
            descriptor = Object.getOwnPropertyDescriptor(proto, 'innerHTML'),
            markup = new WeakMap();
        Object.defineProperty(proto, 'innerHTML', {
            configurable: true,
            set(value)
            {
                markup.set(this, value);
                descriptor.set.call(this, value);
            },
        });
        try
        {
            const preview = {
                combatExpansionVersion: 2,
                tokens: {},
                values: [],
                damageSequences: [{
                    amountToken: 'damage',
                    hitsToken: 'hits',
                    hitDamages: [1, 5],
                    totalDamage: 6,
                }],
            };
            const el = renderCard(
                reg,
                { cardId: 'arrowVolley' },
                { inspection: false, rules, preview },
            );
            const text = (markup.get(el) || '').split('<span class="face-line"').slice(1).map(
                part =>
                    part.slice(part.indexOf('>') + 1).split(/<template|<\/div>/)[0].replace(
                        /<span data-face-fallback[\s\S]*/,
                        '',
                    ).replace(/<[^>]+>/g, '').trim(),
            ).join(' | ');
            assert.doesNotMatch(text, /Inspect full effect/);
            assert.match(text, /1 \+ 5/, text);
            assert.doesNotMatch(text, /\b2\b.*times|×/, text);
        }
        finally
        {
            delete proto.innerHTML;
            Object.defineProperty(proto, 'innerHTML', descriptor);
        }
    }));

// Table: the summary never loses a qualifier the projected clauses carry (chance, payment, discard, uneven hits).
test('qualifier table: chance, payment, discard, hits and plain cards', () => withKitDom(dom =>
{
    const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
    const proto = Object.getPrototypeOf(dom.document.body),
        descriptor = Object.getOwnPropertyDescriptor(proto, 'innerHTML'),
        markup = new WeakMap();
    Object.defineProperty(proto, 'innerHTML', {
        configurable: true,
        set(value)
        {
            markup.set(this, value);
            descriptor.set.call(this, value);
        },
    });
    const face = (ref, preview) =>
    {
        const el = renderCard(reg, ref, {
            inspection: false,
            rules,
            ...(preview ? { preview } : {}),
        });
        return (markup.get(el) || '').split('<span class="face-line"').slice(1).map(part =>
            part.slice(part.indexOf('>') + 1).split(/<template|<\/div>/)[0].replace(
                /<span data-face-fallback[\s\S]*/,
                '',
            ).replace(/<[^>]+>/g, '').trim()
        ).join(' | ');
    };
    try
    {
        const live = cardId => ({
            combatExpansionVersion: 2,
            cost: 1,
            manaCost: 0,
            tokens: {},
            values: [],
            resolvedDefinition: applyCardTraits(
                applyCombatExpansionCard(resolveCard(reg, { cardId })),
            ),
        });
        const table = [
            [
                'Silent Exchange rank 4 keeps its discard',
                () => face({ cardId: 'progression-silent-exchange', abilityRank: 4 }),
                /discard/i,
            ],
            [
                'Silent Exchange rank 5 keeps its discard',
                () => face({ cardId: 'progression-silent-exchange', abilityRank: 5 }),
                /discard/i,
            ],
            [
                'Arrow Volley reads uneven hits',
                () =>
                    face(
                        { cardId: 'arrowVolley' },
                        {
                            combatExpansionVersion: 2,
                            tokens: {},
                            values: [],
                            damageSequences: [{
                                amountToken: 'damage',
                                hitsToken: 'hits',
                                hitDamages: [1, 5],
                                totalDamage: 6,
                            }],
                        },
                    ),
                /1 \+ 5/,
            ],
            [
                'a plain card still gets its summary',
                () => face({ cardId: 'base.foresight' }),
                /^Draw 3\.$/,
            ],
            [
                'another plain card still gets its summary',
                () => face({ cardId: 'base.recover-exile' }),
                /^Return 1 exhausted card\.$/,
            ],
        ];
        // Hex names both its debuffs with their chance; a face that would drop either line falls back to the cue instead.
        const hex = face({ cardId: 'hex' }, live('hex'));
        assert.match(hex, /Weak/, hex);
        assert.match(hex, /Vulnerable/, hex);
        assert.match(hex, /50% chance/, hex);
        const dream = face({ cardId: 'restfulDream' });
        assert.match(dream, /Vulnerable/, dream);
        assert.match(dream, /capped/, dream);
        for (const [name, run, expected] of table)
        {
            const text = run();
            assert.match(text, expected, `${name}: ${text}`);
            assert.doesNotMatch(text, /Inspect full effect/, name);
        }
    }
    finally
    {
        delete proto.innerHTML;
        Object.defineProperty(proto, 'innerHTML', descriptor);
    }
}));

// Census (owner review, 2026-11-01): a face that carries a summary keeps every cost, downside, consume, cap, chance,
// lock and "random" the full rules state, and never says "1 cards".
test('census: every summarized face keeps its qualifiers, in both profiles at every rank', async () =>
{
    const { QUALIFIERS, statusApplied, statusNamed } = await import(
        '../src/model/cardFaceProjection.js'
    );
    for (const { name, registries, rules } of await profiles())
    {
        withKitDom(dom =>
        {
            const proto = Object.getPrototypeOf(dom.document.body),
                descriptor = Object.getOwnPropertyDescriptor(proto, 'innerHTML'),
                markup = new WeakMap();
            Object.defineProperty(proto, 'innerHTML', {
                configurable: true,
                set(value)
                {
                    markup.set(this, value);
                    descriptor.set.call(this, value);
                },
            });
            try
            {
                let summarized = 0;
                for (const card of registries.cards.all())
                {
                    const variants = [
                        {},
                        { upgraded: true },
                        ...(card.gradeProfiles
                            ? [0, 1, 2, 3, 4, 5].map(abilityRank => ({ abilityRank }))
                            : []),
                        ...(card.legacyFace
                            ? [{ legacyAbility: true }, { legacyAbility: true, upgraded: true }]
                            : []),
                    ];
                    for (const extra of variants)
                    {
                        const ref = { cardId: card.id, ...extra },
                            label = `${name}: ${card.id} ${JSON.stringify(extra)}`;
                        const el = renderCard(registries, ref, { inspection: false, rules });
                        const face = (markup.get(el) || '').split('<span class="face-line"').slice(
                            1,
                        ).map(part =>
                            part.slice(part.indexOf('>') + 1).split(/<template|<\/div>/)[0].replace(
                                /<span data-face-fallback[\s\S]*/,
                                '',
                            ).replace(/<[^>]+>/g, '').trim()
                        ).join(' | ');
                        assert.doesNotMatch(face, /\b1 cards\b/i, label);
                        if (el.dataset.faceSummary !== 'true')
                        {
                            continue;
                        }
                        summarized++;
                        const def = playingCardDefinition(registries, ref, { rules }),
                            tokens = staticCardTokens(def, registries, rules);
                        const full = (def.textTemplate || '').replace(
                            tokenRe(),
                            (m, k) => tokens[k] ?? m,
                        ).replace(/<[^>]+>/g, '');
                        const shown = `${face} ${
                            (def.keywords || []).filter(word =>
                                ['exhaust', 'ethereal'].includes(word)
                            ).join(' ')
                        }`;
                        // A literal number on a summary can drift from the graded values: every digit must appear in the full text (a Barrier split into Block + Ward counts as its sum).
                        const spelled = full.replace(/\b(?:a|an|one)\b/gi, '1').replace(
                            /\b(?:twice|two)\b/gi,
                            '2',
                        ).replace(/\b(?:three)\b/gi, '3');
                        const chances = (def.effects || []).filter(e =>
                            e.chance !== undefined && e.chance < 100
                        ).map(e => String(e.chance)); // a chance comes from the card's own effect data
                        const growthNums = def.costGrowth
                            ? [def.costGrowth.stamina, def.costGrowth.mana, def.costGrowth.max ?? 3]
                                .filter(n => Number.isFinite(n) && n > 0)
                                .map(String)
                            : [];
                        const allowedNums = new Set([...chances, ...growthNums]);
                        for (
                            const n of face.replace(
                                /(\d+) Block, (\d+) Ward/g,
                                (m, x, y) => String(+x + +y),
                            ).match(/\d+/g) || []
                        )
                        {
                            if (!allowedNums.has(n))
                            {
                                assert.ok(
                                    new RegExp(`(^|\\D)${n}(\\D|$)`).test(spelled),
                                    `${label}: face "${face}" shows ${n}, absent from "${full}"`,
                                );
                            }
                        }
                        for (const status of registries.statuses.all())
                        {
                            if (statusApplied(full, status))
                            {
                                assert.ok(
                                    statusNamed(status, shown),
                                    `${label}: face "${face}" never names ${status.name} from "${full}"`,
                                );
                            }
                        }
                        for (const [kind, re, faceRe = re] of QUALIFIERS)
                        {
                            if (re.test(full))
                            {
                                assert.ok(
                                    faceRe.test(shown),
                                    `${label}: face "${face}" lost its ${kind} qualifier from "${full}"`,
                                );
                            }
                        }
                    }
                }
                assert.ok(summarized > 0, name);
            }
            finally
            {
                delete proto.innerHTML;
                Object.defineProperty(proto, 'innerHTML', descriptor);
            }
        });
    }
});

test('a summary keeps card identity so Sanctuary Cleanse reads Gain N Poise without a preview', () =>
    withKitDom(dom =>
    {
        const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
        const def = resolveCard(reg, { cardId: 'sanctuaryCleanse' });
        const lines = facesOf(dom, reg, { cardId: 'sanctuaryCleanse' }, rules);
        assert.ok(lines.includes('Gain 15 Poise.'), lines.join(' | '));
    }));

test('a status is named by its whole name or id, never by a stem of another word', async () =>
{
    const prepared = { id: 'prepared', name: 'Prepared' },
        charge = { id: 'starstoneCharge', name: 'Starstone Charge' };
    assert.ok(statusApplied('Gain 12 Block. Apply 1 prepared to yourself.', prepared));
    assert.ok(
        !statusNamed(prepared, 'gain 12 block. prepare melee counter.'),
        'Prepare Melee Counter is not Prepared',
    );
    assert.ok(statusNamed(prepared, 'gain 1 prepared.'));
    // Recipe text prints the id; a face may shorten a multi-word name to its leading words.
    assert.ok(statusApplied('Apply 1 starstoneCharge to yourself.', charge));
    assert.ok(!statusNamed(charge, 'deal 13 damage to all. apply 4 vulnerable to all.'));
    assert.ok(
        statusNamed(charge, 'gain starstone 1.') && statusNamed(charge, 'gain starstone charge.'),
    );
    const [def] = await profiles();
    withKitDom(dom =>
    {
        // Owner 2026-11-18: Force is physical, so Radiant Spray's computed face names its Blunt type; a face that has to drop an effect falls back to the authored summary, which keeps the Starstone gain at every rank.
        for (
            const ref of [
                { cardId: 'radiantSpray' },
                { cardId: 'radiantSpray', abilityRank: 4 },
                { cardId: 'radiantSpray', abilityRank: 5 },
            ]
        )
        {
            const lines = facesOf(dom, def.registries, ref, def.rules);
            assert.ok(
                lines.some(line => /starstone/i.test(line)),
                `${JSON.stringify(ref)}: ${lines.join(' | ')}`,
            );
        }
    });
});

test('Blight Bloom shows its 3-stack cap only under the expanded combat rules', () =>
    withKitDom(dom =>
    {
        const reg = createRegistries(contentBundle);
        for (const extra of [{}, { upgraded: true }])
        {
            const v1 = facesOf(dom, reg, { cardId: 'blightBloom', ...extra }, {}).join(' | '),
                v2 = facesOf(
                    dom,
                    reg,
                    { cardId: 'blightBloom', ...extra },
                    { combatExpansionVersion: 2 },
                ).join(' | ');
            assert.ok(
                /Double/.test(v1) && !/stops at|\[v2|Inspect/.test(v1),
                `v1 ${JSON.stringify(extra)}: ${v1}`,
            );
            if (!extra.upgraded)
            {
                assert.ok(/Double Blight, stops at 3/.test(v2), `v2: ${v2}`);
            }
        }
    }));

test('a legacy-resolved card never keeps the current card summary', () => withKitDom(dom =>
{
    const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
    const legacy = facesOf(dom, reg, { cardId: 'reclamation', legacyAbility: true }, rules).join(
        ' | ',
    );
    assert.doesNotMatch(legacy, /max 5/, legacy);
    assert.equal(
        resolveCard(reg, { cardId: 'reclamation', legacyAbility: true }).faceTemplate,
        undefined,
    );
}));

// W25-EvadeCards (owner review, 2026-11-15): the face of every old Evade card says "Evade N." itself, as Block says "N Block", rather than leaving it to the side tag.
test('every Evade card face says Evade N, at every upgrade and in both profiles', async () =>
{
    for (const { name, registries, rules } of await profiles())
    {
        withKitDom(dom =>
        {
            for (
                const cardId of [
                    'quickstep',
                    'dodgeRoll',
                    'evasiveGuard',
                    'backstep',
                    'core.backstep',
                    'acrobaticsRogue',
                    'shadowstep',
                    'crawlingShot',
                    'progression-nightstep',
                ]
            )
            {
                if (!registries.cards.has(cardId))
                {
                    continue;
                }
                for (const extra of [{}, { upgraded: true }])
                {
                    const face = facesOf(dom, registries, { cardId, ...extra }, rules);
                    assert.ok(
                        face.some(line => /\bEvade \d+\b/.test(line)),
                        `${name}: ${cardId} ${JSON.stringify(extra)}: ${face.join(' | ')}`,
                    );
                    assert.ok(
                        face.every(line => wordsIn(line) <= 5),
                        `${name}: ${cardId}: ${face.join(' | ')}`,
                    );
                }
            }
        });
    }
});

test('an upgraded Evade card reads its doubled stacks, never "2 per 1"', () => withKitDom(dom =>
{
    const reg = createRegistries(contentBundle), rules = { combatExpansionVersion: 2 };
    assert.match(
        facesOf(dom, reg, { cardId: 'dodgeRoll', upgraded: true }, rules).join(' | '),
        /Evade 2/,
    );
    assert.doesNotMatch(
        facesOf(dom, reg, { cardId: 'acrobaticsRogue', upgraded: true }, rules).join(' | '),
        /per 1/,
    );
}));

// W25-EvadeCards (owner review, 2026-11-15): the face shows every effect of the old Evade cards, not just Evade.
test('each Evade card face names every effect it has, in at most three short lines', async () =>
{
    // Owner ruling 2026-11-28: Quickstep stores its 1:1 Counter and Crawling Shot keeps its Studio 4.
    for (const { name, registries, rules } of await profiles())
    {
        withKitDom(dom =>
        {
            const expected = {
                quickstep: [/Counter 1|Return 1 damage/, /Evade 1/, /Draw 1/],
                dodgeRoll: [/Evade 1/, /Advance/, /Retreat/],
                evasiveGuard: [/Evade 1/, /2 Block/],
                backstep: [/Evade 1/, /Retreat/, /Prepared/],
                'core.backstep': [/Evade 1/, /Retreat/, /Prepared/],
                acrobaticsRogue: [/Evade 1/, /\+1 DEX this turn/, /Draw 2/, /[Dd]iscard 1/],
                shadowstep: [/Evade 2/, /Advance/, /Prepared/],
                crawlingShot: [/4 Piercing damage/, /Evade 1/, /Retreat/],
                'progression-nightstep': [/\+1 INT this turn/, /Evade 2/],
            };
            for (const [cardId, patterns] of Object.entries(expected))
            {
                if (!registries.cards.has(cardId))
                {
                    continue;
                }
                const face = facesOf(dom, registries, { cardId }, rules), joined = face.join(' | ');
                assert.ok(
                    face.length <= 3 && face.every(line => wordsIn(line) <= 5),
                    `${name}: ${cardId}: ${joined}`,
                );
                for (const pattern of patterns)
                {
                    assert.ok(
                        pattern.test(joined),
                        `${name}: ${cardId} lost ${pattern}: ${joined}`,
                    );
                }
            }
        });
    }
});
