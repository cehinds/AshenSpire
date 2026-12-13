// Shared configuration has no dependency on Studio state, scoring previews or UI.
import { shippedBalance } from '../engineAdapter.js';
import modelConfig from './cardModel.json' with { type: 'json' };

const kinds = shippedBalance.cardTypes.types.map(row => row.scoringKind);
export const CARD_KINDS = Object.freeze([...new Set(kinds)]);
export const SCHOOL_CATEGORIES = Object.freeze(modelConfig.schoolCategories);
