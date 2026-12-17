'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const config = require('./studioDesktop.json');

const BRIDGE_NAME = 'scoreStudioDesktop';
const CHANNELS = config.desktop.ipc;
const EVENTS = config.desktop.events;

function Invoke(name)
{
    return (...args) => ipcRenderer.invoke(CHANNELS[name], ...args);
}

// A subscription to one app event; calling the returned function unsubscribes.
function Subscribe(name)
{
    return (callback) =>
    {
        const listener = (event, payload) => callback(payload);
        ipcRenderer.on(EVENTS[name], listener);
        return () => ipcRenderer.removeListener(EVENTS[name], listener);
    };
}

contextBridge.exposeInMainWorld(BRIDGE_NAME, {
    onMenuCommand: Subscribe('menuCommand'),
    onUpdateProgress: Subscribe('updateProgress'),
    getInfo: Invoke('getInfo'),
    checkForUpdate: Invoke('checkForUpdate'),
    applyUpdate: Invoke('applyUpdate'),
    setChannel: Invoke('setChannel'),
    chooseRepoFolder: Invoke('chooseRepoFolder'),
    setMode: Invoke('setMode'),
    copyEditsToRepo: Invoke('copyEditsToRepo'),
    openFolder: Invoke('openFolder'),
    installUpdate: Invoke('installUpdate'),
    restartStudio: Invoke('restartStudio'),
    downloadInstaller: Invoke('downloadInstaller'),
    runInstaller: Invoke('runInstaller'),
    reportMenuState: Invoke('reportMenuState'),
    reportWindowTitle: Invoke('reportWindowTitle'),
});
