import { el, eyebrow, titleS, prose, statusText, row, hairline, button, pane } from '../kit/index.js';
import { renderEnemyMoveCards } from './enemyMoveCards.js';
import { PREDICTION_CHOICES } from '../../model/enemyIntentKnowledge.js';
import { t } from '../strings.js';
import { PredictionWord } from '../models/PredictionLookModel.js';

export function renderEnemyKnowledge(view, { perception = null } = {}) {
  const progress = view.progress;
  const stages = el('ul', { class: 'enemy-knowledge-stages', 'aria-label': t('knowledge.stages') }, view.stages.map(stage =>
    el('li', { dataset: { learned: String(stage.learned) }, text: t('knowledge.stage', { stage: stage.stage, label: stage.label, status: stage.learned ? t('knowledge.learned') : t('knowledge.unlock', { points: stage.requiredPoints }) }) })));
  const body = el('section', { class: 'enemy-knowledge-panel', dataset: { knowledgeStage: progress.stage } }, [
    eyebrow(t('knowledge.bestiary')), titleS(t('knowledge.progress', { label: progress.label, points: progress.points, target: progress.target })),
    prose(t('knowledge.lifetime')),
    progress.nextStage ? statusText(t('knowledge.next', { label: progress.nextStage.label, points: progress.nextStage.points })) : statusText(t('knowledge.mastered')),
    perception === null ? null : prose(t('knowledge.perception', { level: perception })),
    stages, hairline(),
    eyebrow(t('knowledge.resources')),
    ...(view.resources === null ? [statusText(t('knowledge.resources.locked', { points: view.stages[1].requiredPoints }))] : view.resources.length
      ? view.resources.map(fact => row({ label: fact.label, status: fact.value, tag: 'div' })) : [statusText(t('knowledge.resources.empty'))]),
    ...(view.traits || []).map(fact => row({ label: fact.name, status: fact.detail || '', tag: 'div' })),
    hairline(), eyebrow(t('knowledge.moves')),
    view.moveCards === null ? statusText(t('knowledge.moves.locked', { points: view.stages[2].requiredPoints })) : renderEnemyMoveCards(view.moveCards),
    progress.stage >= 3 && progress.stage < 4 ? statusText(t('knowledge.effects.locked', { points: view.stages[3].requiredPoints })) : null,
    progress.stage >= 3 && progress.stage < 5 ? statusText(t('knowledge.rules.locked', { points: view.stages[4].requiredPoints })) : null,
    hairline(), eyebrow(t('knowledge.lore')),
    view.lore === null ? statusText(t('knowledge.lore.locked'))
      : el('div', {}, [view.role ? prose(view.role) : null, ...view.lore.map(line => prose(line)), !view.lore.length ? statusText(t('knowledge.lore.empty')) : null].filter(Boolean)),
  ].filter(Boolean));
  return body;
}

// The status word of a prediction: awaiting until resolved, then correct, incorrect or cancelled.
function predictionStatus(model)
{
  if (!model.resolved)
  {
    return 'knowledge.prediction.awaiting';
  }
  if (model.correct === true)
  {
    return 'knowledge.prediction.correct';
  }
  return model.correct === false
    ? 'knowledge.prediction.incorrect'
    : 'knowledge.prediction.cancelled';
}

function feedbackOutcome(receipt)
{
  if (receipt.outcome === 'cancelled')
  {
    return 'knowledge.prediction.feedback.cancelled';
  }
  return receipt.correct
    ? 'knowledge.prediction.feedback.correct'
    : 'knowledge.prediction.feedback.incorrect';
}

function statusLine(model, prediction, statusKey)
{
  return t(
    'knowledge.prediction.status',
    {
      prediction: PredictionWord(model.words, prediction),
      status: t(statusKey),
    },
  );
}

function feedbackLine(model, receipt)
{
  return statusText(t(
    'knowledge.prediction.feedback',
    {
      serial: receipt.actionSerial,
      prediction: PredictionWord(model.words, receipt.prediction),
      outcome: t(feedbackOutcome(receipt)),
    },
  ));
}

function choiceSelect(model)
{
  const options = PREDICTION_CHOICES.map(choice => el(
    'option',
    {
      value: choice,
      text: PredictionWord(model.words, choice),
    },
  ));
  return el(
    'select',
    {
      'aria-label': t('knowledge.prediction.action'),
      class: 'as-btn',
    },
    options,
  );
}

// This renderer receives an owner-specific allowlisted read model, never the
// selected action. Only an authority acknowledgment can confirm acceptance.
export function renderIntentPrediction(model, onPredict) {
  const status = el('p', { class: 'as-prose', role: 'status', 'aria-live': 'polite', text: model.prediction
    ? statusLine(model, model.prediction, predictionStatus(model))
    : t('knowledge.prediction.choose') });
  const panel = pane({ attrs: { class: 'enemy-intent-prediction' }, children: [eyebrow(t('knowledge.prediction')), status] });
  for (const receipt of model.feedback || []) panel.append(feedbackLine(model, receipt));
  if (!model.eligible) return panel;
  const choices = choiceSelect(model);
  const commit = button({ label: t('knowledge.prediction.commit') });
  commit.addEventListener('click', async () => {
    commit.disabled = true; choices.disabled = true;
    try {
      const result = await onPredict(model.actionSerial, choices.value);
      status.textContent = result?.accepted
        ? statusLine(model, result.prediction, 'knowledge.prediction.awaiting')
        : t('knowledge.prediction.sent');
    } catch (error) {
      status.textContent = error.message || t('knowledge.prediction.failed');
      commit.disabled = false; choices.disabled = false;
    }
  });
  panel.append(prose(t('knowledge.prediction.help')),
    row({ label: t('knowledge.prediction.expected'), tag: 'div', setting: true, trail: [choices] }), commit);
  return panel;
}
