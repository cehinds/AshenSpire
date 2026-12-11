// A face drops its reminder text when, at the size it fitted, the face takes more lines than the
// card wording allows (balanceCardText.reminder.dom names the element and the face flag).
import { balanceCardText } from '../../model/effectConfig.js';
import { ReminderLineBudget } from '../../model/cardTextGrammar.js';

const NO_LINES = 0;

function domNames()
{
  return balanceCardText.reminder.dom;
}

/** Lines a rules row takes at the size it settled on (a zero line box counts none). */
export function RenderedLines(row)
{
  const fontSize = parseFloat(row.text.style.fontSize) || NO_LINES;
  const lineBox = fontSize * (parseFloat(row.text.style.lineHeight) || row.lineHeight);

  return lineBox > NO_LINES
    ? Math.round((row.text.scrollHeight - row.pad - row.pad) / lineBox)
    : NO_LINES;
}

/** True when the row has reminder text and its lines are more than the wording's budget. */
export function ReminderOverBudget(row)
{
  const budget = ReminderLineBudget();
  if (budget === null || !row.text.querySelector(domNames().selector))
  {
    return false;
  }

  return RenderedLines(row) > budget;
}

export function MarkReminderDropped(face)
{
  face.dataset[domNames().flag] = domNames().flagValue;
}

export function ClearReminderDropped(face)
{
  delete face.dataset[domNames().flag];
}

/** The face's flag, for the caches that must tell a face with its reminder from one without. */
export function ReminderDropFlag(face)
{
  return face.dataset[domNames().flag];
}
