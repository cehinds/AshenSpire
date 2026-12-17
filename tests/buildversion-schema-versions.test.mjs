import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { check, release, REPO_ROOT, BUILD_IDENTITY_FILES, catalogSchemaVersionSpans, catalogVersionScanText } from '../tools/buildversion.mjs';
import { fixCoreProtection } from '../src/content/generated/fixCoreProtection.js';
import { gameProfileCatalog } from '../src/content/generated/gameProfiles.js';

import { catalogJSONExpression } from '../tools/catalog-json.mjs';
import fixture from './fixtures/buildversion-schema-versions.json' with { type: 'json' };
import { fileURLToPath } from 'node:url';
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';

test(fixture.calibration.testName, () =>
{
    const configuration = fixture.calibration;
    const path = fileURLToPath(new URL(configuration.modulePath, import.meta.url));
    const text = catalogVersionScanText(
        configuration.file,
        readFileSync(path, configuration.encoding),
    );
    const spans = catalogSchemaVersionSpans(configuration.file, text);
    assert.equal(spans.length, configuration.expectedCount, configuration.countMessage);
    assert.ok(
        spans.every(span =>
            JSON.parse(text.slice(span.start, span.end)) === configuration.reference
        ),
        configuration.valuesMessage,
    );
});

const file = 'src/content/generated/gameProfiles.js';
const original = readFileSync(resolve(REPO_ROOT, file), 'utf8');
const formats = [
  ['pretty', value => JSON.stringify(value, null, 2)],
  ['compact', value => JSON.stringify(value)],
  ['dictionary', value => catalogJSONExpression(value).expression],
  ['CRLF', value => JSON.stringify(value, null, 2).replaceAll('\n', '\r\n')],
];
const moduleText = (catalog, format) => 'export const gameProfileCatalog = ' + format(catalog) + ';\n';
const packedContentTables = [
  ['nodes', rows => rows], ['uiStrings', rows => rows],
  ['scoring', rows => ({ rows })], ['sharedOutfitArt', rows => ({ rows })],
];

function calibrationModule(table, format, noted = true)
{
    const configuration = fixture.calibration;
    return configuration.prefix + (noted ? configuration.wrapper : '')
        + format(table) + (noted ? configuration.suffix : configuration.plainSuffix);
}

function withNeighborVersions(table, version)
{
    for (const path of fixture.calibration.neighborPaths)
    {
        let owner = table;
        for (const segment of path.slice(0, -1))
        {
            owner = owner[segment] ??= {};
        }
        owner[path.at(-1)] = version;
    }
    return table;
}

function calibrationReferences(table)
{
    const [defeated, ...followthrough] = fixture.calibration.frames;
    return [
        ...table.frames[defeated].features,
        ...followthrough.map(path => table.frames[path]),
    ];
}

function assertVisibleVersion(text, version)
{
    const configuration = fixture.calibration;
    const scan = catalogVersionScanText(configuration.file, text);
    const spans = catalogSchemaVersionSpans(configuration.file, scan);
    assert.ok(
        spans.every(span => JSON.parse(scan.slice(span.start, span.end)) !== version),
        configuration.unownedMessage,
    );
}

test(fixture.calibration.boundaryTestName, () =>
{
    const configuration = fixture.calibration;
    for (const [, format] of formats.filter(([name]) => name !== configuration.dictionaryFormat))
    {
        for (const noted of [true, false])
        {
            const table = structuredClone(playerFrameCalibration);
            const text = calibrationModule(table, format, noted);
            assert.equal(
                catalogSchemaVersionSpans(configuration.file, text).length,
                configuration.expectedCount,
                configuration.countMessage,
            );
            for (const version of [release(REPO_ROOT), ...configuration.versions])
            {
                const changed = withNeighborVersions(structuredClone(table), version);
                const changedText = calibrationModule(changed, format, noted);
                assertVisibleVersion(changedText, version);
                for (const owner of calibrationReferences(changed))
                {
                    owner[configuration.field] = version;
                }
                assert.deepEqual(
                    catalogSchemaVersionSpans(
                        configuration.file,
                        calibrationModule(changed, format, noted),
                    ),
                    [],
                );
            }
            const [defeated, followthrough] = configuration.frames;
            table.frames[configuration.unknownFrame] = structuredClone(table.frames[followthrough]);
            const feature = structuredClone(table.frames[defeated].features[0]);
            feature.id = configuration.unknownFeature;
            table.frames[defeated].features.push(feature);
            const extended = calibrationModule(table, format, noted);
            assert.equal(
                catalogSchemaVersionSpans(configuration.file, extended).length,
                configuration.expectedCount,
                configuration.unownedMessage,
            );
            table.frames[defeated].features.push(structuredClone(
                table.frames[defeated].features[0],
            ));
            assert.equal(
                catalogSchemaVersionSpans(
                    configuration.file,
                    calibrationModule(table, format, noted),
                ).length,
                configuration.expectedCount - 1,
                configuration.malformedMessage,
            );
        }
    }
});

test(fixture.calibration.malformedTestName, () =>
{
    const configuration = fixture.calibration;
    for (const expression of configuration.unsupportedExpressions)
    {
        assert.throws(() =>
            catalogVersionScanText(
                configuration.file,
                configuration.prefix + expression + configuration.plainSuffix,
            )
        );
        assert.deepEqual(
            catalogSchemaVersionSpans(
                configuration.file,
                configuration.prefix + expression + configuration.plainSuffix,
            ),
            [],
        );
    }
    const text = calibrationModule(playerFrameCalibration, JSON.stringify);
    for (const replacement of [configuration.duplicateToken, configuration.brokenToken])
    {
        const malformed = text.replace(configuration.referenceToken, replacement);
        assert.deepEqual(
            catalogSchemaVersionSpans(configuration.file, malformed),
            [],
            configuration.malformedMessage,
        );
    }
    assert.deepEqual(
        catalogSchemaVersionSpans(
            configuration.file,
            text.replace(configuration.suffix, configuration.plainSuffix),
        ),
        [],
    );
    assert.deepEqual(catalogSchemaVersionSpans(file, text), []);
});

function checkCalibrationCases(root, row, version)
{
    const configuration = fixture.calibration;
    const target = resolve(root, configuration.file);
    const original = readFileSync(target, configuration.encoding);
    for (const [, format] of formats.filter(([name]) => name !== configuration.dictionaryFormat))
    {
        writeFileSync(target, calibrationModule(playerFrameCalibration, format));
        assert.equal(row().ok, true, row().detail);
    }
    for (const value of [version, ...configuration.versions])
    {
        const table = structuredClone(playerFrameCalibration);
        withNeighborVersions(table, value);
        writeFileSync(target, calibrationModule(table, JSON.stringify));
        const findings = row();
        assert.equal(findings.ok, false, configuration.unownedMessage);
        for (
            const field of [
                configuration.field,
                configuration.releaseField,
                configuration.displayField,
            ]
        )
        {
            assert.ok(findings.detail.includes(field), findings.detail);
        }
        for (const owner of calibrationReferences(table))
        {
            owner[configuration.field] = value;
        }
        writeFileSync(target, calibrationModule(table, JSON.stringify));
        assert.equal(row().ok, false, configuration.unownedMessage);
        writeFileSync(
            target,
            original + configuration.appendPrefix + JSON.stringify(value)
                + configuration.plainSuffix,
        );
        const appended = row();
        assert.equal(appended.ok, false, configuration.unownedMessage);
        assert.ok(appended.detail.includes(configuration.appendedField), appended.detail);
    }
    for (const expression of configuration.unsupportedExpressions)
    {
        writeFileSync(target, configuration.prefix + expression + configuration.plainSuffix);
        assert.equal(row().ok, false, configuration.malformedMessage);
    }
    writeFileSync(target, original);
}

test('catalog protocol versions clear only their schema sites, including when equal to the release', () => {
  const root = mkdtempSync(join(tmpdir(), 'buildversion-schema-'));
  try {
    for (const path of ['src', 'styles', 'index.html', 'buildordinal.json', ...BUILD_IDENTITY_FILES]) {
      cpSync(resolve(REPO_ROOT, path), resolve(root, path), { recursive: true });
    }
    const row = () => check(root).rows.find(row => row.name === 'B NO SECOND COPY');
    assert.equal(row().ok, true, row().detail);
    const rel = release(root);
    checkCalibrationCases(root, row, rel);
    for (const [name, format] of formats) {
      const agreeing = moduleText(JSON.parse(JSON.stringify(gameProfileCatalog).replaceAll('"version":"1.0.0"', `"version":"${rel}"`)), format);
      writeFileSync(resolve(root, file), agreeing);
      assert.equal(row().ok, true, `${name}: ${row().detail}`);
      for (const version of [rel, '9.9.z', 'latest']) {
        writeFileSync(resolve(root, file), agreeing.trimEnd() + ` export const SHOWN_VERSION = '${version}';\n`);
        assert.equal(row().ok, false, `${name}: appended declaration`);
        assert.match(row().detail, /SHOWN_VERSION/);
        const catalog = structuredClone(gameProfileCatalog);
        catalog.display = { version };
        catalog.modules.animation.defaults.display = { version };
        catalog.releaseVersion = version;
        writeFileSync(resolve(root, file), moduleText(catalog, format));
        assert.equal(row().ok, false, `${name}: additional version sites still fail`);
        assert.match(row().detail, /version =/);
        assert.match(row().detail, /releaseVersion =/);
        if (version === rel) assert.match(row().detail, /arm 1/);
      }
    }
    const taggingFile = 'src/content/generated/tagging.js';
    const cleanTagging = readFileSync(resolve(root, taggingFile), 'utf8');
    const versionRows = Array.from({ length: 20 }, () => ({ version: '9.9.z', repeatedProperty: 'repeated value' }));
    const encodedTagging = catalogJSONExpression(versionRows);
    assert.equal(encodedTagging.encoded, true);
    for (const text of [
      'export const tagging = ' + encodedTagging.expression + ';',
      cleanTagging + "\nexport const SHOWN_VERSION = '9.9.z';",
      'export const tagging = decodeCatalogJSON({"text":"[]","strings":["\\\"9.9.z\\\""]});',
      'export const tagging = anotherDecoder([]);',
    ]) {
      writeFileSync(resolve(root, taggingFile), text);
      assert.equal(row().ok, false, 'encoded tagging cannot hide a version or malformed payload');
    }
    writeFileSync(resolve(root, taggingFile), cleanTagging);
    // One complete-tree scan proves every newly packed file remains in row B.
    // The pure per-file corpus below covers malformed payloads and wrappers
    // without repeating this expensive repository traversal for each shape.
    writeFileSync(resolve(root, file), original);
    const cleanTables = [];
    for (const [name, wrap] of packedContentTables) {
      const tableFile = `src/content/generated/${name}.js`;
      cleanTables.push([tableFile, readFileSync(resolve(root, tableFile), 'utf8')]);
      const rows = Array.from({ length: 20 }, () => ({ repeatedProperty: 'repeated value' }));
      rows[0].version = '9.9.z';
      const packed = catalogJSONExpression(wrap(rows));
      assert.equal(packed.encoded, true);
      writeFileSync(resolve(root, tableFile), `export const ${name} = ${packed.expression};`);
    }
    const hiddenVersions = row();
    assert.equal(hiddenVersions.ok, false, 'packed content tables cannot hide release-version declarations');
    for (const [tableFile, text] of cleanTables) {
      assert.ok(hiddenVersions.detail.includes(tableFile), tableFile);
      writeFileSync(resolve(root, tableFile), text);
    }
    for (const expression of invalidEncodedExpressions) {
      writeFileSync(resolve(root, file), 'export const gameProfileCatalog = ' + expression + ';');
      assert.equal(row().ok, false, 'invalid encoded catalog fails row B closed');
      assert.match(row().detail, /encoded catalog/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('unrecognized generated fields and other files never receive a catalog-wide exemption', () => {
  assert.equal(catalogSchemaVersionSpans('src/content/generated/other.js', original).length, 0);
  for (const [name, format] of formats) {
    const catalog = structuredClone(gameProfileCatalog);
    catalog.modules.animation.defaults.display = { version: 'latest' };
    catalog.releaseVersion = 'latest';
    // A quoted brace/semicolon is data, never the end of the JSON export.
    catalog.display = { note: 'escaped quote " and }; and [brackets]', version: 'latest' };
    const text = catalogVersionScanText(file, moduleText(catalog, format));
    const exempt = catalogSchemaVersionSpans(file, text);
    assert.ok(exempt.length > 200, name); // 252 sites since the src/** hashes left the catalog (was >1000 with them)
    for (const span of exempt) assert.match(JSON.parse(text.slice(span.start, span.end)), /^\d+\.\d+\.\d+$/);
    for (const match of text.matchAll(/"latest"/g)) {
      assert.equal(exempt.some(span => span.start <= match.index && match.index < span.end), false, name);
    }
    assert.equal(catalogSchemaVersionSpans(file, text.replace('"contracts"', '"contracts":BROKEN,"bad"')).length, 0, `${name}: invalid JSON fails closed`);
  }
  assert.equal(catalogSchemaVersionSpans(file, 'export const gameProfileCatalog = {"contracts":{"version":"1.0.0","version":"latest"}};').length, 0, 'duplicate keys fail closed');
  assert.equal(catalogSchemaVersionSpans(file, 'export const gameProfileCatalog = {"contracts":{"version":"1.0.0"}} + unsafe;').length, 0, 'expressions receive no exemption');
});

const invalidEncodedExpressions = [
  ...[
    { text: '{}', strings: ['"9.9.z"'] },
    { text: '~1~', strings: ['"value"'] },
  ].map(payload => `decodeCatalogJSON(${JSON.stringify(payload)})`),
  'decodeCatalogJSON({"text":"{}","strings":[]}) + unsafe',
  'decodeCatalogJSON({"text":"{}","text":"{}","strings":[]})',
  'anotherDecoder({})',
];
test('encoded catalogs reject malformed, unknown, and unused dictionary material', () => {
  for (const expression of invalidEncodedExpressions) {
    assert.throws(() => catalogVersionScanText(file, 'export const gameProfileCatalog = ' + expression + ';'));
  }
});


for (const [taggingFile, exportName, wrap] of [
  ['src/content/generated/tagging.js', 'tagging', value => value],
  ...packedContentTables.map(([name, wrap]) => [`src/content/generated/${name}.js`, name, wrap]),
]) test(exportName + ' transport exposes decoded data and surrounding JavaScript without schema exemptions', () => {
  const value = wrap(Array.from({ length: 20 }, () => ({ version: '9.9.z', repeatedProperty: 'quoted }; \" value' })));
  const packed = catalogJSONExpression(value);
  assert.equal(packed.encoded, true);
  for (const newline of ['\n', '\r\n']) {
    const before = "export const BEFORE_VERSION = 'latest';" + newline;
    const after = newline + "export const AFTER_VERSION = '9.9.z';";
    const text = before + 'export const ' + exportName + ' = ' + packed.expression + ';' + after;
    const decoded = catalogVersionScanText(taggingFile, text);
    assert.equal(decoded, before + 'export const ' + exportName + ' = ' + JSON.stringify(value) + ';' + after);
    assert.deepEqual(catalogSchemaVersionSpans(taggingFile, decoded), [], 'no tagging version span is exempt');
  }
  for (const expression of invalidEncodedExpressions) {
    assert.throws(() => catalogVersionScanText(taggingFile, 'export const ' + exportName + ' = ' + expression + ';'));
  }
  const notedValue = Array.isArray(value) ? [{ $note: { purpose: 'authoring note' }, rows: value }]
    : { $note: { purpose: 'authoring note' }, ...value };
  const noted = `export const ${exportName} = withNotes(${JSON.stringify(notedValue)});`;
  assert.equal(catalogVersionScanText(taggingFile, noted), noted, 'note symbols keep the original literal fully visible');
  assert.deepEqual(catalogSchemaVersionSpans(taggingFile, noted), []);
});

test('generated mechanic versions exempt only registered manifest protocol fields', () => {
  const file = 'src/content/generated/fixCoreProtection.js';
  for (const [name, format] of formats.filter(([name]) => name !== 'dictionary')) {
    const definitions = structuredClone(fixCoreProtection);
    definitions[0][1].manifest.version = release(REPO_ROOT);
    definitions[0][1].service.display = {version:'latest'};
    const text = 'export const fixCoreProtection = '+format(definitions)+';\nexport const SHOWN_VERSION = "latest";\n';
    const spans = catalogSchemaVersionSpans(file,text);
    assert.equal(spans.length,definitions.length,name);
    for (const span of spans) assert.match(JSON.parse(text.slice(span.start,span.end)),/^\d+\.\d+\.\d+$/);
    for (const match of text.matchAll(/"latest"/g)) assert.equal(spans.some(span=>span.start<=match.index && match.index<span.end),false,name);
    assert.deepEqual(catalogSchemaVersionSpans('src/content/generated/unregisteredMechanics.js',text),[]);
    assert.deepEqual(catalogSchemaVersionSpans(file,text.replace('"manifest"','"manifest":BROKEN,"other"')),[]);
    assert.deepEqual(catalogSchemaVersionSpans(file,text.replace(';\nexport',' + unsafe;\nexport')),[]);
  }
});
