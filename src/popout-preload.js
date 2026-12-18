// Bridge for the window that holds a single page pulled out of the tabs
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('popout', {
  init: () => ipcRenderer.invoke('popout-init'),
  state: (state) => ipcRenderer.send('popout-state', state),
  visit: (visit) => ipcRenderer.send('popout-visit', visit),
  back: () => ipcRenderer.send('popout-return'),
});
