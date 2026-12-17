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

// The project name (with its unsaved mark) the page shows in its header, when one is open.
function WindowTitle(config, settings, project = '')
{
    const version = InstalledVersion(settings);
    const { titleFormat, titleFormatUnversioned, titleFormatProject } = config.desktop.window;
    if (!version)
    {
        return titleFormatUnversioned;
    }
    return project
        ? Fill(titleFormatProject, { version, project })
        : Fill(titleFormat, { version });
}

module.exports = { InstalledVersion, WindowTitle };
