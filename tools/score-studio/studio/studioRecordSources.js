// The Studio records the Game rules option sources may list (`{ "records": name }`).
import { RegisterRecordSource } from '../contentEditor/formKit/recordSources.js';
import { state } from './studioState.js';

const DECKS_SOURCE = 'decks';
const NO_DECKS = [];

/** Registers the readers of Studio's own records; safe to call more than once. */
export function RegisterStudioRecordSources()
{
    RegisterRecordSource(DECKS_SOURCE, () => state.customDecks || NO_DECKS);
}
