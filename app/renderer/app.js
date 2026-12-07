import { icon, batteryIcon } from './icons.js';
import { mouseRender, keyboardRender, receiverRender } from './renders.js';
import { createDriver } from './drivers/index.js';
import { mousePane, bindMousePane } from './views/mouse.js';
import { headsetPane, bindHeadsetPane, headsetTabs } from './views/headset.js';
import { audioRefs } from './views/headset-audio.js';
import { profilesSidebar, bindProfilesSidebar, activateProfile } from './views/profiles.js';
import { adapterFor, loadProfiles, activeIndex } from './profiles.js';
import { overviewPane, bindOverview } from './views/overview.js';
import { testerPage, bindTester, TESTER_ICON } from './views/tester.js';
import { settingsPage, bindSettings, morph } from './views/settings.js';
import { t, lang, langPref, resolveLang } from './i18n.js';

// Módulos opcionais: se ainda não existirem, o app segue com as ilustrações e sem as abas do teclado.
const optional = (path) => import(path).catch((err) => { console.warn('módulo opcional', path, err.message); return {}; });
const [kbView, images] = await Promise.all([optional('./views/keyboard.js'), optional('./device-images.js')]);

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};

const state = {
  view: 'home',          // home | device | settings
  current: null,         // id do aparelho aberto
  tab: 'overview',
  drivers: new Map(),    // chave física -> driver
  status: new Map(),     // chave física -> último status
  theme: store.get('theme', 'light'),
  pollMs: store.get('pollMs', 3000),
  debug: store.get('debug', false),
  homeView: store.get('homeView', 'grid'),
  ui: new Map(),         // id do aparelho -> estado da interface (aba de teclas, DPI em edição...)
  prefs: null,           // preferências do processo principal (bandeja, notificações, autostart)
  update: null,          // estado da atualização (app/updater.js)
};

/* ---------- Tema e barra de título ---------- */
// state.theme: 'light' | 'dark' | 'system' (segue o claro/escuro da área de trabalho).
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const themeNow = () => (state.theme === 'system' ? (darkMq.matches ? 'dark' : 'light') : state.theme);
function applyTheme() {
  document.documentElement.setAttribute('theme-mode', themeNow());
  $('#btn-theme').innerHTML = icon(themeNow() === 'dark' ? 'sun' : 'moon');
}
darkMq.addEventListener('change', () => { if (state.theme === 'system') applyTheme(); });
$('#btn-refresh').innerHTML = icon('refresh');
$('#btn-settings').innerHTML = icon('gear');
$('#btn-refresh').title = t('tb.refresh');
$('#btn-theme').title = t('tb.theme');
$('#btn-settings').title = t('settings');
for (const b of document.querySelectorAll('[data-win]')) {
  b.innerHTML = icon(b.dataset.win);
  b.title = t('tb.' + b.dataset.win);
  b.onclick = () => window.mhub?.win(b.dataset.win);
}
// Troca de tema com círculo que se expande a partir do botão que pediu a troca.
function setTheme(choice, from) {
  const prev = state.theme, before = themeNow();
  state.theme = choice;
  const changes = themeNow() !== before; // ex.: Sistema com a área de trabalho clara e o app já claro
  state.theme = prev;
  const flip = () => { state.theme = choice; store.set('theme', choice); applyTheme(); render(true); };
  if (!changes || !from || !document.startViewTransition || reduceMotion) return flip();
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(flip).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 520, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}
$('#btn-theme').onclick = (e) => setTheme(themeNow() === 'dark' ? 'light' : 'dark', e.currentTarget);
$('#btn-settings').onclick = () => go('settings');
$('#btn-refresh').onclick = async (e) => {
  const b = e.currentTarget; b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
  await rescan(true);
};
window.addEventListener('keydown', (e) => { if (e.key === 'F12') window.mhub?.win('devtools'); });
// Foto do aparelho que não carregou (offline, CDN fora): marca como falha e redesenha;
// deviceImage passa a devolver null e cada tela usa o ícone genérico.
let imgRetry = null;
document.addEventListener('error', (e) => {
  const src = e.target?.tagName === 'IMG' && e.target.getAttribute('src');
  if (!src?.startsWith('mhub-img:') || !images.markFailed) return;
  images.markFailed(src);
  clearTimeout(imgRetry);
  imgRetry = setTimeout(() => render(true), 50);
}, true);

/* ---------- Descoberta de aparelhos ---------- */
// Cada interface USB vira um HIDDevice no WebHID; agrupamos pelo aparelho físico.
function physicalKey(d) {
  return `${d.vendorId.toString(16).padStart(4, '0')}:${d.productId.toString(16).padStart(4, '0')}`;
}

async function rescan(force = false) {
  const list = await navigator.hid.getDevices();
  const groups = new Map();
  for (const d of list) {
    const k = physicalKey(d);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  for (const [k, drv] of state.drivers) {
    if (!groups.has(k) || force) { await drv.close().catch(() => {}); state.drivers.delete(k); state.status.delete(k); }
  }
  for (const [k, devs] of groups) {
    if (state.drivers.has(k)) continue;
    const drv = createDriver(devs);
    if (!drv) continue;
    drv.onEvent = (ev) => onDeviceEvent(drv, ev);
    state.drivers.set(k, drv);
    try { await drv.open(); } catch (err) { console.warn('open', k, err); }
  }
  // Efeitos de áudio seguem os headsets presentes (liga ao conectar, desliga ao tirar).
  window.mhub?.audio?.sync(audioRefs([...state.drivers.values()])).catch(() => {});
  // Os cartões aparecem já com a lista de aparelhos; bateria e conexão chegam na leitura seguinte.
  state.scanned = true;
  render();
  await pollAll();
}

let polling = false;
async function pollAll() {
  if (polling) return;
  polling = true;
  try {
    await Promise.all([...state.drivers].map(async ([k, drv]) => {
      try { state.status.set(k, await drv.poll()); }
      catch (err) { console.warn('poll', k, err); state.status.set(k, { ...(state.status.get(k) || {}), error: String(err) }); }
    }));
  } finally { polling = false; }
  state.scanned = true;
  render();
  reportStatus();
}

// Manda um resumo para a bandeja e as notificações de bateria do processo principal.
function reportStatus() {
  const list = logicalDevices().map(({ id, drv, st }) => ({
    id, name: st.name || drv.name, kind: drv.kind, battery: st.battery ?? null, charging: !!st.charging,
    mode: st.mode, online: st.online, sleeping: !!st.sleeping, profiles: trayProfiles(drv, st),
  }));
  try { window.mhub?.status?.(list); } catch { /* sem processo principal (teste) */ }
}

// Perfis do app para o menu da bandeja: nomes e o ativo (-1 = o que está no aparelho).
// Só quando dá para trocar agora; sem isso a bandeja não mostra o submenu.
function trayProfiles(drv, st) {
  const ad = adapterFor(drv);
  if (!ad || !ad.ready() || st.online === false || st.sleeping) return null;
  const list = loadProfiles(ad.storageKey);
  return list.length ? { names: list.map((p) => p.name), active: activeIndex(list) } : null;
}

// Clique num perfil no menu da bandeja: mesma ativação da barra lateral.
try {
  window.mhub?.onTrayProfile?.(async ({ id, index } = {}) => {
    const item = logicalDevices().find((x) => x.id === id);
    if (!item || !Number.isInteger(index) || index < -1) return;
    await activateProfile(ctxFor(item), index, () => render(true));
    reportStatus();
  });
} catch { /* sem processo principal (teste) */ }

navigator.hid.addEventListener('connect', () => rescan());
navigator.hid.addEventListener('disconnect', () => rescan());
let timer = null;
function schedule() { clearInterval(timer); timer = setInterval(pollAll, state.pollMs); }

// Eventos espontâneos dos aparelhos (ex.: botão de DPI do mouse).
function onDeviceEvent(drv, ev) {
  if (ev.type === 'dpi') {
    try { window.mhub?.notify?.(`DPI ${ev.value}`, t('notify.dpi', { n: ev.index + 1, count: ev.count, name: drv.name }), { tag: 'dpi' }); } catch { /* sem processo principal */ }
    render();
  }
}

/* ---------- Aparelhos lógicos ---------- */
// O mesmo mouse pode aparecer pelo cabo e pelo receptor: mostramos um cartão só,
// dando preferência à conexão com fio (como o M HUB faz).
function logicalDevices() {
  const byId = new Map();
  for (const [k, drv] of state.drivers) {
    const st = state.status.get(k) || {};
    const id = drv.identity || k;
    const item = { key: k, id, drv, st };
    const prev = byId.get(id);
    const rank = (x) => (x.st.online === false ? 0 : 10 + (x.st.mode === 'wired' ? 3 : 0) + (x.st.battery != null ? 1 : 0));
    if (!prev || rank(item) > rank(prev)) byId.set(id, item);
  }
  // Cabo ligado mas mudo: a chave do mouse está em 2.4G e o cabo só carrega.
  for (const [k, drv] of state.drivers) {
    const st = state.status.get(k) || {};
    const best = byId.get(drv.identity || k);
    if (st.cableOnly && best && best.key !== k) best.st = { ...best.st, via: `${best.st.via} · ${t('via.cableOnly')}` };
  }
  return [...byId.values()].sort((a, b) => (a.drv.kind === 'mouse' ? 0 : 1) - (b.drv.kind === 'mouse' ? 0 : 1));
}

function statusRow(st) {
  const parts = [];
  if (st.online === false) {
    parts.push(`<span class="st muted">${icon('offline')}${t('st.disconnected')}</span>`);
  } else if (st.charging) {
    const full = st.battery >= 100;
    parts.push(`<span class="st charging ${full ? 'full' : ''}">${batteryIcon(st.battery, !full)}${t(full ? 'st.charged' : 'st.charging')}${st.battery != null ? ` · ${st.battery}%` : ''}</span>`);
  } else if (st.battery != null) {
    const low = st.battery < 20;
    parts.push(`<span class="st ${low ? 'low' : ''}">${batteryIcon(st.battery, false)}${st.battery}%</span>`);
  }
  const modes = { wired: ['wired', t('mode.wired')], '2.4g': ['wifi', '2.4G'], bt: ['bluetooth', 'Bluetooth'] };
  if (st.mode && modes[st.mode] && st.online !== false) parts.push(`<span class="st">${icon(modes[st.mode][0])}${modes[st.mode][1]}</span>`);
  return parts.join('');
}

// Cor escolhida pelo usuário para cada aparelho (o aparelho não informa a cor).
const colorOf = (id) => store.get('color:' + id, null);
// Tipo e VID/PID ajudam a achar o modelo no catálogo de imagens quando o nome não basta.
const imgOpts = (drv) => ({ kind: drv.kind, vendorId: drv.vendorId, productId: drv.productId });
function colorDots(id, model, drv) {
  const list = images.colorsFor?.(model, imgOpts(drv));
  if (!list || list.length < 2) return '';
  const cur = colorOf(id) || list[0].id;
  return `<div class="color-dots">${list.map((c) => `<button class="cdot ${c.id === cur ? 'on' : ''}" style="--dot:${c.hex}" data-color="${c.id}" title="${esc(c.label || c.id)}"></button>`).join('')}</div>`;
}

function renderFor(drv, big, st = {}, id = null) {
  const src = images.deviceImage?.(st.name || drv.name, big ? 'top' : 'card', id ? colorOf(id) : undefined, imgOpts(drv));
  if (src) return `<img class="dev-img ${drv.kind}" src="${esc(src)}" alt="${esc(st.name || drv.name)}" draggable="false">`;
  if (drv.kind === 'keyboard') return keyboardRender(big ? 520 : 340);
  if (drv.kind === 'receiver') return receiverRender(big ? 220 : 160);
  return mouseRender(big ? 330 : 230);
}

/* ---------- Telas ---------- */
let testerCleanup = null;
const screenOf = (s) => (s.view === 'device' ? `device|${s.current}` : s.view);
// Troca de tela: a antiga sai para um lado e a nova entra do outro (voltar ao início inverte o sentido).
// Trocar de aba dentro da mesma tela não passa por aqui.
function go(view, extra = {}) {
  const apply = () => { Object.assign(state, { view }, extra); render(true); };
  if (screenOf(state) === screenOf({ ...state, view, ...extra }) || reduceMotion || !document.startViewTransition) return apply();
  const root = document.documentElement;
  root.classList.add('vt-nav');
  root.classList.toggle('vt-back', view === 'home');
  document.startViewTransition(apply).finished.finally(() => root.classList.remove('vt-nav', 'vt-back'));
}

function renderTitle() {
  const left = $('#tb-left');
  const tb = $('#titlebar');
  if (state.view === 'home') {
    tb.classList.remove('bordered');
    left.innerHTML = `<div class="wordmark"><img class="logo" src="../assets/icon.svg" alt="">OpenMHub<small>${t('title.tagline')}</small></div>`;
  } else {
    tb.classList.add('bordered');
    left.innerHTML = `<button class="back-btn" id="back">${icon('home')}${t('title.back')}</button>`;
    $('#back').onclick = () => go('home');
  }
}

function renderHome() {
  const devs = logicalDevices();
  let cards;
  if (!devs.length && !state.scanned) {
    // Primeira busca ainda em andamento: nada de "não encontrado" piscando na abertura.
    const skel = '<div class="dcard skel-card" aria-hidden="true"><div class="render"><span class="skel skel-img"></span></div><div class="dcard-info"><span class="skel skel-title"></span><span class="skel skel-line"></span></div></div>';
    cards = `<div class="searching-wrap" role="status"><div class="cards">${skel}${skel}</div><p class="searching-label">${t('home.searching')}</p></div>`;
  } else if (!devs.length) {
    cards = `<div class="empty"><div class="empty-ico">${icon('devices')}</div>
      <h3>${t('home.empty')}</h3>
      <p>${t('home.emptyBody')}</p>
      <details><summary>${t('home.notShowing')}</summary><p>${t('home.nativeHelp')}</p></details>
    </div>`;
  } else {
    cards = `<div class="cards ${state.homeView === 'list' ? 'list' : ''}">${devs.map(({ id, drv, st }) => `
      <div class="dcard ${st.online === false ? 'offline' : ''} ${st.sleeping ? 'sleeping' : ''}" data-id="${esc(id)}" title="${esc(st.via || '')}">
        <div class="render">${renderFor(drv, false, st, id)}</div>
        <div class="dcard-info">
          ${colorDots(id, st.name || drv.name, drv)}
          <h2>${esc(st.name || drv.name)}</h2>
          <div class="status-row">${statusRow(st)}</div>
        </div>
        ${st.sleeping ? `<div class="sleep-banner">${t('home.sleeping')}</div>` : ''}
      </div>`).join('')}</div>`;
  }
  // Barra como no M HUB atual: grupo de botões à esquerda, visualização grade/lista à direita.
  const list = state.homeView === 'list';
  return `<div class="home">
    <div class="home-bar">
      <div class="hb-group">
        <button id="seg-settings">${icon('settings2')}${t('settings')}</button>
        <button id="seg-tester">${TESTER_ICON}${t('home.tests')}</button>
      </div>
      <span class="spacer"></span>
      <div class="hb-group hb-view">
        <button class="${list ? '' : 'on'}" data-home-view="grid" title="${t('home.grid')}">${icon('grid')}</button>
        <button class="${list ? 'on' : ''}" data-home-view="list" title="${t('home.list')}">${icon('list')}</button>
      </div>
    </div>
    <div class="home-upd">${updateBanner()}</div>
    ${cards}
    <p class="home-note">${t('home.note')}</p>
  </div>`;
}

// Aviso de versão nova na tela inicial (some ao dispensar, até a próxima versão).
function updateBanner() {
  const u = state.update;
  if (!u?.available || u.dismissed || u.phase !== 'idle') return '';
  return `<div class="upd-banner" role="status">
    <span class="upd-banner-ico">${icon('download')}</span>
    <div class="upd-banner-text"><b>${t('upd.bannerTitle', { v: esc(u.latest.version) })}</b><span>${t('upd.bannerBody')}</span></div>
    <div class="upd-banner-actions">
      <button type="button" class="btn-text accent" data-banner="notes">${t('upd.bannerNotes')}</button>
      ${u.canInstall ? `<button type="button" class="btn-primary sm" data-banner="update">${t('upd.install')}</button>` : ''}
      <button type="button" class="icon-btn sm" data-banner="dismiss" aria-label="${t('upd.bannerDismiss')}" title="${t('upd.bannerDismiss')}">${icon('close')}</button>
    </div>
  </div>`;
}

function bindBanner(view) {
  for (const b of view.querySelectorAll('[data-banner]')) b.onclick = () => {
    const act = b.dataset.banner;
    if (act === 'dismiss') {
      const el = b.closest('.upd-banner');
      const done = () => window.mhub?.update?.dismiss().catch(() => {});
      if (reduceMotion || !el) return done();
      el.classList.add('leaving');
      el.addEventListener('animationend', done, { once: true });
      return;
    }
    go('settings', { setTab: 'updates' });
    if (act === 'update') window.mhub?.update?.install().catch(() => {});
  };
}

// Ponto na engrenagem quando há versão nova.
function updateBadge() {
  const u = state.update, b = $('#btn-settings');
  b.classList.toggle('has-badge', !!u?.available);
  b.title = u?.available ? t('set.badge', { v: u.latest.version }) : t('settings');
}

const TABS = {
  mouse: [['overview', 'info', t('tab.overview')], ['keymap', 'keymap', t('tab.buttons')], ['dpi', 'dpi', 'DPI'], ['perf', 'perf', t('tab.perf')], ['others', 'others', t('tab.others')]],
  keyboard: [['overview', 'info', t('tab.overview')], ['light', 'light', t('tab.light')], ['keymap', 'keymap', t('tab.keys')], ['perf', 'perf', t('tab.perf')], ['others', 'others', t('tab.others')]],
  headset: [['overview', 'info', t('tab.overview')], ['perf', 'perf', t('hs.tab')], ['others', 'others', t('tab.others')]],
};

function renderDevice() {
  const item = logicalDevices().find((x) => x.id === state.current);
  if (!item) { state.view = 'home'; return renderHome(); }
  const { drv, st } = item;
  let tabs = drv.kind === 'headset' ? headsetTabs(drv) : TABS[drv.kind] || TABS.mouse;
  // Mouse sem remapeamento de botões (ainda) não mostra a aba Botões.
  if (drv.kind === 'mouse' && drv.caps?.keys === false) tabs = tabs.filter(([id]) => id !== 'keymap');
  const modeName = { wired: t('mode.wiredUsb'), '2.4g': t('mode.24g'), bt: 'Bluetooth' }[st.mode] || t('common.unknown');
  let pane;
  if (state.tab === 'overview') {
    pane = overviewPane(ctxFor(item), item)
      + (state.debug ? `<div class="scard" style="margin-top:16px"><h3>${t('dev.debug')}</h3><p>${t('dev.debugHint')}</p><div class="raw">${esc(JSON.stringify(st.raw || {}, null, 1))}</div></div>` : '');
  } else if (drv.kind === 'mouse' && st.canWrite) {
    pane = mousePane(state.tab, ctxFor(item));
  } else if (drv.kind === 'keyboard' && kbView.keyboardPane) {
    pane = kbView.keyboardPane(state.tab, ctxFor(item));
  } else if (drv.kind === 'headset') {
    pane = headsetPane(state.tab, ctxFor(item));
  } else {
    pane = `<div class="soon">${t('dev.soon')}</div>`;
  }
  return { pane, shell: (paneHtml) => `<div class="dpage" data-key="${esc(item.id)}|${state.tab}">
    <aside class="side">
      <div class="side-head"><span class="dot ${st.online === false ? 'off' : ''}"></span><h1>${esc(st.name || drv.name)}</h1><span class="badge">Linux</span></div>
      ${profilesSidebar(ctxFor(item))}
      <div class="side-info" data-part="side">
        <span>${t('dev.mode')} <b>${modeName}</b></span>
        ${st.battery != null ? `<span>${t('dev.battery')} <b>${st.battery}%${st.charging ? t('dev.chargingParen') : ''}</b></span>` : ''}
      </div>
    </aside>
    <section class="content">
      <nav class="tabs">
        ${tabs.map(([id, ic, label]) => `<button class="tab ${state.tab === id ? 'active' : ''}" data-tab="${id}">${icon(ic)}${label}</button>`).join('')}
        <span class="tab-ink"></span>
        <span class="spacer"></span>
        <div class="status-row" data-part="status">${statusRow(st)}</div>
      </nav>
      <div class="pane">${paneHtml}</div>
    </section>
  </div>` };
}

function renderSettings() {
  const sample = logicalDevices().find((d) => typeof d.st.battery === 'number')?.st.name;
  return settingsPage({
    tab: state.setTab, prefs: state.prefs, themePref: state.theme, pollMs: state.pollMs, debug: state.debug,
    langPref: langPref(), upd: state.update, sample: sample || 'G3 V2',
  });
}

/* ---------- Gravação, avisos e confirmação ---------- */
function uiFor(id) {
  if (!state.ui.has(id)) state.ui.set(id, {});
  return state.ui.get(id);
}

function syncStatus(key, drv) {
  const st = state.status.get(key);
  if (!st || !drv.config) return;
  st.config = drv.config;
  st.keys = drv.keys;
  st.dpi = drv.config.dpis[drv.config.dpiIndex];
}

function ctxFor(item) {
  const { key, id, drv, st } = item;
  // Uma gravação por aparelho de cada vez: duas mudanças seguidas não se desfazem no flash.
  const run = (fn, okMsg) => {
    drv.queue = (drv.queue || Promise.resolve()).then(async () => {
      try {
        await fn();
        drv.editSeq = (drv.editSeq || 0) + 1;
        syncStatus(key, drv);
        toast(okMsg);
      } catch (err) {
        console.warn(err);
        toast(t('common.saveFailed', { err: err.message || err }), true);
      }
      render(true);
    });
    return drv.queue;
  };
  return {
    drv, st, ui: uiFor(id), id, color: colorOf(id),
    image: (view) => images.deviceImage?.(st.name || drv.name, view, colorOf(id), imgOpts(drv)) || null,
    run: (fn, okMsg = t('common.saved')) => run(fn, okMsg),
    write: (patch) => run(() => drv.writeConfig(patch), t('mouse.saved')),
    writeKeys: (keys) => run(() => drv.writeKeys(keys), t('mouse.keysSaved')),
    rerender: () => render(true),
    confirm,
  };
}

let toastTimer = null;
function toast(msg, error = false) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.append(t); }
  t.innerHTML = `${error ? '' : icon('check')}${esc(msg)}`;
  t.className = `toast show ${error ? 'error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

function confirm(title, body) {
  return new Promise((resolve) => {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="dialog"><h3>${esc(title)}</h3><p>${esc(body)}</p>
      <div class="dialog-actions"><button class="btn-white" data-r="0">${t('common.cancel')}</button><button class="btn-primary" data-r="1">${t('common.confirm')}</button></div></div>`;
    const done = (v) => { m.remove(); resolve(v); };
    m.addEventListener('click', (e) => { if (e.target === m) done(false); const r = e.target.closest('[data-r]'); if (r) done(r.dataset.r === '1'); });
    document.body.append(m);
    m.querySelector('.btn-primary').focus();
  });
}

// Enquanto o usuário arrasta um controle ou digita, a leitura periódica não redesenha a aba.
let pointerDown = false;
window.addEventListener('pointerdown', () => { pointerDown = true; });
window.addEventListener('pointerup', () => { setTimeout(() => { pointerDown = false; }, 150); });
const interacting = (pane) => pointerDown || (pane && pane.contains(document.activeElement) && document.activeElement.tagName === 'INPUT');

let lastHtml = '';
let lastPane = '';
let lastViewKey = '';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Entrada animada: só quando a tela ou a aba muda, nunca na leitura periódica.
function animateIn(el, cls = 'anim-in') {
  if (!el || reduceMotion) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  // Por tempo, não por animationend: o primeiro filho a terminar cortava a entrada dos outros no meio.
  clearTimeout(el.animTimer);
  el.animTimer = setTimeout(() => el.classList.remove(cls), 1200);
}

// Pílula da aba ativa desliza da aba anterior para a nova.
function placeInk(nav, from) {
  const ink = nav?.querySelector('.tab-ink');
  const act = nav?.querySelector('.tab.active');
  if (!ink || !act) return;
  const to = { l: act.offsetLeft, w: act.offsetWidth };
  if (from && !reduceMotion) {
    ink.style.transition = 'none';
    ink.style.transform = `translateX(${from.l}px)`; ink.style.width = `${from.w}px`;
    void ink.offsetWidth;
    ink.style.transition = '';
  }
  ink.style.transform = `translateX(${to.l}px)`; ink.style.width = `${to.w}px`;
}

// Números (bateria) contam de 0 até o valor na primeira exibição.
function countUp(root) {
  for (const el of root.querySelectorAll('[data-count]')) {
    const target = +el.dataset.count;
    if (reduceMotion || !Number.isFinite(target)) continue;
    const t0 = performance.now(), dur = 700;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(target * e) + '%';
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = '0%';
    requestAnimationFrame(step);
  }
  for (const bar of root.querySelectorAll('.meter > div')) {
    if (reduceMotion) continue;
    const w = bar.style.width; bar.style.width = '0'; void bar.offsetWidth; bar.style.width = w;
  }
}

function render(force = false) {
  renderTitle();
  const view = $('#view');
  const viewKey = state.view === 'device' ? `device|${state.current}` : state.view;
  const screenChanged = viewKey !== lastViewKey;
  if (state.view === 'device') {
    const r = renderDevice();
    if (typeof r === 'string') { state.view = 'home'; return render(true); }
    const dkey = `${state.current}|${state.tab}`; // dataset.key já vem sem escape
    const page = view.querySelector('.dpage');
    const pane = page?.querySelector('.pane');
    const tmp = document.createElement('div');
    tmp.innerHTML = r.shell('');
    // Moldura (abas e barra lateral, fora as partes vivas) igual: dá para trocar só o conteúdo da aba.
    const chrome = (root) => [...(root?.querySelectorAll('.tabs .tab, .side > :not([data-part])') || [])].map((e) => e.outerHTML.replace(/ active/g, '')).join('');
    if (page && page.dataset.key === dkey && (!force || chrome(page) === chrome(tmp))) {
      // Atualiza só as partes vivas. A aba é refeita se mudou e ninguém está mexendo nela, ou quando
      // pedida (force) depois de uma ação: aí o foco volta para o mesmo controle.
      for (const part of ['side', 'status']) {
        const a = page.querySelector(`[data-part="${part}"]`), b = tmp.querySelector(`[data-part="${part}"]`);
        if (a && b && a.innerHTML !== b.innerHTML) a.innerHTML = b.innerHTML;
      }
      page.querySelector('.side-head .dot')?.classList.toggle('off', tmp.querySelector('.side-head .dot')?.classList.contains('off'));
      if (r.pane !== lastPane && (force || !interacting(pane))) {
        const a = pane.contains(document.activeElement) ? document.activeElement : null;
        const key = a?.dataset.act ? `[data-act="${CSS.escape(a.dataset.act)}"]${['v', 'i'].map((k) => (a.dataset[k] != null ? `[data-${k}="${CSS.escape(a.dataset[k])}"]` : '')).join('')}` : null;
        const sc = pane.scrollTop; pane.innerHTML = r.pane; pane.scrollTop = sc; lastPane = r.pane; bindPane(pane);
        if (key) pane.querySelector(key)?.focus({ preventScroll: true });
      }
      return;
    }
    const oldInk = view.querySelector('.tab-ink');
    const from = oldInk && !screenChanged ? { l: oldInk.getBoundingClientRect().left - oldInk.parentElement.getBoundingClientRect().left + oldInk.parentElement.scrollLeft, w: oldInk.offsetWidth } : null;
    const tabChanged = !page || page.dataset.key !== dkey;
    const sc = pane && !tabChanged ? pane.scrollTop : 0;
    testerCleanup?.(); testerCleanup = null;
    view.innerHTML = r.shell(r.pane);
    lastPane = r.pane;
    lastHtml = '';
    const newPane = view.querySelector('.pane');
    newPane.scrollTop = sc;
    for (const t of view.querySelectorAll('[data-tab]')) t.onclick = () => go('device', { tab: t.dataset.tab });
    placeInk(view.querySelector('.tabs'), from);
    bindPane(newPane);
    if (screenChanged) { animateIn(view.querySelector('.dpage'), 'anim-page'); countUp(newPane); }
    else if (tabChanged) { animateIn(newPane, 'anim-pane'); countUp(newPane); }
    lastViewKey = viewKey;
    return;
  }
  const html = state.view === 'settings' ? renderSettings() : state.view === 'tester' ? testerPage() : renderHome();
  if (!force && html === lastHtml) return;
  lastHtml = html;
  // Home sem mudança de aparelhos: troca só textos e estado dos cartões, sem refazer as animações.
  if (state.view === 'home' && !screenChanged && patchHome(view, html)) return;
  if (state.view === 'settings' && !screenChanged && view.querySelector('.settings-page')) { patchSettings(view, html); return; }
  testerCleanup?.(); testerCleanup = null;
  const fromSkeleton = !!view.querySelector('.skel-card'); // aparelhos chegando: os cartões entram animados
  view.innerHTML = html;
  if (state.view === 'tester') testerCleanup = bindTester(view);
  bindCards(view);
  bindBanner(view);
  const sg = $('#seg-settings'); if (sg) sg.onclick = () => go('settings');
  const st = $('#seg-tester'); if (st) st.onclick = () => go('tester');
  for (const b of document.querySelectorAll('[data-home-view]')) b.onclick = () => { state.homeView = b.dataset.homeView; store.set('homeView', state.homeView); lastHtml = ''; render(true); };
  if (state.view === 'settings') bindSettingsView(view);
  if (screenChanged || fromSkeleton) animateIn(view.firstElementChild, state.view === 'home' ? 'anim-home' : state.view === 'settings' ? 'anim-set-page' : 'anim-page');
  lastViewKey = viewKey;
}

// Configurações já na tela: outra aba entra com os itens em cascata e a pílula do menu desliza;
// na mesma aba, morph() troca só o que mudou (chaves, barra de progresso e textos animam pelo CSS).
function patchSettings(view, html) {
  const page = view.querySelector('.settings-page');
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const next = tpl.content.querySelector('.settings-page');
  const body = page.querySelector('.set-body');
  if (page.dataset.set !== next.dataset.set) {
    page.dataset.set = next.dataset.set;
    morph(page.querySelector('.set-nav'), next.querySelector('.set-nav').innerHTML);
    body.innerHTML = next.querySelector('.set-body').innerHTML;
    body.scrollTop = 0;
    animateIn(body.firstElementChild, 'anim-set');
  } else {
    const card = page.querySelector('.upd-card')?.dataset.phase;
    morph(page, next.innerHTML);
    const now = page.querySelector('.upd-card');
    if (now && card && now.dataset.phase !== card) animateIn(now, 'anim-swap');
  }
  bindSettingsView(view);
}

function bindSettingsView(view) {
  bindSettings(view, {
    tab: (id) => { state.setTab = id; render(true); },
    setTheme,
    setPoll: (ms) => { state.pollMs = ms; store.set('pollMs', ms); schedule(); render(true); },
    // Idioma: grava, avisa o processo principal (bandeja e notificações) e recarrega a interface.
    setLang: async (v) => {
      store.set('lang', v);
      try { await window.mhub?.setLang?.(resolveLang(v)); } catch { /* sem processo principal */ }
      location.reload();
    },
    setPref: async (k, v) => {
      state.prefs = { ...state.prefs, [k]: v };
      try { await window.mhub?.setPref?.(k, v); } catch (e) { toast(t('common.prefFailed', { err: e.message }), true); }
      render(true);
    },
    setLocal: (k, v) => { if (k === 'debug') { state.debug = v; store.set('debug', v); } render(true); },
    openTester: () => go('tester'),
    update: (act) => window.mhub?.update?.[act]?.().catch((e) => toast(e.message, true)),
    openExternal: (url) => window.mhub?.openExternal?.(url).catch((e) => toast(e.message, true)),
    copy: async (text) => {
      try { await navigator.clipboard.writeText(text); return true; } catch { toast(t('upd.copyFailed'), true); return false; }
    },
    rerender: () => render(true),
  }, { upd: state.update });
}

function bindCards(view) {
  for (const c of view.querySelectorAll('.dcard')) {
    c.onclick = (e) => {
      const dot = e.target.closest('[data-color]');
      if (dot) { store.set('color:' + c.dataset.id, dot.dataset.color); lastHtml = ''; return render(); }
      go('device', { current: c.dataset.id, tab: 'overview' });
    };
  }
}

function patchHome(view, html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  if (view.querySelector('.cards')?.className !== tmp.querySelector('.cards')?.className) return false;
  if (view.querySelector('.hb-view')?.innerHTML !== tmp.querySelector('.hb-view')?.innerHTML) return false;
  const ua = view.querySelector('.home-upd'), ub = tmp.querySelector('.home-upd');
  if (ua && ub && ua.innerHTML !== ub.innerHTML) { ua.innerHTML = ub.innerHTML; bindBanner(ua); }
  const oldCards = [...view.querySelectorAll('.dcard')], newCards = [...tmp.querySelectorAll('.dcard')];
  if (!oldCards.length || oldCards.length !== newCards.length || oldCards.some((c, i) => c.dataset.id !== newCards[i].dataset.id)) return false;
  oldCards.forEach((a, i) => {
    const b = newCards[i];
    a.className = b.className;
    for (const sel of ['h2', '.sub', '.status-row', '.color-dots']) {
      const x = a.querySelector(sel), y = b.querySelector(sel);
      if (x && y && x.innerHTML !== y.innerHTML) { x.innerHTML = y.innerHTML; if (sel === '.status-row') animateIn(x, 'anim-flash'); }
    }
    const ra = a.querySelector('.render'), rb = b.querySelector('.render');
    if (ra && rb && ra.innerHTML !== rb.innerHTML) ra.innerHTML = rb.innerHTML;
    a.querySelector('.sleep-banner')?.remove();
    const banner = b.querySelector('.sleep-banner');
    if (banner) { a.append(banner); animateIn(banner, 'anim-pop'); }
  });
  return true;
}

function bindPane(pane) {
  const item = logicalDevices().find((x) => x.id === state.current);
  if (!item) return;
  bindProfilesSidebar(pane.closest('.dpage'), ctxFor(item));
  if (state.tab === 'overview') bindOverview(pane, (tab) => go('device', { tab }));
  if (item.drv.kind === 'mouse' && item.st.canWrite) bindMousePane(pane, ctxFor(item));
  else if (item.drv.kind === 'keyboard' && kbView.bindKeyboardPane) kbView.bindKeyboardPane(pane, ctxFor(item));
  else if (item.drv.kind === 'headset') bindHeadsetPane(pane, ctxFor(item));
}

applyTheme();
window.mhub?.setLang?.(lang)?.catch?.(() => {});
render(true);
window.mhub?.getPrefs?.().then((p) => { state.prefs = p; if (state.view === 'settings') render(true); }).catch(() => {});
// Atualização: o processo principal manda o estado a cada mudança (consulta, download, erro).
const onUpdate = (st) => { state.update = st; updateBadge(); if (state.view === 'settings' || state.view === 'home') render(); };
window.mhub?.update?.onState(onUpdate);
window.mhub?.update?.onOpen(() => go('settings', { setTab: 'updates' }));
window.mhub?.update?.state().then(onUpdate).catch(() => {});
rescan();
schedule();
