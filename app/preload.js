const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mhub', {
  // Controles da janela: 'min' | 'max' | 'close' | 'devtools'.
  win: (action) => ipcRenderer.send('win', action),
  // Estado dos aparelhos para a bandeja e as notificações de bateria.
  status: (list) => ipcRenderer.send('status', list),
  // Perfil escolhido no menu da bandeja: cb({ id, index }), index -1 = o que está no aparelho.
  onTrayProfile: (cb) => ipcRenderer.on('tray-profile', (_e, msg) => cb(msg)),
  getPrefs: () => ipcRenderer.invoke('prefs:get'),
  setPref: (key, value) => ipcRenderer.invoke('prefs:set', key, value).then(() => undefined),
  // Idioma escolhido na interface ('en' | 'pt-BR'): bandeja, notificações e avisos de Caps Lock seguem ele.
  setLang: (lang) => ipcRenderer.invoke('prefs:set', 'lang', lang).then(() => undefined),
  version: () => ipcRenderer.invoke('version'),
  // Atualização do app (ver updater.js). onState recebe o estado a cada mudança; onOpen, o clique no aviso da bandeja.
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    cancel: () => ipcRenderer.invoke('update:cancel'),
    dismiss: () => ipcRenderer.invoke('update:dismiss'),
    restart: () => ipcRenderer.invoke('update:restart'),
    onState: (cb) => ipcRenderer.on('update:state', (_e, st) => cb(st)),
    onOpen: (cb) => ipcRenderer.on('update:open', () => cb()),
  },
  // Abre no navegador uma página do projeto no GitHub (o processo principal recusa outros endereços).
  openExternal: (url) => ipcRenderer.invoke('open-external', String(url)),
  // Efeitos de áudio do headset no PipeWire. h = { identity, vid, pid, name }.
  audio: {
    state: (h) => ipcRenderer.invoke('audio:state', h),
    set: (h, cfg) => ipcRenderer.invoke('audio:set', h, cfg),
    sync: (list) => ipcRenderer.invoke('audio:sync', list),
    // Comparar sem efeitos, testar os alto-falantes, gravar 5 s e ouvir, medidor do microfone.
    bypass: (h, on) => ipcRenderer.invoke('audio:bypass', h, !!on),
    test: (h) => ipcRenderer.invoke('audio:test', h),
    record: (h) => ipcRenderer.invoke('audio:record', h),
    meter: (h, on) => ipcRenderer.invoke('audio:meter', on ? h : null, !!on),
    mixer: (h) => ipcRenderer.invoke('audio:mixer', h),
    volume: (h, target, patch) => ipcRenderer.invoke('audio:volume', h, target, patch),
    onLevel: (cb) => ipcRenderer.on('audio:level', (_e, lv) => cb(lv)),
  },
  // Notificação na área de trabalho. opts: { tag, silent, urgency }. Mesmo tag substitui a anterior;
  // tag 'dpi' é ignorada quando a preferência dpiNotify está desligada.
  notify: (title, body, opts) => ipcRenderer.send('notify', String(title ?? ''), String(body ?? ''),
    opts && typeof opts === 'object'
      ? { tag: opts.tag, silent: opts.silent, urgency: opts.urgency }
      : {}),
});
