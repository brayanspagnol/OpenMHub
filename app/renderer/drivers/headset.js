// Headsets MCHOSE. Três protocolos, todos tirados do M HUB (web app + casca Electron):
//  - BLK (chip C-Media): S9 PRO, G9 PRO, V9, V9 PRO, X9 e G9 com fio. Relatório 0x55, resposta com o
//    primeiro byte igual ao comando. Bateria e modo de som só nos "P8" (X9, G9 PRO com dongle >= 6,
//    V9 PRO com dongle >= 8); os "P1" só mostram firmware. Luzes no S9 PRO, G9 PRO e X9 (relatório 0xFF).
//  - V9 TURBO: os mesmos comandos do BLK mais o grupo 0x22 (desligamento, volume dos avisos, reset).
//  - MC (V9 PRO 2, R9): quadro AA 01 ... no relatório 0x55, com EQ de 10 bandas gravado no fone.
// O EQ deslizante, surround e microfone do M HUB são DSP do Windows: no Linux ficam no PipeWire (audio.js).
import { HidDriver, hex, sleep } from './base.js';
import { t } from '../i18n.js';

const RID = 0x55;
const FW_RID = 0xaa;
const LIGHT_RID = 0xff;

// O dongle 291D:385D é o mesmo para S9 PRO, G9 PRO, V9 e V9 PRO: o modelo vem do productName.
const SHARED_DONGLE = { vid: 0x291d, pid: 0x385d };
const BLK_MODELS = {
  'S9 PRO': { p8: false, lighting: true },
  'G9 PRO': { p8MinReceiver: 6, lighting: true },
  V9: { p8: false },
  'V9 PRO': { p8MinReceiver: 8, tested: true }, // bateria, versões e modo de som conferidos num V9 PRO (dongle 0012)
};
const MODELS = [
  { vid: 0x3837, pid: 0x6045, name: 'X9', family: 'blk', p8: true, lighting: true },
  { vid: 0x3837, pid: 0x8080, name: 'G9', family: 'blk', p8: false, wired: true },
  // V9 PRO pelo cabo: o chip C-Media do fone aparece direto, com os mesmos relatórios 0x55/0xAA do dongle.
  { vid: 0x0d8c, pid: 0x0343, name: 'V9 PRO', family: 'blk', p8: true, wired: true },
  { vid: 0x3837, pid: 0x600d, name: 'V9 TURBO', family: 'turbo' },
  { vid: 0x3837, pid: 0x600a, name: 'V9 TURBO+', family: 'turbo' },
  { vid: 0x3837, pid: 0x6011, name: 'V9 PRO 2', family: 'mc' },
  { vid: 0x3837, pid: 0x6013, name: 'R9', family: 'mc' },
  // Reconhecidos, mas sem comando: o M HUB também não configura estes.
  { vid: 0x3837, pid: 0x6009, name: 'V9 TURBO', family: 'info', wired: true, note: 'hs.noteWired' },
  { vid: 0x3837, pid: 0x6008, name: 'V9 TURBO+ base', family: 'dock', wired: true },
  { vid: 0x41e4, pid: 0x3402, name: 'S9 PRO', family: 'info', note: 'hs.noteLegacy' },
  { vid: 0x41e4, pid: 0x3502, name: 'G9 PRO', family: 'info', note: 'hs.noteLegacy' },
  { vid: 0x41e4, pid: 0x3201, name: 'V9', family: 'info', note: 'hs.noteLegacy' },
  { vid: 0x41e4, pid: 0x3202, name: 'V9 PRO', family: 'info', note: 'hs.noteLegacy' },
];

const STATUS = { discharging: 2, charging: 3, full: 4, asleep: 0x1a };
export const BLK_EQ = [0, 1, 2];                      // Jogo 1, Jogo 2, Música
export const TURBO_AUTO_OFF = [[1, 15], [4, 30], [0, 45]]; // valor no aparelho -> minutos
export const MC_AUTO_OFF = [15, 30, 45, 0];           // minutos; 0 = nunca
export const MC_EQ_SLOTS = [0, 1, 2];
export const EQ_BANDS = 10;
export const PROMPT_RANGE = [1, 16];
export const LIGHT_MODES = { static: 0, loop: 1, breath: 2, music: 3 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));

function modelOf(vid, pid, productName = '') {
  if (vid === SHARED_DONGLE.vid && pid === SHARED_DONGLE.pid) {
    const name = productName.replace(/^MCHOSE\s+/i, '').trim().toUpperCase();
    const known = Object.keys(BLK_MODELS).sort((a, b) => b.length - a.length).find((k) => name === k || name.startsWith(`${k} `));
    return { vid, pid, family: 'blk', name: known || name || 'Headset', ...(BLK_MODELS[known] || { p8: false }) };
  }
  return MODELS.find((m) => m.vid === vid && m.pid === pid) || null;
}

// Tamanho do relatório de saída pelo descritor; o M HUB manda 15 ou 63 bytes conforme o comando.
function outputSize(dev, id, fallback = 63) {
  for (const c of dev?.collections || []) {
    const r = c.outputReports?.find((x) => x.reportId === id);
    if (r) return r.items.reduce((n, it) => n + (it.reportSize * it.reportCount) / 8, 0);
  }
  return fallback;
}

export class HeadsetDriver extends HidDriver {
  static match(vid, pid) {
    return (vid === SHARED_DONGLE.vid && pid === SHARED_DONGLE.pid) || MODELS.some((m) => m.vid === vid && m.pid === pid && !['mc', 'dock'].includes(m.family));
  }

  constructor(devices) {
    super(devices);
    const m = modelOf(this.vendorId, this.productId, this.productName);
    this.kind = 'headset';
    this.spec = m;
    this.name = m.name;
    // "+" vira "-plus" para o V9 TURBO+ não colidir com o V9 TURBO; o resto que não é letra/número vira "-".
    this.identity = 'mchose-headset-' + this.name.toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    this.firmware = null;
    this.receiverFirmware = null;
    this.p8 = m.p8 ?? (m.family === 'turbo');
    this.settings = null;
    this.pollCount = 0;
    this.caps = this.capsFor();
  }

  // O que a tela pode mostrar para este modelo.
  capsFor() {
    const f = this.spec.family;
    return {
      battery: f === 'turbo' || f === 'mc' || (f === 'blk' && this.p8),
      eqPreset: f === 'turbo' || (f === 'blk' && this.p8 && !this.spec.wired), // V9 PRO pelo cabo não responde ao 0x11
      onboardEq: f === 'mc',
      autoOff: f === 'turbo' ? 'turbo' : f === 'mc' ? 'mc' : null,
      prompt: f === 'turbo' || f === 'mc',
      factoryReset: f === 'turbo' || f === 'mc',
      lighting: f === 'blk' && !!this.spec.lighting,
      receiver: !this.spec.wired,
      note: this.spec.note || (f === 'blk' && !this.p8 ? 'hs.noteP1' : null),
      audio: !(this.spec.vid === 0x3837 && this.spec.pid === 0x6008), // a base de carregamento não tem som
    };
  }

  pickDevice() {
    return this.devices.find((d) => d.collections.some((c) => c.outputReports?.some((r) => r.reportId === RID))) || null;
  }

  packet(bytes, id = RID, fallback = 63) {
    const p = new Uint8Array(outputSize(this.dev, id, fallback));
    p.set(bytes.slice(0, p.length));
    return p;
  }

  cmd(bytes, opts) {
    return this.request(RID, this.packet(bytes), (rid, d) => rid === RID && d[0] === bytes[0], opts);
  }

  send(bytes, id = RID) {
    return this.exclusive(() => this.dev.sendReport(id, this.packet(bytes, id)));
  }

  // Versão por relatório de feature 0xAA: [1, alvo] com alvo 1 = dongle, 0 = headset.
  async readVersion(target) {
    const dev = this.dev;
    if (!dev?.collections.some((c) => c.featureReports?.some((r) => r.reportId === FW_RID))) return null;
    return this.exclusive(async () => {
      const req = new Uint8Array(63);
      req[0] = 1; req[1] = target;
      await dev.sendFeatureReport(FW_RID, req);
      for (const wait of [300, 600, 900]) {
        await sleep(wait);
        const v = await dev.receiveFeatureReport(FW_RID).catch(() => null);
        if (!v) continue;
        let b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
        if (b[0] === FW_RID) b = b.subarray(1);  // alguns sistemas devolvem o id do relatório no início
        if (b[0] === 1) return `${b[1]}${b[2]}${b[3]}${b[4]}`;
      }
      return null;
    });
  }

  // G9 PRO e V9 PRO só viram P8 (bateria e modo de som) a partir de certa versão do dongle.
  async resolveTier() {
    if (this.spec.family !== 'blk' || this.spec.p8MinReceiver == null || this.tierKnown) return;
    this.receiverFirmware = await this.readVersion(1);
    const v = parseInt(this.receiverFirmware ?? '', 10);
    if (Number.isNaN(v)) return;
    this.p8 = v >= this.spec.p8MinReceiver;
    this.tierKnown = true;
    this.caps = this.capsFor();
  }

  base() {
    const wired = !!this.spec.wired;
    return { name: this.name, mode: wired ? 'wired' : '2.4g', via: t(wired ? 'via.cable' : 'via.receiver') };
  }

  // A versão não muda com o aparelho ligado: no máximo 3 tentativas, sem repetir a cada leitura para sempre.
  async readFirmware() {
    this.fwTries = (this.fwTries || 0) + 1;
    if (this.fwTries > 3) return;
    if (!this.firmware) this.firmware = await this.readVersion(0);
    if (!this.receiverFirmware && this.caps.receiver) this.receiverFirmware = await this.readVersion(1);
  }

  async poll() {
    const st = this.base();
    if (!this.dev) return { ...st, online: false };
    if (this.spec.family === 'info') return { ...st, online: true, settings: {} };
    await this.resolveTier();

    if (this.caps.battery) {
      const b = await this.cmd([0x65, 0x01], { timeout: 1000, tries: 3 });
      this.raw.battery = b && hex(b.slice(0, 8));
      if (!b) return { ...st, online: false, raw: this.raw };
      if (b[2] === STATUS.asleep) return { ...st, online: false, sleeping: true, raw: this.raw, firmware: this.firmware, receiverFirmware: this.receiverFirmware };
      Object.assign(st, this.batteryOf(b));
    }
    st.online = true;
    await this.readFirmware();
    st.firmware = this.firmware;
    st.receiverFirmware = this.receiverFirmware;

    // Ajustes mudam pouco: relê a cada 5 ciclos.
    if (!this.settings || this.pollCount++ % 5 === 0) await this.readSettings();
    st.settings = this.settings;
    st.canWrite = !!this.settings;
    st.raw = this.raw;
    return st;
  }

  batteryOf(b) {
    // Pelo cabo a resposta do V9 PRO vem com status 0, mas o cabo carrega (o aviso espontâneo diz 3).
    const cable = this.spec.wired && b[2] === 0 && b[1] < 100;
    return { battery: b[1], charging: b[2] === STATUS.charging || cable, full: b[2] === STATUS.full };
  }

  async readSettings() {
    const s = { ...(this.settings || {}) };
    if (this.caps.eqPreset) {
      const eq = await this.cmd([0x11]);
      if (eq) s.eq = eq[1];
    }
    if (this.spec.family === 'turbo') {
      const off = await this.cmd([0x22, 0x02]);
      if (off) s.autoOff = off[2];
      const vol = await this.cmd([0x22, 0x04], { timeout: 100, tries: 3 });
      if (vol) s.prompt = vol[2];
    }
    if (this.caps.lighting) s.light = loadLight(this.identity);
    this.raw.settings = hex([s.eq, s.autoOff, s.prompt].map((x) => x ?? 0));
    this.settings = s;
  }

  // O headset avisa sozinho quando o modo de som muda (botão no próprio aparelho); a bateria vem no poll.
  onPush(rid, d) {
    if (rid === RID && this.settings && d[0] === 0x11 && this.caps.eqPreset) this.settings.eq = d[1];
  }

  async setEq(mode) {
    if (!BLK_EQ.includes(mode)) throw new Error('EQ inválido');
    await this.send([0x21, 0x01, mode]);
    this.settings = { ...this.settings, eq: mode };
  }

  async setAutoOff(v) {
    if (!TURBO_AUTO_OFF.some(([x]) => x === v)) throw new Error('tempo inválido');
    await this.send([0x22, 0x00, v]);
    this.settings = { ...this.settings, autoOff: v };
  }

  async setPrompt(v) {
    v = clamp(v, ...PROMPT_RANGE);
    await this.send([0x22, 0x03, v]);
    this.settings = { ...this.settings, prompt: v };
  }

  async factoryReset() {
    if (!this.caps.factoryReset) throw new Error('sem restauração neste modelo');
    await this.send([0x22, 0x01]);
    this.settings = null;
  }

  // Luzes (S9 PRO, G9 PRO, X9), na ordem do M HUB: parar, configurar, cores, gravar e ligar.
  // Nenhum comando tem resposta; o headset também não devolve as luzes atuais.
  async setLight(light) {
    const { mode, count, speed, table } = lightProgram(light);
    const pkt = (bytes) => this.dev.sendReport(LIGHT_RID, this.packet(bytes, LIGHT_RID, 15));
    await this.exclusive(async () => {
      if (mode === LIGHT_MODES.static) await sleep(100);
      await pkt([0x02]);
      await pkt([0x03, mode, count & 0xff, count >> 8, speed & 0xff, speed >> 8]);
      for (let i = 0; i < table.length; i += 4) await pkt([0x04, i & 0xff, i >> 8, ...table.slice(i, i + 4).flat()]);
      await pkt([0x05]);
      await pkt([0x01]);
    });
    saveLight(this.identity, light);
    this.settings = { ...this.settings, light };
  }
}

/* ---------- Luzes BLK ---------- */
export const LIGHT_PALETTE = ['#FE0303', '#FFA003', '#FEF605', '#03FF04', '#0466D9', '#04C1FF', '#FD3BE8'];
export const DEFAULT_LIGHT = { enabled: false, mode: 'static', speed: 50, colors: LIGHT_PALETTE, colorIndex: 0 };

function rgb(hexColor) {
  const n = parseInt(String(hexColor).replace('#', ''), 16) || 0;
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

// Degradê de `steps` entradas de a até b, com as duas pontas incluídas (fórmula do M HUB).
const fade = (a, b, steps) => Array.from({ length: steps }, (_, i) => a.map((c, k) => c + Math.round((i * (b[k] - c)) / (steps - 1))));

// Tabela de cores, contagem e velocidade de cada modo, como o prepareProtocolLighting do M HUB.
export function lightProgram(light) {
  const l = { ...DEFAULT_LIGHT, ...light };
  const black = [0, 0, 0];
  if (!l.enabled) return { mode: LIGHT_MODES.static, count: 1, speed: 0, table: Array.from({ length: 128 }, () => black) };
  const mode = LIGHT_MODES[l.mode] ?? LIGHT_MODES.static;
  const sel = rgb(l.colors[l.colorIndex] ?? l.colors[0] ?? LIGHT_PALETTE[0]);
  const speed = 110 - clamp(l.speed, 10, 100);
  if (mode === LIGHT_MODES.static) return { mode, count: 1, speed: 0, table: [sel, black, black, black, [255, 0, 0], black, black, black] };
  if (mode === LIGHT_MODES.loop) {
    // O ciclo usa sempre as 7 cores padrão, cada uma desbotando para a seguinte em 18 passos.
    const pal = LIGHT_PALETTE.map(rgb);
    const steps = Math.trunc(128 / pal.length);
    const table = pal.flatMap((c, i) => fade(c, pal[(i + 1) % pal.length], steps));
    return { mode, count: table.length, speed, table };
  }
  return { mode, count: 128, speed: mode === LIGHT_MODES.music ? 0 : speed, table: fade(sel, black, 128) };
}

// O headset não devolve as luzes atuais: guarda a última escolha por aparelho.
const LIGHT_KEY = (id) => `mhub_headset_light_${id}`;
function loadLight(id) {
  let l;
  try { l = JSON.parse(localStorage.getItem(LIGHT_KEY(id))); } catch { return null; }
  // Vai para atributos de estilo na tela: só cores #RRGGBB e campos conhecidos.
  if (!l || typeof l !== 'object' || !Object.hasOwn(LIGHT_MODES, l.mode)) return null;
  const colors = Array.isArray(l.colors) && l.colors.length === LIGHT_PALETTE.length && l.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? l.colors : LIGHT_PALETTE;
  return { enabled: !!l.enabled, mode: l.mode, speed: clamp(Number(l.speed) || 50, 10, 100), colors, colorIndex: clamp(Number(l.colorIndex) || 0, 0, colors.length - 1) };
}
function saveLight(id, light) {
  try { localStorage.setItem(LIGHT_KEY(id), JSON.stringify(light)); } catch { /* sem armazenamento */ }
}

/* ---------- MC: V9 PRO 2 e R9 ---------- */
// Quadro no relatório 0x55: AA 01 flags len t0 t1 sub corpo… cks. len conta sub + corpo;
// com flags = 0 (o que o M HUB manda) o checksum vai zerado.
const MC = { REQUEST: [0, 1], SET: [0, 2], NOTIFY: [0, 4], OTA: [0, 6] };
export const MC_EQ_HZ = [20, 60, 100, 250, 500, 1000, 2000, 4000, 8000, 20000];
export const MC_EQ_RANGE = [-12, 12];

export function mcFrame(type, sub, body = []) {
  return [0xaa, 0x01, 0x00, body.length + 1, type[0], type[1], sub, ...body, 0x00];
}

// Corpo do quadro se ele for MC válido e do tipo/sub esperados; senão null.
export function mcBody(d, type, sub) {
  if (d[0] !== 0xaa || d[1] !== 0x01) return null;
  const len = d[3];
  if (len < 1 || 6 + len >= d.length || d[4] !== type[0] || d[5] !== type[1] || d[6] !== sub) return null;
  if (d[2] === 1) {
    let x = d[2];
    for (let i = 3; i < 6 + len; i++) x ^= d[i];
    if (x !== d[6 + len]) return null;
  }
  return d.slice(7, 6 + len);
}

const i16 = (hi, lo) => ((hi << 8) | lo) << 16 >> 16;

export class McHeadsetDriver extends HeadsetDriver {
  static match(vid, pid) { return MODELS.some((m) => m.vid === vid && m.pid === pid && m.family === 'mc'); }

  async mc(type, sub, body = [], { reply = MC.REQUEST, prefix = [], timeout = 1000, tries = 2 } = {}) {
    const match = (rid, d) => {
      const b = rid === RID && mcBody(d, reply, sub);
      return !!b && prefix.every((x, i) => b[i] === x);
    };
    const d = await this.request(RID, this.packet(mcFrame(type, sub, body)), match, { timeout, tries });
    return d && mcBody(d, reply, sub);
  }

  set(sub, body) { return this.send(mcFrame(MC.SET, sub, body)); }

  async readVersion(target) {
    const b = await this.mc(MC.OTA, target, [0x80], { reply: MC.OTA, prefix: [0x80] });
    if (!b || b.length < 5) return null;
    const v = Array.from(b.slice(1, 5));
    return v.every((c) => c >= 0x30 && c <= 0x39) ? String.fromCharCode(...v) : hex(v).replace(/ /g, '').slice(-4);
  }

  async poll() {
    const st = this.base();
    if (!this.dev) return { ...st, online: false };
    const b = await this.mc(MC.REQUEST, 0x0b, [], { tries: 3 });
    this.raw.battery = b && hex(b);
    if (!b) return { ...st, online: false, raw: this.raw };
    if (b[0] === 0) return { ...st, online: false, sleeping: true, raw: this.raw, firmware: this.firmware, receiverFirmware: this.receiverFirmware };
    Object.assign(st, this.batteryOf(b), { online: true });
    await this.readFirmware();
    st.firmware = this.firmware;
    st.receiverFirmware = this.receiverFirmware;
    if (!this.settings || this.pollCount++ % 5 === 0) await this.readSettings();
    st.settings = this.settings;
    st.canWrite = !!this.settings;
    st.raw = this.raw;
    return st;
  }

  batteryOf(b) {
    const pct = b[1] & 0x7f;
    return { battery: pct, charging: !!(b[1] & 0x80), full: pct >= 100 };
  }

  async readSettings() {
    const s = { ...(this.settings || {}) };
    const mode = await this.mc(MC.REQUEST, 0x0c);
    if (mode && MC_EQ_SLOTS.includes(mode[0])) s.eq = mode[0];
    const off = await this.mc(MC.REQUEST, 0x0e);
    if (off && off.length >= 2) s.autoOff = (off[0] << 8) | off[1];
    const vol = await this.mc(MC.REQUEST, 0x0d);
    if (vol) s.prompt = vol[0];
    // Ganhos e nomes dos 3 modos só na primeira leitura e quando mudam por aqui.
    if (!s.eqGains) {
      s.eqGains = [];
      s.eqNames = [];
      for (const m of MC_EQ_SLOTS) {
        s.eqGains[m] = await this.readGains(m);
        s.eqNames[m] = await this.readName(m);
      }
    }
    this.raw.settings = hex([s.eq, s.autoOff >> 8, s.autoOff & 0xff, s.prompt].map((x) => x ?? 0));
    this.settings = s;
  }

  async readGains(mode) {
    const b = await this.mc(MC.REQUEST, 0x04, [mode, 0xfd], { prefix: [mode, 0xfd] });
    if (!b) return null;
    const n = b[2];
    // Normal: [modo, FD, n, pkt, ganhos…]; corpo curto: os ganhos começam em body[3].
    const at = b.length >= 4 + 2 * n ? 4 : 3;
    const gains = [];
    for (let i = 0; i < n && at + 2 * i + 1 < b.length; i++) gains.push(i16(b[at + 2 * i], b[at + 2 * i + 1]) / 10);
    return gains.length === EQ_BANDS ? gains : null;
  }

  async readName(mode) {
    const b = await this.mc(MC.REQUEST, 0x05, [mode], { prefix: [mode] });
    if (!b) return '';
    const end = b.indexOf(0, 1);
    return new TextDecoder().decode(b.slice(1, end < 0 ? b.length : end)).trim();
  }

  onPush(rid, d) {
    if (rid !== RID || !this.settings) return;
    const mode = mcBody(d, MC.NOTIFY, 0x01) || mcBody(d, MC.NOTIFY, 0x0c);
    if (mode && MC_EQ_SLOTS.includes(mode[0])) this.settings.eq = mode[0];
  }

  async setEq(mode) {
    if (!MC_EQ_SLOTS.includes(mode)) throw new Error('EQ inválido');
    await this.set(0x01, [mode]);
    this.settings = { ...this.settings, eq: mode };
  }

  async setGains(mode, gains) {
    if (!MC_EQ_SLOTS.includes(mode) || gains.length !== EQ_BANDS) throw new Error('EQ inválido');
    const g = gains.map((v) => Math.round(Math.min(MC_EQ_RANGE[1], Math.max(MC_EQ_RANGE[0], Number(v) || 0)) * 10));
    await this.set(0x12, [mode, EQ_BANDS, ...g.flatMap((v) => [(v >> 8) & 0xff, v & 0xff])]);
    const eqGains = [...this.settings.eqGains];
    eqGains[mode] = g.map((v) => v / 10);
    this.settings = { ...this.settings, eqGains };
  }

  async setEqName(mode, name) {
    let bytes = new TextEncoder().encode(String(name).trim());
    // Até 54 bytes, sem cortar um caractere UTF-8 no meio.
    while (bytes.length > 54) bytes = new TextEncoder().encode(new TextDecoder().decode(bytes.slice(0, bytes.length - 1)).replace(/�$/, ''));
    await this.set(0x18, [mode, ...bytes]);
    const eqNames = [...this.settings.eqNames];
    eqNames[mode] = new TextDecoder().decode(bytes);
    this.settings = { ...this.settings, eqNames };
  }

  async restoreEq(mode) {
    await this.set(0x19, [mode]);
    await sleep(300);
    const eqGains = [...this.settings.eqGains];
    eqGains[mode] = await this.readGains(mode);
    const eqNames = [...this.settings.eqNames];
    eqNames[mode] = await this.readName(mode);
    this.settings = { ...this.settings, eqGains, eqNames };
  }

  async setAutoOff(min) {
    if (!MC_AUTO_OFF.includes(min)) throw new Error('tempo inválido');
    const body = [min >> 8, min & 0xff];
    const ack = await this.mc(MC.SET, 0x1a, body, { reply: MC.NOTIFY, prefix: body, tries: 1 });
    if (!ack) throw new Error('o headset não confirmou');
    this.settings = { ...this.settings, autoOff: min };
  }

  async setPrompt(v) {
    v = clamp(v, ...PROMPT_RANGE);
    await this.set(0x21, [v]);
    this.settings = { ...this.settings, prompt: v };
  }

  async factoryReset() {
    await this.set(0x1b, [3]); // 3 = headset e dongle
    this.settings = null;
  }
}

/* ---------- Base de carregamento do V9 TURBO+ (3837:6008) ---------- */
// Relatório 0, 63 bytes: AA cmd tipo seq total len parâmetros… O M HUB só usa 07 (ler tudo),
// 27 (gravar tudo), 29 (cores, para o modo música feito no PC) e 2A (restaurar).
export const DOCK_MODES = [0, 1, 3, 2, 4];             // fixa, respiração, ciclo de cores, estrelas, ondas (ordem do M HUB)
export const DOCK_PALETTE = ['#FE0303', '#FFA003', '#FEF605', '#03FF04', '#0466D9', '#04C1FF', '#FD3BE8', '#FFFFFF'];
export const DEFAULT_DOCK = { enabled: false, mode: 0, speed: 3, brightness: 3, direction: 0, color: '#FE0303' };
const hex2 = (n) => n.toString(16).padStart(2, '0');

export function dockFrame(cmd, params = []) {
  return [0xaa, cmd, 0, 0, 0, params.length, ...params];
}

// Leitura do 07: estado das luzes e versão, com a mesma conversão de velocidade/brilho do M HUB.
export function parseDock(d) {
  if (d[0] !== 0xaa || d[1] !== 0x07) return null;
  const p = d.slice(6, 6 + d[5]);
  if (p.length < 14 || p[1] > 5 || p[3] > 4 || p[4] > 4) return null;
  return {
    enabled: p[0] === 1, mode: p[1], speed: 5 - p[3], brightness: p[4] + 1, direction: p[29] === 1 ? 1 : 0,
    color: `#${hex2(p[6])}${hex2(p[7])}${hex2(p[8])}`.toUpperCase(),
    firmware: `${String(p[13]).padStart(3, '0')}${String(p[12]).padStart(3, '0')}`,
  };
}

export function dockWrite(l) {
  const mode = DOCK_MODES.includes(l.mode) ? l.mode : 0;
  const speed = mode === 4 ? 1 : 5 - clamp(l.speed, 1, 5);
  const [r, g, b] = rgb(l.color);
  return dockFrame(0x27, [l.enabled ? 1 : 0, mode, 5, speed, clamp(l.brightness, 1, 5) - 1, 0, r, g, b, l.direction ? 1 : 0]);
}

export class DockDriver extends HidDriver {
  static match(vid, pid) { return vid === 0x3837 && pid === 0x6008; }

  constructor(devices) {
    super(devices);
    this.kind = 'headset';
    this.spec = MODELS.find((m) => m.family === 'dock');
    this.name = this.spec.name;
    this.identity = 'mchose-dock-v9-turbo-plus';
    this.caps = { lighting: 'dock', receiver: false, note: 'hs.noteDock', audio: false, factoryReset: true };
    this.settings = null;
  }

  pickDevice() {
    return this.devices.find((d) => d.collections.some((c) => c.usagePage >= 0xff00)) || this.devices[0] || null;
  }

  packet(bytes) {
    const p = new Uint8Array(63);
    p.set(bytes.slice(0, 63));
    return p;
  }

  async poll() {
    const st = { name: this.name, mode: 'wired', via: t('via.cable') };
    if (!this.dev) return { ...st, online: false };
    const d = await this.request(0, this.packet(dockFrame(0x07)), (rid, x) => rid === 0 && x[0] === 0xaa && x[1] === 0x07, { timeout: 800, tries: 2 });
    this.raw.global = d && hex(d.slice(0, 40));
    const g = d && parseDock(d);
    if (g) this.settings = { dock: g };
    return { ...st, online: true, settings: this.settings, firmware: g?.firmware ?? this.settings?.dock?.firmware, raw: this.raw };
  }

  onPush(rid, d) {
    const g = rid === 0 && parseDock(d);
    if (g) this.settings = { dock: g };
  }

  async setDock(patch) {
    const l = { ...DEFAULT_DOCK, ...(this.settings?.dock || {}), ...patch };
    await this.exclusive(() => this.dev.sendReport(0, this.packet(dockWrite(l))));
    this.settings = { dock: { ...this.settings?.dock, ...l } };
  }

  async factoryReset() {
    await this.exclusive(() => this.dev.sendReport(0, this.packet(dockFrame(0x2a))));
    await sleep(200);
    this.settings = null;
  }
}
