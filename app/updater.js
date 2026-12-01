// Atualização pelo próprio app.
// Procura a última release no GitHub. Na instalação feita pelo OpenMHub-Installer.run, baixa o
// instalador novo, confere o SHA-256 que o GitHub publica para o arquivo e roda ele: o instalador
// fecha o app, instala por cima e abre de novo (MHUB_UPDATE_SHOW: com a janela à vista).
// Pacotes do sistema (.deb, .rpm, pacman) e o código-fonte só recebem o aviso e o comando.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO_PAGE = 'https://github.com/brayanspagnol/OpenMHub';
const API = 'https://api.github.com/repos/brayanspagnol/OpenMHub/releases/latest';
const RUN = 'OpenMHub-Installer.run';
const RUN_MAX = 64 << 20; // o instalador tem ~15 MB
const DAY = 24 * 3600 * 1000;
const BUSY = new Set(['checking', 'downloading', 'verifying', 'installing']);

// "0.4.10" é mais nova que "0.4.9".
function newer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

// Como este OpenMHub foi instalado decide como ele se atualiza.
function installKind(appPath, env = process.env, exists = fs.existsSync) {
  const data = env.XDG_DATA_HOME || path.join(env.HOME || '', '.local', 'share');
  if (env.MHUB_LAUNCHER && path.resolve(appPath) === path.join(data, 'mhub-linux', 'app')) return 'installer';
  if (exists(path.join(appPath, '..', '.git'))) return 'source';
  if (path.resolve(appPath) === '/usr/lib/mhub-linux/app') {
    if (exists('/var/lib/dpkg/info/openmhub.list')) return 'deb';
    // Os pacotes .deb e .rpm trazem o Electron; o do pacman usa o electron42 do sistema.
    return exists('/usr/lib/mhub-linux/electron') ? 'rpm' : 'pacman';
  }
  return 'other';
}

// Itens de lista das notas da release, só texto (a interface escapa ao mostrar): a primeira frase
// de cada um, cortada numa palavra se passar de 200 caracteres.
function notesOf(body) {
  return String(body || '').split('\n').filter((l) => /^- /.test(l)).slice(0, 4).map((l) => {
    const text = l.slice(2).replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
    const first = /^.{20,}?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
    return first.length > 200 ? `${first.slice(0, 199).replace(/\s+\S*$/, '')}…` : first;
  });
}

// Arquivo da release com o SHA-256 que o GitHub calcula. Sem ele, nada é baixado.
function assetOf(release, version, name) {
  const a = (Array.isArray(release.assets) ? release.assets : []).find((x) => x && x.name === name);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(a?.digest || ''))?.[1];
  const url = String(a?.browser_download_url || '');
  if (!a || !sha256 || !url.startsWith(`${REPO_PAGE}/releases/download/v${version}/`)) return null;
  return { name, url, size: Number(a.size) || 0, sha256 };
}

function parseRelease(r) {
  const version = String(r?.tag_name || '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Object.assign(new Error('release sem versão'), { code: 'release' });
  const deb = process.arch === 'arm64' ? 'arm64' : 'amd64';
  const rpm = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
  return {
    version,
    published: String(r.published_at || ''),
    page: `${REPO_PAGE}/releases/tag/v${version}`,
    notes: notesOf(r.body),
    run: assetOf(r, version, RUN),
    deb: assetOf(r, version, `openmhub_${version}_${deb}.deb`),
    rpm: assetOf(r, version, `openmhub-${version}-1.${rpm}.rpm`),
  };
}

class Updater {
  // fetch: o net.fetch do Electron (usa o proxy do sistema); os testes passam o fetch do Node.
  constructor({ dir, version, appPath, fetch, onChange = () => {} }) {
    this.dir = dir;
    this.file = path.join(dir, 'state.json');
    this.version = version;
    this.kind = installKind(appPath);
    this.fetch = fetch;
    this.onChange = onChange;
    this.saved = { checkedAt: 0, latest: null, notified: '', dismissed: '' };
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.saved = {
        checkedAt: Number(s.checkedAt) || 0,
        latest: s.latest && /^\d+\.\d+\.\d+$/.test(s.latest.version) ? s.latest : null,
        notified: String(s.notified || ''),
        dismissed: String(s.dismissed || ''),
      };
    } catch { /* primeira vez */ }
    this.phase = 'idle'; // idle | checking | downloading | verifying | installing | restart | error
    this.error = null; // { code, detail }
    this.received = 0;
    this.total = 0;
    this.abort = null;
    // Instaladores de uma atualização anterior: o app novo já está rodando.
    try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.run')) fs.rmSync(path.join(dir, f), { force: true }); } catch { /* sem pasta */ }
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }

  available() {
    const l = this.saved.latest;
    return l && newer(l.version, this.version) ? l : null;
  }

  state() {
    const l = this.available();
    const pkg = l && (this.kind === 'deb' ? l.deb : this.kind === 'rpm' ? l.rpm : null);
    const command = !l ? ''
      : this.kind === 'deb' && pkg ? `sudo apt install ./${pkg.name}`
        : this.kind === 'rpm' && pkg ? `sudo dnf install ./${pkg.name}`
          : this.kind === 'source' ? 'git pull' : '';
    return {
      current: this.version,
      kind: this.kind,
      phase: this.phase,
      error: this.error,
      received: this.received,
      total: this.total,
      checkedAt: this.saved.checkedAt,
      available: !!l,
      latest: l ? { version: l.version, published: l.published, page: l.page, notes: l.notes, size: l.run?.size || 0 } : null,
      canInstall: !!(l && this.kind === 'installer' && l.run),
      command,
      pkgUrl: pkg?.url || '',
      pkgName: pkg?.name || '',
      dismissed: !!l && this.saved.dismissed === l.version,
    };
  }

  emit() { this.onChange(this.state()); }

  due() { return Date.now() - this.saved.checkedAt > DAY; }

  fail(err) {
    const code = err?.code || 'network'; // sem código: rede fora, DNS, tempo esgotado
    this.phase = 'error';
    this.error = { code, detail: String(err?.detail ?? '') };
  }

  // quiet: a consulta automática não mostra erro de rede na tela.
  async check({ quiet = false } = {}) {
    if (BUSY.has(this.phase)) return this.state();
    this.phase = 'checking';
    this.error = null;
    this.emit();
    try {
      const res = await this.fetch(API, { headers: { accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http', detail: res.status });
      this.saved.latest = parseRelease(await res.json());
      this.saved.checkedAt = Date.now();
      this.save();
      this.phase = 'idle';
    } catch (err) {
      if (quiet) this.phase = 'idle'; else this.fail(err);
    }
    this.emit();
    return this.state();
  }

  dismiss() {
    const l = this.available();
    if (!l) return;
    this.saved.dismissed = l.version;
    this.save();
    this.emit();
  }

  // Versão ainda não avisada pela bandeja; marca como avisada.
  takeNotice() {
    const l = this.available();
    if (!l || this.saved.notified === l.version) return null;
    this.saved.notified = l.version;
    this.save();
    return l.version;
  }

  async install() {
    const l = this.available();
    if (!l || this.kind !== 'installer' || !l.run || BUSY.has(this.phase)) return this.state();
    const run = l.run;
    this.phase = 'downloading';
    this.error = null;
    this.received = 0;
    this.total = run.size;
    this.abort = new AbortController();
    this.emit();
    try {
      const res = await this.fetch(run.url, { cache: 'no-store', signal: this.abort.signal });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http', detail: res.status });
      const hash = crypto.createHash('sha256');
      const parts = [];
      let shown = 0;
      for await (const chunk of res.body) {
        this.received += chunk.length;
        if (this.received > RUN_MAX) throw Object.assign(new Error('grande demais'), { code: 'size' });
        hash.update(chunk);
        parts.push(Buffer.from(chunk));
        if (Date.now() - shown > 150) { shown = Date.now(); this.emit(); }
      }
      this.phase = 'verifying';
      this.emit();
      if (hash.digest('hex') !== run.sha256) throw Object.assign(new Error('SHA-256 diferente'), { code: 'hash' });
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      const file = path.join(this.dir, `OpenMHub-Installer-${l.version}.run`);
      fs.writeFileSync(file, Buffer.concat(parts), { mode: 0o700 });
      this.phase = 'installing';
      this.emit();
      this.launch(file);
    } catch (err) {
      if (err?.name === 'AbortError') { this.phase = 'idle'; this.received = 0; } else this.fail(err);
      this.emit();
    } finally {
      this.abort = null;
    }
    return this.state();
  }

  cancel() { if (this.phase === 'downloading') this.abort?.abort(); }

  // O instalador roda solto: quando ele fecha o app, continua sozinho e abre o app novo.
  launch(file) {
    const logFile = path.join(this.dir, 'install.log');
    const log = fs.openSync(logFile, 'w', 0o600);
    const env = { ...process.env, MHUB_UPDATE_SHOW: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    let child;
    try {
      child = spawn('sh', [file, '--yes'], { detached: true, stdio: ['ignore', log, log], env, cwd: this.dir });
    } finally {
      fs.closeSync(log);
    }
    child.on('error', (err) => { this.fail({ code: 'installer', detail: err.message }); this.emit(); });
    // Se o instalador terminar e este app ainda estiver vivo, ele não chegou a trocar o app
    // (senha cancelada, erro) ou trocou sem conseguir fechar o app: reiniciar resolve.
    child.on('exit', (code) => {
      if (code === 0) this.phase = 'restart';
      else this.fail({ code: 'installer', detail: code ?? 'sinal' });
      this.emit();
    });
    child.unref();
  }
}

module.exports = { Updater, newer, installKind, parseRelease, REPO_PAGE };
