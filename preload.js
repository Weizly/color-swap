const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getFilePath: (file) => webUtils.getPathForFile(file),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveKey: (providerId, key) => ipcRenderer.invoke('settings:saveKey', providerId, key),
  clearKey: (providerId) => ipcRenderer.invoke('settings:clearKey', providerId),
  testKey: (providerId) => ipcRenderer.invoke('settings:testKey', providerId),
  chooseOutputDir: () => ipcRenderer.invoke('settings:chooseOutputDir'),
  setConcurrency: (n) => ipcRenderer.invoke('settings:setConcurrency', n),
  setDefaultProvider: (id) => ipcRenderer.invoke('settings:setDefaultProvider', id),
  openOutputDir: () => ipcRenderer.invoke('output:open'),
  openImage: (p) => ipcRenderer.invoke('image:open', p),
  addJob: (payload) => ipcRenderer.invoke('job:add', payload),
  retryTasks: (taskIds) => ipcRenderer.invoke('job:retry', taskIds),
  exportJobZip: (jobId) => ipcRenderer.invoke('job:exportZip', jobId),
  queueState: () => ipcRenderer.invoke('queue:state'),
  onQueueUpdate: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('queue:update', listener);
    return () => ipcRenderer.removeListener('queue:update', listener);
  },
});
