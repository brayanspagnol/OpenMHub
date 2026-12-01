// Aba Áudio do headset: o equalizador, o grave, o brilho e o microfone que o M HUB faz no driver de
// áudio do Windows, aqui num PipeWire à parte criado pelo processo principal (app/audio.js).
import { pfCard, seg, bigSlider } from './mouse.js';
import { t } from '../i18n.js';

const HZ = [20, 60, 100, 250, 500, 1000, 2000, 4000, 8000, 20000];
const hz = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Presets do M HUB (C-Media). Os de jogo ficam com o nome do jogo; os outros são traduzidos.
export const PRESETS = [
  ['default', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ['VALORANT 1', [-6, -5, 0, -6, 0, 0, 6, -3, 2, 0]], ['VALORANT 2', [-2, 1, 4, 6, -2, 1, 3, 2, -3, 1]], ['VALORANT 3', [-10, -5, 10, -2, 3, 2, 0, 2, 3, 0]],
  ['CS 1', [10, -5, 10, -2, 3, 2, 2, 5, 3, 2]], ['CS 2', [4, 5, 0, -2, -2, 2, 2, 0, 3, 3]],
  ['Apex 1', [6, -4, 2, -2, -2, 2, 2, 2, -1, 0]], ['Apex 2', [3, 2, 0, 0, -2, -1, -1, 0, -1, -2]],
  ['PUBG 1', [5, 3, 10, -2, 3, 2, -3, 2, 3, 0]], ['PUBG 2', [10, -5, 10, -2, 3, 2, 2, 5, 3, 2]], ['PUBG 3', [-2, -1, 0, 1, 2, 1, 0, -1, -2, -2]],
  ['CF 1', [5, -1, 3, 2, -1, -1, 1, 0, 0, 1]], ['Delta Force 1', [-3, -3, 11, 4, 8, 4, 4, 5, 5, 0]],
  ['dance', [5, 2, 0, -10, -5, 0, 6, 12, 11, 10]], ['rap', [-13, -9, -4, 2, 8, 12, 2, -11, -2, 8]],
  ['metal', [12, 7, -3, 4, 13, 8, 3, -3, 8, 12]], ['jazz', [-8, 6, 0, 8, -8, 10, -2, 13, 8, 1]],
  ['softRock', [5, 5, 2, -2, -8, -12, -4, 0, 7, 9]], ['rock', [6, 3, -8, -12, -4, 3, 8, 10, 10, 7]],
  ['live', [-6, 0, 4, 8, 9, 9, 5, 3, 2, 1]], ['treble', [-10, -11, -12, -6, 2, 8, 13, 13, 11, 14]],
  ['bass', [11, 7, 3, 0, 0, -6, -10, -10, -2, -2]], ['classical', [0, 7, -1, -7, -12, -8, 0, 10, 4, -5]],
  ['vocal', [-13, -8, 0, 6, 14, 4, -4, -7, -8, -10]],
];
const presetName = (id) => (/^[a-z]/.test(id) ? t('hs.preset.' + id) : id);

const ref = (drv) => ({ identity: drv.identity, vid: drv.vendorId, pid: drv.productId, name: drv.name });

async function load(ctx) {
  const { ui, drv } = ctx;
  if (ui.hsAudioLoading) return;
  ui.hsAudioLoading = true;
  try { ui.hsAudio = await window.mhub?.audio?.state(ref(drv)) ?? { unavailable: true }; }
  catch (e) { ui.hsAudio = { error: String(e.message || e) }; }
  ui.hsAudioLoading = false;
  ctx.rerender();
}

export function audioPane(ctx) {
  const { ui, drv } = ctx;
  const a = ui.hsAudio;
  if (!a) { load(ctx); return `<div class="ov-wait">${t('hs.audioReading')}</div>`; }
  if (a.unavailable) return `<div class="ov-wait">${t('hs.audioNoApp')}</div>`;
  if (a.error) return `<div class="ov-wait">${esc(a.error)} <button class="btn-white" data-act="hs-a-retry">${t('hs.audioRetry')}</button></div>`;
  if (!a.pipewire) return `<div class="ov-wait">${t('hs.audioNoPw')}</div>`;
  const c = a.config;
  const noCard = !a.device?.sink;
  const eqOnboard = drv.caps.onboardEq;
  const preset = PRESETS.find(([, g]) => g.every((v, i) => v === c.eq[i]))?.[0];
  return `<div class="pf">
    <p class="hs-note">${t(noCard ? 'hs.audioNoCard' : 'hs.audioNote', { name: esc(drv.name) })}</p>
    ${pfCard('hs-out', t('hs.audioOut'), t('hs.audioOutDesc', { name: esc(drv.name) }),
      `<button class="switch ${c.output ? 'on' : ''}" data-act="hs-a-out" role="switch" aria-checked="${c.output}" ${noCard ? 'disabled' : ''}></button>`)}
    ${c.output && !eqOnboard ? `<section class="ov-shell hs-pc-eq"><div class="ov-core"><div class="pf-head"><h3>${t('hs.audioEq')}</h3><p>${t('hs.audioEqDesc')}</p></div>
      <label class="hs-name">${t('hs.audioPreset')}<select class="sel" data-act="hs-a-preset">
        ${preset ? '' : `<option selected>${t('hs.audioCustom')}</option>`}
        ${PRESETS.map(([id]) => `<option value="${esc(id)}" ${id === preset ? 'selected' : ''}>${esc(presetName(id))}</option>`).join('')}</select></label>
      <div class="hs-bands">${c.eq.map((g, i) => `<div class="hs-band"><b data-again="${i}">${g > 0 ? '+' : ''}${g}</b>
        <input type="range" data-act="hs-a-gain" data-i="${i}" min="-20" max="20" step="1" value="${g}" aria-label="${hz(HZ[i])} Hz"><span>${hz(HZ[i])}</span></div>`).join('')}</div>
    </div></section>` : ''}
    ${c.output ? pfCard('hs-bass', t('hs.audioBass'), t('hs.audioBassDesc'), `${bigSlider('hs-a-bass', 0, 10, c.bass, '', '')}
      ${seg('hs-a-basshz', [100, 150, 200, 250, 300, 350, 400].map((f) => [f, `${f} Hz`, '']), c.bassHz)}`) : ''}
    ${c.output ? pfCard('hs-brill', t('hs.audioBrill'), t('hs.audioBrillDesc'), bigSlider('hs-a-brill', 0, 10, c.brill, '', '')) : ''}
    ${c.output ? pfCard('hs-voice', t('hs.audioVoice'), t('hs.audioVoiceDesc'), bigSlider('hs-a-voice', 0, 10, c.voice, '', '')) : ''}
    ${c.output ? pfCard('hs-surround', t('hs.audioSurround'), t(a.hrtf ? 'hs.audioSurroundDesc' : 'hs.audioSurroundFirst'),
      `<button class="switch ${c.surround ? 'on' : ''}" data-act="hs-a-surround" role="switch" aria-checked="${c.surround}"></button>`) : ''}
    ${c.output ? pfCard('hs-level', t('hs.audioLevel'), t('hs.audioLevelDesc'), `<button class="switch ${c.level ? 'on' : ''}" data-act="hs-a-level" role="switch" aria-checked="${c.level}"></button>
      ${c.level ? seg('hs-a-target', ['quiet', 'normal', 'loud'].map((k) => [k, t('hs.level.' + k), '']), c.levelTarget) : ''}`) : ''}
    ${pfCard('hs-sidetone', t('hs.audioSidetone'), t('hs.audioSidetoneDesc'), bigSlider('hs-a-sidetone', 0, 100, c.sidetone, '%', t('hs.audioOffAt0')))}
    ${pfCard('hs-micclarity', t('hs.audioMicClarity'), t('hs.audioMicClarityDesc'), bigSlider('hs-a-micClarity', 0, 10, c.micClarity, '', t('hs.audioOffAt0')))}
    ${pfCard('hs-miclevel', t('hs.audioMicLevel'), t('hs.audioMicLevelDesc'),
      `<button class="switch ${c.micLevel ? 'on' : ''}" data-act="hs-a-miclevel" role="switch" aria-checked="${c.micLevel}" ${noCard ? 'disabled' : ''}></button>`)}
    ${pfCard('hs-denoise', t('hs.audioDenoise'), t(a.rnnoise ? 'hs.audioDenoiseDesc' : 'hs.audioDenoiseMissing'),
      `<button class="switch ${c.denoise && a.rnnoise ? 'on' : ''}" data-act="hs-a-denoise" role="switch" aria-checked="${c.denoise}" ${a.rnnoise && !noCard ? '' : 'disabled'}></button>`)}
  </div>`;
}

export function bindAudioPane(root, ctx) {
  const { ui, drv } = ctx;
  const a = ui.hsAudio;
  root.querySelector('[data-act="hs-a-retry"]')?.addEventListener('click', () => { ui.hsAudio = null; ctx.rerender(); });
  if (!a?.config) return;
  const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, () => fn(el)));
  const save = (patch) => {
    const prev = a.config;
    a.config = { ...prev, ...patch };
    ctx.run(async () => {
      let r;
      // Falha de verdade (ex.: o download do HRTF): a tela volta ao valor anterior em vez de mostrar o que não valeu.
      try { r = await window.mhub.audio.set(ref(drv), a.config); } catch (err) { a.config = prev; throw err; }
      // Sem o headset ou sem PipeWire a escolha fica salva e vale quando ele aparecer; só avisa.
      if (r && r.ok === false) throw new Error(t({ 'no-pipewire': 'hs.audioNoPw', 'start-failed': 'hs.audioStartFail' }[r.reason] || 'hs.audioNoCard', { name: drv.name }));
      if (patch.surround) a.hrtf = true;
    });
  };
  const fill = (el) => {
    const box = el.closest('.pslider');
    box?.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
    const v = box?.querySelector('[data-val]');
    if (v) v.textContent = el.value;
  };
  on('[data-act="hs-a-out"]', 'click', () => save({ output: !a.config.output }));
  on('[data-act="hs-a-preset"]', 'change', (el) => {
    const p = PRESETS.find(([id]) => id === el.value);
    if (p) save({ eq: [...p[1]], preset: p[0] });
  });
  on('[data-act="hs-a-gain"]', 'input', (el) => { root.querySelector(`[data-again="${el.dataset.i}"]`).textContent = `${+el.value > 0 ? '+' : ''}${el.value}`; });
  on('[data-act="hs-a-gain"]', 'change', (el) => {
    const eq = [...a.config.eq];
    eq[+el.dataset.i] = +el.value;
    save({ eq, preset: 'custom' });
  });
  for (const k of ['bass', 'brill', 'voice', 'sidetone', 'micClarity']) {
    on(`[data-act="hs-a-${k}"]`, 'input', fill);
    on(`[data-act="hs-a-${k}"]`, 'change', (el) => save({ [k]: +el.value }));
  }
  on('[data-act="hs-a-basshz"]', 'click', (el) => save({ bassHz: +el.dataset.v }));
  on('[data-act="hs-a-denoise"]', 'click', () => save({ denoise: !a.config.denoise }));
  on('[data-act="hs-a-miclevel"]', 'click', () => save({ micLevel: !a.config.micLevel }));
  on('[data-act="hs-a-surround"]', 'click', () => save({ surround: !a.config.surround }));
  on('[data-act="hs-a-level"]', 'click', () => save({ level: !a.config.level }));
  on('[data-act="hs-a-target"]', 'click', (el) => save({ levelTarget: el.dataset.v }));
}

// Lista enviada ao processo principal para ligar/desligar os efeitos conforme os headsets presentes.
export function audioRefs(drivers) {
  return drivers.filter((d) => d.kind === 'headset' && d.caps?.audio).map(ref);
}
