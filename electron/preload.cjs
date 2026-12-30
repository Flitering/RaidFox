// Мост между интерфейсом и основным процессом: только перечисленные функции.
const { contextBridge, ipcRenderer } = require("electron");

const on = (channel) => (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld("sherpa", {
    platform: process.platform,
    plugins: { action: (action, english) => ipcRenderer.invoke("plugins:action", action, english) },
    win: {
        minimize: () => ipcRenderer.invoke("win:minimize"),
        toggleMaximize: () => ipcRenderer.invoke("win:toggleMaximize"),
        close: () => ipcRenderer.invoke("win:close"),
        isMaximized: () => ipcRenderer.invoke("win:isMaximized"),
        onState: on("win:state"),
    },
    app: {
        info: () => ipcRenderer.invoke("app:info"),
        openExternal: (url) => ipcRenderer.invoke("shell:open", url),
        showFolder: (p) => ipcRenderer.invoke("shell:showFolder", p),
        prefs: () => ipcRenderer.invoke("app:prefs"),
        setPrefs: (patch) => ipcRenderer.invoke("app:setPrefs", patch),
    },
    store: {
        load: () => ipcRenderer.invoke("store:load"),
        save: (json) => ipcRenderer.invoke("store:save", json),
    },
    update: {
        get: () => ipcRenderer.invoke("update:get"),
        check: () => ipcRenderer.invoke("update:check"),
        download: () => ipcRenderer.invoke("update:download"),
        install: () => ipcRenderer.invoke("update:install"),
        onState: on("update:state"),
    },
    data: {
        sync: (modes) => ipcRenderer.invoke("data:sync", modes),
        info: () => ipcRenderer.invoke("data:info"),
        onProgress: on("data:progress"),
    },
});
