// The fixed files the Studio's own Save writes. The browser Studio and
// tools/score-studio-save.mjs share them, so both name the same paths, kinds and keys.
import saveFilesTable from './studioSaveFiles.json' with { type: 'json' };
import deployConfig from '../deploy-lists.json' with { type: 'json' };

const bytesPerMebibyte = 1024 * 1024;
const jsonExtension = '.json';
const kindKey = 'kind';
const formatVersionKey = 'formatVersion';
const savedAtKey = 'savedAt';

export const StudioSaveFormatVersion = 1;
export const StudioSaveDir = 'games/ashenspire/content/studio';
export const StudioSaveEndpoint = '/__studio/studio-save';
export const StudioSaveMaxBytes = 4 * bytesPerMebibyte;
export const StudioSaveDownloadName = 'ashenspire-studio-save.json';
export const StudioSaveDownloadKind = 'ashenspire.studioSave';
export const StudioCardsKind = 'ashenspire.studioCards';
export const StudioArtLayersKind = 'ashenspire.studioArtLayers';
export const StudioCardTemplatesKind = 'ashenspire.studioCardTemplates';
export const StudioDecksKind = 'ashenspire.studioDecks';
export const StudioWeightsKind = 'ashenspire.studioWeights';
export const StudioLoadoutsKind = 'ashenspire.studioLoadouts';

// Card edits go straight into the game's card file; only its id namespaces live there.
export const StudioPackCardsPath = saveFilesTable.packCards.path;
export const StudioPackCardIdKey = saveFilesTable.packCards.idKey;
export const StudioPackCardIdPrefixes = Object.freeze([...saveFilesTable.packCards.idPrefixes]);
// The old Studio cards file in StudioSaveDir; nothing reads it now that edits go to the game.
export const StudioRetiredCardsFileName = saveFilesTable.retiredCardsFileName;
export const StudioRetiredCardsWarning = saveFilesTable.retiredCardsWarning;

/** True for an id the game's card file may hold. */
export function IsStudioPackCardId(id)
{
    const isId = typeof id === 'string' && Boolean(id);
    return isId && StudioPackCardIdPrefixes.some((prefix) => id.startsWith(prefix));
}

// Card fields the game reads that the card schema (SCHEMAS.card) does not list, by JSON type.
export const StudioCardExtraFieldTypes = Object.freeze({
    ...saveFilesTable.packCards.extraFieldTypes,
});

export const StudioCardChangeKeys = Object.freeze([...saveFilesTable.packCards.changeKeys]);

export const StudioSaveFileNames = Object.freeze({
    Cards: 'cards',
    ArtLayers: 'artLayers',
    Templates: 'templates',
    Decks: 'decks',
    Weights: 'weights',
    Loadouts: 'loadouts',
});

export const StudioSaveFiles = Object.freeze({
    // Card changes are merged into the game's card file, which has no header of its own.
    [StudioSaveFileNames.Cards]: Object.freeze({
        path: StudioPackCardsPath,
        kind: StudioCardsKind,
        dataKeys: Object.freeze([
            'cards',
            'removedCardIds',
        ]),
        stampsSavedAt: false,
        savesToGame: true,
    }),
    [StudioSaveFileNames.ArtLayers]: Object.freeze({
        path: studioSavePath(StudioSaveFileNames.ArtLayers),
        kind: StudioArtLayersKind,
        dataKeys: Object.freeze([
            'cardArtLayers',
            'itemArtLayers',
        ]),
        stampsSavedAt: true,
    }),
    // Templates keep the template Import and Export shape, with no savedAt.
    [StudioSaveFileNames.Templates]: Object.freeze({
        path: studioSavePath(StudioSaveFileNames.Templates),
        kind: StudioCardTemplatesKind,
        dataKeys: Object.freeze(['templates']),
        stampsSavedAt: false,
    }),
    [StudioSaveFileNames.Decks]: Object.freeze({
        path: studioSavePath(StudioSaveFileNames.Decks),
        kind: StudioDecksKind,
        // The custom classes ride in the decks file, since a deck is given to a class.
        dataKeys: Object.freeze([
            'decks',
            'classes',
        ]),
        optionalDataKeys: Object.freeze(['classes']),
        stampsSavedAt: true,
    }),
    // The applied weights' changes against the game's, with the Weights tab's own categories,
    // moves and defaults.
    [StudioSaveFileNames.Weights]: Object.freeze({
        path: studioSavePath(StudioSaveFileNames.Weights),
        kind: StudioWeightsKind,
        dataKeys: Object.freeze([
            'scoringChanges',
            'categories',
            'assignments',
            'defaults',
        ]),
        stampsSavedAt: true,
    }),
    // Loadouts live in the deploy file the game and the deploy overlay read, with its own header
    // on disk (diskHeader) instead of the Save's kind and formatVersion.
    [StudioSaveFileNames.Loadouts]: Object.freeze({
        path: deployConfig.promotedLoadoutsPath,
        kind: StudioLoadoutsKind,
        dataKeys: Object.freeze(['loadouts']),
        stampsSavedAt: false,
        diskHeader: Object.freeze({
            schema: deployConfig.loadoutsSchema,
            name: deployConfig.loadoutsName,
        }),
    }),
});

/** The names of the files the Save keeps in StudioSaveDir, not in the game. */
export const StudioSaveDirFileNames = Object.freeze(
    Object.keys(StudioSaveFiles).filter((name) => StudioSaveFiles[name].path.startsWith(
        `${StudioSaveDir}/`,
    )),
);

function studioSavePath(fileName)
{
    return `${StudioSaveDir}/${fileName}${jsonExtension}`;
}

/** The header keys a file's document carries before its data keys. */
export function StudioSaveHeaderKeys(name)
{
    const headerKeys = [
        kindKey,
        formatVersionKey,
    ];
    if (StudioSaveFiles[name].stampsSavedAt)
    {
        headerKeys.push(savedAtKey);
    }
    return headerKeys;
}

/** The file's JSON: the header first, then its data keys in their fixed order. */
export function StudioSaveDocument(
    name,
    data,
    savedAt,
    kind = StudioSaveFiles[name].kind,
)
{
    const spec = StudioSaveFiles[name];
    const document = {
        [kindKey]: kind,
        [formatVersionKey]: StudioSaveFormatVersion,
    };
    if (spec.stampsSavedAt)
    {
        document[savedAtKey] = savedAt;
    }
    for (const key of spec.dataKeys)
    {
        document[key] = data[key];
    }
    return document;
}

/** The document a file holds on disk: its own header when it has one, else the Save's. */
export function StudioSaveDiskDocument(
    name,
    data,
    savedAt,
)
{
    const spec = StudioSaveFiles[name];
    if (!spec.diskHeader)
    {
        return StudioSaveDocument(
            name,
            data,
            savedAt,
        );
    }
    const document = { ...spec.diskHeader };
    for (const key of spec.dataKeys)
    {
        document[key] = data[key];
    }
    return document;
}

/** A disk document in the Save's own shape (kind, formatVersion, data keys). */
export function StudioSaveWireDocument(name, diskDocument)
{
    if (!StudioSaveFiles[name].diskHeader)
    {
        return diskDocument;
    }
    return StudioSaveDocument(
        name,
        StudioSaveData(name, diskDocument),
        null,
    );
}

/** The data keys of a saved document, without its header: what a Save compares and applies. */
export function StudioSaveData(name, document)
{
    const data = {};
    for (const key of StudioSaveFiles[name].dataKeys)
    {
        data[key] = document[key];
    }
    return data;
}

/** JSON with object keys sorted, so equal content compares equal whatever order it was built in. */
export function StableJson(value)
{
    if (Array.isArray(value))
    {
        return `[${value.map(StableJson).join(',')}]`;
    }
    if (value && typeof value === 'object')
    {
        const entries = Object.keys(value)
            .filter((key) => value[key] !== undefined)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${StableJson(value[key])}`);
        return `{${entries.join(',')}}`;
    }
    return JSON.stringify(value ?? null);
}
