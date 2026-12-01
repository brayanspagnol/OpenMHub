// Áudio do headset no Linux: o que o M HUB faz no driver de áudio do Windows (EQ, grave, brilho,
// retorno e limpeza do microfone) roda aqui num PipeWire à parte (`pipewire -c`), um por headset.
// Fechou o app ou tirou o headset: o processo morre e o som volta direto para o headset.
const { spawn, execFile, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const EQ_HZ = [20, 60, 100, 250, 500, 1000, 2000, 4000, 8000, 20000];
const EQ_RANGE = [-20, 20];
const RNNOISE = ['/usr/lib/ladspa/librnnoise_ladspa.so', '/usr/lib64/ladspa/librnnoise_ladspa.so',
  '/usr/lib/x86_64-linux-gnu/ladspa/librnnoise_ladspa.so', '/usr/local/lib/ladspa/librnnoise_ladspa.so'];
const DEFAULT_CONFIG = { output: false, eq: Array(10).fill(0), preset: 'default', bass: 0, bassHz: 200, brill: 0, sidetone: 0, denoise: false };

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 5000, maxBuffer: 32 << 20 }, (err, out) => resolve(err ? null : out));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

function clean(c = {}) {
  return {
    output: !!c.output,
    eq: EQ_HZ.map((_, i) => Math.round(num(c.eq?.[i], ...EQ_RANGE, 0))),
    preset: String(c.preset ?? 'default').slice(0, 40),
    bass: Math.round(num(c.bass, 0, 10, 0)),
    bassHz: Math.round(num(c.bassHz, 100, 400, 200) / 50) * 50,
    brill: Math.round(num(c.brill, 0, 10, 0)),
    sidetone: Math.round(num(c.sidetone, 0, 100, 0)),
    denoise: !!c.denoise,
  };
}

const slug = (id) => String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const names = (id) => {
  const s = `openmhub-${slug(id)}`;
  return { out: `${s}-eq`, outPlay: `${s}-eq-play`, st: `${s}-sidetone`, stPlay: `${s}-sidetone-play`, mic: `${s}-mic`, micCap: `${s}-mic-capture` };
};
const q = (s) => JSON.stringify(String(s)); // string SPA-JSON segura

// Ganhos ao vivo da cadeia de saída. O pré-ganho tira a folga dos reforços para não estourar.
function outputParams(c) {
  const bassDb = c.bass * 1.2;
  const brillDb = c.brill;
  const boost = Math.max(0, ...c.eq) + bassDb + brillDb;
  const params = {};
  for (const ch of ['l', 'r']) {
    c.eq.forEach((g, i) => { params[`eq${i}_${ch}:Gain`] = g; });
    params[`bass_${ch}:Freq`] = c.bassHz;
    params[`bass_${ch}:Gain`] = bassDb;
    params[`brill_${ch}:Gain`] = brillDb;
    params[`pre_${ch}:Mult`] = 10 ** (-boost / 20);
  }
  return params;
}

function outputModule(n, sink, desc, c) {
  const p = outputParams(c);
  const nodes = [];
  const links = [];
  for (const ch of ['l', 'r']) {
    nodes.push(`{ type = builtin name = pre_${ch} label = linear control = { "Mult" = ${p[`pre_${ch}:Mult`]} "Add" = 0.0 } }`);
    let prev = `pre_${ch}`;
    EQ_HZ.forEach((f, i) => {
      nodes.push(`{ type = builtin name = eq${i}_${ch} label = bq_peaking control = { "Freq" = ${f} "Q" = 1.0 "Gain" = ${c.eq[i]} } }`);
      links.push(`{ output = "${prev}:Out" input = "eq${i}_${ch}:In" }`);
      prev = `eq${i}_${ch}`;
    });
    nodes.push(`{ type = builtin name = bass_${ch} label = bq_lowshelf control = { "Freq" = ${c.bassHz} "Q" = 0.7 "Gain" = ${p[`bass_${ch}:Gain`]} } }`);
    nodes.push(`{ type = builtin name = brill_${ch} label = bq_highshelf control = { "Freq" = 6000 "Q" = 0.7 "Gain" = ${p[`brill_${ch}:Gain`]} } }`);
    links.push(`{ output = "${prev}:Out" input = "bass_${ch}:In" }`, `{ output = "bass_${ch}:Out" input = "brill_${ch}:In" }`);
  }
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = {
        nodes = [ ${nodes.join('\n          ')} ]
        links = [ ${links.join(' ')} ]
        inputs = [ "pre_l:In" "pre_r:In" ]
        outputs = [ "brill_l:Out" "brill_r:Out" ]
      }
      audio.channels = 2
      audio.position = [ FL FR ]
      capture.props = { node.name = ${q(n.out)} media.class = Audio/Sink }
      playback.props = { node.name = ${q(n.outPlay)} target.object = ${q(sink)} node.passive = true node.dont-reconnect = true node.dont-fallback = true node.dont-move = true stream.dont-remix = true }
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
      capture.props = { node.name = ${q(n.st)} target.object = ${q(source)} node.dont-reconnect = true node.dont-fallback = true node.dont-move = true }
      playback.props = { node.name = ${q(n.stPlay)} target.object = ${q(sink)} node.dont-reconnect = true node.dont-fallback = true node.dont-move = true }
    } }`;
}

// Microfone limpo: rnnoise (supressão de ruído por rede neural) numa fonte virtual.
function denoiseModule(n, source, desc, plugin) {
  return `{ name = libpipewire-module-filter-chain
    args = {
      node.description = ${q(desc)}
      media.name = ${q(desc)}
      filter.graph = { nodes = [ { type = ladspa name = rnnoise plugin = ${q(plugin)} label = noise_suppressor_mono control = { "VAD Threshold (%)" = 50.0 } } ] }
      audio.rate = 48000
      audio.channels = 1
      audio.position = [ MONO ]
      capture.props = { node.name = ${q(n.micCap)} target.object = ${q(source)} node.passive = true node.dont-reconnect = true node.dont-fallback = true node.dont-move = true }
      playback.props = { node.name = ${q(n.mic)} media.class = Audio/Source }
    } }`;
}

function buildConf(id, name, dev, c, rnnoise) {
  const n = names(id);
  const mods = [];
  if (c.output && dev.sink) mods.push(outputModule(n, dev.sink, `${name} (OpenMHub)`, c));
  if (c.sidetone > 0 && dev.sink && dev.source) mods.push(sidetoneModule(n, dev.source, dev.sink, `${name} retorno do microfone`, c));
  if (c.denoise && dev.source && rnnoise) mods.push(denoiseModule(n, dev.source, `${name} microfone (OpenMHub)`, rnnoise));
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

const nodeId = (dump, name) => dump.find((o) => o.type === 'PipeWire:Interface:Node' && o.info?.props?.['node.name'] === name)?.id ?? null;
function defaultNode(dump, kind) {
  const meta = dump.find((o) => o.type === 'PipeWire:Interface:Metadata' && o.props?.['metadata.name'] === 'default');
  return meta?.metadata?.find((m) => m.key === `default.audio.${kind}`)?.value?.name ?? null;
}

class AudioManager {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'audio.json');
    this.configs = {};
    this.procs = new Map(); // identity -> { proc, shape, dev }
    try { this.configs = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch { /* primeiro uso */ }
    this.rnnoise = RNNOISE.find((p) => fs.existsSync(p)) || null;
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.configs, null, 2));
  }

  async dump() {
    const out = await run('pw-dump', []);
    try { return out ? JSON.parse(out) : null; } catch { return null; }
  }

  async state({ identity, vid, pid }) {
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    const p = this.procs.get(identity);
    return { pipewire: !!dump, device: dev, config: clean(this.configs[identity] || DEFAULT_CONFIG), running: !!p, rnnoise: !!this.rnnoise, presets: null };
  }

  async set(h, config) {
    this.configs[h.identity] = clean(config);
    this.save();
    return this.apply(h);
  }

  // Liga, atualiza ao vivo ou reinicia o PipeWire do headset conforme a configuração.
  async apply({ identity, vid, pid, name }) {
    const c = clean(this.configs[identity] || DEFAULT_CONFIG);
    const dump = await this.dump();
    const dev = dump && findDevice(dump, vid, pid);
    if (!dev) { await this.stop(identity); return { ok: false, reason: dump ? 'no-device' : 'no-pipewire' }; }
    const shape = JSON.stringify([c.output, c.sidetone > 0, c.denoise && !!this.rnnoise, dev]);
    const cur = this.procs.get(identity);
    if (cur && cur.shape === shape && cur.proc.exitCode === null && cur.proc.signalCode === null) {
      await this.live(identity, c, dump);
      return { ok: true };
    }
    await this.stop(identity);
    const conf = buildConf(identity, name, dev, c, this.rnnoise);
    if (!conf) return { ok: true };
    const file = path.join(this.dir, `pipewire-${slug(identity)}.conf`);
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(file, conf);
    const proc = spawn('pipewire', ['-c', file], { stdio: 'ignore' });
    proc.on('error', () => {});
    // Ids do headset para devolver a saída/entrada padrão quando os efeitos saírem.
    const back = { sink: nodeId(dump, dev.sink), source: nodeId(dump, dev.source) };
    const entry = { proc, shape, back, made: {} };
    this.procs.set(identity, entry);
    const n = names(identity);
    if (c.output) entry.made.sink = await this.makeDefault(n.out);
    if (c.denoise && this.rnnoise) entry.made.source = await this.makeDefault(n.mic);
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
  }

  // A saída (e o microfone limpo) viram os padrões do sistema assim que aparecem.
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
      if (!entry.made[kind] || entry.back[kind] == null) continue;
      try { execFileSync('wpctl', ['set-default', String(entry.back[kind])], { timeout: 2000 }); } catch { /* headset já saiu */ }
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
    for (const h of present) if (this.configs[h.identity]) await this.apply(h).catch(() => {});
  }

  stopAll() {
    for (const cur of this.procs.values()) { this.restore(cur); cur.proc.kill(); }
    this.procs.clear();
  }
}

module.exports = { AudioManager, buildConf, findDevice, outputParams, clean, names, EQ_HZ, DEFAULT_CONFIG };
