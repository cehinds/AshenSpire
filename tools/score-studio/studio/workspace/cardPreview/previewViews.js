// The views the Card preview can show a card as. The list is balance.cardViews; nothing here
// names a view. Headless: the pane's switcher calls it, and the tests do too.
import config from './cardPreviewViewSwitcher.json' with { type: 'json' };
import { FillTemplate } from '../../../engineAdapter.js';

/** One option per view: its id, the text it shows, and the typical width on each device. */
export function PreviewViewOptions(cardViews, device)
{
    return cardViews.views.map((view) => ({
        id: view.id,
        text: FillTemplate(
            config.text.optionFormat,
            {
                label: view.label,
                width: view.typicalWidthPx[device],
            },
        ),
        widthPx: view.typicalWidthPx[device],
    }));
}

function setOrRestoreLevel(card, view, levelAttribute)
{
    if (!card)
    {
        return;
    }
    const wasKey = config.originalLevelAttribute;
    if (!card.hasAttribute(wasKey))
    {
        card.setAttribute(wasKey, card.getAttribute(levelAttribute) ?? '');
    }
    const level = view?.level ?? card.getAttribute(wasKey);
    card.setAttribute(levelAttribute, level);
}

/**
 * Draws `face` as the view says: its width, its view mount (so the part rules apply) and, for
 * a view that names a level, that level. No view id puts the face back as the pane drew it.
 */
export function ApplyPreviewView(
    face,
    {
        cardViews,
        viewId,
        device,
        defaultWidth,
        defaultMount,
    },
)
{
    const view = cardViews.views.find((row) => row.id === viewId) ?? null;
    const width = view
        ? FillTemplate(
            config.widthFormat,
            { px: view.typicalWidthPx[device] },
        )
        : defaultWidth;
    face.style.setProperty(config.faceWidthVariable, width);
    face.setAttribute(cardViews.mountAttribute, view?.mount ?? defaultMount);
    setOrRestoreLevel(
        face.querySelector(cardViews.cardSelector),
        view,
        cardViews.levelAttribute,
    );
}
