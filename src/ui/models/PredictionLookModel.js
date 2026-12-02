// Intent prediction choices under the stance triangle: a category that
// triangle.predictionStances maps reads as its stance's word and tag; the choice value stays.
import { PREDICTION_CHOICES } from '../../model/enemyIntentKnowledge.js';
import { PredictionLook } from '../../model/stanceLook.js';
import { PlayerActionWords } from './PlayerActionLookModel.js';

/** Category to the words it shows, for the mapped categories only; null when none is mapped. */
export function PredictionChoiceWords(subject)
{
  const entries = PREDICTION_CHOICES
    .map(category => [
      category,
      PredictionLook(subject, category),
    ])
    .filter(([, look]) => look?.label)
    .map(([category, look]) => [
      category,
      PlayerActionWords(look),
    ]);
  return entries.length
    ? Object.fromEntries(entries)
    : null;
}

/** The words a prediction category shows: its mapped words, else the category itself. */
export function PredictionWord(words, category)
{
  return words?.[category] ?? category;
}

/** A prediction read model with its mapped words; unchanged when nothing is mapped. */
export function WithPredictionWords(model, subject)
{
  const words = PredictionChoiceWords(subject);
  if (!words)
  {
    return model;
  }
  return {
    ...model,
    words,
  };
}
