'use strict';

const fs = require('node:fs');
const path = require('node:path');

const EMPTY_INSTALLED = {
    version: '',
    commit: '',
    channel: '',
    builtAt: '',
    snapshotDir: '',
};

function DefaultSettings(config)
{
    return {
        channel: config.defaultChannel,
        mode: config.desktop.modes[0],
        repoFolder: '',
        bundledCommit: '',
        lastUpdate: null,
        installed: { ...EMPTY_INSTALLED },
    };
}

function SettingsPath(userDataDir, config)
{
    return path.join(userDataDir, config.desktop.settingsFile);
}

function ReadSettings(userDataDir, config)
{
    const defaults = DefaultSettings(config);
    try
    {
        const stored = JSON.parse(fs.readFileSync(SettingsPath(userDataDir, config), 'utf8'));
        return {
            ...defaults,
            ...stored,
            installed: { ...defaults.installed, ...(stored.installed || {}) },
        };
    }
    catch
    {
        return defaults;
    }
}

function WriteSettings(userDataDir, config, settings)
{
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(
        SettingsPath(userDataDir, config),
        `${JSON.stringify(settings, null, 2)}\n`,
    );
}

module.exports = { DefaultSettings, ReadSettings, WriteSettings };
