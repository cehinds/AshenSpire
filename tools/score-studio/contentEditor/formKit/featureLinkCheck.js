// The `featureLinks` field check: a row linked to a feature ({"$feature", "part"}) must project in
// the content build and carry the status id its feature makes, however the row was edited.
import { ProjectFeatureParts } from '../../../../src/model/features/featureCatalog.js';
import { IsPathSet } from '../fieldPaths.js';
import { BuildSectionCatalog, FamilyFolders } from '../mechanics/featurePanelData.js';
import { KitText, RegisterFieldCheck } from './fieldChecks.js';

export const FEATURE_LINKS_CHECK = 'featureLinks';

const FEATURE_KEY = '$feature';
const STATUS_ID_KEY = 'statusId';
const NO_PROBLEMS = Object.freeze([]);
const LINK_BROKEN_TEXT = 'linkBroken';
const LINK_WRONG_STATUS_TEXT = 'linkWrongStatus';
let cached = {
    signature: [],
    built: null,
};

// The section that owns the feature files: the first whose config sets the flag the checked
// section names in `featureLinks`, such as every Mechanics section's `featurePanels`.
function ownerSection(context)
{
    const flag = context.section.featureLinks;
    return context.sections.find((section) => section[flag]) || null;
}

function familyFolders(store, owner)
{
    const parent = store.Root(owner.featureFiles.parent);
    return FamilyFolders(parent, owner.featuresFolder);
}

function catalogInputs(store, owner)
{
    const files = owner.featureFiles;
    return {
        parent: store.Root(files.parent),
        templates: store.Root(files.templates),
        methods: store.Root(files.methods),
        features: familyFolders(store, owner).flatMap((folder) => store.FolderValues(folder)),
    };
}

// Any edit to an open file, or a reread value, makes a new signature and a fresh catalog.
function signatureOf(store, inputs)
{
    const revisions = store.LoadedFiles().reduce((total, file) => total + file.editRevision, 0);
    return [
        revisions,
        inputs.parent,
        inputs.templates,
        inputs.methods,
        ...inputs.features,
    ];
}

function sameSignature(first, second)
{
    const sameLength = first.length === second.length;
    return sameLength && first.every((part, index) => part === second[index]);
}

// The catalog after templates are merged, built once per change to the open files; null until
// the owner's feature files are open.
export function LinkedCatalog(context)
{
    const owner = ownerSection(context);
    const parentPath = owner?.featureFiles.parent;
    const isOpen = context.store.LoadedFiles().some((file) => file.path === parentPath);
    if (!isOpen)
    {
        return null;
    }
    const inputs = catalogInputs(context.store, owner);
    const signature = signatureOf(context.store, inputs);
    if (!sameSignature(signature, cached.signature))
    {
        cached = {
            signature,
            built: BuildSectionCatalog(inputs),
        };
    }
    return cached.built.catalog;
}

function problem(message)
{
    return [{
        path: FEATURE_KEY,
        message,
    }];
}

// A linked row's problems: a build error, or a status id other than the one its feature makes.
export function FeatureLinkProblems(row, context)
{
    const catalog = IsPathSet(row, FEATURE_KEY)
        ? LinkedCatalog(context)
        : null;
    if (!catalog)
    {
        return NO_PROBLEMS;
    }
    const id = row[context.section.keyField];
    try
    {
        ProjectFeatureParts(row, catalog, id);
    }
    catch (error)
    {
        const broken = KitText(
            context.kit,
            LINK_BROKEN_TEXT,
            { error: error.message },
        );
        return problem(broken);
    }
    const feature = row[FEATURE_KEY];
    const statusId = catalog.features[feature]?.[STATUS_ID_KEY];
    if (statusId === id)
    {
        return NO_PROBLEMS;
    }
    const words = {
        id,
        feature,
        statusId,
    };
    const wrongStatus = KitText(
        context.kit,
        LINK_WRONG_STATUS_TEXT,
        words,
    );
    return problem(wrongStatus);
}

async function loadFeatureFiles(context)
{
    const owner = ownerSection(context);
    if (!owner)
    {
        return;
    }
    const { store } = context;
    await Promise.all(Object.values(owner.featureFiles).map((file) => store.Load(file)));
    const listed = await Promise.all(familyFolders(store, owner).map((folder) =>
    {
        return store.FolderFiles(folder);
    }));
    await Promise.all(listed.flat().map((file) => store.Load(file)));
}

RegisterFieldCheck(FEATURE_LINKS_CHECK, FeatureLinkProblems, loadFeatureFiles);
