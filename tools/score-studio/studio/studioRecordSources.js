// The Studio records the Game rules option sources may list (`{ "records": name }`).
import stancesSectionConfig from '../contentEditor/sections/stances.json' with { type: 'json' };
import { RegisterRecordSource } from '../contentEditor/formKit/recordSources.js';
import { ApprovedStanceList } from './stanceTags.js';
import { state } from './studioState.js';

const DECKS_SOURCE = 'decks';
const CUSTOM_CARDS_SOURCE = 'customCards';
const STANCES_SOURCE = stancesSectionConfig.id;
const NO_DECKS = [];

/** Registers the readers of Studio's own records; safe to call more than once. */
export function RegisterStudioRecordSources()
{
    RegisterRecordSource(DECKS_SOURCE, () => state.customDecks || NO_DECKS);
    RegisterRecordSource(CUSTOM_CARDS_SOURCE, () => (state.cards || NO_DECKS).filter((card) => card._custom));
    RegisterRecordSource(STANCES_SOURCE, () => ApprovedStanceList());
}
