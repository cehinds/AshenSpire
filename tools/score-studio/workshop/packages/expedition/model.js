import { Named, Record } from '../../../../../engine/core/projects/settings.js';
import { Simulation, Validate as ResourceProblems } from '../resources/model.js';
import table from './expedition.json' with { type: 'json' };

const {
    words,
    stages,
    spaces,
} = table;
const integer = Number.isSafeInteger;
const list = entries => Array.isArray(entries) && entries.length > 0;
const named = row => Record(row) && Named(row.name) && Named(row.story);

function validClass(role, resources)
{
    const row = resources.get(role?.resource);
    return named(role) && row && integer(role.bonus) && integer(role.start)
        && role.start >= row.min && role.start <= row.max;
}

function validChoice(choice, resources)
{
    const row = resources.get(choice?.resource);
    return Record(choice) && Named(choice.label) && Named(choice.result)
        && row && integer(choice.action) && choice.action >= 0
        && choice.action < row.actions.length;
}

function validStage(stage, resources)
{
    return Record(stage) && Named(stage.title) && Named(stage.story)
        && list(stage.choices) && stage.choices.every(choice => validChoice(choice, resources));
}

/**
 * Checks cross-references after Resource Lab has validated the shared action vocabulary.
 * @param {object} context Compiled Workshop settings.
 * @returns {string[]} Diagnostics for the inspector and project loader.
 */
export function JourneyProblems({ settings })
{
    const { rules } = settings;
    if (!Record(rules) || !list(rules.classes) || !list(rules.stages))
    {
        return [words.invalid];
    }
    const problems = ResourceProblems({ settings: rules });
    if (problems.length)
    {
        return problems;
    }
    const resources = new Map(rules.definitions.map(row => [row.id, row]));
    const names = new Set();
    for (const role of rules.classes)
    {
        if (!validClass(role, resources) || names.has(role.name.trim().toLowerCase()))
        {
            problems.push(words.classIssue);
            break;
        }
        names.add(role.name.trim().toLowerCase());
    }
    for (const stage of rules.stages)
    {
        if (!validStage(stage, resources))
        {
            problems.push([stage?.title, words.sceneIssue].filter(Named).join(spaces.dot));
        }
    }
    return problems;
}

function initial(settings, role)
{
    const { definitions } = settings.rules;
    const supplies = definitions.map(row => [
        row.id,
        row.id === role.resource
            ? role.start
            : row.start,
    ]);
    return {
        role,
        balances: new Map(supplies),
        score: 0,
        position: 0,
        log: [],
    };
}

// A quotation runs the same resource transaction as Resource Lab against an isolated snapshot.
function quote(
    state,
    definition,
    choice,
)
{
    const action = definition.actions[choice.action];
    const definitions = [...state.balances].map(([id, start]) => ({ id, start }));
    const simulation = Simulation({ definitions, history: table.history });
    const before = state.balances.get(definition.id);
    const trace = simulation.use(definition, action);
    const next = simulation.read(definition);
    const bonus = state.role.resource === definition.id
        ? state.role.bonus
        : 0;
    const points = simulation.score() + bonus;
    const safe = integer(points) && integer(state.score + points);
    return {
        label: choice.label,
        result: choice.result,
        resource: definition.id,
        name: definition.name,
        enabled: next !== before && safe,
        trace: safe
            ? trace
            : words.safe,
        next,
        delta: next - before,
        points,
        bonus,
    };
}

function options(state, rules)
{
    const stage = rules.stages[state.position];
    const resources = new Map(rules.definitions.map(row => [row.id, row]));
    return stage.choices.map(choice =>
        quote(
            state,
            resources.get(choice.resource),
            choice,
        )
    );
}

function snapshot(state, settings)
{
    const { rules, goal } = settings;
    if (!state)
    {
        return { phase: stages.choose, roles: rules.classes };
    }
    const stage = rules.stages[state.position];
    if (!stage)
    {
        const phase = state.score >= goal
            ? stages.victory
            : stages.lost;
        return { ...state, phase };
    }
    const choices = options(state, rules);
    const phase = choices.some(item => item.enabled)
        ? stages.active
        : stages.stuck;
    return {
        ...state,
        stage,
        choices,
        phase,
    };
}

/**
 * Creates a deterministic journey whose transitions remain private to one preview or player.
 * @param {object} settings Validated Expedition settings.
 * @returns {object} Class selection, choices, restart and detached read operations.
 */
export function Journey(settings)
{
    const game = structuredClone(settings);
    let state;
    function choose(index)
    {
        const current = snapshot(state, game);
        const choice = current.choices?.[index];
        if (current.phase !== stages.active || !choice?.enabled)
        {
            return false;
        }
        state.balances.set(choice.resource, choice.next);
        state.score += choice.points;
        state.log.push(choice);
        state.position++;
        return true;
    }
    return {
        read: () => structuredClone(snapshot(state, game)),
        select(index)
        {
            const role = game.rules.classes[index];
            if (state || !role)
            {
                return false;
            }
            state = initial(game, role);
            return true;
        },
        choose,
        restart()
        {
            state = null;
        },
    };
}
