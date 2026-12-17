import config from './player-source-export-records.json' with { type: 'json' };

function sameSize(first, second)
{
    return Array.isArray(first) && Array.isArray(second) && first.length === second.length
        && first.every((value, index) => value === second[index]);
}

function exactFullRecord(manifest, path, calibration)
{
    const records = (manifest.entries || []).flatMap(entry => entry.exports || [entry]);
    const matches = records.filter(entry => entry.runtimeId === path);
    return matches.length === config.singleRecordCount && matches.every(entry =>
        entry.sha256 === calibration.exportSha256
        && sameSize(entry.nativeSize || entry.nativeDimensions, calibration.nativeReferenceSize)
        && sameSize(entry.logicalSize || entry.logicalDimensions, calibration.authoredFrame.size)
    );
}

function exactLiteRecord(manifest, path, calibration)
{
    const lite = calibration.rasterVariants.lite;
    const matches = (manifest.entries || []).filter(entry => entry.runtimeId === path);
    return matches.length === config.singleRecordCount
        && matches.every(entry =>
            entry.fullSha256 === calibration.exportSha256
            && entry.liteRuntimeId === lite.path && entry.liteSha256 === lite.sha256
            && sameSize(entry.fullNativeSize, calibration.nativeReferenceSize)
            && sameSize(entry.liteNativeSize, lite.nativeSize)
            && sameSize(entry.logicalSize, lite.logicalSize)
        );
}

/** @interface Pure manifest-record queries shared by authoring authentication and Studio. */
export const PlayerSourceExportRecords =
{
    /**
     * Checks one exact full export record without reading or authenticating raster bytes.
     * @param {object} options Parsed manifest, canonical path and calibration record.
     * @returns {boolean} Whether exactly one full record matches the calibration metadata.
     */
    Full({
        manifest,
        path,
        calibration,
    })
    {
        return exactFullRecord(
            manifest,
            path,
            calibration,
        );
    },

    /**
     * Checks one exact lite export record without reading or authenticating raster bytes.
     * @param {object} options Parsed manifest, canonical full path and calibration record.
     * @returns {boolean} Whether exactly one lite record matches the calibration metadata.
     */
    Lite({
        manifest,
        path,
        calibration,
    })
    {
        return exactLiteRecord(
            manifest,
            path,
            calibration,
        );
    },
};
