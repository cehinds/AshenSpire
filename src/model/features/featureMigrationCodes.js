// The problem codes of feature save migrations; their words are the `problems` in features.json.
export const MigrationProblemCodes = Object.freeze({
    migrationGap: 'migrationGap',
    migrationPastVersion: 'migrationPastVersion',
    unknownMigrationOp: 'unknownMigrationOp',
    missingMigrationParam: 'missingMigrationParam',
    savedVersionNewer: 'savedVersionNewer',
    missingMigrationStep: 'missingMigrationStep',
    badSavedValue: 'badSavedValue',
    badSavedVersion: 'badSavedVersion',
    badMigrationParam: 'badMigrationParam',
    unsafeMigrationPath: 'unsafeMigrationPath',
    renameSamePath: 'renameSamePath',
    renameParentsDiffer: 'renameParentsDiffer',
    renameTargetTaken: 'renameTargetTaken',
});
