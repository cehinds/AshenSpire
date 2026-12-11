// AshenSpire's game commands for the headless host: one live fight, shown to the host as JSON.
import settings from '../../games/ashenspire/host/headless.json' with { type: 'json' };
import { CommandMessage } from '../../engine/commands/schemaCheck.js';
import { ReadPath } from '../../engine/runtime/statePaths.js';
import { contentBundle } from '../content/index.js';
import * as Profile from '../model/gameProfile.js';
import { cardTargetPlan } from '../model/cardTargets.js';
import { createRegistries } from '../model/registries.js';
import { createIdGen, createRunState } from '../model/state.js';
import { cardChoicePlan, cardNeedsEnemyTargetNow, dispatch } from '../engine/combat.js';
import { resolveCombatCard } from '../engine/combatExpansion.js';
import { createRng } from '../engine/rng.js';
import { createRunCombat } from '../engine/runCombat.js';

const MESSAGES = settings.messages;

function loadRegistries()
{
    const profile = Profile.resolveGameProfile(settings.profileId);
    const content = Profile.applyGameProfileToContent(
        contentBundle,
        profile,
    );

    return Profile.bindGameProfileRegistries(
        createRegistries(content),
        profile,
    );
}

function indexMessage(template, index)
{
    return CommandMessage(
        template,
        {
            [settings.tokens.index]: index,
        },
    );
}

function pickFields(source, fieldNames)
{
    return Object.fromEntries(fieldNames.map((fieldName) =>
    {
        return [fieldName, source?.[fieldName] ?? null];
    }));
}

const PROJECTORS = {
    pick: (value, fieldNames) =>
    {
        return pickFields(value, fieldNames);
    },
    each: (value, fieldNames) =>
    {
        return (value ?? []).map((entry) =>
        {
            return pickFields(entry, fieldNames);
        });
    },
    sizes: (value) =>
    {
        return Object.fromEntries(
            Object.entries(value ?? {}).map(([listName, list]) =>
            {
                return [listName, list.length];
            }),
        );
    },
};

function projectField(combat, fieldSpec)
{
    const value = ReadPath(combat, fieldSpec.path);
    const projectorName = Object.keys(PROJECTORS).find((name) =>
    {
        return name in fieldSpec;
    });

    if (!projectorName)
    {
        return value ?? null;
    }

    return PROJECTORS[projectorName](
        value,
        fieldSpec[projectorName],
    );
}

function projectState(session)
{
    if (!session.combat)
    {
        return {
            [settings.stateKey]: null,
        };
    }

    const fields = Object.entries(settings.projection.fields).map(([name, fieldSpec]) =>
    {
        return [name, projectField(session.combat, fieldSpec)];
    });

    return {
        [settings.stateKey]: Object.fromEntries(fields),
    };
}

function requireCombat(session)
{
    if (!session.combat)
    {
        throw new Error(MESSAGES.noFight);
    }

    return session.combat;
}

function livingTarget(combat, targetIndex)
{
    const living = combat.enemies.filter((enemy) =>
    {
        return enemy.alive;
    });
    const target = living[targetIndex];

    if (!target)
    {
        throw new Error(indexMessage(
            MESSAGES.noTarget,
            targetIndex,
        ));
    }

    return target;
}

function handCard(combat, handIndex)
{
    const card = ReadPath(combat, settings.handPile)[handIndex];

    if (!card)
    {
        throw new Error(indexMessage(
            MESSAGES.noCard,
            handIndex,
        ));
    }

    return card;
}

// A card aimed at enemies takes the living one at targetIndex; any other card takes no target.
function cardTargetId(
    combat,
    card,
    targetIndex,
)
{
    const definition = resolveCombatCard(
        combat,
        card,
    );
    const plan = cardTargetPlan(
        definition,
        combat.player.id,
        combat.enemies,
    );
    const aimsAtEnemy = plan.mode === settings.enemyTargetMode
        || cardNeedsEnemyTargetNow(
            combat,
            card.instanceId,
        );

    if (!aimsAtEnemy)
    {
        return undefined;
    }

    return livingTarget(
        combat,
        targetIndex,
    ).id;
}

function startCombat(session, params)
{
    const run = createRunState({
        seed: session.seed,
        classId: params.classId,
        registries: session.registries,
        combatExpansionVersion: settings.combatExpansionVersion,
    });

    run._id = createIdGen(settings.runIdPrefix);
    session.combat = createRunCombat({
        registries: session.registries,
        rng: createRng(session.seed),
        run,
        enemyIds: params.enemyIds,
    });

    return {
        turn: session.combat.turn,
    };
}

function playCard(session, params)
{
    const combat = requireCombat(session);
    const card = handCard(
        combat,
        params.handIndex,
    );
    const targetId = cardTargetId(
        combat,
        card,
        params.targetIndex ?? settings.defaultTargetIndex,
    );
    const choicePlan = cardChoicePlan(
        combat,
        card.instanceId,
    );
    const firstChoice = choicePlan?.options[0];

    dispatch(
        combat,
        {
            type: settings.actions.playCard,
            cardInstanceId: card.instanceId,
            targetId,
            choice: firstChoice?.id,
        },
    );

    return {
        cardId: card[settings.cardIdKey],
    };
}

function endTurn(session)
{
    const combat = requireCombat(session);

    dispatch(
        combat,
        {
            type: settings.actions.endTurn,
        },
    );

    return {
        turn: combat.turn,
    };
}

// Each handler runs on the live session, then hands the bus the fight's JSON projection.
function boundHandler(session, run)
{
    return (params) =>
    {
        const result = run(
            session,
            params,
        );

        return {
            result,
            state: projectState(session),
        };
    };
}

/**
 * Makes AshenSpire's headless command handlers over one live session.
 * @param {object} options seed: the run and fight seed.
 * @returns {{ handlers: object, state: object }} Handlers by name, and the starting host state.
 */
export function CreateHostHandlers(options)
{
    const session = {
        seed: options.seed,
        registries: loadRegistries(),
        combat: null,
    };
    const handlers = Object.fromEntries(
        Object.entries({
            startCombat,
            playCard,
            endTurn,
        }).map(([name, run]) =>
        {
            return [name, boundHandler(session, run)];
        }),
    );

    return {
        handlers,
        state: projectState(session),
    };
}
