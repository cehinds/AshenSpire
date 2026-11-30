// Plans each feature's engine/mechanics/<slug>/ folder from content/source/features/.
// tools/mechanics-generate.mjs writes the plan, deletes folders of removed features, checks drift.
import { FillTemplate } from '../../src/model/textTemplate.js';
import { RuleSentences } from '../../src/model/features/ruleText.js';
import { RunsOnRunner } from '../../src/model/features/featureRunner.js';

const STATUS_KIND = 'status';
const NOTE_KEY = '$note';
const MANIFEST_VERSION = '1.0.0';
const ENTITY_ATTACH = 'entity';
const STATUS_ATTACH = 'status';
const LEGACY_PORTABILITY = 'legacy';
const PORTABLE_RUNTIME = 'portable';
const FILE_NAMES = Object.freeze({
    model: 'model.schema.json',
    interface: 'interface.json',
    service: 'service.json',
    cases: 'cases.json',
    guide: 'guide.md',
});
// A portable feature's runtime files are JSON rules engine/runtime runs; they stay as written.
const PORTABLE_KEPT_FILES = Object.freeze([
    FILE_NAMES.model,
    FILE_NAMES.interface,
    FILE_NAMES.service,
    FILE_NAMES.cases,
]);
const MANIFEST_FILE = 'mechanic.json';
const UNFILLED_TOKEN = /\{[\w.]+\}/;
const LINE_BREAK = '\n';

function json(value)
{
    return `${JSON.stringify(value, null, 2)}\n`;
}

function slugOf(feature, words)
{
    const template = feature.kind === STATUS_KIND
        ? words.statusSlug
        : words.featureSlug;
    const slug = FillTemplate(template, feature);
    if (UNFILLED_TOKEN.test(slug))
    {
        throw new Error(`features/${feature.id}: folder name ${slug} has a value missing`);
    }
    return slug;
}

function isPortable(feature)
{
    return feature.runtime === PORTABLE_RUNTIME;
}

// A feature names its own legacy code while it has some; one fully on the runner names the runner.
function legacyCodeOf(catalog, feature)
{
    if (feature.legacyCode || !RunsOnRunner(feature, catalog))
    {
        return feature.legacyCode;
    }
    return catalog.parent.runner.code;
}

function manifestOf(catalog, feature, slug, sourceFile)
{
    const isStatus = feature.kind === STATUS_KIND;
    return {
        id: slug,
        tag: slug,
        version: MANIFEST_VERSION,
        family: isStatus
            ? STATUS_KIND
            : feature.family,
        label: feature.name,
        description: feature[NOTE_KEY],
        attaches: [
            isStatus
                ? STATUS_ATTACH
                : ENTITY_ATTACH,
        ],
        files: { ...FILE_NAMES },
        presentation: {
            icon: slug,
        },
        portability: isPortable(feature)
            ? PORTABLE_RUNTIME
            : LEGACY_PORTABILITY,
        legacy: legacyCodeOf(catalog, feature),
        feature: feature.id,
        source: sourceFile,
    };
}

function modelSchemaOf(feature)
{
    const properties = {};
    for (const [name, field] of Object.entries(feature.model ?? {}))
    {
        properties[name] = {
            type: field.type,
            minimum: field.minimum,
            default: field.default,
            description: field.label,
        };
    }
    return {
        type: 'object',
        properties,
        required: [],
        additionalProperties: false,
        'x-attach': ENTITY_ATTACH,
    };
}

function fieldLabel(feature, path)
{
    return feature.fields?.[path]?.label ?? path;
}

function guideOf(catalog, feature, slug, sourceFile)
{
    // Six lines at most: heading, purpose, rules, values and where to edit it.
    const words = catalog.parent.mechanicFolders;
    const rules = RuleSentences(catalog, feature).join(words.ruleJoin);
    const values = Object.entries(feature.values ?? {}).map(([name, value]) =>
    {
        return FillTemplate(words.valueItem, {
            label: fieldLabel(feature, `values.${name}`),
            value,
        });
    });
    const lines = [
        FillTemplate(words.guideHeading, {
            name: feature.name,
            slug,
        }),
        feature[NOTE_KEY],
        FillTemplate(words.rulesLine, { rules }),
        ...(values.length
            ? [FillTemplate(words.valuesLine, { values: values.join(words.listJoin) })]
            : []),
        FillTemplate(words.sourceLine, { file: sourceFile }),
    ];
    return `${lines.join(LINE_BREAK)}\n`;
}

function filesOf(catalog, feature, slug, sourceFile)
{
    const files = allFilesOf(catalog, feature, slug, sourceFile);
    if (!isPortable(feature))
    {
        return files;
    }
    const entries = Object.entries(files).filter(([name]) => !PORTABLE_KEPT_FILES.includes(name));
    return Object.fromEntries(entries);
}

function allFilesOf(catalog, feature, slug, sourceFile)
{
    return {
        [MANIFEST_FILE]: json(manifestOf(catalog, feature, slug, sourceFile)),
        [FILE_NAMES.model]: json(modelSchemaOf(feature)),
        [FILE_NAMES.interface]: json({
            mechanic: slug,
            commands: {},
            events: {},
            queries: {},
            listens: [],
            requires: [],
        }),
        [FILE_NAMES.service]: json({
            mechanic: slug,
            handlers: [],
        }),
        [FILE_NAMES.cases]: json([]),
        [FILE_NAMES.guide]: guideOf(catalog, feature, slug, sourceFile),
    };
}

// [{ slug, featureId, files: { name: text } }] for every feature in the loaded catalog.
export function PlanFeatureFolders(loaded)
{
    const { catalog, sources } = loaded;
    const words = catalog.parent.mechanicFolders;
    return Object.values(catalog.features).map(feature =>
    {
        const slug = slugOf(feature, words);
        return {
            slug,
            featureId: feature.id,
            files: filesOf(catalog, feature, slug, sources[feature.id]),
        };
    });
}

// True when a mechanic manifest was generated from a feature file.
export function IsFeatureManifest(manifest)
{
    return typeof manifest?.feature === 'string';
}
