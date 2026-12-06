import { GenericDriver } from './base.js';
import { G3V2Driver } from './g3v2.js';
import { RealtekMouseDriver } from './realtek.js';
import { SinowealthKeyboardDriver } from './sinowealth.js';
import { HeadsetDriver, McHeadsetDriver, DockDriver } from './headset.js';

const DRIVERS = [G3V2Driver, RealtekMouseDriver, SinowealthKeyboardDriver, McHeadsetDriver, DockDriver, HeadsetDriver];

// Recebe todas as interfaces HID de um aparelho físico e devolve o driver certo.
export function createDriver(devices) {
  // O nome do produto ajuda quando o mesmo receptor serve a mais de um modelo.
  const { vendorId, productId, productName } = devices[0];
  const D = DRIVERS.find((d) => d.match(vendorId, productId, productName));
  return D ? new D(devices) : new GenericDriver(devices);
}
