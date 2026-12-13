import { DomTag } from '../../../studio/kit/dom.js';
import { Button, El } from '../../dom.js';
import { Signed } from '../resources/model.js';
import { EditJourney } from './editor.js';
import { Journey, JourneyProblems } from './model.js';
import config from './expedition.json' with { type: 'json' };

const {
    words,
    stages,
    style,
    spaces,
    classes,
} = config;
const box = name => El(DomTag.Div, name);
const hint = text =>
    El(
        DomTag.Span,
        classes.detail,
        text,
    );
const line = parts => parts.join(spaces.space);
const heading = name =>
    El(
        DomTag.Heading3,
        classes.heading,
        name,
    );
const story = text =>
    El(
        DomTag.Paragraph,
        classes.story,
        text,
    );

function panel(view)
{
    const { world } = view;
    const art = box(classes.sky);
    art.append(
        box(classes.sun),
        box(classes.cloud),
        box(classes.island),
    );
    const hero = box(classes.hero);
    hero.append(
        art,
        El(
            DomTag.Span,
            classes.eyebrow,
            world.region,
        ),
        El(
            DomTag.Heading3,
            classes.title,
            world.title,
        ),
        hint(line([
            words.finish,
            view.settings.goal,
            world.currency,
        ])),
    );
    return hero;
}

function selectClass(view, state)
{
    const list = box(classes.cards);
    state.roles.forEach((role, index) =>
    {
        const pick = Button(
            role.name,
            classes.option,
            () =>
            {
                if (view.run.select(index))
                {
                    view.report(role.name);
                    render(view);
                }
            },
        );
        const name = view.definitions.get(role.resource).name;
        const start = line([
            name,
            words.start,
            role.start,
        ]);
        const bonus = line([
            Signed(role.bonus),
            view.world.currency,
            words.per,
        ]);
        pick.append(hint(role.story), hint([start, bonus].join(spaces.dot)));
        list.append(pick);
    });
    view.game.append(heading(words.select), list);
}

function balances(view, state)
{
    const stats = box(classes.stats);
    for (const [id, amount] of state.balances)
    {
        const row = view.definitions.get(id);
        const card = box(classes.meter);
        const fill = box(classes.line);
        const ratio = (amount - row.min) / (row.max - row.min);
        fill.style.setProperty(style.fill, ratio * config.percent + config.suffix);
        card.append(
            hint(row.name),
            El(
                DomTag.Strong,
                '',
                [amount, row.max].join(spaces.slash),
            ),
            fill,
        );
        stats.append(card);
    }
    const score = box(classes.score);
    score.append(
        hint(view.world.currency),
        El(
            DomTag.Strong,
            '',
            state.score,
        ),
    );
    stats.append(score);
    return stats;
}

function choiceButton(
    view,
    choice,
    index,
)
{
    const score = line([Signed(choice.points), view.world.currency]);
    const resource = line([Signed(choice.delta), choice.name]);
    const label = [resource, score].join(spaces.dot);
    const control = Button(
        choice.label,
        classes.option,
        () =>
        {
            if (view.run.choose(index))
            {
                view.report([choice.label, label].join(spaces.dot));
                render(view);
            }
        },
    );
    control.disabled = !choice.enabled;
    control.append(hint(
        choice.enabled
            ? label
            : choice.trace,
    ));
    control.title = choice.trace;
    return control;
}

function stage(view, state)
{
    const route = view.settings.rules.stages;
    const progress = [state.position + 1, route.length].join(spaces.slash);
    const step = line([words.stage, progress]);
    const name = [state.role.name, step].join(spaces.dot);
    const list = box(classes.cards);
    state.choices.forEach((choice, index) => list.append(choiceButton(
        view,
        choice,
        index,
    )));
    view.game.append(
        hint(name),
        heading(state.stage.title),
        story(state.stage.story),
        list,
    );
}

function log(view, state)
{
    const details = El(DomTag.Details, classes.trace);
    details.append(El(
        DomTag.Summary,
        '',
        words.history,
    ));
    for (const entry of [...state.log].reverse())
    {
        const points = [Signed(entry.points), view.world.currency].join(spaces.space);
        const bonus = line([words.bonus, Signed(entry.bonus)]);
        details.append(
            El(
                DomTag.Strong,
                '',
                [entry.label, points].join(spaces.dot),
            ),
            hint([entry.trace, bonus].join(spaces.dot)),
        );
    }
    view.game.append(details);
}

function ending(view, state)
{
    const phase = state.phase;
    const message = phase === stages.stuck
        ? view.world.stranded
        : view.world[phase];
    const title = words[phase];
    view.game.append(heading(title), story(message));
    view.report([
        title,
        state.score,
        view.world.currency,
    ].join(spaces.space));
}

function restartButton(view)
{
    return Button(
        words.restart,
        classes.edit,
        () =>
        {
            view.run.restart();
            view.report(words.restart);
            render(view);
        },
    );
}

function render(view)
{
    const state = view.run.read();
    view.game.replaceChildren(panel(view));
    if (state.phase === stages.choose)
    {
        selectClass(view, state);
        return;
    }
    view.game.append(balances(view, state));
    if (state.log.length)
    {
        view.game.append(El(
            DomTag.Paragraph,
            classes.result,
            state.log.at(-1).result,
        ));
    }
    if (state.phase === stages.active)
    {
        stage(view, state);
    }
    else
    {
        ending(view, state);
    }
    const restart = restartButton(view);
    view.game.append(restart);
    if (state.log.length)
    {
        log(view, state);
    }
}

function mount({
    root,
    settings,
    modules,
    report,
})
{
    const world = modules.get(config.world.id);
    const game = El(DomTag.Section, classes.game);
    game.style.setProperty(style.sky, world.sky);
    game.style.setProperty(style.ground, world.ground);
    game.style.setProperty(style.sun, world.sun);
    const definitions = new Map(settings.rules.definitions.map(row => [row.id, row]));
    const run = Journey(settings);
    render({
        game,
        settings,
        world,
        report,
        run,
        definitions,
    });
    root.append(game);
    return () => game.remove();
}

export const packages = [
    {
        manifest: config.world,
    },
    {
        manifest: config.manifest,
        editors: {
            rules: EditJourney,
        },
        validate: JourneyProblems,
        mount,
    },
];
