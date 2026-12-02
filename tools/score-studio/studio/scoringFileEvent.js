// Shared path and event name announced when Game rules saves scoring.json.
import config from './costRulesSync.json' with { type: 'json' };

export const SCORING_FILE_PATH = config.scoringFilePath;
export const SCORING_FILE_SAVED_EVENT = config.savedEvent;
