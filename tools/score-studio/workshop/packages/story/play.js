import { DomTag } from '../../../studio/kit/dom.js';
import { El } from '../../dom.js';
import { BeginStory, ValidateStory } from './story.js';
import { Button, NumberText } from './ui.js';
import config from './story.json' with { type: 'json' };

const { classes, words } = config;

function journalPanel(view)
{
    const { journal, session, revisit } = view;
    const trail = session.history();
    const details = El(DomTag.Details, classes.journal);
    const title = [journal.title, trail.length].join(words.separator);
    const list = El(DomTag.Div, classes.trail);
    details.append(El(DomTag.Summary, '', title), list);
    trail.forEach(({ scene, choice }, index) =>
    {
        const label = [
            NumberText(index),
            scene.title,
            choice.label,
        ].join(words.separator);
        const line = journal.backtrack
            ? Button(label, classes.visit, () => revisit(index))
            : El(DomTag.Div, classes.caption, label);
        list.append(line);
    });
    return details;
}

function optionButton(view, choice, index)
{
    const button = Button('', classes.option, () =>
    {
        if (view.session.choose(index))
        {
            render(view, choice.label);
        }
    });
    button.append(
        El(DomTag.Span, classes.number, NumberText(index)),
        El(DomTag.Span, '', choice.label),
        El(DomTag.Span, classes.arrow, words.arrow),
    );
    return button;
}

function render(view, action)
{
    const { session, journal, body } = view;
    const { title, text, choices } = session.scene();
    const heading = El(DomTag.Heading3, classes.scene, title);
    heading.tabIndex = -1;
    const options = El(DomTag.Div, classes.options);
    options.append(...choices.map((choice, index) => optionButton(view, choice, index)));
    if (!choices.length)
    {
        options.append(El(DomTag.Strong, classes.eyebrow, words.ending));
    }
    const actions = El(DomTag.Div, classes.actions);
    const depth = session.history().length;
    if (depth && journal.backtrack)
    {
        actions.append(Button(words.back, classes.back, () => view.revisit(depth - 1)));
    }
    if (view.inspect)
    {
        actions.append(Button(words.inspect, classes.inspect, () => view.inspect(session.scene().id)));
    }
    actions.append(Button(words.restart, classes.restart, () =>
    {
        session.restart();
        render(view, words.restart);
    }));
    body.replaceChildren(
        heading,
        El(DomTag.Paragraph, classes.passage, text),
        options,
        actions,
    );
    if (depth)
    {
        body.append(journalPanel(view));
    }
    if (action)
    {
        heading.focus();
        view.report?.([action, title].join(words.separator));
    }
}

export function MountStory({ root, settings, modules, report, inspect })
{
    const issues = ValidateStory({ settings });
    if (issues.length)
    {
        root.textContent = issues.join(words.separator);
        return;
    }
    const journal = modules.get(config.journal.id);
    const host = El(DomTag.Section, classes.play);
    host.style.setProperty(config.ink, settings.ink);
    const mast = El(DomTag.Header, classes.mast);
    mast.append(El(DomTag.Strong, classes.eyebrow, settings.title));
    const body = El(DomTag.Div, classes.body);
    const view = {
        body,
        journal,
        session: BeginStory(settings.scenes, journal),
        report,
        inspect,
        revisit(index)
        {
            if (view.session.revisit(index))
            {
                render(view, words.back);
            }
        },
    };
    host.append(mast, body);
    root.replaceChildren(host);
    render(view);
    return () => host.remove();
}
