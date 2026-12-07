// Áudio do headset no Linux: o que o M HUB faz no driver de áudio do Windows (EQ, grave, brilho,
// surround, volume adaptativo, retorno e limpeza do microfone) roda aqui num PipeWire à parte
// (`pipewire -c`), um por headset. Fechou o app ou tirou o headset: o processo morre e o som volta
// direto para o headset. Todo fluxo tem node.dont-fallback: sem o headset, nada vai para outro aparelho.
const { spawn, execFile, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EQ_HZ = [20, 60, 100, 250, 500, 1000, 2000, 4000, 8000, 20000];
const EQ_RANGE = [-20, 20];
const RNNOISE = ['/usr/lib/ladspa/librnnoise_ladspa.so', '/usr/lib64/ladspa/librnnoise_ladspa.so',
  '/usr/lib/x86_64-linux-gnu/ladspa/librnnoise_ladspa.so', '/usr/local/lib/ladspa/librnnoise_ladspa.so'];
// HRTF do manequim KEMAR (MIT Media Lab, Gardner e Martin, 1994), uso livre citando os autores.
const HRTF = {
  url: 'https://sofacoustics.org/data/database/mit/mit_kemar_normal_pinna.sofa',
  sha256: 'e7035994f5fd754058424c061380ee92b1d5ed58fccef2887a4266916616acdf',
  file: 'mit_kemar_normal_pinna.sofa',
};
// Alto-falantes virtuais do 7.1: canal, ângulo (graus, anti-horário a partir da frente) e peso.
const SPEAKERS = [['FL', 30, 1], ['FR', 330, 1], ['FC', 0, 1], ['LFE', 0, 0.7], ['RL', 150, 1], ['RR', 210, 1], ['SL', 90, 1], ['SR', 270, 1]];
const SUR_EQ = [
  ['bq_peaking', 40, 0.7, 15], ['bq_lowshelf', 150, 0.7, 3], ['bq_peaking', 600, 0.5, 5],
  ['bq_peaking', 3000, 1.0, -14], ['bq_peaking', 2000, 2.0, -4], ['bq_peaking', 4200, 2.0, -3],
  ['bq_peaking', 8000, 1.5, 5], ['bq_peaking', 11500, 1.2, -3.5],
];
const LOUDNESS = { quiet: -24, normal: -18, loud: -14 };
const DEFAULT_CONFIG = {
  output: false, eq: Array(10).fill(0), preset: 'default', bass: 0, bassHz: 200, brill: 0, voice: 0,
  surround: false, level: false, levelTarget: 'normal',
  sidetone: 0, denoise: false, engine: 'rnnoise', micClarity: 0, micLevel: false,
};

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 5000, maxBuffer: 32 << 20 }, (err, out) => resolve(err ? null : out));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const int = (v, lo, hi, d) => Math.round(num(v, lo, hi, d));

function clean(c = {}) {
  return {
    output: !!c.output,
    eq: EQ_HZ.map((_, i) => int(c.eq?.[i], ...EQ_RANGE, 0)),
    preset: String(c.preset ?? 'default').slice(0, 40),
    bass: int(c.bass, 0, 10, 0),
    bassHz: Math.round(num(c.bassHz, 100, 400, 200) / 50) * 50,
    brill: int(c.brill, 0, 10, 0),
    voice: int(c.voice, 0, 10, 0),
    surround: !!c.surround,
    level: !!c.level,
    levelTarget: Object.hasOwn(LOUDNESS, c.levelTarget) ? c.levelTarget : 'normal',
    sidetone: int(c.sidetone, 0, 100, 0),
    denoise: !!c.denoise,
    // rnnoise só vale instalado; sem ele a redução de ruído cai no WebRTC.
    engine: c.engine === 'webrtc' ? 'webrtc' : 'rnnoise',
    micClarity: int(c.micClarity, 0, 10, 0),
    micLevel: !!c.micLevel,
  };
}

const slug = (id) => String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const names = (id) => {
  const s = `openmhub-${slug(id)}`;
  return { out: `${s}-eq`, outPlay: `${s}-eq-play`, st: `${s}-sidetone`, stPlay: `${s}-sidetone-play`, mic: `${s}-mic`, micCap: `${s}-mic-capture`, micClean: `${s}-mic-clean`, micRef: `${s}-mic-ref`, micPost: `${s}-mic-post` };
};
const q = (s) => JSON.stringify(String(s)); // string SPA-JSON segura
const STREAM = 'node.dont-reconnect = true node.dont-fallback = true node.dont-move = true';

// Ganhos ao vivo da cadeia de saída. O pré-ganho tira a folga dos reforços para não estourar.
function outputParams(c) {
  const bassDb = c.bass * 1.2;
  const brillDb = c.brill;
  const voiceDb = c.voice * 0.8;
  const boost = Math.max(0, ...c.eq) + bassDb + brillDb + voiceDb;
  const p = {};
  for (const ch of ['l', 'r']) {
    c.eq.forEach((g, i) => { p[`eq${i}_${ch}:Gain`] = g; });
    p[`bass_${ch}:Freq`] = c.bassHz;
    p[`bass_${ch}:Gain`] = bassDb;
    p[`brill_${ch}:Gain`] = brillDb;
    p[`voice_${ch}:Gain`] = voiceDb;
    p[`pre_${ch}:Mult`] = 10 ** (-boost / 20);
  }
  if (c.level) p['lvl_gain:Target LUFS'] = LOUDNESS[c.levelTarget];
  return p;
}

// Nivelador: mede a sonoridade (EBU R128, janela de 1 s) e corrige para o alvo, com o ganho preso
// entre −18 e +6 dB. Janela curta: um som alto depois do silêncio leva o reforço por 1 s, não por 3.
function levelGraph(prefix, target, chans) {
  return {
    nodes: [
      `{ type = ebur128 label = ebur128 name = ${prefix}_meter config = { max-window = 1000 } }`,
      `{ type = ebur128 label = lufs2gain name = ${prefix}_gain control = { "Target LUFS" = ${target} } }`,
      `{ type = builtin label = clamp name = ${prefix}_clamp control = { "Min" = 0.125 "Max" = 2.0 } }`,
      ...chans.map((c) => `{ type = builtin label = linear name = ${prefix}_vol_${c} }`),
    ],
    links: [
      `{ output = "${prefix}_meter:Window LUFS" input = "${prefix}_gain:LUFS" }`,
      `{ output = "${prefix}_gain:Gain" input = "${prefix}_clamp:Control" }`,
      ...chans.map((c) => `{ output = "${prefix}_clamp:Notify" input = "${prefix}_vol_${c}:Mult" }`),
    ],
  };
}

function outputModule(n, sink, desc, c, hrtf) {
  const p = outputParams(c);
  const nodes = [];
  const links = [];
  const tail = {};
  for (const ch of ['l', 'r']) {
    nodes.push(`{ type = builtin name = pre_${ch} label = linear control = { "Mult" = ${p[`pre_${ch}:Mult`]} "Add" = 0.0 } }`);
    let prev = `pre_${ch}`;
    EQ_HZ.forEach((f, i) => {
      nodes.push(`{ type = builtin name = eq${i}_${ch} label = bq_peaking control = { "Freq" = ${f} "Q" = 1.0 "Gain" = ${c.eq[i]} } }`);
      links.push(`{ output = "${prev}:Out" input = "eq${i}_${ch}:In" }`);
      prev = `eq${i}_${ch}`;
    });
    nodes.push(
      `{ type = builtin name = bass_${ch} label = bq_lowshelf control = { "Freq" = ${c.bassHz} "Q" = 0.7 "Gain" = ${p[`bass_${ch}:Gain`]} } }`,
      `{ type = builtin name = voice_${ch} label = bq_peaking control = { "Freq" = 2500 "Q" = 1.0 "Gain" = ${p[`voice_${ch}:Gain`]} } }`,
      `{ type = builtin name = brill_${ch} label = bq_highshelf control = { "Freq" = 6000 "Q" = 0.7 "Gain" = ${p[`brill_${ch}:Gain`]} } }`,
    );
    links.push(`{ output = "${prev}:Out" input = "bass_${ch}:In" }`, `{ output = "bass_${ch}:Out" input = "voice_${ch}:In" }`,
      `{ output = "voice_${ch}:Out" input = "brill_${ch}:In" }`);
    tail[ch] = `brill_${ch}:Out`;
  }
  let outputs = [tail.l, tail.r];
  if (c.level) {
    const lv = levelGraph('lvl', LOUDNESS[c.levelTarget], ['l', 'r']);
    nodes.push(...lv.nodes);
    links.push(...lv.links, `{ output = "${tail.l}" input = "lvl_meter:In FL" }`, `{ output = "${tail.r}" input = "lvl_meter:In FR" }`,
      '{ output = "lvl_meter:Out FL" input = "lvl_vol_l:In" }', '{ output = "lvl_meter:Out FR" input = "lvl_vol_r:In" }');
    outputs = ['lvl_vol_l:Out', 'lvl_vol_r:Out'];
  }
  let inputs = ['pre_l:In', 'pre_r:In'];
  let position = '[ FL FR ]';
  if (c.surround && hrtf) {
    // 7.1 virtual: cada canal vira um alto-falante em volta da cabeça (HRTF) e tudo soma em estéreo.
    // +3,5 dB: com a compensação abaixo, o surround fica no mesmo volume de quando está desligado.
    const gains = SPEAKERS.map(([, , g], i) => `"Gain ${i + 1}" = ${(g * 1.5).toFixed(2)}`).join(' ');
    nodes.push(`{ type = builtin label = mixer name = sur_l control = { ${gains} } }`, `{ type = builtin label = mixer name = sur_r control = { ${gains} } }`);
    SPEAKERS.forEach(([ch, az], i) => {
      nodes.push(`{ type = sofa label = spatializer name = sp_${ch} config = { filename = ${q(hrtf)} blocksize = 512 } control = { "Azimuth" = ${az}.0 "Elevation" = 0.0 "Radius" = 1.0 } }`);
      links.push(`{ output = "sp_${ch}:Out L" input = "sur_l:In ${i + 1}" }`, `{ output = "sp_${ch}:Out R" input = "sur_r:In ${i + 1}" }`);
    });
    // O HRTF do KEMAR traz a ressonância do ouvido do boneco (+12 dB em 3 kHz) e perde o grave: sem
    // compensar, o surround soa oco. Estes filtros devolvem a resposta média à do som sem surround.
    for (const ch of ['l', 'r']) {
      let prev = `sur_${ch}:Out`;
      SUR_EQ.forEach(([label, f, qv, g], i) => {
        nodes.push(`{ type = builtin name = sc${i}_${ch} label = ${label} control = { "Freq" = ${f} "Q" = ${qv} "Gain" = ${g} } }`);
        links.push(`{ output = "${prev}" input = "sc${i}_${ch}:In" }`);
        prev = `sc${i}_${ch}:Out`;
      });
      links.push(`{ output = "${prev}" input = "pre_${ch}:In" }`);
    }
    inputs = SPEAKERS.map(([ch]) => `sp_${ch}:In`);
    position = '[ FL FR FC LFE RL RR SL SR ]';
  }
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = {
        nodes = [ ${nodes.join('\n          ')} ]
        links = [ ${links.join(' ')} ]
        inputs = [ ${inputs.map(q).join(' ')} ]
        outputs = [ ${outputs.map(q).join(' ')} ]
      }
      capture.props = { node.name = ${q(n.out)} media.class = Audio/Sink audio.channels = ${inputs.length} audio.position = ${position} }
      playback.props = { node.name = ${q(n.outPlay)} target.object = ${q(sink)} node.passive = true ${STREAM} stream.dont-remix = true audio.channels = 2 audio.position = [ FL FR ] }
    } }`;
}

// Retorno do microfone: o som do microfone volta no próprio headset, com volume.
function sidetoneModule(n, source, sink, desc, c) {
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = { nodes = [ { type = builtin name = st label = linear control = { "Mult" = ${c.sidetone / 100} "Add" = 0.0 } } ] }
      audio.channels = 1
      audio.position = [ MONO ]
      capture.props = { node.name = ${q(n.st)} target.object = ${q(source)} ${STREAM} }
      playback.props = { node.name = ${q(n.stPlay)} target.object = ${q(sink)} ${STREAM} }
    } }`;
}

// Com o nivelamento, a voz chega perto do máximo: o corte antes do realce tira a folga dele para não estourar.
const micParams = (c) => ({ 'mic_presence:Gain': c.micClarity * 0.6, 'mic_pre:Mult': c.micLevel ? 10 ** (-(c.micClarity * 0.6) / 20) : 1 });

// WebRTC que vem com o PipeWire (o mesmo dos navegadores): redução de ruído quando não há rnnoise, e o
// nivelamento do microfone, cujo controle de ganho não estoura a fala que vem depois de uma pausa.
// monitor.mode: a referência do cancelamento de eco é o som do próprio headset, sem criar outra saída.
function webrtcModule(n, source, sink, out, c, ns) {
  return `{ name = libpipewire-module-echo-cancel
    args = {
      library.name = aec/libspa-aec-webrtc
      monitor.mode = true
      audio.rate = 48000
      audio.channels = 1
      audio.position = [ MONO ]
      aec.args = { webrtc.noise_suppression = ${ns} webrtc.high_pass_filter = true webrtc.gain_control = ${c.micLevel} }
      capture.props = { node.name = ${q(n.micCap)} target.object = ${q(source)} node.passive = true ${STREAM} }
      source.props = { node.name = ${q(out.name)} node.description = ${q(out.desc)} media.class = Audio/Source }
      sink.props = { node.name = ${q(n.micRef)} ${sink ? `target.object = ${q(sink)}` : ''} node.passive = true ${STREAM} }
    } }`;
}

// Microfone tratado numa fonte virtual: rnnoise (ruído) e clareza (corta o grave abafado e realça a
// presença da voz). É o que o M HUB chama de AINR e Voice Clarity. afterWebrtc: entra depois do WebRTC.
function micModule(n, source, desc, c, rnnoise, afterWebrtc = false) {
  const nodes = [];
  const links = [];
  let input = null;
  let prev = null;
  const chain = (node, inPort, outPort) => {
    nodes.push(node);
    if (prev) links.push(`{ output = "${prev}" input = "${inPort}" }`); else input = inPort;
    prev = outPort;
  };
  if (c.denoise && rnnoise) {
    chain(`{ type = ladspa name = rnnoise plugin = ${q(rnnoise)} label = noise_suppressor_mono control = { "VAD Threshold (%)" = 50.0 } }`, 'rnnoise:Input', 'rnnoise:Output');
  }
  if (c.micClarity > 0) {
    chain(`{ type = builtin name = mic_pre label = linear control = { "Mult" = ${micParams(c)['mic_pre:Mult']} "Add" = 0.0 } }`, 'mic_pre:In', 'mic_pre:Out');
    chain('{ type = builtin name = mic_hp label = bq_highpass control = { "Freq" = 90.0 "Q" = 0.7 } }', 'mic_hp:In', 'mic_hp:Out');
    chain(`{ type = builtin name = mic_presence label = bq_peaking control = { "Freq" = 3000.0 "Q" = 1.0 "Gain" = ${micParams(c)['mic_presence:Gain']} } }`, 'mic_presence:In', 'mic_presence:Out');
  }
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = { nodes = [ ${nodes.join(' ')} ] links = [ ${links.join(' ')} ] inputs = [ ${q(input)} ] outputs = [ ${q(prev)} ] }
      audio.rate = 48000
      audio.channels = 1
      audio.position = [ MONO ]
      capture.props = { node.name = ${q(afterWebrtc ? n.micPost : n.micCap)} target.object = ${q(source)} node.passive = true ${STREAM} }
      playback.props = { node.name = ${q(n.mic)} media.class = Audio/Source }
    } }`;
}

const wantsMic = (c) => c.denoise || c.micClarity > 0 || c.micLevel;

function buildConf(id, name, dev, c, { rnnoise: installed = null, hrtf = null } = {}) {
  const n = names(id);
  const rnnoise = c.engine === 'rnnoise' ? installed : null;
  const mods = [];
  if (c.output && dev.sink) mods.push(outputModule(n, dev.sink, `${name} (OpenMHub)`, c, hrtf));
  if (c.sidetone > 0 && dev.sink && dev.source) mods.push(sidetoneModule(n, dev.source, dev.sink, `${name} retorno do microfone`, c));
  if (wantsMic(c) && dev.source) {
    const desc = `${name} microfone (OpenMHub)`;
    const ns = c.denoise && !rnnoise;
    const webrtc = ns || c.micLevel;
    const filters = (c.denoise && rnnoise) || c.micClarity > 0;
    if (webrtc) mods.push(webrtcModule(n, dev.source, dev.sink, filters ? { name: n.micClean, desc: `${name} microfone sem ruído` } : { name: n.mic, desc }, c, ns));
    if (filters) mods.push(micModule(n, webrtc ? n.micClean : dev.source, desc, c, rnnoise, webrtc));
  }
  if (!mods.length) return null;
  return `# Gerado pelo OpenMHub para ${name}. Não edite: o app reescreve este arquivo.
context.properties = { log.level = 0 }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [
  { name = libpipewire-module-rt flags = [ ifexists nofail ] }
  { name = libpipewire-module-protocol-native }
  { name = libpipewire-module-client-node }
  { name = libpipewire-module-adapter }
  ${mods.join('\n  ')}
]
`;
}

// Cartão de som do headset pelo VID/PID USB, e a saída e entrada dele.
function findDevice(dump, vid, pid) {
  const hex4 = (v) => `0x${v.toString(16).padStart(4, '0')}`;
  const props = (o) => o?.info?.props || {};
  const card = dump.find((o) => o.type === 'PipeWire:Interface:Device' && props(o)['media.class'] === 'Audio/Device'
    && String(props(o)['device.vendor.id']).toLowerCase() === hex4(vid) && String(props(o)['device.product.id']).toLowerCase() === hex4(pid));
  if (!card) return null;
  const nodes = dump.filter((o) => o.type === 'PipeWire:Interface:Node' && props(o)['device.id'] === card.id);
  const pick = (cls) => props(nodes.find((o) => props(o)['media.class'] === cls))['node.name'] || null;
  return { sink: pick('Audio/Sink'), source: pick('Audio/Source') };
}

// Saída/entrada padrão escolhida no sistema, pelo nome (ids do PipeWire são reaproveitados entre conexões).
function defaultName(dump, kind) {
  const meta = dump.find((o) => o.type === 'PipeWire:Interface:Metadata' && o.props?.['metadata.name'] === 'default');
  return meta?.metadata?.find((m) => m.key === `default.configured.audio.${kind}`)?.value?.name ?? null;
}

// Volume como o wpctl mostra (raiz cúbica do ganho linear) e o mudo, das Props do nó.
function volOf(o) {
  const p = o.info?.params?.Props?.[0] || {};
  const v = Math.max(0, ...(p.channelVolumes?.length ? p.channelVolumes : [p.volume ?? 1]));
  return { vol: Math.round(Math.cbrt(v) * 100) / 100, mute: !!p.mute };
}
const nodeId = (dump, name) => dump.find((o) => o.type === 'PipeWire:Interface:Node' && o.info?.props?.['node.name'] === name)?.id ?? null;

// Lê a resposta inteira, mas para assim que passar de `max` bytes: uma resposta enorme não enche a memória.
async function readCapped(res, max) {
  if (Number(res.headers.get('content-length')) > max) throw new Error('download grande demais');
  const parts = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > max) throw new Error('download grande demais');
    parts.push(Buffer.from(chunk));
  }
  return Buffer.concat(parts);
}

// WAV PCM 16 bits. frames: array de quadros, cada um com uma amostra (-1..1) por canal.
function wav(chans, rate, frames) {
  const data = Buffer.alloc(frames.length * chans * 2);
  frames.forEach((f, i) => f.forEach((v, ch) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), (i * chans + ch) * 2)));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(chans, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * chans * 2, 28); h.writeUInt16LE(chans * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// Aviso curto e baixo (−24 dBFS) em cada canal, um depois do outro, na ordem do relógio.
const TEST_STEP = 700;
function speakerTest(map, order) {
  const rate = 48000;
  const len = (rate * TEST_STEP) / 1000;
  const tone = Math.round(rate * 0.35);
  const frames = [];
  for (const ch of order) {
    const k = map.indexOf(ch);
    for (let i = 0; i < len; i++) {
      const fade = Math.min(1, i / 960, (tone - i) / 960);
      const v = i < tone ? 0.063 * fade * Math.sin((2 * Math.PI * 660 * i) / rate) : 0;
      frames.push(map.map((_, j) => (j === k ? v : 0)));
    }
  }
  return wav(map.length, rate, frames);
}

// Nível de um pedaço de áudio s16 mono, em dBFS.
function rmsDb(buf) {
  let sum = 0;
  const n = buf.length >> 1;
  for (let i = 0; i < n; i++) { const v = buf.readInt16LE(i * 2) / 32768; sum += v * v; }
  return n ? Math.max(-90, 10 * Math.log10(sum / n + 1e-12)) : -90;
}

class AudioManager {
  constructor(dir, dataDir = path.join(os.homedir(), '.local', 'share', 'mhub-linux')) {
    this.dir = dir;
    this.file = path.join(dir, 'audio.json');
    this.hrtfPath = path.join(dataDir, 'hrtf', HRTF.file);
    this.configs = {};
    this.procs = new Map(); // identity -> { proc, shape, back, made }
    try { this.configs = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch { /* primeiro uso */ }
    this.rnnoise = RNNOISE.find((p) => fs.existsSync(p)) || null;
    // Processos de uma sessão que morreu sem fechar direito (kill, atualização) ainda seguram os nós: saem antes de tudo.
    try { execFileSync('pkill', ['-f', `pipewire -c ${dir}/pipewire-`], { timeout: 2000 }); } catch { /* nenhum */ }
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.configs, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file); // atômico: queda no meio não apaga as configurações
  }

  async dump() {
    const out = await run('pw-dump', []);
    try { return out ? JSON.parse(out) : null; } catch { return null; }
  }

  hrtfReady() { return fs.existsSync(this.hrtfPath); }

  // Baixa o HRTF uma vez, só quando o surround é ligado, e confere o SHA-256 antes de usar.
  async fetchHrtf() {
    if (this.hrtfReady()) return;
    const res = await fetch(HRTF.url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HRTF: HTTP ${res.status}`);
    const buf = await readCapped(res, 8 << 20); // o arquivo tem ~1 MB
    if (crypto.createHash('sha256').update(buf).digest('hex') !== HRTF.sha256) throw new Error('HRTF: arquivo diferente do esperado');
    fs.mkdirSync(path.dirname(this.hrtfPath), { recursive: true });
    fs.writeFileSync(`${this.hrtfPath}.tmp`, buf);
    fs.renameSync(`${this.hrtfPath}.tmp`, this.hrtfPath);
  }

  async state({ identity, vid, pid }) {
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    return { pipewire: !!dump, device: dev, config: clean(this.configs[identity] || DEFAULT_CONFIG), running: this.procs.has(identity), rnnoise: !!this.rnnoise, hrtf: this.hrtfReady() };
  }

  async set(h, config) {
    const c = clean(config);
    if (c.output && c.surround) await this.fetchHrtf();
    this.configs[h.identity] = c;
    this.save();
    return this.apply(h);
  }

  // Liga, atualiza ao vivo ou reinicia o PipeWire do headset conforme a configuração.
  async apply({ identity, vid, pid, name }) {
    const c = clean(this.configs[identity] || DEFAULT_CONFIG);
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    if (!dev) { await this.stop(identity); return { ok: false, reason: dump ? 'no-device' : 'no-pipewire' }; }
    const hrtf = c.output && c.surround && this.hrtfReady() ? this.hrtfPath : null;
    const mic = wantsMic(c);
    const shape = JSON.stringify([c.output, !!hrtf, c.level, c.sidetone > 0, mic, c.denoise, c.engine, c.micClarity > 0, c.micLevel, dev]);
    const n = names(identity);
    const expect = [c.output && n.out, c.sidetone > 0 && n.st, mic && n.mic].filter(Boolean);
    const cur = this.procs.get(identity);
    // Mesmo formato, processo vivo e nós no lugar: só muda os valores. Senão (ex.: o dongle saiu e
    // voltou e os nós foram destruídos) recria o processo.
    if (cur && cur.shape === shape && cur.proc.exitCode === null && cur.proc.signalCode === null
      && expect.every((x) => nodeId(dump, x) != null)) {
      await this.live(identity, c, dump);
      return { ok: true };
    }
    await this.stop(identity);
    const conf = buildConf(identity, name, dev, c, { rnnoise: this.rnnoise, hrtf });
    if (!conf) return { ok: true };
    const file = path.join(this.dir, `pipewire-${slug(identity)}.conf`);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(file, conf);
    const proc = spawn('pipewire', ['-c', file], { stdio: 'ignore' });
    proc.on('error', () => {});
    // Ids do headset para devolver a saída/entrada padrão quando os efeitos saírem.
    // Para onde voltar quando os efeitos saírem: o padrão de antes (se não for um nó nosso de uma sessão anterior) ou o próprio headset.
    const back = (kind, own) => { const was = defaultName(dump, kind); return was && !was.startsWith('openmhub-') ? was : own; };
    const entry = { proc, shape, back: { sink: back('sink', dev.sink), source: back('source', dev.source) }, made: {} };
    this.procs.set(identity, entry);
    // made antes do await: se o app fechar enquanto espera, a restauração ainda acontece.
    const want = [c.output && ['sink', n.out], mic && ['source', n.mic]].filter(Boolean);
    for (const [kind, node] of want) {
      entry.made[kind] = true;
      if (!(await this.makeDefault(node))) {
        await this.stop(identity);
        return { ok: false, reason: 'start-failed' };
      }
    }
    return { ok: true };
  }

  async live(identity, c, dump) {
    const n = names(identity);
    const set = async (node, params) => {
      const id = nodeId(dump, node);
      if (id == null) return;
      const list = Object.entries(params).map(([k, v]) => `${q(k)} ${Number(v).toFixed(4)}`).join(' ');
      await run('pw-cli', ['set-param', String(id), 'Props', `{ params = [ ${list} ] }`]);
    };
    if (c.output) await set(n.out, outputParams(c));
    if (c.sidetone > 0) await set(n.st, { 'st:Mult': c.sidetone / 100 });
    if (c.micClarity > 0) await set(n.mic, micParams(c));
  }

  // A saída (e o microfone tratado) viram os padrões do sistema assim que aparecem.
  async makeDefault(node) {
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      const dump = await this.dump();
      const id = dump && nodeId(dump, node);
      if (id != null) { await run('wpctl', ['set-default', String(id)]); return true; }
    }
    return false;
  }

  // Volta saída/entrada padrão para o headset. Síncrono para também funcionar ao fechar o app.
  restore(entry) {
    for (const kind of ['sink', 'source']) {
      if (!entry.made[kind] || !entry.back[kind]) continue;
      // Pelo nome, como o wpctl set-default grava: não depende de um id que pode ter mudado.
      try { execFileSync('pw-metadata', ['0', `default.configured.audio.${kind}`, JSON.stringify({ name: entry.back[kind] }), 'Spa:String:JSON'], { timeout: 2000, stdio: 'ignore' }); } catch { /* PipeWire fora */ }
    }
  }

  async stop(identity) {
    const cur = this.procs.get(identity);
    if (!cur) return;
    this.procs.delete(identity);
    this.restore(cur);
    cur.proc.kill();
  }

  // Headsets presentes agora: liga os configurados, desliga os que saíram.
  async sync(present) {
    const ids = new Set(present.map((h) => h.identity));
    for (const id of [...this.procs.keys()]) if (!ids.has(id)) await this.stop(id);
    for (const h of present) {
      if (!this.configs[h.identity]) continue;
      const r = await this.apply(h).catch(() => null);
      // A placa de som do headset pode aparecer no PipeWire um pouco depois do HID: tenta de novo uma vez.
      if (r?.reason === 'no-device') setTimeout(() => this.apply(h).catch(() => {}), 2500);
    }
  }

  // Comparar: enquanto segura, a saída padrão volta para o headset sem efeitos; ao soltar, volta para a nossa.
  async bypass({ identity, vid, pid }, on) {
    if (!this.procs.get(identity)?.made.sink) return { ok: false };
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    const id = dev && nodeId(dump, on ? dev.sink : names(identity).out);
    if (id == null) return { ok: false };
    await run('wpctl', ['set-default', String(id)]);
    return { ok: true };
  }

  // Toca um arquivo num nó. Se o nó sumir no meio, o pw-play ficaria esperando: max encerra.
  async play(file, target, max, extra = []) {
    await new Promise((resolve) => {
      const p = spawn('pw-play', ['--target', target, '-P', `{ ${STREAM} }`, ...extra, file], { stdio: 'ignore' });
      const timer = setTimeout(() => p.kill(), max);
      p.on('error', resolve);
      p.on('exit', () => { clearTimeout(timer); resolve(); });
    });
  }

  // Testar alto-falantes: toca pela saída com efeitos, para ouvir o 7.1 de verdade.
  async testSpeakers({ identity }) {
    const cur = this.procs.get(identity);
    if (!cur?.made.sink || cur.proc.exitCode !== null) return { ok: false };
    const sur = JSON.parse(cur.shape)[1];
    const map = sur ? SPEAKERS.map(([ch]) => ch) : ['FL', 'FR'];
    const order = sur ? ['FL', 'FC', 'FR', 'SR', 'RR', 'RL', 'SL'] : ['FL', 'FR'];
    const file = path.join(this.dir, 'test.wav');
    fs.writeFileSync(file, speakerTest(map, order));
    this.play(file, names(identity).out, order.length * TEST_STEP + 3000, ['--channel-map', map.join(',')]).finally(() => fs.rmSync(file, { force: true }));
    return { ok: true, channels: order, step: TEST_STEP };
  }

  // Grava 5 s do microfone (o tratado, se houver) e toca de volta no headset.
  async recordBack({ identity, vid, pid }) {
    if (this.recording) return { ok: false };
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    if (!dev?.source) return { ok: false };
    const n = names(identity);
    const src = nodeId(dump, n.mic) != null ? n.mic : dev.source;
    const out = nodeId(dump, n.out) != null ? n.out : dev.sink;
    const file = path.join(this.dir, 'record.wav');
    this.recording = true;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const rec = spawn('pw-record', ['--target', src, '--rate', '48000', '--channels', '1', '-P', `{ ${STREAM} }`, file], { stdio: 'ignore' });
      const done = new Promise((resolve) => { rec.on('error', resolve); rec.on('exit', resolve); });
      const timer = setTimeout(() => rec.kill('SIGINT'), 5000);
      await done;
      clearTimeout(timer);
      if (!fs.existsSync(file)) return { ok: false };
      await this.play(file, out, 8000);
      return { ok: true };
    } finally {
      this.recording = false;
      fs.rmSync(file, { force: true });
    }
  }

  // Medidor: o microfone cru e o tratado, 10 vezes por segundo, com o ruído de fundo estimado.
  async meter({ identity, vid, pid }, send) {
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    if (!dev?.source && !dev?.sink) { this.stopMeter(); return { ok: false }; }
    const n = names(identity);
    // out: o que está tocando no fone (o monitor da saída em uso); raw/clean: o microfone antes e depois.
    const targets = {
      raw: dev.source,
      clean: nodeId(dump, n.mic) != null ? n.mic : null,
      out: nodeId(dump, n.out) != null ? n.out : dev.sink,
    };
    const key = JSON.stringify(targets);
    // A tela pede o medidor a cada redesenho: com os mesmos alvos, só troca para onde mandar.
    if (this.meterRun?.key === key) { this.meterRun.send = send; return { ok: true }; }
    this.stopMeter();
    const lv = {};
    const procs = [];
    for (const [k, target] of Object.entries(targets)) {
      if (!target) continue;
      const sink = k === 'out' ? 'stream.capture.sink = true' : '';
      const p = spawn('pw-record', ['--target', target, '--rate', '16000', '--channels', '1', '--format', 's16', '--raw', '-P', `{ ${STREAM} ${sink} node.name = openmhub-meter-${k} }`, '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
      p.on('error', () => {});
      let pend = Buffer.alloc(0);
      p.stdout.on('data', (d) => {
        pend = Buffer.concat([pend, d]);
        while (pend.length >= 3200) { // 100 ms a 16 kHz
          const db = rmsDb(pend.subarray(0, 3200));
          pend = pend.subarray(3200);
          const prev = lv[k]?.floor ?? db;
          // O ruído de fundo desce rápido e sobe devagar: a voz não puxa ele para cima.
          lv[k] = { db, floor: db < prev ? prev + (db - prev) * 0.5 : prev + (db - prev) * 0.02 };
        }
      });
      procs.push(p);
    }
    // Sem tratamento ligado, o que os outros ouvem é o próprio microfone.
    const run = { key, send, procs };
    run.timer = setInterval(() => run.send({ raw: lv.raw, clean: lv.clean ?? lv.raw, out: lv.out }), 100);
    // Rede de segurança: se a interface sumir sem desligar, o medidor para sozinho em 10 min.
    run.limit = setTimeout(() => this.stopMeter(), 600000);
    this.meterRun = run;
    return { ok: true };
  }

  // Mesa de som da visão geral: volume e mudo da saída em uso, do microfone e de cada app tocando.
  async mixer({ identity, vid, pid }) {
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    if (!dev) return { ok: false };
    const nodes = dump.filter((o) => o.type === 'PipeWire:Interface:Node');
    const byName = (name) => name && nodes.find((o) => o.info?.props?.['node.name'] === name);
    const out = byName(names(identity).out) || byName(dev.sink);
    const mic = byName(dev.source);
    const apps = nodes.filter((o) => o.info?.props?.['media.class'] === 'Stream/Output/Audio' && o.info.state === 'running'
      && !String(o.info.props['node.name'] || '').startsWith('openmhub'));
    return {
      ok: true,
      out: out && { id: out.id, ...volOf(out) },
      mic: mic && { id: mic.id, ...volOf(mic) },
      apps: apps.map((o) => ({ id: o.id, name: String(o.info.props['application.name'] || o.info.props['node.name'] || '?').slice(0, 60), what: String(o.info.props['media.name'] || '').slice(0, 80), ...volOf(o) })),
    };
  }

  // target: 'out', 'mic' ou 'app:<id>', sempre um nó que mixer() mostra agora; nada de id solto vindo da tela.
  async setVolume(h, target, { vol, mute } = {}) {
    const m = await this.mixer(h);
    const app = /^app:(\d+)$/.exec(String(target));
    const node = target === 'out' ? m.out : target === 'mic' ? m.mic : app ? m.apps?.find((a) => a.id === +app[1]) : null;
    if (!node) return { ok: false };
    if (vol != null) await run('wpctl', ['set-volume', String(node.id), num(vol, 0, 1, 1).toFixed(2)]);
    if (mute != null) await run('wpctl', ['set-mute', String(node.id), mute ? '1' : '0']);
    return { ok: true };
  }

  stopMeter() {
    const m = this.meterRun;
    if (!m) return;
    this.meterRun = null;
    clearInterval(m.timer);
    clearTimeout(m.limit);
    for (const p of m.procs) p.kill();
  }

  stopAll() {
    this.stopMeter();
    for (const cur of this.procs.values()) { this.restore(cur); cur.proc.kill(); }
    this.procs.clear();
  }
}

module.exports = { AudioManager, readCapped, buildConf, findDevice, outputParams, clean, names, EQ_HZ, DEFAULT_CONFIG, HRTF, LOUDNESS };
