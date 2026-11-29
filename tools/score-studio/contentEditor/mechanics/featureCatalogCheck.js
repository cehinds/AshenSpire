// The `featureCatalog` field check: builds the catalog from the section's feature files and puts
// each blocking mistake of the checked feature on its field, so Save waits until it is fixed.
import { RegisterFieldCheck } from '../formKit/fieldChecks.js';
import { BuildSectionCatalog, FeatureMistakes } from './featurePanelData.js';

export const FEATURE_CATALOG_CHECK = 'featureCatalog';

const sectionInputs = new Map();

// `readInputs()` gives { parent, templates, methods, features, warningCodes } for a section.
export function RegisterFeatureInputs(sectionId, readInputs)
{
    sectionInputs.set(sectionId, readInputs);
}

// The blocking mistakes of `entryValue` as field problems; warnings stay in the panel only.
export function FeatureFieldProblems(entryValue, inputs)
{
    const built = BuildSectionCatalog(inputs);
    return FeatureMistakes(built, entryValue?.id, inputs.warningCodes)
        .filter((mistake) => !mistake.warning)
        .map((mistake) =>
        {
            return {
                path: mistake.path,
                message: mistake.text,
            };
        });
}

RegisterFieldCheck(FEATURE_CATALOG_CHECK, (entryValue, context) =>
{
    const readInputs = sectionInputs.get(context.sectionId);
    return readInputs
        ? FeatureFieldProblems(entryValue, readInputs())
        : [];
});
