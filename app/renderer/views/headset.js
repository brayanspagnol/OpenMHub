// Abas do headset. Ajustes, EQ de bordo (MC), luzes (BLK) e Outros: tudo o que fica gravado no fone.
import { seg, bigSlider, pfCard } from './mouse.js';
import { BLK_EQ, TURBO_AUTO_OFF, MC_AUTO_OFF, MC_EQ_SLOTS, MC_EQ_HZ, MC_EQ_RANGE, PROMPT_RANGE, LIGHT_MODES, DEFAULT_LIGHT, DOCK_MODES, DOCK_PALETTE, DEFAULT_DOCK } from '../drivers/headset.js';
import { t } from '../i18n.js';
import { audioPane, bindAudioPane } from './headset-audio.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hz = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));

// Pontos de partida do EQ de bordo: as bases do "ajuste por IA" do M HUB.
const EQ_STARTS = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [4, 3.5, 2.5, 1, 0, 0, 0.5, 1, 0, 0],
  treble: [0, 0, 0, 0, 0.5, 1.5, 3, 5, 6.5, 4.5],
  soundstage: [0, 0, -1, -1.5, 0, 1, 2, 3.5, 4, 3],
  immersion: [3, 3, 2, 1.5, 1, 0, -0.5, -1, -2, -2.5],
  aaa: [3.5, 4, 2.5, 1.5, 1, 1.5, 2, 2.5, 3.5, 2],
};

// O modo de som gravado no headset fica na aba Áudio; sem ela (base do V9 TURBO+), nos Ajustes.
const hwPresetHere = (c) => c.eqPreset && !c.audio;

export function headsetTabs(drv) {
  const c = drv.caps;
  return [
    ['overview', 'info', t('tab.overview')],
    ...(c.audio ? [['audio', 'sound', t('hs.audioTab')]] : []),
    ...(c.onboardEq ? [['eq', 'dpi', t('hs.eqTab')]] : []),
    ...(hwPresetHere(c) || c.onboardEq || c.autoOff || c.prompt ? [['perf', 'perf', t('hs.tab')]] : []),
    ...(c.lighting ? [['light', 'light', t('tab.light')]] : []),
    ['others', 'others', t('tab.others')],
  ];
}

export function eqName(drv, s, mode) {
  if (drv.caps.onboardEq) return s?.eqNames?.[mode] || t('hs.eqSlot', { n: mode + 1 });
  return t(['hs.game1', 'hs.game2', 'hs.music'][mode] || 'common.unknown');
}

export function autoOffMin(drv, v) {
  if (drv.caps.autoOff === 'mc') return v;
  return TURBO_AUTO_OFF.find(([x]) => x === v)?.[1] ?? null;
}

export function headsetPane(tab, ctx) {
  const { st, drv } = ctx;
  const s = st.settings;
  if (tab === 'audio' && drv.caps.audio) return audioPane(ctx);
  if (!s) return `<div class="ov-wait">${t(st.online === false ? 'hs.off' : 'hs.reading')}</div>`;
  if (tab === 'others') return othersPane(ctx);
  if (tab === 'eq' && drv.caps.onboardEq) return eqPane(ctx);
  if (tab === 'light' && drv.caps.lighting === 'dock') return dockPane(ctx);
  if (tab === 'light' && drv.caps.lighting) return lightPane(ctx);
  return settingsPane(ctx);
}

function settingsPane({ st, drv }) {
  const s = st.settings;
  const c = drv.caps;
  const modes = c.onboardEq ? MC_EQ_SLOTS : BLK_EQ;
  const offOpts = c.autoOff === 'mc'
    ? MC_AUTO_OFF.map((m) => [m, m ? `${m} min` : t('hs.never'), ''])
    : TURBO_AUTO_OFF.map(([v, m]) => [v, `${m} min`, '']);
  return `<div class="pf">
    ${c.note || !drv.spec.tested ? `<p class="hs-note">${t(c.note || 'hs.untested')}</p>` : ''}
    ${hwPresetHere(c) || c.onboardEq ? pfCard('hs-eq', t(c.onboardEq ? 'hs.eqActive' : 'hs.eq'), t(c.onboardEq ? 'hs.eqActiveDesc' : 'hs.eqDesc'),
      seg('hs-eq', modes.map((m) => [m, esc(eqName(drv, s, m)), '']), s.eq)) : ''}
    ${c.autoOff ? pfCard('hs-off', t('hs.autoOff'), t('hs.autoOffDesc'), seg('hs-off', offOpts, s.autoOff)) : ''}
    ${c.prompt ? pfCard('hs-prompt', t('hs.prompt'), t('hs.promptDesc'), bigSlider('hs-prompt', ...PROMPT_RANGE, s.prompt ?? 8, '', '')) : ''}
  </div>`;
}

function eqPane({ st, drv, ui }) {
  const s = st.settings;
  const slot = ui.hsSlot ?? s.eq ?? 0;
  const saved = s.eqGains?.[slot];
  if (!saved) return `<div class="ov-wait">${t('hs.eqUnread')}</div>`;
  const gains = ui.hsDraft?.[slot] || saved;
  const dirty = gains.some((g, i) => g !== saved[i]);
  const [lo, hi] = MC_EQ_RANGE;
  return `<div class="hs-eqpage">
    <div class="pcard"><div class="pcard-head"><div><h3>${t('hs.eqTab')}</h3><p>${t('hs.eqTabDesc')}</p></div></div>
      <div class="hs-slots">${MC_EQ_SLOTS.map((m) => `<button class="kb-layer ${m === slot ? 'on' : ''}" data-act="hs-slot" data-v="${m}">${esc(eqName(drv, s, m))}${m === s.eq ? ` <small>${t('hs.inUse')}</small>` : ''}</button>`).join('')}</div>
      <label class="hs-name">${t('hs.eqName')}<input data-act="hs-name" maxlength="40" value="${esc(s.eqNames?.[slot] || '')}" placeholder="${esc(t('hs.eqSlot', { n: slot + 1 }))}"></label>
      <div class="hs-bands">${gains.map((g, i) => `<div class="hs-band">
          <b data-gain="${i}">${g > 0 ? '+' : ''}${g.toFixed(1)}</b>
          <input type="range" data-act="hs-gain" data-i="${i}" min="${lo}" max="${hi}" step="0.1" value="${g}" aria-label="${hz(MC_EQ_HZ[i])} Hz">
          <span>${hz(MC_EQ_HZ[i])}</span></div>`).join('')}</div>
      <div class="hs-starts"><span>${t('hs.eqStart')}</span>${Object.keys(EQ_STARTS).map((k) => `<button class="hs-chip" data-act="hs-start" data-v="${k}">${t('hs.start.' + k)}</button>`).join('')}</div>
      <div class="kb-actions">
        <button class="btn-ghost" data-act="hs-eq-restore">${t('common.restoreDefaults')}</button>
        <span class="spacer"></span>
        ${slot !== s.eq ? `<button class="btn-outline" data-act="hs-eq-use">${t('hs.eqUse')}</button>` : ''}
        <button class="btn-ghost" data-act="hs-eq-discard" ${dirty ? '' : 'disabled'}>${t('kb.discard')}</button>
        <button class="btn-primary" data-act="hs-eq-save" ${dirty ? '' : 'disabled'}>${t('hs.eqSave')}</button>
      </div></div>
  </div>`;
}

function lightPane({ st }) {
  const l = { ...DEFAULT_LIGHT, ...(st.settings.light || {}) };
  const modes = Object.keys(LIGHT_MODES);
  const color = l.colors[l.colorIndex] || l.colors[0];
  const usesColor = l.mode === 'static' || l.mode === 'breath' || l.mode === 'music';
  const usesSpeed = l.mode === 'loop' || l.mode === 'breath';
  return `<div class="pf">
    <p class="hs-note">${t('hs.lightNote')}</p>
    ${pfCard('hs-light-on', t('hs.lightOn'), t('hs.lightOnDesc'), `<button class="switch ${l.enabled ? 'on' : ''}" data-act="hs-light-on" role="switch" aria-checked="${l.enabled}"></button>`)}
    ${pfCard('hs-light-mode', t('hs.lightMode'), t(l.mode === 'loop' ? 'hs.lightLoopDesc' : 'hs.lightModeDesc'),
      seg('hs-light-mode', modes.map((m) => [m, t('hs.light.' + m), '']), l.mode))}
    ${usesColor ? pfCard('hs-light-color', t('kb.color'), t('hs.lightColorDesc'), `<div class="swatches">
      ${l.colors.map((c, i) => `<button class="sw ${i === l.colorIndex ? 'on' : ''}" style="--sw:${c}" data-act="hs-light-color" data-v="${i}" aria-label="${c}"></button>`).join('')}
      <label class="sw-pick" title="${t('common.otherColor')}"><input type="color" data-act="hs-light-pick" value="${color}"></label>
      <span class="sw-hex">${color.toUpperCase()}</span></div>`) : ''}
    ${usesSpeed ? pfCard('hs-light-speed', t('kb.speed'), '', bigSlider('hs-light-speed', 10, 100, l.speed, '', '')) : ''}
  </div>`;
}

// Luzes da base do V9 TURBO+: lidas da própria base (comando 07) e gravadas de uma vez (27).
function dockPane({ st }) {
  const l = { ...DEFAULT_DOCK, ...(st.settings.dock || {}) };
  const colorOff = [3, 4].includes(l.mode);
  return `<div class="pf">
    ${pfCard('hs-dock-on', t('hs.lightOn'), t('hs.dockOnDesc'), `<button class="switch ${l.enabled ? 'on' : ''}" data-act="hs-dock-on" role="switch" aria-checked="${l.enabled}"></button>`)}
    ${pfCard('hs-dock-mode', t('hs.lightMode'), t('hs.dockModeDesc'), seg('hs-dock-mode', DOCK_MODES.map((m) => [m, t('hs.dock.' + m), '']), l.mode))}
    ${pfCard('hs-dock-bright', t('kb.brightness'), '', bigSlider('hs-dock-bright', 1, 5, l.brightness, '', ''))}
    ${l.mode === 2 ? pfCard('hs-dock-speed', t('kb.speed'), t('hs.dockSpeedDesc'), bigSlider('hs-dock-speed', 1, 5, l.speed, '', '')) : ''}
    ${l.mode === 4 ? pfCard('hs-dock-dir', t('hs.dockDir'), '', seg('hs-dock-dir', [[0, t('hs.dockCw'), ''], [1, t('hs.dockCcw'), '']], l.direction)) : ''}
    ${colorOff ? '' : pfCard('hs-dock-color', t('kb.color'), '', `<div class="swatches">
      ${DOCK_PALETTE.map((c) => `<button class="sw ${c === l.color ? 'on' : ''}" style="--sw:${c}" data-act="hs-dock-color" data-v="${c}" aria-label="${c}"></button>`).join('')}
      <label class="sw-pick" title="${t('common.otherColor')}"><input type="color" data-act="hs-dock-pick" value="${l.color}"></label>
      <span class="sw-hex">${l.color.toUpperCase()}</span></div>`)}
  </div>`;
}

function othersPane({ st, drv }) {
  return `<div class="others"><div class="others-cards">
    <div class="ocard"><div><h3>${t('hs.fw', { v: esc(st.firmware || '--') })}</h3><p>${t('hs.fwDesc')}</p></div></div>
    ${drv.caps.receiver ? `<div class="ocard"><div><h3>${t('hs.rxFw', { v: esc(st.receiverFirmware || '--') })}</h3><p>${t('hs.fwDesc')}</p></div></div>` : ''}
    ${drv.caps.factoryReset ? `<div class="ocard"><div><h3>${t('oth.factory')}</h3><p>${t('hs.factoryDesc')}</p></div>
      <button class="btn-white" data-act="hs-factory">${t('common.restore')}</button></div>` : ''}
  </div></div>`;
}

export function bindHeadsetPane(root, ctx) {
  const { drv, ui, st } = ctx;
  bindAudioPane(root, ctx);
  const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, () => fn(el)));
  const sliderFill = (el) => {
    const box = el.closest('.pslider');
    box?.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
    const v = box?.querySelector('[data-val]');
    if (v) v.textContent = el.value;
  };
  on('[data-act="hs-eq"]', 'click', (el) => ctx.run(() => drv.setEq(+el.dataset.v)));
  on('[data-act="hs-off"]', 'click', (el) => ctx.run(() => drv.setAutoOff(+el.dataset.v)));
  on('[data-act="hs-prompt"]', 'input', sliderFill);
  on('[data-act="hs-prompt"]', 'change', (el) => ctx.run(() => drv.setPrompt(+el.value)));
  on('[data-act="hs-factory"]', 'click', async () => {
    if (await ctx.confirm(t('oth.factoryQ'), t(drv.caps.lighting === 'dock' ? 'hs.dockResetQ' : 'hs.factoryQ'))) ctx.run(() => drv.factoryReset());
  });

  // EQ de bordo: rascunho por modo até gravar.
  const slot = () => ui.hsSlot ?? st.settings?.eq ?? 0;
  const draft = () => {
    ui.hsDraft ||= {};
    ui.hsDraft[slot()] ||= [...st.settings.eqGains[slot()]];
    return ui.hsDraft[slot()];
  };
  on('[data-act="hs-slot"]', 'click', (el) => { ui.hsSlot = +el.dataset.v; ctx.rerender(); });
  on('[data-act="hs-gain"]', 'input', (el) => {
    const g = draft();
    g[+el.dataset.i] = Math.round(+el.value * 10) / 10;
    root.querySelector(`[data-gain="${el.dataset.i}"]`).textContent = `${g[+el.dataset.i] > 0 ? '+' : ''}${g[+el.dataset.i].toFixed(1)}`;
  });
  on('[data-act="hs-gain"]', 'change', () => ctx.rerender());
  on('[data-act="hs-start"]', 'click', (el) => { ui.hsDraft ||= {}; ui.hsDraft[slot()] = [...EQ_STARTS[el.dataset.v]]; ctx.rerender(); });
  on('[data-act="hs-eq-discard"]', 'click', () => { delete ui.hsDraft?.[slot()]; ctx.rerender(); });
  on('[data-act="hs-eq-save"]', 'click', () => {
    const m = slot();
    ctx.run(async () => { await drv.setGains(m, draft()); delete ui.hsDraft[m]; });
  });
  on('[data-act="hs-eq-use"]', 'click', () => ctx.run(() => drv.setEq(slot())));
  on('[data-act="hs-eq-restore"]', 'click', async () => {
    const m = slot();
    if (await ctx.confirm(t('common.restoreDefaults'), t('hs.eqRestoreQ', { name: eqName(drv, st.settings, m) }))) {
      ctx.run(async () => { await drv.restoreEq(m); delete ui.hsDraft?.[m]; });
    }
  });
  on('[data-act="hs-name"]', 'change', (el) => ctx.run(() => drv.setEqName(slot(), el.value)));

  // Base do V9 TURBO+: cada mudança grava o estado inteiro (comando 27).
  const dock = (patch) => ctx.run(() => drv.setDock(patch));
  on('[data-act="hs-dock-on"]', 'click', () => dock({ enabled: !st.settings?.dock?.enabled }));
  on('[data-act="hs-dock-mode"]', 'click', (el) => dock({ mode: +el.dataset.v, enabled: true }));
  on('[data-act="hs-dock-dir"]', 'click', (el) => dock({ direction: +el.dataset.v }));
  on('[data-act="hs-dock-color"]', 'click', (el) => dock({ color: el.dataset.v, enabled: true }));
  on('[data-act="hs-dock-pick"]', 'change', (el) => dock({ color: el.value.toUpperCase(), enabled: true }));
  for (const [act, key] of [['hs-dock-bright', 'brightness'], ['hs-dock-speed', 'speed']]) {
    on(`[data-act="${act}"]`, 'input', sliderFill);
    on(`[data-act="${act}"]`, 'change', (el) => dock({ [key]: +el.value }));
  }

  // Luzes: cada mudança vai direto para o headset, como no M HUB.
  const light = () => ({ ...DEFAULT_LIGHT, ...(st.settings?.light || {}), colors: [...(st.settings?.light?.colors || DEFAULT_LIGHT.colors)] });
  const apply = (patch) => ctx.run(() => drv.setLight({ ...light(), ...patch }));
  on('[data-act="hs-light-on"]', 'click', () => apply({ enabled: !light().enabled }));
  on('[data-act="hs-light-mode"]', 'click', (el) => apply({ mode: el.dataset.v, enabled: true }));
  on('[data-act="hs-light-color"]', 'click', (el) => apply({ colorIndex: +el.dataset.v, enabled: true }));
  on('[data-act="hs-light-pick"]', 'change', (el) => {
    const l = light();
    l.colors[l.colorIndex] = el.value.toUpperCase();
    apply({ colors: l.colors, enabled: true });
  });
  on('[data-act="hs-light-speed"]', 'input', sliderFill);
  on('[data-act="hs-light-speed"]', 'change', (el) => apply({ speed: +el.value }));
}
