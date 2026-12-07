// Aba Áudio do headset: o equalizador, o surround, o grave, o brilho e o microfone que o M HUB faz no
// driver de áudio do Windows, aqui num PipeWire à parte criado pelo processo principal (app/audio.js).
// Duas vistas (Som e Microfone) debaixo de uma barra de estado; o modo gravado no fone fica no topo.
import { BLK_EQ } from '../drivers/headset.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';

const HZ = [20, 60, 100, 250, 500, 1000, 2000, 4000, 8000, 20000];
const hz = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));
const db = (g) => `${g > 0 ? '+' : ''}${g}`;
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
const CATS = {
  games: PRESETS.filter(([id]) => /^[A-Z]/.test(id)),
  music: PRESETS.filter(([id]) => /^[a-z]/.test(id) && id !== 'default'),
};

/* ---------- Curva do equalizador ---------- */
// Resposta dos mesmos filtros que audio.js monta (RBJ, 48 kHz), para a curva mostrar o que se ouve.
const FS = 48000;
function biquad(type, f0, q, gain) {
  const A = 10 ** (gain / 40);
  const w = (2 * Math.PI * f0) / FS;
  const cos = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  if (type === 'peak') return [1 + al * A, -2 * cos, 1 - al * A, 1 + al / A, -2 * cos, 1 - al / A];
  const s = 2 * Math.sqrt(A) * al;
  const sign = type === 'low' ? 1 : -1;
  return [
    A * ((A + 1) - sign * (A - 1) * cos + s), sign * 2 * A * ((A - 1) - sign * (A + 1) * cos), A * ((A + 1) - sign * (A - 1) * cos - s),
    (A + 1) + sign * (A - 1) * cos + s, -sign * 2 * ((A - 1) + sign * (A + 1) * cos), (A + 1) + sign * (A - 1) * cos - s,
  ];
}
function magDb([b0, b1, b2, a0, a1, a2], f) {
  const w = (2 * Math.PI * f) / FS;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const num = (b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2;
  const den = (a0 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2;
  return 10 * Math.log10(num / den);
}
const filtersOf = (c) => [
  ...c.eq.map((g, i) => biquad('peak', HZ[i], 1, g)),
  biquad('low', c.bassHz, 0.7, c.bass * 1.2), biquad('peak', 2500, 1, c.voice * 0.8), biquad('high', 6000, 0.7, c.brill),
];
// Eixo x por banda: cada coluna de controle fica em cima da frequência dela.
function xOf(f) {
  if (f <= HZ[0]) return 0.5;
  const i = Math.min(HZ.length - 2, HZ.findIndex((h, k) => f >= h && f <= HZ[k + 1]));
  return i + 0.5 + Math.log(f / HZ[i]) / Math.log(HZ[i + 1] / HZ[i]);
}
const W = 1000, H = 176, RANGE = 20; // H em px, igual à altura dos controles: a curva passa pelos botões
export function eqCurve(c, flat = false) {
  const fl = flat ? [] : filtersOf(c);
  const pts = [];
  for (let k = 0; k <= 160; k++) {
    const f = HZ[0] * (HZ[9] / HZ[0]) ** (k / 160);
    const g = Math.max(-RANGE, Math.min(RANGE, fl.reduce((s, b) => s + magDb(b, f), 0)));
    pts.push(`${((xOf(f) / 10) * W).toFixed(1)},${(H / 2 - (g / RANGE) * (H / 2 - 8)).toFixed(1)}`);
  }
  const line = `M${pts.join('L')}`;
  return { line, area: `${line}L${W - W / 20},${H / 2}L${W / 20},${H / 2}Z` };
}
// O mesmo pré-ganho que audio.js aplica: o volume baixa na medida do maior reforço.
// Miniatura da curva de cada predefinição (só o EQ dela), calculada uma vez.
const thumbs = new Map();
const thumb = (gains) => {
  const k = gains.join();
  if (!thumbs.has(k)) thumbs.set(k, eqCurve({ eq: gains, bass: 0, bassHz: 200, voice: 0, brill: 0 }).line);
  return thumbs.get(k);
};
export const pregain = (c) => Math.max(0, ...c.eq) + c.bass * 1.2 + c.brill + c.voice * 0.8;
const preText = (c) => { const p = pregain(c); return `${p > 0 ? `−${p.toLocaleString(undefined, { maximumFractionDigits: 1 })}` : '0'} dB`; };

/* ---------- Estado vindo do processo principal ---------- */
const ref = (drv) => ({ identity: drv.identity, vid: drv.vendorId, pid: drv.productId, name: drv.name });

async function load(ctx) {
  const { ui, drv } = ctx;
  if (ui.hsAudioLoading) return;
  ui.hsAudioLoading = true;
  try { ui.hsAudio = await window.mhub?.audio?.state(ref(drv)) ?? { unavailable: true }; ui.hsAudioFresh = true; }
  catch (e) { ui.hsAudio = { error: String(e.message || e) }; }
  ui.hsAudioLoading = false;
  ctx.rerender();
}

// Medidor do microfone: o processo principal manda os níveis só enquanto a vista Microfone está na tela.
// Quando ela some (outra aba, outra tela), o primeiro nível que chegar sem medidor desliga a medição.
const DB_FLOOR = -60;
const pct = (d) => `${Math.max(0, Math.min(100, ((d - DB_FLOOR) / -DB_FLOOR) * 100)).toFixed(1)}%`;
let levelHooked = false;
function hookLevels() {
  if (levelHooked || !window.mhub?.audio?.onLevel) return;
  levelHooked = true;
  window.mhub.audio.onLevel((lv) => {
    const box = document.querySelector('[data-meter]');
    const bars = document.querySelectorAll('[data-lv]');
    if (!box && !bars.length) { window.mhub.audio.meter(null, false).catch(() => {}); return; }
    for (const b of bars) b.style.setProperty('--lv', lv?.[b.dataset.lv] ? pct(lv[b.dataset.lv].db) : '0%');
    if (box) for (const k of ['raw', 'clean']) {
      const m = box.querySelector(`[data-m="${k}"]`);
      const v = lv?.[k];
      if (!m || !v) continue;
      m.querySelector('.hs-m-level').style.width = pct(v.db);
      m.querySelector('.hs-m-floor').style.width = pct(v.floor);
      m.querySelector('[data-floor]').textContent = t('hs.micFloor', { db: `${Math.round(v.floor)} dB` });
    }
  });
}

/* ---------- Pedaços da tela ---------- */
// Esqueleto no formato da aba enquanto o estado do PipeWire chega.
const skeleton = () => `<div class="hs-audio hs-skel" aria-busy="true" aria-label="${esc(t('hs.audioReading'))}">
  <div class="sk sk-status"></div><div class="sk sk-nav"></div>
  <div class="hs-grid"><div class="sk sk-big"></div><div class="hs-side"><div class="sk sk-mid"></div><div class="sk sk-small"></div></div></div></div>`;

const sw = (act, on, label, dis = false) => `<button class="switch ${on ? 'on' : ''}" data-act="${act}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${dis ? 'disabled' : ''}></button>`;

function slider(act, label, min, max, step, value, unit = '', hint = '') {
  return `<div class="pslider hs-mini" style="--p:${((value - min) / (max - min)) * 100}%;--c:var(--accent)">
    <div class="hs-mini-top"><span>${label}</span><b><span data-val>${value}</span>${unit}</b></div>
    <input type="range" data-act="${act}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${esc(label)}">
    ${hint ? `<small>${hint}</small>` : ''}</div>`;
}

const head = (title, desc, control = '', ic = '') => `<div class="hs-head">${ic ? `<span class="hs-ico">${icon(ic)}</span>` : ''}<h3>${title}</h3>${control}</div>${desc ? `<p class="hs-desc">${desc}</p>` : ''}`;

function statusBar(drv, a, c) {
  const on = c.output && !a.ab;
  const mic = c.denoise || c.micClarity > 0 || c.micLevel;
  const chips = on ? [
    PRESETS.some(([id]) => id === c.preset) ? t('hs.chipEq', { name: presetName(c.preset) }) : t('hs.chipEqCustom'),
    c.surround && a.hrtf ? '7.1' : null,
    c.level ? t('hs.chipLevel') : null,
  ].filter(Boolean) : [];
  const title = a.ab ? t('hs.statusAb') : c.output ? t('hs.statusOn', { name: esc(drv.name) }) : t('hs.statusOff');
  const sub = c.output ? [t('hs.statusDefault'), mic ? t('hs.statusMic') : null].filter(Boolean).join(' · ') : t('hs.statusOffSub', { name: esc(drv.name) });
  return `<section class="hs-status ${on ? 'on' : ''}">
    <span class="hs-status-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9.2a3.8 3.8 0 0 1 0 5.6M18 6.8a7.3 7.3 0 0 1 0 10.4"/></svg></span>
    <div class="hs-status-txt" aria-live="polite"><b>${title}</b><span>${sub}</span></div>
    <div class="hs-status-chips">${chips.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
    <span class="spacer"></span>
    ${c.output ? `<button class="hs-ab ${a.ab ? 'on' : ''}" data-act="hs-a-ab"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7h11M8 7l3-3M8 7l3 3M16 17H5m11 0-3-3m3 3-3 3"/></svg>${t(a.ab ? 'hs.abRelease' : 'hs.abHold')}</button>` : ''}
    <span class="hs-master">${t('hs.effects')}${sw('hs-a-out', c.output, t('hs.audioOut'), !a.device?.sink)}</span>
  </section>`;
}

function subnav(drv, view, s) {
  const hw = drv.caps.eqPreset && s?.eq != null;
  const tab = (id, label) => `<button role="tab" aria-selected="${view === id}" class="${view === id ? 'on' : ''}" data-act="hs-a-view" data-v="${id}">${label}</button>`;
  return `<div class="hs-subnav">
    <div class="hs-views" role="tablist">${tab('sound', t('hs.groupOut'))}${tab('mic', t('hs.groupMic'))}</div>
    <span class="spacer"></span>
    ${hw ? `<span class="hs-hw-hint">${t('hs.hwHint')}</span>
      <div class="hs-hw" role="group" aria-label="${t('hs.eq')}">${BLK_EQ.map((m) => `<button class="${m === s.eq ? 'on' : ''}" data-act="hs-eq" data-v="${m}" aria-pressed="${m === s.eq}">${t(['hs.game1', 'hs.game2', 'hs.music'][m])}</button>`).join('')}</div>` : ''}
  </div>`;
}

function soundView(ui, a, c) {
  const cat = ui.hsCat || (CATS.music.some(([id]) => id === c.preset) ? 'music' : 'games');
  const curve = eqCurve(c, a.ab);
  const custom = !PRESETS.some(([, g]) => g.every((v, i) => v === c.eq[i]));
  const tile = (id, gains, name, on) => `<button class="hs-ptile ${on ? 'on' : ''}" ${id ? `data-act="hs-a-preset" data-v="${esc(id)}"` : 'disabled'} aria-pressed="${on}">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${H / 2}H${W}" class="zero"/><path d="${thumb(gains)}"/></svg>
      <span>${esc(name)}</span></button>`;
  const chip = ([id, gains]) => tile(id, gains, presetName(id), gains.every((v, i) => v === c.eq[i]));
  const surOn = c.surround && c.output;
  const spk = [['FL', 30], ['FR', -30], ['FC', 0], ['SL', 90], ['SR', -90], ['RL', 150], ['RR', -150]];
  return `<div class="hs-grid ${c.output && !a.ab ? '' : 'hs-off'}">
    <section class="hs-card hs-eqcard">
      ${head(t('hs.audioEq'), t('hs.audioEqDesc'), `<span class="hs-pre" title="${esc(t('hs.pregainTip'))}">${t('hs.pregain')} <b>${preText(c)}</b></span>`, 'perf')}
      <div class="hs-presets">
        <div class="hs-cats" role="tablist">${[['games', t('hs.presetGames')], ['music', t('hs.presetMusic')]].map(([id, label]) => `<button role="tab" aria-selected="${cat === id}" class="${cat === id ? 'on' : ''}" data-act="hs-a-cat" data-v="${id}">${label}</button>`).join('')}</div>
        <div class="hs-pscroll">${custom ? tile(null, c.eq, t('hs.chipEqCustom'), true) : ''}${chip(PRESETS[0])}${CATS[cat].map(chip).join('')}</div>
      </div>
      <div class="hs-eqgraph">
        <div class="hs-axis" aria-hidden="true"><span>+20</span><span>0</span><span>−20</span></div>
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <path class="zero" d="M0 ${H / 2}H${W}"/>
          <path class="area" data-curve-area d="${curve.area}"/><path class="line" data-curve d="${curve.line}"/>
        </svg>
        <div class="hs-bands">${c.eq.map((g, i) => `<div class="hs-band"><b data-again="${i}">${db(g)}</b>
          <input type="range" data-act="hs-a-gain" data-i="${i}" min="-20" max="20" step="1" value="${g}" aria-label="${hz(HZ[i])} Hz"><span>${hz(HZ[i])}</span></div>`).join('')}</div>
      </div>
      <div class="hs-tone">
        <div class="hs-stack">${slider('hs-a-bass', t('hs.audioBass'), 0, 10, 1, c.bass)}
          ${slider('hs-a-bassHz', t('hs.audioBassHz'), 100, 400, 50, c.bassHz, ' Hz')}</div>
        ${slider('hs-a-voice', t('hs.audioVoice'), 0, 10, 1, c.voice, '', t('hs.audioVoiceDesc'))}
        ${slider('hs-a-brill', t('hs.audioBrill'), 0, 10, 1, c.brill, '', t('hs.audioBrillDesc'))}
      </div>
    </section>
    <div class="hs-side">
      <section class="hs-card hs-surround">
        ${head(t('hs.audioSurround'), t(a.hrtf ? 'hs.audioSurroundDesc' : 'hs.audioSurroundFirst'), sw('hs-a-surround', surOn, t('hs.audioSurround')), 'orbit')}
        <svg class="hs-room ${surOn ? 'on' : ''}" viewBox="-70 -70 140 140" role="img" aria-label="${t(surOn ? 'hs.surroundOnAria' : 'hs.surroundOffAria')}">
          <circle r="50" class="ring"/><circle r="17" class="head"/><path d="M-5 -16 0 -23 5 -16" class="nose"/>
          ${spk.map(([ch, deg]) => {
            const r = (deg * Math.PI) / 180, x = (-Math.sin(r) * 50).toFixed(1), y = (-Math.cos(r) * 50).toFixed(1);
            return `<g data-spk="${ch}"><circle cx="${x}" cy="${y}" r="9" class="spk"/><text x="${x}" y="${(+y + 2.3).toFixed(1)}">${ch}</text></g>`;
          }).join('')}
        </svg>
        <button class="hs-btn" data-act="hs-a-test" ${c.output && a.device?.sink ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l11-7z"/></svg>${t('hs.testSpeakers')}</button>
      </section>
      <section class="hs-card hs-level ${c.level ? 'on' : ''}">
        ${head(t('hs.audioLevel'), t('hs.audioLevelDesc'), sw('hs-a-level', c.output && c.level, t('hs.audioLevel')), 'level')}
        <div class="pf-seg">${['quiet', 'normal', 'loud'].map((k) => `<button class="${k === c.levelTarget ? 'on' : ''}" data-act="hs-a-target" data-v="${k}"><b>${t('hs.level.' + k)}</b></button>`).join('')}</div>
      </section>
    </div>
  </div>`;
}

function micView(ui, a, c) {
  const engine = c.engine === 'rnnoise' && a.rnnoise ? 'rnnoise' : 'webrtc';
  const rec = ui.hsRec;
  const meter = (k, label) => `<div class="hs-m" data-m="${k}">
      <div class="hs-m-top"><b>${label}</b><span data-floor>${t('hs.micFloor', { db: '--' })}</span></div>
      <div class="hs-m-bar"><i class="hs-m-level"></i><i class="hs-m-floor"></i><i class="hs-m-ideal"></i></div></div>`;
  return `<div class="hs-grid hs-micgrid">
    <section class="hs-card hs-meter" data-meter>
      ${head(t('hs.micNow'), t('hs.micNowDesc'), '', 'wave')}
      ${meter('raw', t('hs.micRaw'))}
      ${meter('clean', t('hs.micClean'))}
      <div class="hs-legend"><span><i class="floor"></i>${t('hs.micNoise')}</span><span><i class="lvl"></i>${t('hs.micVoice')}</span><span>${t('hs.micIdeal')}</span></div>
      <button class="hs-btn hs-rec ${rec ? 'on' : ''}" data-act="hs-a-rec" ${rec || !a.device?.source ? 'disabled' : ''}><span class="dot"></span>${t(rec === 'rec' ? 'hs.micRecording' : rec === 'play' ? 'hs.micPlaying' : 'hs.micRecord')}</button>
      <div class="hs-divide">${slider('hs-a-sidetone', t('hs.audioSidetone'), 0, 100, 5, c.sidetone, '%', t('hs.audioSidetoneDesc'))}</div>
    </section>
    <section class="hs-card hs-miclist">
      <div class="hs-row">
        ${head(t('hs.audioDenoise'), t('hs.audioDenoiseDesc'), sw('hs-a-denoise', c.denoise, t('hs.audioDenoise')), 'mic')}
        <div class="hs-engines">
          <button class="${engine === 'webrtc' ? 'on' : ''}" data-act="hs-a-engine" data-v="webrtc" aria-pressed="${engine === 'webrtc'}"><b>WebRTC</b><span>${t('hs.engineWebrtc')}</span></button>
          <button class="${engine === 'rnnoise' ? 'on' : ''}" data-act="hs-a-engine" data-v="rnnoise" aria-pressed="${engine === 'rnnoise'}" ${a.rnnoise ? '' : 'disabled'}><b>rnnoise (IA)</b><span>${t(a.rnnoise ? 'hs.engineRnnoise' : 'hs.engineRnnoiseMissing')}</span></button>
        </div>
      </div>
      <div class="hs-row">${head(t('hs.audioMicLevel'), t('hs.audioMicLevelDesc'), sw('hs-a-miclevel', c.micLevel, t('hs.audioMicLevel')))}</div>
      <div class="hs-row">${slider('hs-a-micClarity', t('hs.audioMicClarity'), 0, 10, 1, c.micClarity, '', t('hs.audioMicClarityDesc'))}</div>
    </section>
  </div>`;
}

export function audioPane(ctx) {
  const { ui, drv, st } = ctx;
  const a = ui.hsAudio;
  if (!a) { load(ctx); return skeleton(); }
  if (a.unavailable) return `<div class="ov-wait">${t('hs.audioNoApp')}</div>`;
  if (a.error) return `<div class="ov-wait">${esc(a.error)} <button class="btn-white" data-act="hs-a-retry">${t('hs.audioRetry')}</button></div>`;
  if (!a.pipewire) return `<div class="ov-wait">${t('hs.audioNoPw')}</div>`;
  const c = a.config;
  const view = ui.hsAudioView || 'sound';
  const fresh = ui.hsAudioFresh;
  ui.hsAudioFresh = false;
  return `<div class="hs-audio ${fresh ? 'hs-fresh' : ''}">
    ${a.device?.sink ? '' : `<p class="hs-note hs-warn">${t('hs.audioNoCard', { name: esc(drv.name) })}</p>`}
    ${statusBar(drv, a, c)}
    ${subnav(drv, view, st.settings)}
    ${view === 'mic' ? micView(ui, a, c) : soundView(ui, a, c)}
    <p class="hs-note">${t('hs.audioNote', { name: esc(drv.name) })}</p>
  </div>`;
}

export function bindAudioPane(root, ctx) {
  const { ui, drv } = ctx;
  const a = ui.hsAudio;
  root.querySelector('[data-act="hs-a-retry"]')?.addEventListener('click', () => { ui.hsAudio = null; ctx.rerender(); });
  if (!a?.config) return;
  const api = window.mhub.audio;
  const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));
  const save = (patch) => {
    const prev = a.config;
    a.config = { ...prev, ...patch };
    ctx.run(async () => {
      let r;
      // Falha de verdade (ex.: o download do HRTF): a tela volta ao valor anterior em vez de mostrar o que não valeu.
      try { r = await api.set(ref(drv), a.config); } catch (err) { a.config = prev; throw err; }
      // Sem o headset ou sem PipeWire a escolha fica salva e vale quando ele aparecer; só avisa.
      if (r && r.ok === false) throw new Error(t({ 'no-pipewire': 'hs.audioNoPw', 'start-failed': 'hs.audioStartFail' }[r.reason] || 'hs.audioNoCard', { name: drv.name }));
      if (patch.surround) a.hrtf = true;
    });
  };
  // Mexer num efeito de saída liga os efeitos: ninguém precisa achar o interruptor geral antes.
  const out = (patch) => save({ ...patch, output: true });
  const fill = (el) => {
    const box = el.closest('.pslider');
    box?.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
    const v = box?.querySelector('[data-val]');
    if (v) v.textContent = el.value;
  };
  // A curva e o pré-ganho acompanham o arraste sem redesenhar a tela.
  const redraw = (patch) => {
    const c = { ...a.config, ...patch };
    const k = eqCurve(c);
    root.querySelector('[data-curve]')?.setAttribute('d', k.line);
    root.querySelector('[data-curve-area]')?.setAttribute('d', k.area);
    const b = root.querySelector('.hs-pre b');
    if (b) b.textContent = preText(c);
  };

  on('[data-act="hs-a-view"]', 'click', (el) => { ui.hsAudioView = el.dataset.v; ctx.rerender(); });
  on('[data-act="hs-a-cat"]', 'click', (el) => { ui.hsCat = el.dataset.v; ctx.rerender(); });
  on('[data-act="hs-a-out"]', 'click', () => save({ output: !a.config.output }));
  on('[data-act="hs-a-preset"]', 'click', (el) => {
    const p = PRESETS.find(([id]) => id === el.dataset.v);
    if (p) out({ eq: [...p[1]], preset: p[0] });
  });
  const eqNow = () => [...root.querySelectorAll('[data-act="hs-a-gain"]')].map((e) => +e.value);
  on('[data-act="hs-a-gain"]', 'input', (el) => {
    root.querySelector(`[data-again="${el.dataset.i}"]`).textContent = db(+el.value);
    redraw({ eq: eqNow() });
  });
  on('[data-act="hs-a-gain"]', 'change', () => out({ eq: eqNow(), preset: 'custom' }));
  for (const k of ['bass', 'brill', 'voice', 'bassHz']) {
    on(`[data-act="hs-a-${k}"]`, 'input', (el) => { fill(el); redraw({ [k]: +el.value }); });
    on(`[data-act="hs-a-${k}"]`, 'change', (el) => out({ [k]: +el.value }));
  }
  for (const k of ['sidetone', 'micClarity']) {
    on(`[data-act="hs-a-${k}"]`, 'input', fill);
    on(`[data-act="hs-a-${k}"]`, 'change', (el) => save({ [k]: +el.value }));
  }
  on('[data-act="hs-a-surround"]', 'click', () => out({ surround: !(a.config.output && a.config.surround) }));
  on('[data-act="hs-a-level"]', 'click', () => out({ level: !(a.config.output && a.config.level) }));
  on('[data-act="hs-a-target"]', 'click', (el) => out({ levelTarget: el.dataset.v, level: true }));
  on('[data-act="hs-a-denoise"]', 'click', () => save({ denoise: !a.config.denoise }));
  on('[data-act="hs-a-engine"]', 'click', (el) => save({ engine: el.dataset.v, denoise: true }));
  on('[data-act="hs-a-miclevel"]', 'click', () => save({ micLevel: !a.config.micLevel }));

  // Comparar: enquanto o botão (ou Espaço/Enter) fica pressionado, o EQ e os reforços saem.
  // Atualiza a tela no lugar: redesenhar tiraria o botão de baixo do dedo e o soltar se perderia.
  const ab = (down) => {
    if (!!a.ab === down) return;
    a.ab = down;
    api.bypass(ref(drv), down).catch(() => {});
    const btn = root.querySelector('[data-act="hs-a-ab"]');
    btn?.classList.toggle('on', down);
    if (btn) btn.lastChild.textContent = t(down ? 'hs.abRelease' : 'hs.abHold');
    root.querySelector('.hs-status')?.classList.toggle('on', !down);
    const title = root.querySelector('.hs-status-txt b');
    if (title) title.textContent = down ? t('hs.statusAb') : t('hs.statusOn', { name: drv.name });
    root.querySelector('.hs-grid')?.classList.toggle('hs-off', down);
    const k = eqCurve(a.config, down);
    root.querySelector('[data-curve]')?.setAttribute('d', k.line);
    root.querySelector('[data-curve-area]')?.setAttribute('d', k.area);
  };
  on('[data-act="hs-a-ab"]', 'pointerdown', (el, e) => { el.setPointerCapture?.(e.pointerId); ab(true); });
  on('[data-act="hs-a-ab"]', 'pointerup', () => ab(false));
  on('[data-act="hs-a-ab"]', 'pointercancel', () => ab(false));
  on('[data-act="hs-a-ab"]', 'keydown', (_el, e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); ab(true); } });
  on('[data-act="hs-a-ab"]', 'keyup', (_el, e) => { if (e.key === ' ' || e.key === 'Enter') ab(false); });
  on('[data-act="hs-a-ab"]', 'blur', () => ab(false));

  // Testar alto-falantes: acende cada um enquanto o aviso toca nele.
  on('[data-act="hs-a-test"]', 'click', (el) => {
    el.disabled = true;
    api.test(ref(drv)).then((r) => {
      if (!r?.ok) throw new Error(t('hs.audioNoCard', { name: drv.name }));
      const spk = () => document.querySelectorAll('[data-spk]');
      r.channels.forEach((ch, i) => setTimeout(() => spk().forEach((g) => g.classList.toggle('ping', g.dataset.spk === ch)), i * r.step));
      setTimeout(() => { spk().forEach((g) => g.classList.remove('ping')); el.disabled = false; }, r.channels.length * r.step);
    }).catch((err) => { el.disabled = false; ctx.run(() => { throw err; }); });
  });

  // Gravar 5 s do microfone tratado e tocar de volta.
  on('[data-act="hs-a-rec"]', 'click', () => {
    ui.hsRec = 'rec';
    ctx.rerender();
    const timer = setTimeout(() => { if (ui.hsRec === 'rec') { ui.hsRec = 'play'; ctx.rerender(); } }, 5200);
    api.record(ref(drv)).catch((err) => ctx.run(() => { throw err; })).finally(() => { clearTimeout(timer); ui.hsRec = null; ctx.rerender(); });
  });

  // A predefinição em uso fica à vista na fileira.
  const sel = root.querySelector('.hs-ptile.on');
  if (sel) sel.parentElement.scrollLeft = Math.max(0, sel.offsetLeft - sel.parentElement.offsetLeft - 8);
  if (root.querySelector('[data-meter], [data-lv]')) { hookLevels(); api.meter(ref(drv), true).catch(() => {}); }

  // Mesa de som da visão geral. O volume vai enquanto arrasta, um pedido por vez, sempre o último valor.
  if (!root.querySelector('[data-mixer]')) return;
  pollMixer(ctx);
  let busy = false, next = null;
  const send = (target, patch) => {
    next = [target, patch];
    if (busy) return;
    busy = true;
    (async () => {
      while (next) { const [tg, p] = next; next = null; await api.volume(ref(drv), tg, p).catch(() => {}); }
      busy = false;
    })();
  };
  const node = (key) => { const m = ui.hsMixer; const id = /^app:(\d+)$/.exec(key)?.[1]; return id ? m?.apps?.find((x) => x.id === +id) : m?.[key]; };
  const live = (el) => {
    el.style.setProperty('--p', el.value + '%');
    const p = el.closest('.ov-strip, .ov-app')?.querySelector('[data-pct]');
    if (p) p.textContent = el.value + '%';
  };
  on('[data-act="ov-vol"]', 'input', (el) => {
    live(el);
    const n = node(el.dataset.v);
    if (n) { n.vol = el.value / 100; n.mute = false; }
    send(el.dataset.v, { vol: el.value / 100, mute: false });
  });
  on('[data-act="ov-side"]', 'input', live);
  on('[data-act="ov-side"]', 'change', (el) => save({ sidetone: +el.value }));
  on('[data-act="ov-mute"]', 'click', (el) => {
    const key = el.dataset.v;
    if (key === 'side') {
      if (a.config.sidetone > 0) ui.hsSideLast = a.config.sidetone;
      save({ sidetone: a.config.sidetone > 0 ? 0 : ui.hsSideLast || 30 });
      return ctx.rerender();
    }
    const n = node(key);
    if (!n) return;
    n.mute = !n.mute;
    ctx.rerender();
    send(key, { mute: n.mute });
  });
}

/* ---------- Visão geral: mesa de som ---------- */
// Volumes, mudo e apps tocando vêm do PipeWire; a tela pergunta de novo a cada 2 s enquanto está aberta.
let mixTimer = null, mixCtx = null;
async function loadMixer(ctx) {
  const { ui, drv } = ctx;
  if (ui.hsMixerLoading) return;
  ui.hsMixerLoading = true;
  try { ui.hsMixer = await window.mhub?.audio?.mixer?.(ref(drv)) ?? { ok: false }; } catch { ui.hsMixer = { ok: false }; }
  ui.hsMixerLoading = false;
  ctx.rerender();
}
function pollMixer(ctx) {
  mixCtx = ctx;
  mixTimer ||= setInterval(async () => {
    if (!document.querySelector('[data-mixer]')) { clearInterval(mixTimer); mixTimer = null; return; }
    const { ui, drv } = mixCtx;
    const m = await window.mhub.audio.mixer(ref(drv)).catch(() => null);
    if (m && JSON.stringify(m) !== JSON.stringify(ui.hsMixer)) { ui.hsMixer = m; mixCtx.rerender(); }
  }, 2000);
}

const pct100 = (v) => Math.round((v ?? 0) * 100);
const chip = (txt, on = true) => `<span class="ov-chip2 ${on ? 'on' : ''}">${esc(txt)}</span>`;
function strip({ key, name, vol, muted, act, lv, chips, dis }) {
  return `<div class="ov-strip ${muted ? 'muted' : ''}">
    <div class="ov-strip-top"><b>${name}</b><span data-pct>${muted ? t('ov.muted') : vol + '%'}</span></div>
    <div class="ov-fader">
      <input type="range" class="ov-vrange" min="0" max="100" step="1" value="${vol}" style="--p:${vol}%" data-act="${act}" data-v="${key}" aria-label="${esc(t('ov.volOf', { name }))}" ${dis ? 'disabled' : ''}>
      ${lv ? `<span class="ov-lv" data-lv="${lv}" aria-hidden="true"><i></i></span>` : ''}
    </div>
    <button class="ov-mute ${muted ? 'on' : ''}" data-act="ov-mute" data-v="${key}" aria-pressed="${muted}" ${dis ? 'disabled' : ''}>${t(muted ? 'ov.unmute' : 'ov.mute')}</button>
    <div class="ov-strip-chips">${chips.join('')}</div>
  </div>`;
}

// Canais, apps e EQ da visão geral do headset. Vazio quando o headset não tem a parte de áudio.
export function mixerCards(ctx) {
  const { ui, drv } = ctx;
  const a = ui.hsAudio;
  if (!drv.caps.audio) return '';
  if (!a) { load(ctx); return '<section class="ov-shell ov-mix"><div class="ov-core"><div class="sk sk-fill"></div></div></section>'; }
  if (!a.config || !a.pipewire) return '';
  const m = ui.hsMixer;
  if (m === undefined) loadMixer(ctx);
  const c = a.config;
  const on = c.output;
  const matched = PRESETS.find(([id, g]) => id === c.preset && g.every((v, i) => v === c.eq[i]));
  const preset = matched ? presetName(c.preset) : t('hs.chipEqCustom');
  const k = eqCurve(c, !on);
  const out = m?.out, mic = m?.mic;
  const side = c.sidetone ?? 0;
  const strips = m ? [
    strip({ key: 'out', name: t('ov.chOut'), vol: pct100(out?.vol), muted: !!out?.mute, act: 'ov-vol', lv: 'out', dis: !out,
      chips: [chip(preset, on), chip('7.1', on && c.surround), chip(t('hs.chipLevel'), on && c.level)] }),
    strip({ key: 'mic', name: t('ov.chMic'), vol: pct100(mic?.vol), muted: !!mic?.mute, act: 'ov-vol', lv: 'raw', dis: !mic,
      chips: [chip(t('ov.chipClean'), c.denoise), chip(`${t('ov.chipClarity')} ${c.micClarity}`, c.micClarity > 0)] }),
    strip({ key: 'side', name: t('ov.chReturn'), vol: side, muted: side === 0, act: 'ov-side', lv: null, dis: !a.device?.source,
      chips: [chip(t('ov.returnChip'), side > 0)] }),
  ].join('') : '<div class="sk sk-fill"></div>';
  const apps = m?.apps || [];
  const quick = [...new Set([matched?.[0], 'default', 'VALORANT 3', 'CS 2', 'bass'].filter(Boolean))].slice(0, 4);
  return `<section class="ov-shell ov-mix ${on ? 'on' : ''}" data-mixer><div class="ov-core">
      <div class="ov-tile-top"><span class="ov-ico">${icon('wave')}</span><span class="ov-label">${t('ov.channels')}</span>
        <span class="ov-sound-state">${t(on ? 'hs.effectsOn' : 'hs.effectsOff')}</span>${sw('hs-a-out', on, t('hs.audioOut'), !a.device?.sink)}</div>
      ${m && !m.ok ? `<p class="hs-note hs-warn">${t('hs.audioNoCard', { name: esc(drv.name) })}</p>` : `<div class="ov-strips">${strips}</div>`}
    </div></section>
    <section class="ov-shell ov-apps"><div class="ov-core">
      <div class="ov-tile-top"><span class="ov-ico">${icon('sound')}</span><span class="ov-label">${t('ov.apps')}</span><span class="ov-sound-state">${apps.length ? t('ov.appsNow') : ''}</span></div>
      ${apps.length ? `<div class="ov-app-list">${apps.map((x) => `<div class="ov-app">
        <span class="ov-app-ini" aria-hidden="true">${esc(x.name.slice(0, 1).toUpperCase())}</span>
        <div class="ov-app-name"><b>${esc(x.name)}</b><span>${esc(x.what)}</span></div>
        <input type="range" class="ov-hrange" min="0" max="100" step="1" value="${pct100(x.vol)}" style="--p:${pct100(x.vol)}%" data-act="ov-vol" data-v="app:${x.id}" aria-label="${esc(t('ov.volOf', { name: x.name }))}">
        <span class="ov-app-pct" data-pct>${x.mute ? t('ov.muted') : pct100(x.vol) + '%'}</span></div>`).join('')}</div>`
        : `<p class="ov-empty">${m ? t('ov.appsEmpty') : ''}</p>`}
    </div></section>
    <section class="ov-shell ov-eqc ${on ? 'on' : ''}"><div class="ov-core">
      <div class="ov-tile-top"><span class="ov-ico">${icon('perf')}</span><span class="ov-label">${t('hs.audioEq')}</span>
        <button class="ov-link" data-go-tab="audio">${t('ov.adjust')} ${icon('arrowRight')}</button></div>
      <div class="ov-eq-name"><b>${esc(on ? preset : t('hs.effectsOff'))}</b><span>${t('hs.pregain')} ${preText(c)}</span></div>
      <svg class="ov-eq-curve" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="zero" d="M0 ${H / 2}H${W}"/><path class="area" d="${k.area}"/><path class="line" d="${k.line}"/></svg>
      <div class="ov-eq-quick" role="group" aria-label="${esc(t('hs.audioEq'))}">${quick.map((id) => {
        const sel = on && matched?.[0] === id;
        return `<button class="${sel ? 'on' : ''}" data-act="hs-a-preset" data-v="${esc(id)}" aria-pressed="${sel}">${esc(presetName(id))}</button>`;
      }).join('')}</div>
    </div></section>`;
}

// Modo gravado no fone, em segmentos, para o palco da visão geral.
export function hwModeSeg(drv, s) {
  if (!drv.caps.eqPreset || s?.eq == null) return '';
  return `<div class="ov-hwseg" role="group" aria-label="${esc(t('hs.eq'))}">${BLK_EQ.map((m) => `<button class="${m === s.eq ? 'on' : ''}" data-act="hs-eq" data-v="${m}" aria-pressed="${m === s.eq}">${t(['hs.game1', 'hs.game2', 'hs.music'][m])}</button>`).join('')}</div>
    <p class="ov-foot">${t('hs.hwHint')}</p>`;
}

// Lista enviada ao processo principal para ligar/desligar os efeitos conforme os headsets presentes.
export function audioRefs(drivers) {
  return drivers.filter((d) => d.kind === 'headset' && d.caps?.audio).map(ref);
}
