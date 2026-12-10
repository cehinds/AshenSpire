/**
 * Resolves one path using the authored defaults, family and explicit frame precedence.
 * @param {object} table Authored calibration table.
 * @param {string} path Canonical asset identity, independent of loaded raster resolution.
 * @returns {object|null} Effective calibration or the table's explicit missing value.
 */
export function ResolvePlayerFrameCalibration(table, path)
{
    const frame = table?.frames?.[path];
    if (!frame)
    {
        return table?.missing;
    }
    return {
        ...table.defaults,
        ...table.families?.[frame.family],
        ...frame,
    };
}
