// The style rules that show or hide the parts of a card face, one set per view.
// Headless: config in, CSS text out. The module that writes it into the page is
// src/ui/components/cardViews.js.

const LIST_SEPARATOR = ',';
const RULE_SEPARATOR = '\n';
const SELECTOR_JOIN = ', ';
const DESCENDANT = ' ';
const WIDTH_TOKEN = '{px}';
const NO_WIDTH = 0;

function selectorList(text)
{
    return text
        .split(LIST_SEPARATOR)
        .map((selector) => selector.trim())
        .filter(Boolean);
}

function partSelectors(part, sections)
{
    const section = sections.find((candidate) => candidate.id === part.section);
    const text = part.selector ?? section?.selector ?? '';
    return selectorList(text);
}

function attributeSelector(attribute, value)
{
    return `[${attribute}="${value}"]`;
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
    const own = Number(view.minWidthPx?.[partId]);
    const hasOwn = view.minWidthPx?.[partId] !== undefined
        && view.minWidthPx?.[partId] !== ''
        && Number.isFinite(own);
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

function viewScope(view, config)
{
    const mount = attributeSelector(config.mountAttribute, view.mount);
    const own = view.level
        ? attributeSelector(config.levelAttribute, view.level)
        : '';
    const excluded = view.level
        ? []
        : levelSiblings(view, config)
            .map((other) => `:not(${attributeSelector(config.levelAttribute, other.level)})`);
    return `${mount}${DESCENDANT}${config.cardSelector}${own}${excluded.join('')}`;
}

function defaultScope(config)
{
    const mounts = [...new Set(config.views.map((view) => view.mount))]
        .map((mount) => `${attributeSelector(config.mountAttribute, mount)} *`);
    return mounts.length
        ? `${config.cardSelector}:not(${mounts.join(SELECTOR_JOIN)})`
        : config.cardSelector;
}

function scopedSelector(scope, selectors)
{
    return selectors
        .map((selector) => `${scope}${DESCENDANT}${selector}`)
        .join(SELECTOR_JOIN);
}

function hideRule(scope, selectors, config)
{
    return `${scopedSelector(scope, selectors)} { ${config.hideDeclaration} }`;
}

function narrowRule(
    scope,
    selectors,
    minWidth,
    config,
)
{
    const query = config.narrowQuery.replace(WIDTH_TOKEN, String(minWidth));
    return `${query} { ${hideRule(scope, selectors, config)} }`;
}

function ruleFor(
    scope,
    part,
    wanted,
    sections,
    config,
)
{
    const selectors = partSelectors(part, sections);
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
    return [...defaults, ...perView].join(RULE_SEPARATOR);
}
