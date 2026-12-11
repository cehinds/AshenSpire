// The style rules that show or hide the parts of a card face, one set per view.
// Headless: config in, CSS text out. The module that writes it into the page is
// src/ui/components/cardViews.js. Every piece of syntax is config.syntax.
import { FillTemplate } from './textTemplate.js';

const NO_WIDTH = 0;

function selectorList(text, syntax)
{
    return text
        .split(syntax.selectorSeparator)
        .map((selector) => selector.trim())
        .filter(Boolean);
}

function partSelectors(part, sections, syntax)
{
    const section = sections.find((candidate) => candidate.id === part.section);
    const text = part.selector ?? section?.selector ?? '';
    return selectorList(text, syntax);
}

function attributeSelector(config, attribute, value)
{
    return FillTemplate(
        config.syntax.attribute,
        {
            name: attribute,
            value,
        },
    );
}

function stateOf(view, partId, config)
{
    const { show, hide } = config.states;
    const own = view.parts?.[partId];
    if (own === show || own === hide)
    {
        return own;
    }
    const fallback = config.defaults.parts?.[partId];
    return fallback === hide
        ? hide
        : show;
}

function minWidthOf(view, partId, config)
{
    const stored = view.minWidthPx?.[partId];
    const own = Number(stored);
    const hasOwn = stored !== undefined && stored !== '' && Number.isFinite(own);
    if (hasOwn)
    {
        return own;
    }
    const fallback = Number(config.defaults.minWidthPx?.[partId]);
    return Number.isFinite(fallback)
        ? fallback
        : NO_WIDTH;
}

function levelSiblings(view, config)
{
    return config.views.filter((other) => other.mount === view.mount
        && other.level
        && other !== view);
}

function notLevel(other, config)
{
    return FillTemplate(
        config.syntax.notOne,
        { selector: attributeSelector(config, config.levelAttribute, other.level) },
    );
}

function viewScope(view, config)
{
    const mount = attributeSelector(config, config.mountAttribute, view.mount);
    const own = view.level
        ? attributeSelector(config, config.levelAttribute, view.level)
        : '';
    const excluded = view.level
        ? []
        : levelSiblings(view, config).map((other) => notLevel(other, config));
    return `${mount}${config.syntax.descendant}${config.cardSelector}${own}${excluded.join('')}`;
}

function defaultScope(config)
{
    const { syntax } = config;
    const mounts = [...new Set(config.views.map((view) => view.mount))]
        .map((mount) => FillTemplate(
            syntax.anyInside,
            { selector: attributeSelector(config, config.mountAttribute, mount) },
        ));
    return mounts.length
        ? FillTemplate(
            syntax.untagged,
            {
                card: config.cardSelector,
                mounts: mounts.join(syntax.selectorJoin),
            },
        )
        : config.cardSelector;
}

function scopedSelector(scope, selectors, syntax)
{
    return selectors
        .map((selector) => `${scope}${syntax.descendant}${selector}`)
        .join(syntax.selectorJoin);
}

function hideRule(scope, selectors, config)
{
    return FillTemplate(
        config.syntax.rule,
        {
            selector: scopedSelector(scope, selectors, config.syntax),
            declaration: config.hideDeclaration,
        },
    );
}

function narrowRule(
    scope,
    selectors,
    minWidth,
    config,
)
{
    return FillTemplate(
        config.syntax.narrow,
        {
            query: FillTemplate(config.narrowQuery, { px: minWidth }),
            rule: hideRule(scope, selectors, config),
        },
    );
}

function ruleFor(
    scope,
    part,
    wanted,
    sections,
    config,
)
{
    const selectors = partSelectors(part, sections, config.syntax);
    if (!selectors.length)
    {
        return null;
    }
    if (wanted.state === config.states.hide)
    {
        return hideRule(scope, selectors, config);
    }
    return wanted.minWidth > NO_WIDTH
        ? narrowRule(scope, selectors, wanted.minWidth, config)
        : null;
}

function rulesForScope(
    scope,
    view,
    sections,
    config,
)
{
    return config.parts
        .map((part) => ruleFor(
            scope,
            part,
            {
                state: stateOf(view, part.id, config),
                minWidth: minWidthOf(view, part.id, config),
            },
            sections,
            config,
        ))
        .filter(Boolean);
}

/**
 * The rules for every view, and for cards drawn outside any view (they take the defaults).
 * A view whose parts all show, at any width, adds nothing, so the shipped config adds no rule.
 */
export function CardViewsCss(config, sections = [])
{
    const defaults = rulesForScope(
        defaultScope(config),
        {},
        sections,
        config,
    );
    const perView = config.views.flatMap((view) => rulesForScope(
        viewScope(view, config),
        view,
        sections,
        config,
    ));
    return [...defaults, ...perView].join(config.syntax.ruleJoin);
}
