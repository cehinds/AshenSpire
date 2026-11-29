// The reward pick confirmation inside the reward panel: the "inline" style of the
// rewardConfirmStyle design choice (content/source/balanceDesignChoices.json).
import { balance } from '../../content/balance.js';
import { el as buildElement, button } from '../kit/index.js';
import { t as translate } from '../strings.js';

const INLINE_STYLE = 'inline';
const PRIMARY_WEIGHT = 'primary';
const EXIT_ROLE = 'exit';
const PANEL_CLASS = 'reward-inline-confirm';
const ACTIONS_CLASS = 'reward-inline-confirm-actions';
const NAME_LIST_CLASS = 'reward-pick-confirm-list';
const CONFIRM_CLASS = 'confirmation-confirm';
const ALTERNATE_CLASS = 'confirmation-alternate';

function answerButton(label, options, onClick)
{
    const answer = button({
        label,
        ...options,
    });
    answer.addEventListener('click', onClick);
    return answer;
}

function alternateButton(alternate, hide)
{
    return answerButton(
        alternate.label,
        { className: ALTERNATE_CLASS },
        () =>
        {
            hide();
            alternate.onSelect();
        },
    );
}

/** Whether a card reward pick is confirmed inside the reward panel instead of a modal. */
export function UsesInlineRewardConfirm()
{
    return balance.designChoices.rewardConfirmStyle === INLINE_STYLE;
}

/** The hidden panel the inline confirmation is drawn into. */
export function BuildInlineConfirmPanel()
{
    return buildElement('div', {
        class: PANEL_CLASS,
        hidden: true,
    });
}

/** The chosen cards as a list of names. */
export function BuildPickNameList(names)
{
    const items = names.map((name) => buildElement('li', { text: name }));
    return buildElement(
        'ul',
        { class: NAME_LIST_CLASS },
        items,
    );
}

/**
 * Alternate, Back and confirm buttons for the modal's answers; each answer hides the panel first.
 */
export function BuildInlineConfirmActions(answers, hide)
{
    const buttons = [];
    if (answers.alternate)
    {
        buttons.push(alternateButton(answers.alternate, hide));
    }
    // A literal key, so the text-key check can read it.
    buttons.push(answerButton(
        translate('common.back'),
        { role: EXIT_ROLE },
        hide,
    ));
    buttons.push(answerButton(
        answers.confirmLabel,
        {
            weight: PRIMARY_WEIGHT,
            className: CONFIRM_CLASS,
        },
        () =>
        {
            hide();
            answers.onConfirm();
        },
    ));
    return buildElement(
        'div',
        { class: ACTIONS_CLASS },
        buttons,
    );
}
