// Checks the RealTek mouse driver (A5 V3) against a fake HIDDevice that answers like the
// real mouse did on its 2.4G receiver. No hardware needed: node tools/check-realtek.mjs
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' } });
globalThis.document = { documentElement: {} };
const { RealtekMouseDriver } = await import('../app/renderer/drivers/realtek.js');
const { G3V2Driver } = await import('../app/renderer/drivers/g3v2.js');
const { default: RT_KEYS } = await import('../app/renderer/data/mouse-keys-realtek.js');
const { adapterFor } = await import('../app/renderer/profiles.js');

const fromHex = (s) => Uint8Array.from(s.trim().split(/\s+/), (x) => parseInt(x, 16));
// Replies read from a real A5 V3 (firmware 2.8.2.0) through its 8K receiver, already un-inverted.
const IDENTITY = fromHex('37 38 22 40 08 02 02 00 09 3a 00 41 00 00 00 00 00 00 00');
// Over the cable the same mouse reports link 0, "not connected" and charging.
const IDENTITY_WIRED = fromHex('37 38 22 40 08 02 02 00 00 3a 01 3a 00 00 00 00 00 00 00');
const VERSION = fromHex('07 32 2e 38 2e 32 2e 30 00 00 00 00 00 00 00 00 00 00 00');
const BLOCK = fromHex(`00 23 23 03 90 01 20 03 40 06 80 0c 00 19 90 65 06 82 08 03 00 00 00 00 10 00 00 00 20 00 00 00
  30 00 00 00 40 00 00 00 50 00 00 00 00 00 00 00 00 00 80 90 01 20 03 40 06 80 0c 00 19 90 65`);

function fakeMouse({ productId = 0x100b, productName = 'MCHOSE A5 V3', online = true } = {}) {
  const state = { block: Uint8Array.from(BLOCK), sleepyIdentity: true, wedged: false, dropRate: false, online };
  const log = [];
  let pending = null;
  const dev = {
    vendorId: 0x3837, productId, productName, opened: false, state, log,
    collections: [
      { usagePage: 0xff0b, usage: 0x0104 },
      { usagePage: 0xff01, usage: 0x01 },
    ],
    async open() { this.opened = true; },
    async close() { this.opened = false; },
    addEventListener() {},
    removeEventListener() {},
    async sendFeatureReport(id, data) {
      assert.ok(id === 0x11 || id === 0x12);
      assert.equal(data.length, id === 0x11 ? 20 : 64, 'feature reports are padded to the descriptor size');
      const body = Uint8Array.from(data, (b) => b ^ 0xff);
      if (id === 0x11) assert.equal(data[data.length - 1], 0xff, 'the padding goes out inverted');
      const cmd = body[0];
      log.push(`${id.toString(16)}:${cmd.toString(16)}`);
      let reply = new Uint8Array(LEN(id) - 1);
      if (id === 0x11 && cmd === 0x06) {
        // First identity after idle comes back zeroed, as on the real mouse.
        if (!state.sleepyIdentity) reply.set(productId === 0x4022 ? IDENTITY_WIRED : IDENTITY);
        if (!state.online) reply[8] = 0x01;   // receiver answers, mouse not connected
        state.sleepyIdentity = false;
      } else if (id === 0x11 && cmd === 0x04) reply.set(VERSION);
      else if (id === 0x11 && cmd === 0x41 && state.dropRate) {
        state.dropRate = false;   // seen on the real mouse: a rate change that never lands
        reply = null;
      } else if (id === 0x11 && cmd === 0x41) {
        state.block[1] = (body[1] << 4) | (state.block[1] & 0x0f);
        state.block[2] = (body[2] << 4) | (state.block[2] & 0x0f);
        reply = null;
      } else if (id === 0x12 && cmd === 0x52) {
        // buttonIndex, reserved, buttonType, buttonValue (24 bits, big-endian): kept as is in the block.
        const o = 20 + body[1] * 4;
        state.block.set([(body[1] << 4) | body[3], body[4], body[5], body[6]], o);
        reply = null;
      } else if (id === 0x11 && cmd === 0x58) { state.wedged = false; reply = null; }
      else if (id === 0x12 && cmd === 0x67) {
        if (state.wedged) reply = new Uint8Array(63);
        else reply.set(state.block);
      } else if (id === 0x12 && cmd === 0x57) {
        const next = body.slice(1, 64);
        // The mouse owns byte 3: it moves on its own whenever the active stage changes.
        if ((next[2] & 0x0f) !== (state.block[2] & 0x0f)) next[3] = state.block[3] ^ 0x02;
        else next[3] = state.block[3];
        state.block = next;
        reply = null;
      } else reply = null;
      pending = reply && { id, cmd, reply };
    },
    async receiveFeatureReport(id) {
      // Linux Chromium hands back the report id as the first byte.
      const out = new Uint8Array(LEN(id) + 1);
      out[0] = id;
      if (pending && pending.id === id) {
        out[1] = pending.cmd ^ 0xff;
        pending.reply.forEach((b, i) => { out[2 + i] = b ^ 0xff; });
        // An all-zero (un-inverted) reply means the channel went quiet: zero on the wire too.
        if (pending.reply.every((b) => b === 0) && pending.cmd === 0x67) out.fill(0, 2);
      }
      return new DataView(out.buffer);
    },
  };
  return dev;
}
const LEN = (id) => (id === 0x11 ? 20 : 64);

// Matching: the 8K and 1K receivers are shared with the A7 V2 Pro, so the name decides.
assert.ok(RealtekMouseDriver.match(0x3837, 0x100b, 'MCHOSE A5 V3'));
assert.ok(RealtekMouseDriver.match(0x3837, 0x100a, 'RealTek MCHOSE A5 V3'));
assert.ok(RealtekMouseDriver.match(0x3837, 0x4022, ''), 'wired, the PID alone is the A5 V3');
assert.ok(!RealtekMouseDriver.match(0x3837, 0x100b, 'MCHOSE A7 V2 Pro'));
assert.ok(!RealtekMouseDriver.match(0x3837, 0x4245, 'MCHOSE G3 V2'), 'the G3 V2 keeps its own driver');
assert.ok(!G3V2Driver.match(0x3837, 0x100b));

const dev = fakeMouse();
const drv = new RealtekMouseDriver([dev]);
assert.equal(drv.name, 'A5 V3');
assert.equal(drv.identity, 'mchose-a5-v3');
assert.equal(drv.isCable, false);
assert.deepEqual(drv.caps.rates, [125, 500, 1000, 2000, 4000, 8000]);
await drv.open();

let st = await drv.poll();
assert.equal(st.online, true);
assert.equal(st.mode, '2.4g');
assert.equal(st.battery, 58);
assert.equal(st.charging, false);
assert.equal(st.firmware, '2.8.2.0');
assert.deepEqual(st.config.dpis, [400, 800, 1600, 3200, 6400, 26000]);
assert.equal(st.config.dpiCount, 6);
assert.equal(st.config.dpiIndex, 3);
assert.equal(st.config.rateIdx, 2);
assert.equal(st.pollingRate, 1000);
assert.equal(st.config.debounce, 8);
assert.equal(st.config.sleep, 3);
assert.equal(st.dpi, 3200);
assert.equal(st.canWrite, true);

// DPI, stage, debounce and sleep go through one block write; Y follows X.
await drv.writeConfig({ dpis: [400, 800, 1600, 3200, 6400, 12000], dpiIndex: 1, debounce: 4, sleep: 10 });
assert.equal(drv.config.dpiIndex, 1);
assert.deepEqual(drv.config.dpis.slice(-1), [12000]);
assert.equal(dev.state.block[15], 0x2e, 'Y axis of stage 6 follows X');
assert.equal(dev.state.block[18], 4);
assert.equal(dev.state.block[19], 10);
assert.equal(dev.state.block[1] & 0x0f, 1, 'stage applies to both links');
assert.equal(dev.state.block[49], BLOCK[49], 'bytes the driver does not model survive');
assert.deepEqual([...dev.state.block.slice(20, 44)], [...BLOCK.slice(20, 44)], 'buttons are left alone');

// The original block is kept once, before the first write.
assert.equal(store.get('mc_realtek_original_mchose-a5-v3').split(' ').length, 63);
assert.equal(store.get('mc_realtek_original_mchose-a5-v3').slice(0, 8), '00 23 23');

// Report rate goes through 0x11 0x41 and only moves the link in use.
await drv.writeConfig({ rateIdx: 5 });
assert.equal(dev.state.block[2] >> 4, 5);
assert.equal(dev.state.block[1] >> 4, 2, 'the wired rate is untouched');
st = await drv.poll();
assert.equal(st.pollingRate, 8000);

// A rate command the mouse drops is sent again before giving up.
dev.state.dropRate = true;
await drv.writeConfig({ rateIdx: 2 });
assert.equal(dev.state.block[2] >> 4, 2);
assert.equal(dev.log.filter((x) => x === '11:41').length, 3);

// Values out of range are clamped, never sent raw.
await drv.writeConfig({ dpis: [50, 800, 1600, 3200, 6400, 99999], debounce: 200 });
assert.deepEqual(drv.config.dpis, [200, 800, 1600, 3200, 6400, 26000]);
assert.equal(drv.config.debounce, 30);

// A wedged long channel answers zeros until the profile is selected again.
dev.state.wedged = true;
const c = await drv.readConfig();
assert.ok(c && c.dpis[1] === 800);
assert.ok(dev.log.includes('11:58'), 'profile re-selected to unwedge the channel');

// Receiver plugged in, mouse off: offline, no settings.
const off = new RealtekMouseDriver([fakeMouse({ online: false })]);
await off.open();
st = await off.poll();
assert.equal(st.online, false);
assert.equal(st.config, undefined);

// Button functions: the G3 V2 table converted to the values M HUB's /mouse page sends.
const fnByName = Object.fromEntries(Object.values(RT_KEYS).flat().flatMap((g) => g.keys).map((k) => [k.name, [k.type, k.code1, k.code2, k.code3]]));
assert.deepEqual(fnByName.leftButton, [1, 0x01, 0, 0]);
assert.deepEqual(fnByName.forward, [1, 0x10, 0, 0]);
assert.deepEqual(fnByName.backward, [1, 0x08, 0, 0]);
assert.deepEqual(fnByName.scrollUp, [1, 0, 0x02, 0]);
assert.deepEqual(fnByName.scrollDown, [1, 0, 0xfe, 0]);
assert.deepEqual(fnByName.volumeUp, [3, 0xe9, 0, 0]);
assert.deepEqual(fnByName.screenBrightnessUp, [8, 0x0c, 0x6f, 0]);
assert.deepEqual(fnByName.copy, [8, 0x07, 0x01, 0x06]);
assert.deepEqual(fnByName['DPI +'], [5, 2, 0, 0]);
assert.deepEqual(fnByName.dpiSwitch, [5, 1, 0, 0]);
assert.deepEqual(fnByName.forbidden, [9, 0xff, 0xff, 0xff]);
assert.deepEqual(fnByName.A, [2, 0, 0x04, 0]);
assert.ok(!('macros' in RT_KEYS) || RT_KEYS.macros.length === 0);

// Buttons read from the block, in screen order (left, right, middle, back, forward).
const kdev = fakeMouse();
const kdrv = new RealtekMouseDriver([kdev]);
await kdrv.open();
st = await kdrv.poll();
assert.deepEqual(st.keys.map((k) => k.code1), [0x01, 0x02, 0x04, 0x08, 0x10], 'untouched buttons show their default');

// Remap forward (screen 4, mouse index 3) to Volume + and back (screen 3) to Copy.
const keys = st.keys.map((k) => ({ ...k }));
keys[4] = { type: 3, code1: 0xe9, code2: 0, code3: 0 };
keys[3] = { type: 8, code1: 0x07, code2: 0x01, code3: 0x06 };
await kdrv.writeKeys(keys);
assert.deepEqual([...kdev.state.block.slice(32, 36)], [0x33, 0xe9, 0, 0], 'forward is mouse index 3');
assert.deepEqual([...kdev.state.block.slice(36, 40)], [0x48, 0x07, 0x01, 0x06], 'back is mouse index 4');
assert.deepEqual([...kdev.state.block.slice(20, 32)], [...BLOCK.slice(20, 32)], 'other buttons untouched');
assert.equal(kdev.log.filter((x) => x === '12:52').length, 2, 'only the changed buttons are written');
assert.deepEqual(kdrv.keys[4], keys[4]);

// A later config write keeps the buttons.
await kdrv.writeConfig({ debounce: 5 });
assert.deepEqual([...kdev.state.block.slice(32, 36)], [0x33, 0xe9, 0, 0]);

// Back to defaults: written as type 0, like M HUB's reset.
await kdrv.writeKeys(kdrv.caps.defaultKeys.map((k) => ({ ...k })));
assert.deepEqual([...kdev.state.block.slice(20, 44)], [...BLOCK.slice(20, 44)]);
assert.deepEqual(kdrv.keys.map((k) => k.code1), [0x01, 0x02, 0x04, 0x08, 0x10]);

// Over the cable (3837:4022): online even though the link byte says "not connected",
// charging, and the rate moves the wired half of byte 1.
const wdev = fakeMouse({ productId: 0x4022, productName: 'MCHOSE A5 V3' });
const wdrv = new RealtekMouseDriver([wdev]);
assert.equal(wdrv.isCable, true);
await wdrv.open();
st = await wdrv.poll();
assert.equal(st.online, true);
assert.equal(st.mode, 'wired');
assert.equal(st.charging, true);
assert.equal(st.battery, 58);
await wdrv.writeConfig({ rateIdx: 3 });
assert.equal(wdev.state.block[1] >> 4, 3);
assert.equal(wdev.state.block[2] >> 4, 2, 'the 2.4G rate is untouched');

// App profiles: a snapshot is valid, applying one writes only what differs, and imports are checked.
const pdev = fakeMouse();
const pdrv = new RealtekMouseDriver([pdev]);
await pdrv.open();
await pdrv.poll();
const ad = adapterFor(pdrv);
assert.ok(ad && ad.ready(), 'the A5 V3 has app profiles');
const snap = ad.snapshot();
assert.deepEqual(Object.keys(snap.config), pdrv.caps.profileFields);
assert.equal(snap.macros, undefined);
assert.ok(ad.valid(snap));
pdev.log.length = 0;
await ad.apply(structuredClone(snap));
assert.ok(!pdev.log.includes('12:57') && !pdev.log.includes('12:52'), 'the same profile writes nothing');
const other = structuredClone(snap);
other.config.dpis[0] = 1200;
other.keys[4] = { type: 3, code1: 0xe9, code2: 0, code3: 0 };
await ad.apply(other);
assert.equal(pdev.state.block[4] | (pdev.state.block[5] << 8), 1200);
assert.deepEqual([...pdev.state.block.slice(32, 36)], [0x33, 0xe9, 0, 0]);
const bad = (fn) => { const d = structuredClone(snap); fn(d); return ad.valid(d); };
assert.equal(bad((d) => { d.config.rateIdx = 6; }), false, 'rate outside the list');
assert.equal(bad((d) => { d.config.dpis[0] = 100; }), false, 'DPI below 200');
assert.equal(bad((d) => { d.config.debounce = 31; }), false, 'debounce above 30');
assert.equal(bad((d) => { d.keys[2] = { type: 4, code1: 0, code2: 0, code3: 0 }; }), false, 'macros are not offered');
assert.equal(bad((d) => { d.keys[0] = { type: 3, code1: 0xe9, code2: 0, code3: 0 }; }), false, 'left button must click');
assert.equal(bad((d) => { d.macros = []; }), false, 'no macros in an A5 V3 profile');

// The G3 V2 keeps the capabilities its screens had before.
const g3 = new G3V2Driver([{ vendorId: 0x3837, productId: 0x4245, productName: 'MCHOSE G3 V2', collections: [] }]);
assert.deepEqual(g3.caps.rates, [125, 250, 500, 1000]);
assert.equal(g3.caps.keys, true);
assert.equal(g3.caps.rateOnCable, false);
assert.deepEqual(g3.caps.sensor, { angleSnap: 1, ripple: 16, motionSync: 32 });

console.log('realtek: ok');
