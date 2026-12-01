// Configurações: menu à esquerda e conteúdo em grupos à direita.
// A aba Atualizações mostra o estado que o processo principal manda (app/updater.js).
// A tela é redesenhada com morph(): os nós que não mudam continuam os mesmos, então a chave,
// a pílula dos botões lado a lado e a barra de progresso animam pelo CSS em vez de pular.
import { icon } from '../icons.js';
import { t, lang } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const TABS = [['general', 'settings2', 'set.general'], ['notify', 'bell', 'set.notify'], ['tools', 'wrench', 'set.tools'], ['updates', 'update', 'set.updates'], ['about', 'info', 'set.about']];
const REPO = 'https://github.com/brayanspagnol/OpenMHub';
const LINKS = { code: REPO, issue: `${REPO}/issues/new`, changes: `${REPO}/blob/main/CHANGELOG.md` };
const LANGS = [['auto', 'set.langAuto'], ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['pt-BR', 'Português (Brasil)']];

let copiedUntil = 0; // "Copiado" no botão do comando por 2 s

/* ---------- Peças ---------- */
const head = (title, desc) => `<header class="set-head"><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</header>`;
const group = (title, rows, cls = '') => `<section class="set-group ${cls}"><h2>${title}</h2><div class="set-list">${rows.join('')}</div></section>`;
const row = (title, desc, control = '', cls = '') => `<div class="set-row ${cls}"><div class="set-text"><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</div>${control}</div>`;
const sw = (attr, key, on, label) => `<button type="button" class="switch ${on ? 'on' : ''}" ${attr}="${key}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
// Botões lado a lado com a pílula que desliza: a posição vem de --i, então o CSS anima a troca.
function segc(id, items, cur, label) {
  const at = Math.max(0, items.findIndex(([v]) => String(v) === String(cur)));
  return `<div class="segc" role="group" aria-label="${esc(label)}" data-seg="${id}" style="--n:${items.length};--i:${at}"><span class="segc-thumb" aria-hidden="true"></span>${
    items.map(([v, l], i) => `<button type="button" data-seg-val="${esc(v)}" aria-pressed="${i === at}">${l}</button>`).join('')}</div>`;
}
const fmtMB = (n) => `${(n / 1e6).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
function since(ms) {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const s = Math.round((ms - Date.now()) / 1000);
  if (s > -60) return rtf.format(0, 'second');
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}
const dateOf = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }); };

/* ---------- Menu ---------- */
function nav(tab, u) {
  const at = TABS.findIndex(([id]) => id === tab);
  const badge = u?.available ? `<span class="set-badge"><i></i>${esc(u.latest.version)}</span>` : '';
  return `<nav class="set-nav" aria-label="${t('settings')}">
    <p class="set-nav-title">${t('settings')}</p>
    <div class="set-tabs" style="--i:${at}"><span class="set-ink" aria-hidden="true"></span>
      ${TABS.map(([id, ic, label]) => `<button type="button" class="set-tab ${id === tab ? 'on' : ''}" data-set-tab="${id}" aria-current="${id === tab ? 'page' : 'false'}"><span class="set-ico">${icon(ic)}</span><span class="set-tab-label">${t(label)}</span>${id === 'updates' ? badge : ''}</button>`).join('')}
    </div>
  </nav>`;
}

/* ---------- Abas ---------- */
function general(s) {
  const p = s.prefs;
  const langs = LANGS.map(([v, label]) => `<option value="${v}" ${v === s.langPref ? 'selected' : ''}>${v === 'auto' ? t(label) : label}</option>`).join('');
  return head(t('set.general'), t('set.generalDesc'))
    + group(t('set.grpLook'), [
      `<div class="set-row"><div class="set-text"><label for="set-lang">${t('set.lang')}</label><span>${t('set.langDesc')}</span></div>
        <div class="set-select"><select id="set-lang">${langs}</select>${icon('chevron')}</div></div>`,
      row(t('set.theme'), t('set.themeDesc'), segc('theme', [['light', t('set.themeLight')], ['dark', t('set.themeDark')], ['system', t('set.themeSystem')]], s.themePref, t('set.theme'))),
    ])
    + (p ? group(t('set.grpBackground'), [
      row(t('set.tray'), t('set.trayDesc'), sw('data-pref', 'closeToTray', p.closeToTray, t('set.tray'))),
      row(t('set.autostart'), t('set.autostartDesc'), sw('data-pref', 'autostart', p.autostart, t('set.autostart'))),
    ]) : '')
    + group(t('set.grpDevices'), [
      row(t('set.poll'), t('set.pollDesc'), segc('poll', [[1000, '1 s'], [3000, '3 s'], [5000, '5 s'], [10000, '10 s']], s.pollMs, t('set.poll'))),
    ]);
}

function notify(s) {
  const p = s.prefs;
  if (!p) return head(t('set.notify'), t('set.notifyDesc')) + `<p class="soon">${t('set.installedOnly')}</p>`;
  return head(t('set.notify'), t('set.notifyDesc'))
    + group(t('set.grpBattery'), [
      row(t('set.lowBattery'), t('set.lowBatteryDesc'), sw('data-pref', 'lowNotify', p.lowNotify, t('set.lowBattery'))),
      p.lowNotify ? row(t('set.threshold'), '', segc('low', [10, 15, 20, 25, 30].map((n) => [n, `${n}%`]), p.lowBattery, t('set.threshold')), 'sub') : '',
      row(t('set.full'), t('set.fullDesc'), sw('data-pref', 'notifyFull', p.notifyFull, t('set.full'))),
    ])
    + group(t('set.grpScreen'), [
      row(t('set.dpi'), t('set.dpiDesc'), sw('data-pref', 'dpiNotify', p.dpiNotify, t('set.dpi'))),
      row(t('set.lock'), t('set.lockDesc'), sw('data-pref', 'lockNotify', p.lockNotify, t('set.lock'))),
    ])
    + `<section class="set-group"><h2>${t('set.preview')}</h2>
      <div class="notif-preview" aria-hidden="true">
        <img src="../assets/icon.svg" alt="">
        <div><small>OpenMHub · ${t('set.previewNow')}</small><b>${t('set.previewTitle')}</b><span>${t('set.previewBody', { name: esc(s.sample), n: p.lowBattery })}</span></div>
      </div></section>`;
}

function tools(s) {
  return head(t('set.tools'), t('set.toolsDesc'))
    + `<div class="set-tiles">
      <div class="set-tile">
        <span class="set-tile-ico accent">${icon('keyboard')}</span>
        <div><h2>${t('set.tester')}</h2><p>${t('set.testerDesc')}</p></div>
        <div class="set-tile-foot"><button type="button" class="btn-primary sm" id="set-tester">${t('set.openTester')}${icon('arrowRight')}</button></div>
      </div>
      <div class="set-tile">
        <span class="set-tile-ico">${icon('bug')}</span>
        <div><h2>${t('set.debug')}</h2><p>${t('set.debugDesc')}</p></div>
        <div class="set-tile-foot end">${sw('data-local', 'debug', s.debug, t('set.debug'))}</div>
      </div>
    </div>`;
}

// Cartão de estado da atualização: uma variante por fase.
function updCard(u) {
  const block = (cls, ic, title, sub, actions = '', eyebrow = '') => `<div class="upd-row">
    <span class="upd-ico ${cls}">${icon(ic)}</span>
    <div class="upd-text">${eyebrow ? `<small>${eyebrow}</small>` : ''}<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>
    ${actions ? `<div class="upd-actions">${actions}</div>` : ''}</div>`;
  const btn = (act, label, primary = false, extra = '') => `<button type="button" class="${primary ? 'btn-primary' : 'btn-white'} sm" data-upd="${act}" ${extra}>${label}</button>`;
  if (!u) return { phase: 'loading', html: block('muted', 'update', t('upd.checking'), '') };
  const cur = esc(u.current);
  const v = esc(u.latest?.version || '');
  const ph = u.phase;
  if (ph === 'checking') return { phase: ph, html: block('muted spin', 'refresh', t('upd.checking'), t('upd.checkingSub'), btn('check', t('upd.checkingBtn'), false, 'disabled')) };
  if (ph === 'downloading' || ph === 'verifying' || ph === 'installing') {
    const step = { downloading: 0, verifying: 1, installing: 2 }[ph];
    const pct = ph === 'downloading' ? Math.round((u.total ? Math.min(1, u.received / u.total) : 0) * 90) : ph === 'verifying' ? 94 : 98;
    const line = ph === 'downloading' ? t('upd.downloading', { got: fmtMB(u.received), total: fmtMB(u.total) }) : t(ph === 'verifying' ? 'upd.verifying' : 'upd.installing');
    const steps = ['upd.stepDownload', 'upd.stepVerify', 'upd.stepInstall', 'upd.stepReopen'].map((k, i) => {
      const st = i < step ? 'done' : i === step ? 'now' : 'todo';
      return `<li class="${st}"><span class="dot">${i < step ? icon('check') : i + 1}</span>${t(k)}</li>`;
    }).join('');
    return { phase: 'progress', html: `<div class="upd-progress-head"><b>${t('upd.progressTitle', { v })}</b><span class="upd-pct">${pct}%</span></div>
      <div class="upd-bar" role="progressbar" aria-label="${esc(t('upd.progressTitle', { v }))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div style="width:${pct}%"></div></div>
      <ol class="upd-steps">${steps}</ol>
      <div class="upd-foot"><span>${line}</span>${ph === 'downloading' ? btn('cancel', t('upd.cancel')) : ''}</div>` };
  }
  if (ph === 'restart') return { phase: ph, html: block('ok', 'check', t('upd.restartTitle'), t('upd.restartSub', { v }), btn('restart', t('upd.restart'), true)) };
  if (ph === 'error') {
    const code = u.error?.code || 'network';
    return { phase: ph, html: block('warn', 'alert', t('upd.errTitle'), t(`upd.err.${code}`, { detail: esc(u.error?.detail ?? '') }), btn(u.canInstall ? 'install' : 'check', t('upd.retry'), true)) };
  }
  if (u.available && u.canInstall) {
    const sub = [t('upd.youUse', { v: cur }), dateOf(u.latest.published) && t('upd.published', { date: dateOf(u.latest.published) }), u.latest.size ? fmtMB(u.latest.size) : ''].filter(Boolean).join(' · ');
    return { phase: 'available', html: block('accent', 'download', `OpenMHub ${v}`, sub, btn('install', t('upd.install'), true), t('upd.new'))
      + `<p class="upd-note">${icon('info')}<span>${t('upd.installNote')}</span></p>` };
  }
  if (u.available) {
    const copied = Date.now() < copiedUntil;
    const action = u.pkgUrl ? btn('pkg', t('upd.downloadPkg', { file: esc(u.pkgName) }), true) : btn('release', t('upd.openRelease'), !u.command);
    return { phase: 'manual', html: block('soft', 'package', `OpenMHub ${v}`, t(`upd.kind.${u.kind}`), '', t('upd.new'))
      + (u.command ? `<div class="upd-cmd"><code>${esc(u.command)}</code><button type="button" class="btn-white sm" data-upd="copy">${icon(copied ? 'check' : 'copy')}<span>${t(copied ? 'upd.copied' : 'upd.copy')}</span></button></div>` : '')
      + `<div class="upd-actions">${action}</div>` };
  }
  if (u.checkedAt) return { phase: 'current', html: block('ok', 'check', t('upd.current'), t('upd.currentSub', { v: cur, when: since(u.checkedAt) }), btn('check', t('upd.checkNow'))) };
  return { phase: 'never', html: block('muted', 'update', t('upd.never'), `OpenMHub ${cur}`, btn('check', t('upd.checkNow'), true)) };
}

function updates(s) {
  const u = s.upd;
  const card = updCard(u);
  const notes = u?.available && u.latest.notes?.length && u.phase !== 'error'
    ? `<section class="set-group upd-notes"><h2>${t('upd.notes', { v: esc(u.latest.version) })}</h2>
        <ul>${u.latest.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        <button type="button" class="link-btn" data-upd="release">${t('upd.notesLink')}${icon('external')}</button></section>`
    : '';
  const p = s.prefs;
  return head(t('set.updates'), t('upd.desc'))
    + `<div class="upd-card" data-phase="${card.phase}" aria-live="polite">${card.html}</div>`
    + notes
    + (p ? group(t('upd.prefs'), [
      row(t('upd.auto'), t('upd.autoDesc'), sw('data-pref', 'autoCheck', p.autoCheck, t('upd.auto'))),
      row(t('upd.notify'), t('upd.notifyDesc'), sw('data-pref', 'updateNotify', p.updateNotify, t('upd.notify'))),
    ], 'upd-prefs') : '')
    + `<p class="set-foot">${icon('shield')}<span>${t('upd.trust')}</span></p>`;
}

function about(s) {
  const u = s.upd;
  const link = (k, label) => `<button type="button" class="btn-white sm" data-ext="${k}">${t(label)}${icon('external')}</button>`;
  return head(t('set.about'))
    + `<div class="about-hero">
      <img src="../assets/icon.svg" alt="">
      <div>
        <h2>OpenMHub <span>${esc(u?.current || '')}</span></h2>
        <p>${t('set.aboutDesc')}</p>
        <div class="about-links">${link('code', 'set.linkCode')}${link('issue', 'set.linkIssue')}${link('changes', 'set.linkChanges')}</div>
      </div>
    </div>`
    + (u?.available ? `<div class="about-upd"><p>${t('set.aboutUpdate', { v: esc(u.latest.version) })}</p><button type="button" class="btn-primary sm" data-set-tab="updates">${t('set.aboutUpdateBtn')}${icon('arrowRight')}</button></div>` : '')
    + group(t('set.grpGood'), [row(t('set.unofficial'), t('set.unofficialDesc')), row(t('set.firmware'), t('set.firmwareDesc'))])
    + group(t('set.grpLicenses'), [
      row(t('set.licCode'), '', '<span class="set-val">MIT</span>', 'kv'),
      row(t('set.licFonts'), '', `<span class="set-val">${t('set.licFontsVal')}</span>`, 'kv'),
      row(t('set.licHrtf'), '', `<span class="set-val">${t('set.licHrtfVal')}</span>`, 'kv'),
    ]);
}

const BODY = { general, notify, tools, updates, about };

// s: { tab, prefs, themePref, pollMs, debug, langPref, upd, sample }
export function settingsPage(s) {
  const tab = Object.hasOwn(BODY, s.tab) ? s.tab : 'general';
  return `<div class="settings-page" data-set="${tab}">${nav(tab, s.upd)}<div class="set-body"><div class="set-inner">${BODY[tab](s)}</div></div></div>`;
}

/* ---------- Redesenho sem recriar o que não mudou ---------- */
export function morph(el, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  patchChildren(el, tpl.content);
}
function patchChildren(a, b) {
  const olds = [...a.childNodes], news = [...b.childNodes];
  news.forEach((nb, i) => {
    const na = olds[i];
    if (!na) a.append(nb);
    else if (na.nodeType !== nb.nodeType || na.nodeName !== nb.nodeName) a.replaceChild(nb, na);
    else if (na.nodeType === 1) patchElement(na, nb);
    else if (na.nodeValue !== nb.nodeValue) na.nodeValue = nb.nodeValue;
  });
  for (let i = news.length; i < olds.length; i++) olds[i].remove();
}
function patchElement(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  patchChildren(a, b);
}

/* ---------- Ações ---------- */
// api: { tab, setTheme, setPoll, setLang, setPref, setLocal, openTester, update, openExternal, copy, rerender }
export function bindSettings(root, api, s) {
  for (const b of root.querySelectorAll('[data-set-tab]')) b.onclick = () => api.tab(b.dataset.setTab);
  for (const seg of root.querySelectorAll('.segc')) {
    for (const b of seg.querySelectorAll('button')) b.onclick = () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      // A pílula anda já no clique; o redesenho depois encontra o mesmo estado.
      const btns = [...seg.querySelectorAll('button')];
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      seg.style.setProperty('--i', btns.indexOf(b));
      const v = b.dataset.segVal;
      if (seg.dataset.seg === 'theme') api.setTheme(v, b);
      else if (seg.dataset.seg === 'poll') api.setPoll(Number(v));
      else if (seg.dataset.seg === 'low') api.setPref('lowBattery', Number(v));
    };
  }
  for (const b of root.querySelectorAll('.switch[data-pref], .switch[data-local]')) b.onclick = () => {
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
    if (b.dataset.pref) api.setPref(b.dataset.pref, on); else api.setLocal(b.dataset.local, on);
  };
  const sl = root.querySelector('#set-lang');
  if (sl) sl.onchange = () => api.setLang(sl.value);
  const ts = root.querySelector('#set-tester');
  if (ts) ts.onclick = () => api.openTester();
  for (const b of root.querySelectorAll('[data-ext]')) b.onclick = () => api.openExternal(LINKS[b.dataset.ext]);
  for (const b of root.querySelectorAll('[data-upd]')) b.onclick = async () => {
    const act = b.dataset.upd;
    const u = s.upd;
    if (act === 'release') return api.openExternal(u?.latest?.page || `${REPO}/releases/latest`);
    if (act === 'pkg') return api.openExternal(u?.pkgUrl);
    if (act === 'copy') {
      if (await api.copy(u?.command || '')) { copiedUntil = Date.now() + 2000; api.rerender(); setTimeout(api.rerender, 2100); }
      return;
    }
    api.update(act);
  };
}
