// Mouses MCHOSE com chip RealTek (A5 V3; a mesma família do L7, M7, A7 e K7 no M HUB).
// Protocolo do M HUB web: feature reports na coleção vendor 0xFF01, id 0x11 (20 bytes)
// para comandos curtos e 0x12 (64 bytes) para o bloco de configuração. O pedido vai com
// todos os bytes invertidos (^ 0xFF, inclusive o preenchimento) e a resposta, lida com
// receiveFeatureReport no mesmo id, ecoa o comando invertido no primeiro byte. Sem checksum.
//
// Portado de mchose-linux (https://github.com/alexfrih/mchose-linux, MIT, Alexandre Frih),
// que documenta o protocolo em PROTOCOL.md e o verificou num L7 Pro. Os valores por modelo
// (DPI máximo, taxas, LOD) vêm do mouseDiffConfig do M HUB web.
//
// Copyright (c) 2026 Alexandre Frih
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
// associated documentation files (the "Software"), to deal in the Software without restriction,
// including without limitation the rights to use, copy, modify, merge, publish, distribute,
// sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or
// substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
// NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
// NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
// OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
// CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
import { HidDriver, hex, sleep } from './base.js';
import { t } from '../i18n.js';
import KEY_TABLE, { DEFAULT_KEYS } from '../data/mouse-keys-realtek.js';

const SHORT = 0x11;
const LONG = 0x12;
const LEN = { [SHORT]: 20, [LONG]: 64 };
const GAP_MS = 25;     // o mouse engasga se receber pedidos rápido demais (mchose-linux)

export const RATES_8K = [125, 500, 1000, 2000, 4000, 8000];
export const RATES_1K = [125, 500, 1000];
const DPI_26K = { min: 200, max: 26000, marks: [200, 1200, 2200, 3200, 4200, 26000] };

// Por modelo, como no mouseDiffConfig do M HUB: id que o mouse informa no 0x11 0x06 (e PID
// pelo cabo), e os receptores 2.4G, com a lista de taxas de cada um. Os receptores 0x100a
// (1K) e 0x100b (8K) são os mesmos do A7 V2 Pro, por isso o modelo também confere o nome.
const MODELS = [
  {
    name: 'A5 V3', productName: /\bA5 V3\b/i, deviceId: 0x4022,
    receivers: { 0x100a: RATES_1K, 0x100b: RATES_8K }, wiredRates: RATES_8K, dpi: DPI_26K,
  },
];

const modelFor = (pid, productName = '') =>
  MODELS.find((m) => pid === m.deviceId || (pid in m.receivers && m.productName.test(productName))) || null;

// Padrão de fábrica do M HUB para 26000 DPI (defaultDpiMap). Os outros campos ficam como estão.
export const DEFAULT_CONFIG = { dpiCount: 6, dpiIndex: 1, dpis: [400, 800, 1600, 3200, 6400, 26000], debounce: 8, sleep: 3 };

// Bloco de configuração (resposta do 0x12 0x67 e corpo do 0x12 0x57), 63 bytes:
//   0      perfil
//   1      com fio: taxa (4 bits altos) e estágio de DPI ativo (4 bits baixos, a partir de 0)
//   2      2.4G: idem
//   3      do mouse: muda sozinho quando o estágio muda, não entra na conferência
//   4..15  6 estágios de DPI, u16 LE, valor real (sem codificação)
//   16     quantos estágios estão ligados
//   17     sensor: bit 2 ripple, bit 3 angle snap, bit 4 motion sync (bit 0 é do mouse)
//   18     debounce (ms)
//   19     repouso (min, 0 = nunca)
//   20..43 6 botões, 4 bytes cada
//   51..62 DPI do eixo Y por estágio, u16 LE (igual ao X enquanto não for separado)
const B = { wired: 1, wireless: 2, owned: 3, dpi: 4, count: 16, sensor: 17, debounce: 18, sleep: 19, keys: 20, dpiY: 51 };
// Botão i da interface (esquerdo, direito, meio, voltar, avançar) -> índice no mouse
// (esquerdo 0, meio 1, direito 2, avançar 3, voltar 4, como o buttonIndexMap do M HUB).
const KEY_INDEX = [0, 2, 1, 4, 3];
export const SENSOR = { ripple: 0x04, angleSnap: 0x08, motionSync: 0x10 };

const u16 = (b, at) => b[at] | (b[at + 1] << 8);
const put16 = (b, at, v) => { b[at] = v & 0xff; b[at + 1] = (v >> 8) & 0xff; };

export class RealtekMouseDriver extends HidDriver {
  static match(vid, pid, productName) { return vid === 0x3837 && !!modelFor(pid, productName); }

  constructor(devices) {
    super(devices);
    const m = modelFor(this.productId, this.productName);
    this.kind = 'mouse';
    this.name = m.name;
    this.model = m;
    this.isCable = this.productId === m.deviceId;
    this.rates = this.isCable ? m.wiredRates : m.receivers[this.productId];
    this.identity = 'mchose-' + m.name.toLowerCase().replace(/\s+/g, '-');
    // O que a interface mostra para este mouse. Macros, LOD e sensor ainda não.
    this.caps = {
      rates: this.rates, dpi: m.dpi, defaults: DEFAULT_CONFIG,
      keys: true, keyTable: KEY_TABLE, defaultKeys: DEFAULT_KEYS, macros: false,
      sensor: null, lod: false, scroll: false, factoryReset: false,
      // Perfis do app (guardados no PC): o que vai em cada um.
      profiles: true, profileFields: ['rateIdx', 'dpiCount', 'dpiIndex', 'dpis', 'debounce', 'sleep'],
      rateOnCable: true, debounceMax: 30, receiverFirmware: false,
    };
    this.firmware = null;
    this.receiverFirmware = null;
    this.block = null;       // bloco cru de 63 bytes, regravado inteiro (lê, muda, grava)
    this.config = null;
    this.keys = null;
    this.pollCount = 0;
    this.writing = 0;
    this.lastIo = 0;
  }

  pickDevice() {
    return this.devices.find((d) => d.collections.some((c) => c.usagePage === 0xff01 && c.usage === 0x01)) || null;
  }

  async pace() {
    const wait = this.lastIo + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastIo = Date.now();
  }

  // Manda um comando: body[0] é o comando, o resto os argumentos; tudo vai invertido.
  async send(report, body) {
    const p = new Uint8Array(LEN[report]).fill(0xff);
    body.forEach((b, i) => { p[i] = b ^ 0xff; });
    await this.pace();
    await this.dev.sendFeatureReport(report, p);
  }

  // Pede e lê a resposta, repetindo enquanto o eco não bate (como o M HUB). Devolve o
  // conteúdo já desinvertido, sem o eco, ou null.
  async ask(report, body, tries = 6) {
    if (!this.dev) return null;
    return this.exclusive(async () => {
      for (let i = 0; i < tries; i++) {
        try {
          await this.send(report, body);
          await sleep(20);
          await this.pace();
          const v = await this.dev.receiveFeatureReport(report);
          let b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
          if (b.length > LEN[report] && b[0] === report) b = b.subarray(1);  // alguns sistemas devolvem o id
          // Tudo zero no fio é canal mudo, mesmo com o eco certo: nenhuma resposta real é assim.
          if (b.length > 1 && (b[0] ^ 0xff) === body[0] && b.subarray(1).some((x) => x !== 0)) {
            return Uint8Array.from(b.subarray(1), (x) => x ^ 0xff);
          }
        } catch { /* mouse ocupado ou fora de alcance: tenta de novo */ }
        await sleep(30 * (i + 1));
      }
      return null;
    });
  }

  // 0x11 0x06: vid, pid, firmware, conexão, bateria. Depois de um tempo parado, o primeiro
  // pedido volta com tudo zerado (vid 0): pergunta de novo.
  async readIdentity() {
    for (let i = 0; i < 4; i++) {
      const d = await this.ask(SHORT, [0x06]);
      if (!d) return null;
      this.raw.identity = hex(d.slice(0, 12));
      if (u16(d, 0) !== 0) {
        return { pid: u16(d, 2), connectMode: d[8] & 0x07, connected: !!(d[8] & 0x08), battery: d[9], charging: d[10] };
      }
      await sleep(120);
    }
    return null;
  }

  async readVersion() {
    const d = await this.ask(SHORT, [0x04]);
    if (!d) return null;
    const n = Math.min(d[0], d.length - 1);
    return String.fromCharCode(...d.slice(1, 1 + n)).replace(/\0+$/, '') || null;
  }

  async poll() {
    const st = { name: this.name, mode: this.isCable ? 'wired' : '2.4g', via: t(this.isCable ? 'via.cable' : 'via.receiver') };
    if (!this.dev) return { ...st, online: false };

    const id = await this.readIdentity();
    // Receptor sem mouse ativo (desligado, dormindo ou longe): responde, mas sem conexão.
    if (!id || (!this.isCable && !id.connected)) return { ...st, online: false, raw: this.raw, firmware: this.firmware };
    st.online = true;
    st.battery = id.battery;
    st.charging = id.charging !== 0;

    if (!this.firmware) this.firmware = await this.readVersion();
    st.firmware = this.firmware;

    if (!this.writing && (!this.config || this.pollCount++ % 5 === 0)) await this.readConfig();
    if (this.config) {
      st.config = this.config;
      st.dpi = this.config.dpis[this.config.dpiIndex];
      st.pollingRate = this.rates[this.config.rateIdx] ?? null;
    }
    st.keys = this.keys;
    st.dpiRange = this.model.dpi;
    st.canWrite = !!this.config;
    st.raw = this.raw;
    return st;
  }

  // 0x12 0x67. O canal longo às vezes trava respondendo zeros enquanto o curto funciona;
  // selecionar o perfil de novo (0x11 0x58) destrava. Só com o perfil conhecido, para não trocar o perfil do mouse.
  async readBlock() {
    for (let i = 0; i < 4; i++) {
      const d = await this.ask(LONG, [0x67]);
      if (d && d.length >= 63 && d.subarray(0, 63).some((x) => x !== 0)) return d.slice(0, 63);
      if (i > 0 && this.block) await this.exclusive(() => this.send(SHORT, [0x58, this.block[0]]));
      await sleep(150 * (i + 1));
    }
    return null;
  }

  async readConfig() {
    const b = await this.readBlock();
    if (!b) return null;
    // Uma gravação começou enquanto esta leitura esperava: a resposta é anterior a ela.
    if (this.writing) return this.config;
    this.block = b;
    this.raw.config = hex(b);
    this.config = this.parse(b);
    this.keys = this.parseKeys(b);
    return this.config;
  }

  // Botões do bloco, na ordem da interface. Tipo 0 = nunca mudado: vale o padrão do botão.
  parseKeys(b) {
    return KEY_INDEX.map((dev, i) => {
      const o = B.keys + dev * 4;
      const type = b[o] & 0x0f;
      return type === 0 ? { ...DEFAULT_KEYS[i] } : { type, code1: b[o + 1], code2: b[o + 2], code3: b[o + 3] };
    });
  }

  parse(b) {
    const pair = b[this.isCable ? B.wired : B.wireless];
    const dpis = [];
    for (let i = 0; i < 6; i++) dpis.push(u16(b, B.dpi + i * 2));
    const dpiCount = Math.min(6, Math.max(1, b[B.count]));
    return {
      rateIdx: Math.min(this.rates.length - 1, pair >> 4),
      dpiCount,
      dpiIndex: Math.min(dpiCount - 1, pair & 0x0f),
      dpis,
      sensor: b[B.sensor],
      debounce: b[B.debounce],
      sleep: b[B.sleep],
    };
  }

  // Gravou mesmo? Tudo tem que bater, menos o byte que é do mouse e o bit 0 do sensor.
  static sameBlock(a, b) {
    return a.every((x, i) => i === B.owned || (i === B.sensor ? (x & ~1) === (b[i] & ~1) : x === b[i]));
  }

  // Guarda o bloco original uma vez, antes da primeira gravação, para poder voltar atrás.
  saveOriginal() {
    const key = `mc_realtek_original_${this.identity}`;
    try { if (!localStorage.getItem(key)) localStorage.setItem(key, hex(this.block)); } catch { /* sem armazenamento */ }
  }

  async writeRate(idx) {
    const cur = this.block;
    const wired = this.isCable ? idx : cur[B.wired] >> 4;
    const wireless = this.isCable ? cur[B.wireless] >> 4 : idx;
    // 0x11 0x41 é quem muda a taxa; o bloco só reflete. Confere lendo de volta.
    // No A5 V3 pelo 2.4G, a mudança às vezes leva mais de meio segundo para aparecer ou
    // o comando se perde (visto ao voltar de 2000 para 1000 Hz): espera mais e reenvia uma vez.
    for (let attempt = 0; attempt < 2; attempt++) {
      await this.exclusive(() => this.send(SHORT, [0x41, wired, wireless]));
      for (let i = 0; i < 5; i++) {
        await sleep(80 * (i + 1));
        const b = await this.readBlock();
        if (b && b[this.isCable ? B.wired : B.wireless] >> 4 === idx) { this.block = b; return; }
      }
    }
    throw new Error(t('err.mouseNoReply'));
  }

  // Mesma assinatura do G3 V2: recebe as mudanças no formato de this.config.
  async writeConfig(patch) {
    if (!this.config) await this.readConfig();
    if (!this.config) throw new Error(t('err.mouseNoReply'));
    this.writing++;
    try {
      // Sempre parte do que está no mouse agora, para não desfazer o que mudou pelos botões.
      const fresh = await this.readBlock();
      if (!fresh) throw new Error(t('err.mouseNoReply'));
      this.block = fresh;
      this.saveOriginal();

      if (patch.rateIdx != null && patch.rateIdx !== this.parse(this.block).rateIdx) {
        await this.writeRate(Math.min(this.rates.length - 1, Math.max(0, patch.rateIdx | 0)));
      }

      const b = Uint8Array.from(this.block);
      const c = { ...this.parse(b), ...patch };
      c.dpiCount = Math.min(6, Math.max(1, c.dpiCount | 0));
      c.dpiIndex = Math.min(c.dpiCount - 1, Math.max(0, c.dpiIndex | 0));
      const { min, max } = this.model.dpi;
      (patch.dpis || []).slice(0, 6).forEach((v, i) => {
        const d = Math.round(Math.min(max, Math.max(min, v)) / 50) * 50;
        put16(b, B.dpi + i * 2, d);
        put16(b, B.dpiY + i * 2, d);   // eixo Y igual ao X, como o M HUB faz por padrão
      });
      b[B.count] = c.dpiCount;
      // O estágio ativo vale nas duas conexões, como no M HUB.
      b[B.wired] = (b[B.wired] & 0xf0) | c.dpiIndex;
      b[B.wireless] = (b[B.wireless] & 0xf0) | c.dpiIndex;
      b[B.debounce] = Math.min(this.caps.debounceMax, Math.max(0, c.debounce | 0));
      b[B.sleep] = Math.min(255, Math.max(0, c.sleep | 0));

      if (!RealtekMouseDriver.sameBlock(b, this.block)) {
        await this.exclusive(() => this.send(LONG, [0x57, ...b]));
        this.raw.lastWrite = hex(b);
        let back = null;
        // O mouse demora um pouco para aplicar: relê algumas vezes antes de dizer que falhou.
        for (let i = 0; i < 5; i++) {
          await sleep(80 * (i + 1));
          back = await this.readBlock();
          if (back && RealtekMouseDriver.sameBlock(b, back)) break;
          back = null;
        }
        if (!back) throw new Error(t('err.mouseNoReply'));
        this.block = back;
      }
      this.raw.config = hex(this.block);
      this.config = this.parse(this.block);
      this.keys = this.parseKeys(this.block);
    } finally { this.writing--; }
    return this.config;
  }

  async readKeys() {
    await this.readConfig();
    return this.keys;
  }

  // Grava só os botões que mudaram, um 0x12 0x52 por botão, e confere no bloco. A função
  // padrão do botão vai como tipo 0, como o "restaurar" do M HUB.
  async writeKeys(keys) {
    if (!this.keys) await this.readConfig();
    if (!this.keys) throw new Error(t('err.mouseNoReply'));
    const same = (a, b) => a.type === b.type && a.code1 === b.code1 && a.code2 === b.code2 && a.code3 === b.code3;
    const want = (i) => {
      const k = keys[i];
      return same(k, DEFAULT_KEYS[i]) ? [0, 0, 0, 0] : [k.type & 0x0f, k.code1 & 0xff, k.code2 & 0xff, k.code3 & 0xff];
    };
    const landed = (b) => KEY_INDEX.every((dev, i) => {
      const o = B.keys + dev * 4, [type, ...v] = want(i);
      return (b[o] & 0x0f) === type && (b[o] >> 4) === dev && (type === 0 || v.every((x, j) => b[o + 1 + j] === x));
    });
    this.writing++;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const changed = KEY_INDEX.map((_, i) => i).filter((i) => !same(keys[i], this.keys[i]) || attempt > 0);
        for (const i of changed) await this.exclusive(() => this.send(LONG, [0x52, KEY_INDEX[i], 0, ...want(i)]));
        for (let j = 0; j < 4; j++) {
          await sleep(80 * (j + 1));
          const b = await this.readBlock();
          if (b && landed(b)) {
            this.block = b;
            this.raw.config = hex(b);
            this.keys = this.parseKeys(b);
            return this.keys;
          }
        }
      }
    } finally { this.writing--; }
    throw new Error(t('err.mouseNoReply'));
  }
}
