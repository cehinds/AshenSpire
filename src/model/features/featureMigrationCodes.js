// The problem codes of feature save migrations; their words are the `problems` in features.json.
export const MigrationProblemCodes = Object.freeze({
    migrationGap: 'migrationGap',
    migrationPastModel: 'migrationPastModel',
    unknownMigrationOp: 'unknownMigrationOp',
    missingMigrationParam: 'missingMigrationParam',
    unknownMigrationScope: 'unknownMigrationScope',
    savedVersionNewer: 'savedVersionNewer',
    missingMigrationStep: 'missingMigrationStep',
    badSavedValue: 'badSavedValue',
    badSavedStamp: 'badSavedStamp',
    badMigrationParam: 'badMigrationParam',
    unsafeMigrationPath: 'unsafeMigrationPath',
    renameSamePath: 'renameSamePath',
    renameParentsDiffer: 'renameParentsDiffer',
    renameTargetTaken: 'renameTargetTaken',
    badModelNumber: 'badModelNumber',
});
