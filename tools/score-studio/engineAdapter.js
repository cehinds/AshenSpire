// The one place Score Studio calls the engine. Each call goes to the engine its switch routes to
// (engineAdapter.json); every route reaches the legacy engine in src/engine for now.
// With commands.contract v2 each call runs as a command on the bus (engineCommands.json).
import config from './engineAdapter.json' with { type: 'json' };
import engineCommands from './engineCommands.json' with { type: 'json' };
import {
    CreateBus,
    Dispatch as DispatchCommand,
} from '../../engine/commands/bus.mjs';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import {
    cardPlayCosts,
    dispatch,
    previewCard,
} from '../../src/engine/combat.js';
import { ActionAmount as actionAmount } from '../../src/engine/attributeTriggers.js';
import {
    RollDynamicCombatRewards as rollDynamicCombatRewards,
} from '../../src/engine/encounters.js';
import {
    CalibrateDifficultyCurveWithCombat as calibrateDifficultyCurveWithCombat,
    ResolveCalibrationConfig as resolveCalibrationConfig,
} from '../../src/engine/crCalibration.js';
import { SwitchValue } from './studio/workspace/settings/studioSwitches.js';

export {
    ATTRIBUTE_TRIGGER_EVENTS,
    ATTRIBUTE_TRIGGER_OPS,
} from '../../src/engine/attributeTriggers.js';
export { FillTemplate } from '../../src/model/textTemplate.js';
export { HitReactionIssues } from '../../src/model/hitReaction.js';

const ENGINES = {
    legacy: {
        createRng,
        createRunCombat,
        cardPlayCosts,
        dispatch,
        previewCard,
        actionAmount,
        rollDynamicCombatRewards,
        calibrateDifficultyCurveWithCombat,
        resolveCalibrationConfig,
    },
};

function noRoute(value)
{
    return new Error(config.message.noRoute
        .replace(config.tokens.key, config.switch)
        .replace(config.tokens.value, String(value)));
}

function engine()
{
    const value = SwitchValue(config.switch);
    const selected = ENGINES[config.routes[value]];
    if (!selected)
    {
        throw noRoute(value);
    }
    return selected;
}

const HANDLER = Object.fromEntries(Object.keys(ENGINES.legacy).map((name) =>
{
    return [
        name,
        name,
    ];
}));

const COMMAND_BY_HANDLER = Object.fromEntries(
    Object.entries(engineCommands.commands).map(([commandId, entry]) =>
    {
        return [
            entry.handler,
            commandId,
        ];
    }),
);

let commandBus = null;

function callEngine(handlerName, args)
{
    return engine()[handlerName](...args);
}

function busHandlers()
{
    return Object.fromEntries(Object.keys(HANDLER).map((handlerName) =>
    {
        const handler = (params) =>
        {
            return {
                result: callEngine(
                    handlerName,
                    params.args,
                ),
            };
        };

        return [
            handlerName,
            handler,
        ];
    }));
}

// Engine arguments are live objects, so the bus logs calls without hashing their params.
function bus()
{
    commandBus ??= CreateBus({
        registry: engineCommands,
        handlers: busHandlers(),
        mode: config.bus.mode,
        hashParams: config.bus.hashParams,
        logLimit: config.bus.logLimit,
    });

    return commandBus;
}

function callOnBus(handlerName, args)
{
    const outcome = DispatchCommand(
        bus(),
        COMMAND_BY_HANDLER[handlerName],
        { args },
    );

    if (!outcome.ok)
    {
        throw new Error(outcome.error);
    }

    return outcome.result;
}

// One routed call: the engine and the command contract are read at call time, so switches
// loaded at boot apply.
function routed(handlerName)
{
    return (...args) =>
    {
        const onBus = SwitchValue(config.bus.switch) === config.bus.contract;

        return onBus
            ? callOnBus(
                handlerName,
                args,
            )
            : callEngine(
                handlerName,
                args,
            );
    };
}

/**
 * The command bus Studio's engine calls run on with commands.contract v2.
 * @returns {object} The bus (engine/commands/bus.mjs).
 */
export function EngineCommandBus()
{
    return bus();
}

/** Seeded random streams (src/engine/rng.js createRng). */
export const CreateRng = routed(HANDLER.createRng);

/** A combat for a run (src/engine/runCombat.js createRunCombat). */
export const CreateRunCombat = routed(HANDLER.createRunCombat);

/** Plays one intent in a combat (src/engine/combat.js dispatch). */
export const Dispatch = routed(HANDLER.dispatch);

/** What playing a card costs (src/engine/combat.js cardPlayCosts). */
export const CardPlayCosts = routed(HANDLER.cardPlayCosts);

/** What a card would do if played now (src/engine/combat.js previewCard). */
export const PreviewCard = routed(HANDLER.previewCard);

/** A trigger action's amount for an attribute value (src/engine/attributeTriggers.js). */
export const ActionAmount = routed(HANDLER.actionAmount);

/** Rolls a combat's rewards (src/engine/encounters.js RollDynamicCombatRewards). */
export const RollDynamicCombatRewards = routed(HANDLER.rollDynamicCombatRewards);

/** Fits the difficulty curve with real fights (src/engine/crCalibration.js). */
export const CalibrateDifficultyCurveWithCombat = routed(
    HANDLER.calibrateDifficultyCurveWithCombat,
);

/** The calibration config with overrides laid over it (src/engine/crCalibration.js). */
export const ResolveCalibrationConfig = routed(HANDLER.resolveCalibrationConfig);
