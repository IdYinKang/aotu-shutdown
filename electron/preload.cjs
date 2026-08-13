const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shutdownApi', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  schedule: (payload) => ipcRenderer.invoke('app:schedule', payload),
  cancel: () => ipcRenderer.invoke('app:cancel'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('app:state', listener);
    return () => ipcRenderer.removeListener('app:state', listener);
  }
});
