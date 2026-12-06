// Perfis locais, como o M HUB (/gmouse): até 6 perfis por aparelho no localStorage.
// O primeiro item da lista (fixo) é a configuração que já está no aparelho; os perfis são cópias.
// Cada tipo de aparelho tem um adaptador: { kind, model, storageKey, snapshot(drv), apply(drv, data), same(a, b) }.
import { getMacros, itemsToActions } from './views/macros.js';
import { MACRO_MAX } from './drivers/g3v2.js';
import { t } from './i18n.js';

export const MAX_PROFILES = 6;
export const NAME_MAX = 24;

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const eqJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameBytes = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

/* ---------- Armazenamento ---------- */
// Formato salvo: lista de perfis { name, active, ...dados }. Nenhum ativo = vale o do aparelho.
export function loadProfiles(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string').slice(0, MAX_PROFILES) : [];
  } catch { return []; }
}

export function saveProfiles(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* sem armazenamento */ }
}

export const activeIndex = (list) => list.findIndex((p) => p.active);

// "Nome", "Nome(1)", "Nome(2)"... como o M HUB faz ao importar.
export function uniqueName(list, base, skip = -1) {
  let name = base, n = 1;
  while (list.some((p, i) => i !== skip && p.name === name)) name = `${base}(${n++})`;
  return name;
}

export function nextName(list) {
  let n = list.length + 1;
  while (list.some((p) => p.name === t('pf.nameN', { n }))) n++;
  return t('pf.nameN', { n });
}

// Separa os dados do perfil (sem nome e marca de ativo).
export function profileData(p) {
  const { name: _n, active: _a, ...data } = p;
  return data;
}

/* ---------- Exportar e importar ---------- */
const safeFile = (s) => String(s).replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').trim() || t('pf.file');

// Arquivo igual ao do M HUB: { deviceModel, profileData }.
export function exportProfile(model, profile) {
  const { active: _a, ...profileData } = profile;
  const text = JSON.stringify({ deviceModel: model, profileData }, null, 2);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFile(profile.name) + '.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function readJsonFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { try { resolve(JSON.parse(r.result)); } catch { reject(new Error(t('pf.badJson'))); } };
    r.onerror = () => reject(new Error(t('pf.readFail')));
    r.readAsText(file, 'UTF-8');
  });
}

// Confere o arquivo e devolve o perfil novo (ainda não salvo). Erros no idioma da interface.
export function parseImport(obj, adapter, list) {
  if (!obj || typeof obj !== 'object' || !obj.deviceModel || !obj.profileData) throw new Error(t('pf.badFile'));
  if (obj.deviceModel !== adapter.model) throw new Error(t('pf.otherDevice', { model: obj.deviceModel }));
  if (list.length >= MAX_PROFILES) throw new Error(t('pf.limitImport', { max: MAX_PROFILES }));
  const data = profileData(obj.profileData);
  if (!adapter.valid(data)) throw new Error(t('pf.incomplete'));
  const base = String(obj.profileData.name || t('pf.importedName')).slice(0, NAME_MAX);
  return { name: uniqueName(list, base), active: false, ...clone(data) };
}

/* ---------- Adaptador do mouse ---------- */
// Campos da configuração que vão no perfil: o G3 V2 usa a lista abaixo; outro mouse declara a sua em caps.profileFields.
const CONFIG_FIELDS = ['rateIdx', 'dpiCount', 'dpiIndex', 'dpis', 'scroll', 'lod', 'sensor', 'debounce', 'sleep', 'highspeed', 'angle'];
const fieldsOf = (drv) => drv.caps?.profileFields || CONFIG_FIELDS;
const pickConfig = (c, fields = CONFIG_FIELDS) => Object.fromEntries(fields.map((k) => [k, k === 'dpis' ? [...c.dpis] : c[k]]));
const pickKeys = (keys) => keys.map((k) => ({ type: k.type, code1: k.code1, code2: k.code2, code3: k.code3 }));
const macroKey = (drv) => `mhub.macros.${drv.identity || drv.productId}`;

// Um perfil importado vai direto para o flash do aparelho: tudo é conferido antes (inteiros nas faixas que o aparelho aceita).
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const byte = (v) => int(v, 0, 255);
// Clique esquerdo de fábrica do mouse (no G3 V2, tipo 32 código 1).
const leftClick = (drv) => drv.caps?.defaultKeys?.[0] || { type: 32, code1: 1 };
const isLeftClick = (k, drv) => k?.type === leftClick(drv).type && k?.code1 === leftClick(drv).code1;
const ITEM_OK = {
  key: (x) => byte(x.code) && typeof x.down === 'boolean',
  mouse: (x) => byte(x.btn) && typeof x.down === 'boolean',
  wheel: (x) => typeof x.up === 'boolean',
  delay: (x) => int(x.ms, 1, 16000),
};
const validMacros = (list) => list === undefined || (Array.isArray(list) && list.length <= MACRO_MAX && list.every((m) =>
  m && typeof m.name === 'string' && m.name.length <= 20 && byte(m.type) && Array.isArray(m.items)
  && m.items.every((x) => x && Object.hasOwn(ITEM_OK, x.t) && ITEM_OK[x.t](x))));
// Mouse sem macros (caps.macros falso) só aceita funções da tabela do driver: nada de tipo que o aparelho não conhece.
const inTable = (k, drv) => Object.values(drv.caps.keyTable).some((groups) => groups.some((g) => g.keys.some((x) =>
  x.type === k.type && x.code1 === k.code1 && x.code2 === k.code2 && x.code3 === k.code3)));
function validMouse(d, drv) {
  const c = d.config;
  const range = drv.model?.dpi || { min: 50, max: 50000 };
  const fields = fieldsOf(drv);
  const rateMax = (drv.caps?.rates?.length || 4) - 1;
  const debounceMax = drv.caps?.profileFields ? drv.caps.debounceMax : 255;
  const strict = drv.caps?.macros === false;
  return !!c && int(c.rateIdx, 0, rateMax) && int(c.dpiCount, 1, 6) && int(c.dpiIndex, 0, c.dpiCount - 1)
    && Array.isArray(c.dpis) && c.dpis.length >= 1 && c.dpis.length <= 6 && c.dpis.every((v) => int(v, range.min, range.max))
    && fields.filter((k) => !['rateIdx', 'dpiCount', 'dpiIndex', 'dpis'].includes(k)).every((k) => byte(c[k]))
    && int(c.debounce, 0, debounceMax)
    && Array.isArray(d.keys) && d.keys.length === 5 && d.keys.every((k) => k && ['type', 'code1', 'code2', 'code3'].every((f) => byte(k[f])))
    && (!strict || d.keys.every((k) => inTable(k, drv)))
    // O botão esquerdo só pode deixar de clicar se já estava assim no aparelho (a interface pede confirmação para isso).
    && (isLeftClick(d.keys[0], drv) || JSON.stringify(pickKeys([d.keys[0]])[0]) === JSON.stringify(pickKeys(drv.keys || [])[0]))
    && (strict ? d.macros === undefined : validMacros(d.macros));
}
const sameShape = (a, ref) => Array.isArray(a) && Array.isArray(ref) && a.length === ref.length && a.every(byte);

const mouseAdapter = (drv) => ({
  kind: 'mouse',
  model: drv.name,
  storageKey: `mc_mouse_profiles_${drv.identity || drv.productId}`,
  ready: () => !!(drv.config && drv.keys),
  snapshot() {
    if (!drv.config || !drv.keys) return null;
    const data = { config: pickConfig(drv.config, fieldsOf(drv)), keys: pickKeys(drv.keys) };
    // Macros só entram quando todas têm conteúdo conhecido (as do mouse não podem ser relidas).
    const macros = drv.caps?.macros === false ? [] : getMacros(drv);
    if (macros.length && !macros.some((m) => m.unknown)) data.macros = clone(macros);
    return data;
  },
  valid: (d) => validMouse(d, drv),
  same: (a, b) => eqJson(a.config, b.config) && eqJson(a.keys, b.keys) && (!a.macros || !b.macros || eqJson(a.macros, b.macros)),
  // Grava só o que difere e confere lendo de volta.
  async apply(data) {
    if (data.macros && !eqJson(data.macros, getMacros(drv)) && drv.writeMacros) {
      await drv.writeMacros(data.macros.map((m) => ({ type: m.type, actions: itemsToActions(m.items || []) })));
      const local = getMacros(drv);
      local.splice(0, local.length, ...clone(data.macros));
      try { localStorage.setItem(macroKey(drv), JSON.stringify(local)); } catch { /* sem armazenamento */ }
    }
    const cur = await drv.readConfig();
    if (!cur) throw new Error(t('pf.mouseNoReply'));
    if (!eqJson(pickConfig(cur, fieldsOf(drv)), data.config)) await drv.writeConfig(clone(data.config));
    const keys = await drv.readKeys();
    if (!keys || !eqJson(pickKeys(keys), data.keys)) await drv.writeKeys(clone(data.keys));
    const backC = await drv.readConfig();
    const backK = await drv.readKeys();
    if (!backC || !eqJson(pickConfig(backC, fieldsOf(drv)), data.config)) throw new Error(t('pf.mouseNoConfig'));
    if (!backK || !eqJson(pickKeys(backK), data.keys)) throw new Error(t('pf.mouseNoKeys'));
  },
});

/* ---------- Adaptador do teclado (Sinowealth) ---------- */
// Se o driver tiver exportConfig/importConfig, usa; senão guarda as estruturas cruas
// (desempenho, luz, teclas das 2 camadas, cor por tecla) e regrava com os métodos do driver.
const rawOf = (drv) => (drv.perfRaw && drv.lightRaw && drv.keysRaw?.[0] && drv.keysRaw?.[1] && drv.diyRaw
  ? { perf: [...drv.perfRaw], light: [...drv.lightRaw], keys: { 0: [...drv.keysRaw[0]], 1: [...drv.keysRaw[1]] }, diy: [...drv.diyRaw] }
  : null);

// Troca a cópia do driver pela do perfil e chama o método de gravação sem mudanças:
// ele grava a estrutura inteira e confere lendo de volta. Se falhar, desfaz a troca.
async function writeRawPart(drv, prop, layer, bytes, write) {
  const holder = layer == null ? drv : drv.keysRaw;
  const slot = layer == null ? prop : layer;
  const old = holder[slot];
  holder[slot] = [...bytes];
  try { await write(); } catch (err) { holder[slot] = old; throw err; }
}

const keyboardAdapter = (drv) => ({
  kind: 'keyboard',
  model: drv.model || drv.name,
  storageKey: `mc_kb_profiles_${drv.identity || drv.productId}`,
  ready: () => !!drv.kb,
  async snapshot() {
    if (!drv.kb) return null;
    if (typeof drv.exportConfig === 'function') {
      const cfg = await drv.exportConfig();
      if (cfg) return { format: 'driver', config: clone(cfg) };
    }
    const raw = rawOf(drv);
    return raw && { format: 'raw', ...raw };
  },
  // O formato do driver é conferido byte a byte pelo importConfig; o cru tem de ter o tamanho dos blocos lidos do teclado.
  valid: (d) => (d.format === 'driver' ? !!d.config
    : d.format === 'raw' && sameShape(d.perf, drv.perfRaw) && sameShape(d.light, drv.lightRaw) && sameShape(d.diy, drv.diyRaw)
      && sameShape(d.keys?.[0], drv.keysRaw?.[0]) && sameShape(d.keys?.[1], drv.keysRaw?.[1])),
  same: (a, b) => eqJson(a, b),
  async apply(data) {
    if (!drv.kb) throw new Error(t('pf.kbNotRead'));
    if (data.format === 'driver') {
      if (typeof drv.importConfig !== 'function') throw new Error(t('pf.kbFormat'));
      await drv.importConfig(clone(data.config));
      return;
    }
    // Só regrava a estrutura que difere (perfil idêntico = nada é gravado).
    if (!sameBytes(drv.perfRaw, data.perf)) await writeRawPart(drv, 'perfRaw', null, data.perf, () => drv.writePerformance({}));
    if (!sameBytes(drv.lightRaw, data.light)) {
      // writeLightColor grava o bloco inteiro; a cor do efeito 1 vai igual à do perfil.
      await writeRawPart(drv, 'lightRaw', null, data.light, () => drv.writeLightColor(1, data.light.slice(21, 24)));
    }
    for (const layer of [0, 1]) {
      if (!sameBytes(drv.keysRaw?.[layer], data.keys[layer])) await writeRawPart(drv, 'keysRaw', layer, data.keys[layer], () => drv.writeKeys({}, layer));
    }
    if (!sameBytes(drv.diyRaw, data.diy)) await writeRawPart(drv, 'diyRaw', null, data.diy, () => drv.writeDiy({}));
  },
});

export function adapterFor(drv) {
  // Perfis do mouse guardam botões e config no formato do G3 V2: só para quem declara suporte.
  if (drv.kind === 'mouse' && typeof drv.writeConfig === 'function' && drv.caps?.profiles !== false) return mouseAdapter(drv);
  if (drv.kind === 'keyboard' && typeof drv.writePerformance === 'function') return keyboardAdapter(drv);
  return null;
}
