// The one reader for the Studio's shared config in studio/config/*.json: a value by its dot path,
// and selector templates filled with tokens. A missing file, path or token throws.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { LookUpPath } from '../../../../src/model/valuePath.js';
import domConfig from '../config/dom.json' with { type: 'json' };
import featuresConfig from '../config/features.json' with { type: 'json' };
import storageConfig from '../config/storage.json' with { type: 'json' };
import studioSettingsConfig from '../config/studioSettings.json' with { type: 'json' };
import configMeta from './studioConfig.json' with { type: 'json' };

const ConfigFiles = Object.freeze({
    dom: domConfig,
    features: featuresConfig,
    storage: storageConfig,
    studioSettings: studioSettingsConfig,
});
const {
    files: FileName,
    paths: SectionPath,
    types: ValueType,
    depths: CheckDepth,
    errors: ErrorPrefix,
} = configMeta;
const UNFILLED_TOKEN = /\{[\w.:]+\}/;

/** A whole config file by name, such as 'dom'. */
export function StudioConfig(fileName)
{
    const config = Object.hasOwn(ConfigFiles, fileName)
        ? ConfigFiles[fileName]
        : null;
    if (!config)
    {
        throw new Error(ErrorPrefix.unknownFile + fileName);
    }
    return config;
}

/** The value at a dot path inside one config file; throws when nothing is there. */
export function ConfigValue(fileName, path)
{
    const { found, value } = LookUpPath(StudioConfig(fileName), path);
    if (!found)
    {
        throw new Error(`${ErrorPrefix.missingValue}${fileName}:${path}`);
    }
    return value;
}

/** Fills a config template's {tokens}; every token must be given. */
export function FillConfigTemplate(template, tokens)
{
    const filled = FillTemplate(template, tokens);
    const unfilled = UNFILLED_TOKEN.exec(filled);
    if (unfilled)
    {
        throw new Error(ErrorPrefix.unfilledToken + unfilled[0]);
    }
    return filled;
}

function checkedObject(
    section,
    label,
    depth,
)
{
    return new Proxy(section, {
        get(target, key)
        {
            if (typeof key !== ValueType.string)
            {
                return target[key];
            }
            if (!Object.hasOwn(target, key))
            {
                throw new Error(`${ErrorPrefix.missingValue}${label}.${key}`);
            }
            const value = target[key];
            if (
                depth > 1
                && value
                && typeof value === ValueType.object
                && !Array.isArray(value)
            )
            {
                return checkedObject(
                    value,
                    `${label}.${key}`,
                    depth - 1,
                );
            }
            return value;
        },
    });
}

/** A config object whose unknown keys throw instead of reading as undefined. */
export function ConfigSection(fileName, path)
{
    const section = ConfigValue(fileName, path);
    return checkedObject(
        section,
        `${fileName}:${path}`,
        CheckDepth.section,
    );
}

/** Element ids in index.html that two or more modules share, from config/dom.json. */
export const DomIds = ConfigSection(FileName.dom, SectionPath.ids);

/** Shared selector templates from config/dom.json; fill them with FillConfigTemplate. */
export const DomSelectors = ConfigSection(FileName.dom, SectionPath.selectors);

/** Tool settings edited in Game content -> Studio settings (config/studioSettings.json). */
export const StudioSettings = checkedObject(
    StudioConfig(FileName.studioSettings),
    FileName.studioSettings,
    CheckDepth.settings,
);
