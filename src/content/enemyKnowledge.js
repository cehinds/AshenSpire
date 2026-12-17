import enemyKnowledgeData from '../../games/ashenspire/tuning/enemyKnowledge.json' with { type: 'json' };

const NOTE = Symbol.for('ashenspire.balance.note');

function annotated({ $note, ...values })
{
    return { ...values, [NOTE]: $note };
}

export const enemyKnowledge = {
    version: enemyKnowledgeData.version,
    reads: annotated(enemyKnowledgeData.reads),
    perception: annotated(enemyKnowledgeData.perception),
    bestiary: annotated(enemyKnowledgeData.bestiary),
};

// Version is saved contract metadata and is excluded from Advanced.
export const enemyKnowledgeTuning = {
    reads: enemyKnowledge.reads,
    perception: enemyKnowledge.perception,
    bestiary: enemyKnowledge.bestiary,
};
