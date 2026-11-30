'use strict';

const { Fill } = require('./template');

// The game's displayed build is `<release>.<ordinal>`, which build-snapshot.mjs writes to the
// manifest as `version`; the installed copy of it is the one version the window states.
function InstalledVersion(settings)
{
    return settings && settings.installed
        ? settings.installed.version || ''
        : '';
}

function WindowTitle(config, settings)
{
    const version = InstalledVersion(settings);
    const { titleFormat, titleFormatUnversioned } = config.desktop.window;
    return version
        ? Fill(titleFormat, { version })
        : titleFormatUnversioned;
}

module.exports = { InstalledVersion, WindowTitle };
