'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const config = require('./studioDesktop.json');

const BRIDGE_NAME = 'scoreStudioDesktop';
const CHANNELS = config.desktop.ipc;

function Invoke(name)
{
    return (...args) => ipcRenderer.invoke(CHANNELS[name], ...args);
}

contextBridge.exposeInMainWorld(BRIDGE_NAME, {
    getInfo: Invoke('getInfo'),
    checkForUpdate: Invoke('checkForUpdate'),
    applyUpdate: Invoke('applyUpdate'),
    setChannel: Invoke('setChannel'),
    chooseRepoFolder: Invoke('chooseRepoFolder'),
    setMode: Invoke('setMode'),
    copyEditsToRepo: Invoke('copyEditsToRepo'),
    openFolder: Invoke('openFolder'),
});
