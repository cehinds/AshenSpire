// The reward pick confirmation inside the reward panel: the inline style of the
// rewardConfirmStyle design choice. Classes, options and text keys come from
// content/config/ui/components/rewardOffers.json.
import { balance } from '../../content/balance.js';
import { uiConfig } from '../../config/generated/ui.js';
import { el as buildElement, button } from '../kit/index.js';
import { t as translate } from '../strings.js';

const REWARD_OFFERS = uiConfig.components.rewardOffers.components;
const REWARD_CLASSES = REWARD_OFFERS.classes;
const REWARD_BUTTONS = REWARD_OFFERS.buttonOptions;

function answerButton(
    label,
    buttonOptions,
    onClick,
)
{
    const answer = button({
        label,
        ...buttonOptions,
    });
    answer.addEventListener('click', onClick);
    return answer;
}

// Each answer hides the panel before it acts.
function hideThen(hidePanel, act)
{
    return () =>
    {
        hidePanel();
        act();
    };
}

function alternateButton(alternate, hidePanel)
{
    return answerButton(
        alternate.label,
        {
            className: REWARD_CLASSES.answerAlternate,
        },
        hideThen(hidePanel, () => alternate.onSelect()),
    );
}

function backButton(hidePanel)
{
    return answerButton(
        translate(REWARD_OFFERS.textKeys.back),
        {
            role: REWARD_BUTTONS.exitRole,
        },
        hidePanel,
    );
}

function confirmButton(answers, hidePanel)
{
    return answerButton(
        answers.confirmLabel,
        {
            weight: REWARD_BUTTONS.primaryWeight,
            className: REWARD_CLASSES.answerConfirm,
        },
        hideThen(hidePanel, () => answers.onConfirm()),
    );
}

/** Whether a card reward pick is confirmed inside the reward panel instead of a modal. */
export function UsesInlineRewardConfirm()
{
    return balance.designChoices.rewardConfirmStyle === REWARD_OFFERS.inlineConfirm.style;
}

/** The hidden panel the inline confirmation is drawn into. */
export function BuildInlineConfirmPanel()
{
    return buildElement('div', {
        class: REWARD_CLASSES.inlinePanel,
        hidden: true,
    });
}

/** The chosen cards as a list of names. */
export function BuildPickNameList(names)
{
    const items = names.map((name) =>
        buildElement('li', {
            text: name,
        })
    );
    return buildElement(
        'ul',
        {
            class: REWARD_CLASSES.nameList,
        },
        items,
    );
}

/** Alternate, Back and confirm buttons for the modal's answers. */
export function BuildInlineConfirmActions(answers, hidePanel)
{
    const buttons = [];
    if (answers.alternate)
    {
        buttons.push(alternateButton(answers.alternate, hidePanel));
    }
    buttons.push(backButton(hidePanel));
    buttons.push(confirmButton(answers, hidePanel));
    return buildElement(
        'div',
        {
            class: REWARD_CLASSES.inlineActions,
        },
        buttons,
    );
}
