// Processo principal: janela sem moldura, permissões WebHID, bandeja, notificações e preferências.
const { app, BrowserWindow, ipcMain, session, Tray, Menu, Notification, nativeImage, protocol, net, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { AudioManager, readCapped } = require('./audio');
const { Updater, REPO_PAGE } = require('./updater');

// userData fixo em ~/.config/mhub-linux (definido antes do setName, que mudaria a pasta);
// o nome "OpenMHub" aparece nas notificações. A classe da janela é "mhub-linux", igual ao .desktop.
const APP_CLASS = 'mhub-linux';
const NAME = 'OpenMHub';
app.setPath('userData', path.join(app.getPath('appData'), 'mhub-linux'));
app.setName(NAME);
app.setDesktopName(`${APP_CLASS}.desktop`);
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('class', APP_CLASS);
// Fotos dos aparelhos: mhub-img://cdn.mchose.com.cn/<caminho> (ver serveImage).
protocol.registerSchemesAsPrivileged([{ scheme: 'mhub-img', privileges: { standard: true, secure: true } }]);
const SHOT = process.env.MHUB_SHOT;
// Teste de captura usa perfil à parte para não brigar com uma instância aberta.
if (SHOT) app.setPath('userData', path.join(os.tmpdir(), 'mhub-linux-shot'));

// Fabricantes USB dos aparelhos MCHOSE (YJX-CHIP e SINOWEALTH).
const VENDORS = new Set([0x3837, 0x41e4, 0x291d, 0x0d8c]); // 0d8c: V9 PRO pelo cabo (a regra udev limita ao PID 0343)
const ASSETS = path.join(__dirname, 'assets');
const ICON = path.join(ASSETS, 'icon-256.png');

// ---------- Idioma ----------
// Textos do processo principal (bandeja, notificações, início automático). O idioma vem da
// interface (prefs.lang, gravado por window.mhub.setLang); antes disso, do idioma do sistema.
const TEXT = {
  en: {
    device: 'Device', disconnected: '{name} — disconnected', asleep: '{name} — asleep', charging: ' (charging)',
    wired: 'cable', noDevices: 'No devices', open: 'Open {app}', quit: 'Quit',
    lowTitle: 'Low battery', lowBody: '{name} is at {n}% battery.', fullTitle: 'Fully charged', fullBody: '{name} is at 100% battery.',
    lockOn: '{lock} on', lockOff: '{lock} off', autostartComment: 'Battery and settings for MCHOSE peripherals',
    profile: '{name} profile', onDevice: 'On the device',
    updTitle: 'New OpenMHub version', updBody: 'Version {v} is available. Open the settings to update.',
  },
  'pt-BR': {
    device: 'Dispositivo', disconnected: '{name} — desconectado', asleep: '{name} — em repouso', charging: ' (carregando)',
    wired: 'cabo', noDevices: 'Nenhum dispositivo', open: 'Abrir {app}', quit: 'Sair',
    lowTitle: 'Bateria fraca', lowBody: '{name} está com {n}% de bateria.', fullTitle: 'Carga completa', fullBody: '{name} está com 100% de bateria.',
    lockOn: '{lock} ativado', lockOff: '{lock} desativado', autostartComment: 'Bateria e configurações dos periféricos MCHOSE',
    profile: 'Perfil do {name}', onDevice: 'No aparelho',
    updTitle: 'Versão nova do OpenMHub', updBody: 'A versão {v} está disponível. Abra as configurações para atualizar.',
  },
  es: {
    device: 'Dispositivo', disconnected: '{name} — desconectado', asleep: '{name} — en suspensión', charging: ' (cargando)',
    wired: 'cable', noDevices: 'No hay dispositivos', open: 'Abrir {app}', quit: 'Salir',
    lowTitle: 'Batería baja', lowBody: '{name} tiene un {n}\u00a0% de batería.', fullTitle: 'Carga completa', fullBody: '{name} tiene un 100\u00a0% de batería.',
    lockOn: '{lock} activado', lockOff: '{lock} desactivado', autostartComment: 'Batería y configuración de periféricos MCHOSE',
    profile: 'Perfil de {name}', onDevice: 'En el dispositivo',
    updTitle: 'Nueva versión de OpenMHub', updBody: 'La versión {v} está disponible. Abre la configuración para actualizar.',
  },
  fr: {
    device: 'Périphérique', disconnected: '{name} — déconnecté', asleep: '{name} — en veille', charging: ' (en charge)',
    wired: 'câble', noDevices: 'Aucun périphérique', open: 'Ouvrir {app}', quit: 'Quitter',
    lowTitle: 'Batterie faible', lowBody: 'Batterie de {name}\u202f: {n}\u202f%.', fullTitle: 'Charge complète', fullBody: 'Batterie de {name}\u202f: 100\u202f%.',
    lockOn: '{lock} activé', lockOff: '{lock} désactivé', autostartComment: 'Batterie et réglages des périphériques MCHOSE',
    profile: 'Profil de {name}', onDevice: 'Sur le périphérique',
    updTitle: 'Nouvelle version d’OpenMHub', updBody: 'La version {v} est disponible. Ouvrez les réglages pour mettre à jour.',
  },
};
// getLocale() só vale depois do ready; antes (--set-autostart) usa as variáveis do sistema.
const sysLocale = () => app.getLocale() || process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '';
const lang = () => {
  if (prefs.lang) return prefs.lang;
  const sys = sysLocale().toLowerCase();
  return sys.startsWith('pt') ? 'pt-BR' : sys.startsWith('es') ? 'es' : sys.startsWith('fr') ? 'fr' : 'en';
};
function tr(key, vars = {}) {
  const s = (TEXT[lang()] || TEXT.en)[key] ?? TEXT.en[key];
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
const MODES = { wired: () => tr('wired'), '2.4g': () => '2.4G', bt: () => 'Bluetooth' };

let win = null;
let tray = null;
let trayOk = false;
let quitting = false;
let devices = [];
let lastStatus = '';
const alerts = new Map(); // id -> { low, full }: já notificou neste ciclo

// ---------- Preferências ----------
const DEFAULTS = {
  closeToTray: true, autostart: false, lowBattery: 20, lowNotify: true, notifyFull: false, lockNotify: true, dpiNotify: true,
  autoCheck: true, updateNotify: true, // procurar versão nova ao abrir (no máximo 1 vez por dia) e avisar pela bandeja
  lang: '', // '' = ainda não escolhido pela interface (usa o idioma do sistema)
};
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json');
let prefs = { ...DEFAULTS };

function loadPrefs() {
  try {
    const saved = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'));
    for (const k of Object.keys(DEFAULTS)) if (k in saved) prefs[k] = clean(k, saved[k]);
  } catch { /* primeiro uso ou arquivo inválido */ }
}

function savePrefs() {
  fs.mkdirSync(path.dirname(prefsFile()), { recursive: true });
  fs.writeFileSync(`${prefsFile()}.tmp`, JSON.stringify(prefs, null, 2));
  fs.renameSync(`${prefsFile()}.tmp`, prefsFile()); // atômico: queda no meio não zera as preferências
}

function clean(key, value) {
  if (key === 'lowBattery') {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(90, Math.max(1, n)) : DEFAULTS.lowBattery;
  }
  if (key === 'lang') return Object.hasOwn(TEXT, value) ? value : '';
  return Boolean(value);
}

// ---------- Fotos dos aparelhos ----------
// As fotos não vêm no app: na primeira vez são baixadas do CDN da MCHOSE e ficam em
// userData/device-images. Só aceita esse CDN. Sem rede devolve 404 e a interface usa o ícone genérico.
const IMG_HOST = 'cdn.mchose.com.cn';
const IMG_MAX = 20 * 1024 * 1024;
const imgDir = () => path.join(app.getPath('userData'), 'device-images');
const imgJobs = new Map(); // arquivo -> Promise (vários <img> da mesma foto baixam uma vez só)
const imgFailed = new Map(); // arquivo -> horário da falha (não tenta de novo por 1 min)

async function downloadImage(src, file) {
  // no-store: a foto já fica no nosso cache. redirect error: não segue para fora do CDN.
  const res = await net.fetch(src, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60000) });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) throw new Error(`${res.status} ${type}`);
  const buf = await readCapped(res, IMG_MAX);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.part`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file); // atômico: nunca fica meia foto no cache
}

async function serveImage(req) {
  const url = new URL(req.url);
  // pathname já vem normalizado (sem ..) e codificado; só .png/.jpg/.webp do CDN.
  if (url.host !== IMG_HOST || !/^\/[\w%./-]+\.(png|jpe?g|webp)$/i.test(url.pathname)) {
    return new Response('', { status: 403 });
  }
  const ext = path.extname(url.pathname).toLowerCase();
  const file = path.join(imgDir(), crypto.createHash('sha1').update(url.pathname).digest('hex') + ext);
  if (!fs.existsSync(file)) {
    if (Date.now() - (imgFailed.get(file) || 0) < 60000) return new Response('', { status: 404 });
    if (!imgJobs.has(file)) {
      imgJobs.set(file, downloadImage(`https://${IMG_HOST}${url.pathname}`, file)
        .then(() => imgFailed.delete(file))
        .catch((e) => { imgFailed.set(file, Date.now()); console.warn('Foto indisponível:', url.pathname, e.message); })
        .finally(() => imgJobs.delete(file)));
    }
    await imgJobs.get(file);
    if (!fs.existsSync(file)) return new Response('', { status: 404 });
  }
  const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return new Response(fs.readFileSync(file), { headers: { 'content-type': type, 'cache-control': 'max-age=31536000' } });
}

// ---------- Início automático ----------
// Mesma pasta que o install.sh limpa ao desinstalar (respeita XDG_CONFIG_HOME).
const configHome = () => process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'), '.config');
const autostartFile = () => path.join(configHome(), 'autostart', 'mhub-linux.desktop');

function applyAutostart() {
  const file = autostartFile();
  if (!prefs.autostart) {
    fs.rmSync(file, { force: true });
    applyHyprAutostart(false);
    return;
  }
  // O lançador define MHUB_LAUNCHER; sem ele, chama o electron42 direto.
  const exec = process.env.MHUB_LAUNCHER
    ? `"${process.env.MHUB_LAUNCHER}" --hidden`
    : `env -u ELECTRON_RUN_AS_NODE electron42 "${app.getAppPath()}" --hidden`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${NAME}`,
    `Comment=${tr('autostartComment')}`,
    `Exec=${exec}`,
    'Icon=mhub-linux',
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n'));
  applyHyprAutostart(true, exec);
}

// Hyprland ignora ~/.config/autostart (sem uwsm/dex): mantém uma linha marcada no config principal.
const HYPR_MARK = 'mhub-linux-autostart';

function hyprConfig() {
  if (process.env.MHUB_HYPR_CONF) return process.env.MHUB_HYPR_CONF;
  const dir = path.join(configHome(), 'hypr');
  // Com hyprland.lua presente o Hyprland usa ele no lugar do hyprland.conf.
  return ['hyprland.lua', 'hyprland.conf'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f)) || null;
}

function applyHyprAutostart(enabled, exec) {
  const hypr = !!process.env.HYPRLAND_INSTANCE_SIGNATURE || /hyprland/i.test(process.env.XDG_CURRENT_DESKTOP || '');
  // Liga só no Hyprland; desligar limpa a linha mesmo fora dele.
  if (enabled && !hypr && !process.env.MHUB_HYPR_CONF) return;
  const file = hyprConfig();
  if (!file) return;
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  const line = file.endsWith('.lua')
    ? `hl.on("hyprland.start", function() hl.exec_cmd(${JSON.stringify(exec)}) end) -- ${HYPR_MARK}`
    : `exec-once = ${exec} # ${HYPR_MARK}`;
  const lines = text.split('\n');
  const marked = (l) => l.trimEnd().endsWith(HYPR_MARK);
  if (enabled && lines.filter(marked).length === 1 && lines.includes(line)) return;
  let next = lines.filter((l) => !marked(l)).join('\n');
  if (enabled) next += `${next && !next.endsWith('\n') ? '\n' : ''}${line}\n`;
  if (next === text) return;
  const bak = `${file}.mhub-bak`;
  if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
  // Grava no arquivo real (o link de um gerenciador de dotfiles continua apontando para ele), de forma atômica:
  // uma queda no meio não deixa o config do Hyprland vazio.
  const real = fs.realpathSync(file);
  const tmp = `${real}.mhub-tmp`;
  fs.writeFileSync(tmp, next, { mode: fs.statSync(real).mode });
  fs.renameSync(tmp, real);
}

// ---------- WebHID ----------
// Só a própria interface (file://) recebe WebHID; qualquer outra origem não ganha permissão nenhuma.
const fromApp = (url) => String(url || '').startsWith('file://');
const APP_PERMS = new Set(['hid', 'clipboard-sanitized-write']);
function allowHid() {
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler((_wc, permission, origin) => fromApp(origin) && APP_PERMS.has(permission));
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(fromApp(wc.getURL()) && APP_PERMS.has(permission)));
  ses.setDevicePermissionHandler((details) => details.deviceType === 'hid' && fromApp(details.origin) && VENDORS.has(details.device.vendorId));
  // requestDevice(): escolhe o primeiro aparelho compatível sem mostrar seletor.
  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    const dev = details.deviceList.find((d) => VENDORS.has(d.vendorId));
    callback(dev ? dev.deviceId : '');
  });
}

// ---------- Janela ----------
function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow(hidden) {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    frame: false,
    show: !hidden,
    icon: ICON,
    backgroundColor: '#f2f3f7',
    title: NAME,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // A janela só mostra a própria interface: um link ou arquivo arrastado não navega nem abre janela.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // Captura de tela para testes: MHUB_SHOT=arquivo.png [MHUB_JS="código"] electron42 .
  if (SHOT) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 4000));
      if (process.env.MHUB_JS) {
        await win.webContents.executeJavaScript(process.env.MHUB_JS).catch((e) => console.error(e));
        await new Promise((r) => setTimeout(r, 2500));
      }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(SHOT, img.toPNG());
      app.quit();
    });
    win.webContents.on('console-message', (e) => console.log('[renderer]', e.message));
  }
  // Fechar esconde na bandeja, se houver bandeja.
  win.on('close', (e) => {
    if (!quitting && !SHOT && prefs.closeToTray && trayOk) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => { win = null; });
}

// ---------- Bandeja ----------
function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(ASSETS, 'tray-32.png'));
    tray = new Tray(img);
    tray.setToolTip(NAME);
    tray.on('click', showWindow);
    updateTray();
    trayOk = true;
  } catch (e) {
    console.error('Bandeja indisponível:', e.message);
    tray = null;
    trayOk = false;
    return;
  }
  // No Wayland a bandeja depende de um StatusNotifierWatcher (waybar, etc.).
  execFile('gdbus', ['call', '--session', '--dest', 'org.freedesktop.DBus', '--object-path', '/',
    '--method', 'org.freedesktop.DBus.NameHasOwner', 'org.kde.StatusNotifierWatcher'], (err, out) => {
    if (!err && out.includes('false')) {
      trayOk = false;
      if (win && !win.isVisible()) showWindow();
    }
  });
}

function deviceLine(d) {
  const name = d.name || d.id || tr('device');
  if (d.online === false) return tr('disconnected', { name });
  if (d.sleeping) return tr('asleep', { name });
  let s = `${name} — ${typeof d.battery === 'number' ? `${d.battery}%` : '—'}`;
  if (d.charging) s += tr('charging');
  if (Object.hasOwn(MODES, d.mode)) s += ` · ${MODES[d.mode]()}`;
  return s;
}

function updateTray() {
  if (!tray) return;
  const lines = devices.map(deviceLine);
  tray.setToolTip([NAME, ...(lines.length ? lines : [tr('noDevices')])].join('\n'));
  const items = lines.length
    ? lines.map((label) => ({ label, enabled: false }))
    : [{ label: tr('noDevices'), enabled: false }];
  // Troca rápida de perfil: um submenu por aparelho com perfis do app.
  const pick = (id, index) => () => win?.webContents.send('tray-profile', { id, index });
  const profileMenus = devices.filter((d) => d.profiles).map((d) => ({
    label: tr('profile', { name: d.name || tr('device') }),
    submenu: [
      { label: tr('onDevice'), type: 'radio', checked: d.profiles.active === -1, click: pick(d.id, -1) },
      { type: 'separator' },
      ...d.profiles.names.map((n, i) => ({ label: n.replace(/&/g, '&&'), type: 'radio', checked: d.profiles.active === i, click: pick(d.id, i) })),
    ],
  }));
  tray.setContextMenu(Menu.buildFromTemplate([
    ...items,
    ...(profileMenus.length ? [{ type: 'separator' }, ...profileMenus] : []),
    { type: 'separator' },
    { label: tr('open', { app: NAME }), click: showWindow },
    { label: tr('quit'), click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------- Notificações ----------
const tagged = new Map(); // tag -> Notification: a nova do mesmo tag substitui a anterior

function notify(title, body, opts = {}) {
  if (!Notification.isSupported()) return null;
  const tag = opts.tag ? String(opts.tag) : '';
  if (tag && tagged.has(tag)) {
    try { tagged.get(tag).close(); } catch { /* já fechada */ }
  }
  const n = new Notification({
    title: String(title ?? ''),
    body: String(body ?? ''),
    icon: ICON,
    silent: opts.silent !== undefined ? !!opts.silent : !!tag,
    ...(['low', 'normal', 'critical'].includes(opts.urgency) ? { urgency: opts.urgency } : {}),
  });
  n.on('click', showWindow);
  if (tag) {
    tagged.set(tag, n);
    n.on('close', () => { if (tagged.get(tag) === n) tagged.delete(tag); });
  }
  n.show();
  return n;
}

function checkBattery(d) {
  if (typeof d.battery !== 'number' || d.online === false || d.sleeping) return;
  const st = alerts.get(d.id) || { low: false, full: false };
  const name = d.name || tr('device');
  // Bateria fraca: uma vez por ciclo de descarga.
  if (d.charging || d.battery > prefs.lowBattery + 5) st.low = false;
  else if (!st.low && d.battery <= prefs.lowBattery) {
    st.low = true;
    if (prefs.lowNotify) notify(tr('lowTitle'), tr('lowBody', { name, n: d.battery }));
  }
  // Carga completa (opcional).
  if (!d.charging || d.battery < 95) st.full = false;
  else if (!st.full && d.battery >= 100) {
    st.full = true;
    if (prefs.notifyFull) notify(tr('fullTitle'), tr('fullBody', { name }));
  }
  alerts.set(d.id, st);
}

// Perfis do app (até 6 nomes) e o ativo; -1 = o que está no aparelho.
function cleanProfiles(p) {
  if (!p || !Array.isArray(p.names) || !p.names.length) return null;
  const names = p.names.slice(0, 6).map((n) => String(n ?? '').slice(0, 24));
  const active = Number.isInteger(p.active) && p.active >= -1 && p.active < names.length ? p.active : -1;
  return { names, active };
}

function onStatus(list) {
  if (!Array.isArray(list)) return;
  devices = list.filter((d) => d && typeof d === 'object').map((d) => ({
    id: String(d.id ?? d.name ?? ''),
    name: String(d.name ?? ''),
    kind: d.kind,
    battery: typeof d.battery === 'number' ? Math.round(d.battery) : null,
    charging: !!d.charging,
    mode: d.mode,
    online: d.online,
    sleeping: !!d.sleeping,
    profiles: cleanProfiles(d.profiles),
  }));
  devices.forEach(checkBattery);
  const key = JSON.stringify(devices);
  if (key !== lastStatus) {
    lastStatus = key;
    updateTray();
  }
}

// ---------- Caps Lock / Num Lock / Scroll Lock ----------
// Lê os LEDs de cada teclado no sysfs (um nó por teclado, inclusive o receptor MCHOSE);
// basta um aceso para contar como ligado. fs.watch não funciona no sysfs, então consulta a cada 300 ms.
const LEDS_DIR = process.env.MHUB_LEDS_DIR || '/sys/class/leds';
const LOCKS = { capslock: 'Caps Lock', numlock: 'Num Lock', scrolllock: 'Scroll Lock' };
let ledFiles = {}; // lock -> [caminhos de brightness]
let lockState = null; // lock -> boolean
let lockTimer = null;
let lockScan = 0;

function scanLeds() {
  const found = { capslock: [], numlock: [], scrolllock: [] };
  let names = [];
  try { names = fs.readdirSync(LEDS_DIR); } catch { /* sem sysfs */ }
  for (const n of names) {
    const m = /^input\d+::(capslock|numlock|scrolllock)$/.exec(n);
    if (m) found[m[1]].push(path.join(LEDS_DIR, n, 'brightness'));
  }
  const changed = JSON.stringify(found) !== JSON.stringify(ledFiles);
  ledFiles = found;
  return changed;
}

function readLocks() {
  const st = {};
  for (const lock of Object.keys(LOCKS)) {
    st[lock] = ledFiles[lock].some((f) => {
      try { return Number(fs.readFileSync(f, 'utf8').trim()) > 0; } catch { return false; }
    });
  }
  return st;
}

function pollLocks() {
  // Teclados entram e saem (receptor, cabo): refaz a lista a cada ~3 s.
  // Se um teclado entrou ou saiu, só atualiza a referência (evita aviso falso ao tirar o receptor).
  const changed = lockScan++ % 10 === 0 && scanLeds();
  const st = readLocks();
  if (lockState && !changed) {
    for (const lock of Object.keys(LOCKS)) {
      if (st[lock] === lockState[lock]) continue;
      if (prefs.lockNotify) {
        notify(tr(st[lock] ? 'lockOn' : 'lockOff', { lock: LOCKS[lock] }), '', { tag: 'lock' });
      }
    }
  }
  lockState = st;
}

function startLockWatch() {
  if (lockTimer) return;
  scanLeds();
  lockState = readLocks(); // estado inicial não gera notificação
  lockTimer = setInterval(pollLocks, 300);
}

ipcMain.on('win', (_e, action) => {
  if (!win) return;
  if (action === 'min') win.minimize();
  else if (action === 'max') (win.isMaximized() ? win.unmaximize() : win.maximize());
  else if (action === 'close') win.close();
  else if (action === 'devtools') win.webContents.toggleDevTools();
});
ipcMain.on('status', (_e, list) => onStatus(list));
ipcMain.handle('prefs:get', () => ({ ...prefs }));
ipcMain.handle('prefs:set', (_e, key, value) => {
  if (!Object.hasOwn(DEFAULTS, key)) throw new Error(`Preferência desconhecida: ${key}`);
  prefs[key] = clean(key, value);
  savePrefs();
  if (key === 'autostart') applyAutostart();
  if (key === 'lowBattery') alerts.forEach((st) => { st.low = false; });
  if (key === 'lang') updateTray();
});
ipcMain.handle('version', () => app.getVersion());

// ---------- Atualização ----------
let updater = null;
ipcMain.handle('update:state', () => updater.state());
ipcMain.handle('update:check', () => updater.check());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('update:cancel', () => updater.cancel());
ipcMain.handle('update:dismiss', () => updater.dismiss());
ipcMain.handle('update:restart', () => { quitting = true; app.relaunch(); app.quit(); });
// Links da interface abrem no navegador, só para páginas do projeto no GitHub.
ipcMain.handle('open-external', (_e, url) => {
  const u = String(url || '');
  if (u !== REPO_PAGE && !u.startsWith(`${REPO_PAGE}/`)) throw new Error('endereço fora do projeto');
  return shell.openExternal(u);
});

function startUpdater() {
  updater = new Updater({
    dir: path.join(app.getPath('userData'), 'update'),
    // MHUB_UPDATE_FROM: testes fingem estar numa versão antiga para ver o aviso.
    version: process.env.MHUB_UPDATE_FROM || app.getVersion(),
    appPath: app.getAppPath(),
    fetch: (...a) => net.fetch(...a),
    onChange: (st) => {
      win?.webContents.send('update:state', st);
      noticeUpdate(st);
    },
  });
  if (SHOT) return;
  const tick = () => { if (prefs.autoCheck && updater.due()) updater.check({ quiet: true }); };
  setTimeout(tick, 8000);
  setInterval(tick, 3 * 3600 * 1000); // o app fica dias aberto na bandeja
}

// Versão nova: um aviso pela bandeja por versão, só com a janela fora de vista (com ela à vista, o aviso fica na tela).
function noticeUpdate(st) {
  if (!st.available || st.phase !== 'idle' || !prefs.updateNotify) return;
  if (win?.isVisible() && win.isFocused()) return;
  const v = updater.takeNotice();
  if (!v) return;
  notify(tr('updTitle'), tr('updBody', { v }))?.on('click', () => win?.webContents.send('update:open'));
}

// ---------- Áudio do headset (PipeWire) ----------
let audio = null;
// A interface manda só identidade, VID/PID e nome; tudo é conferido antes de virar arquivo de config.
function headsetArg(h) {
  const o = h && typeof h === 'object' ? h : {};
  const vid = Number(o.vid), pid = Number(o.pid);
  if (!VENDORS.has(vid) || !Number.isInteger(pid) || pid < 0 || pid > 0xffff) throw new Error('headset inválido');
  const identity = String(o.identity ?? '').slice(0, 64);
  if (!/^[a-z0-9-]+$/.test(identity)) throw new Error('identidade inválida');
  return { identity, vid, pid, name: String(o.name ?? 'Headset').replace(/[\u0000-\u001f]/g, '').slice(0, 48) };
}
ipcMain.handle('audio:state', (_e, h) => audio.state(headsetArg(h)));
ipcMain.handle('audio:set', (_e, h, cfg) => audio.set(headsetArg(h), cfg && typeof cfg === 'object' ? cfg : {}));
// Um headset com dado inválido fica de fora sem derrubar a sincronia dos outros.
ipcMain.handle('audio:sync', (_e, list) => audio.sync((Array.isArray(list) ? list : []).slice(0, 8).flatMap((h) => {
  try { return [headsetArg(h)]; } catch { return []; }
})));
ipcMain.handle('audio:bypass', (_e, h, on) => audio.bypass(headsetArg(h), !!on));
ipcMain.handle('audio:test', (_e, h) => audio.testSpeakers(headsetArg(h)));
ipcMain.handle('audio:mixer', (_e, h) => audio.mixer(headsetArg(h)));
ipcMain.handle('audio:volume', (_e, h, target, patch) => audio.setVolume(headsetArg(h), String(target), {
  vol: Number.isFinite(patch?.vol) ? patch.vol : null, mute: typeof patch?.mute === 'boolean' ? patch.mute : null,
}));
ipcMain.handle('audio:record', (_e, h) => audio.recordBack(headsetArg(h)));
// O medidor manda os níveis para a janela; a interface desliga quando a vista do microfone sai da tela.
ipcMain.handle('audio:meter', (e, h, on) => (on
  ? audio.meter(headsetArg(h), (lv) => { if (!e.sender.isDestroyed()) e.sender.send('audio:level', lv); })
  : audio.stopMeter()));
// Notificação vinda da interface (ex.: troca de DPI). tag 'dpi' respeita a preferência dpiNotify.
ipcMain.on('notify', (_e, title, body, opts) => {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (o.tag === 'dpi' && !prefs.dpiNotify) return;
  notify(title, body, { tag: o.tag, silent: o.silent, urgency: o.urgency });
});

// ---------- Início ----------
// --set-autostart=on|off: grava a preferência e o início automático e sai (usado pelo instalador).
const setAutostart = process.argv.find((a) => a.startsWith('--set-autostart='));
if (setAutostart) {
  let code = 0;
  try {
    loadPrefs();
    prefs.autostart = setAutostart.endsWith('=on');
    savePrefs();
    applyAutostart();
  } catch (e) {
    console.error(e.message);
    code = 1;
  }
  process.exit(code);
} else if (!SHOT && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Uma segunda cópia com --hidden (início automático repetido) não abre a janela.
  app.on('second-instance', (_e, argv) => { if (!argv.includes('--hidden')) showWindow(); });
  app.on('before-quit', () => { quitting = true; audio?.stopAll(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    protocol.handle('mhub-img', (req) => serveImage(req).catch((e) => {
      console.warn('mhub-img:', e.message);
      return new Response('', { status: 404 });
    }));
    loadPrefs();
    audio = new AudioManager(path.join(app.getPath('userData'), 'audio'));
    startUpdater();
    if (prefs.autostart) {
      try { applyAutostart(); } catch (e) { console.error(e.message); }
    }
    allowHid();
    if (!SHOT) {
      createTray();
      startLockWatch();
    }
    // --hidden só vale com bandeja; sem ela a janela abre normalmente.
    createWindow(process.argv.includes('--hidden') && trayOk);
  });
}
