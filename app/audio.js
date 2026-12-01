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
const LOUDNESS = { quiet: -24, normal: -18, loud: -14 };
const DEFAULT_CONFIG = {
  output: false, eq: Array(10).fill(0), preset: 'default', bass: 0, bassHz: 200, brill: 0, voice: 0,
  surround: false, level: false, levelTarget: 'normal',
  sidetone: 0, denoise: false, micClarity: 0, micLevel: false,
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
    micClarity: int(c.micClarity, 0, 10, 0),
    micLevel: !!c.micLevel,
  };
}

const slug = (id) => String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const names = (id) => {
  const s = `openmhub-${slug(id)}`;
  return { out: `${s}-eq`, outPlay: `${s}-eq-play`, st: `${s}-sidetone`, stPlay: `${s}-sidetone-play`, mic: `${s}-mic`, micCap: `${s}-mic-capture` };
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

// Nivelador: mede a sonoridade (EBU R128, janela de 3 s) e corrige para o alvo, com o ganho preso
// entre −18 e +6 dB para um silêncio seguido de som alto não estourar no ouvido.
function levelGraph(prefix, target, chans) {
  return {
    nodes: [
      `{ type = ebur128 label = ebur128 name = ${prefix}_meter }`,
      `{ type = ebur128 label = lufs2gain name = ${prefix}_gain control = { "Target LUFS" = ${target} } }`,
      `{ type = builtin label = clamp name = ${prefix}_clamp control = { "Min" = 0.125 "Max" = 2.0 } }`,
      ...chans.map((c) => `{ type = builtin label = linear name = ${prefix}_vol_${c} }`),
    ],
    links: [
      `{ output = "${prefix}_meter:Shortterm LUFS" input = "${prefix}_gain:LUFS" }`,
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
    const gains = SPEAKERS.map(([, , g], i) => `"Gain ${i + 1}" = ${g}`).join(' ');
    nodes.push(`{ type = builtin label = mixer name = sur_l control = { ${gains} } }`, `{ type = builtin label = mixer name = sur_r control = { ${gains} } }`);
    SPEAKERS.forEach(([ch, az], i) => {
      nodes.push(`{ type = sofa label = spatializer name = sp_${ch} config = { filename = ${q(hrtf)} blocksize = 512 } control = { "Azimuth" = ${az}.0 "Elevation" = 0.0 "Radius" = 1.0 } }`);
      links.push(`{ output = "sp_${ch}:Out L" input = "sur_l:In ${i + 1}" }`, `{ output = "sp_${ch}:Out R" input = "sur_r:In ${i + 1}" }`);
    });
    links.push('{ output = "sur_l:Out" input = "pre_l:In" }', '{ output = "sur_r:Out" input = "pre_r:In" }');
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

const micParams = (c) => ({ 'mic_presence:Gain': c.micClarity * 0.6 });

// Microfone tratado numa fonte virtual: rnnoise (ruído), clareza (corta o grave abafado e realça a
// presença da voz) e nivelamento. É o que o M HUB chama de AINR, Voice Clarity e nivelamento do THX.
function micModule(n, source, desc, c, rnnoise) {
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
    chain('{ type = builtin name = mic_hp label = bq_highpass control = { "Freq" = 90.0 "Q" = 0.7 } }', 'mic_hp:In', 'mic_hp:Out');
    chain(`{ type = builtin name = mic_presence label = bq_peaking control = { "Freq" = 3000.0 "Q" = 1.0 "Gain" = ${micParams(c)['mic_presence:Gain']} } }`, 'mic_presence:In', 'mic_presence:Out');
  }
  if (c.micLevel) {
    const lv = levelGraph('miclvl', -20, ['m']);
    nodes.push(...lv.nodes.slice(1));
    links.push(...lv.links, '{ output = "miclvl_meter:Out FL" input = "miclvl_vol_m:In" }');
    chain(lv.nodes[0], 'miclvl_meter:In FL', 'miclvl_vol_m:Out');
  }
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = { nodes = [ ${nodes.join(' ')} ] links = [ ${links.join(' ')} ] inputs = [ ${q(input)} ] outputs = [ ${q(prev)} ] }
      audio.rate = 48000
      audio.channels = 1
      audio.position = [ MONO ]
      capture.props = { node.name = ${q(n.micCap)} target.object = ${q(source)} node.passive = true ${STREAM} }
      playback.props = { node.name = ${q(n.mic)} media.class = Audio/Source }
    } }`;
}

const wantsMic = (c, rnnoise) => (c.denoise && !!rnnoise) || c.micClarity > 0 || c.micLevel;

function buildConf(id, name, dev, c, { rnnoise = null, hrtf = null } = {}) {
  const n = names(id);
  const mods = [];
  if (c.output && dev.sink) mods.push(outputModule(n, dev.sink, `${name} (OpenMHub)`, c, hrtf));
  if (c.sidetone > 0 && dev.sink && dev.source) mods.push(sidetoneModule(n, dev.source, dev.sink, `${name} retorno do microfone`, c));
  if (wantsMic(c, rnnoise) && dev.source) mods.push(micModule(n, dev.source, `${name} microfone (OpenMHub)`, c, rnnoise));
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
    const mic = wantsMic(c, this.rnnoise);
    const shape = JSON.stringify([c.output, !!hrtf, c.level, c.sidetone > 0, mic, c.denoise && !!this.rnnoise, c.micClarity > 0, c.micLevel, dev]);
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

  stopAll() {
    for (const cur of this.procs.values()) { this.restore(cur); cur.proc.kill(); }
    this.procs.clear();
  }
}

module.exports = { AudioManager, readCapped, buildConf, findDevice, outputParams, clean, names, EQ_HZ, DEFAULT_CONFIG, HRTF, LOUDNESS };
