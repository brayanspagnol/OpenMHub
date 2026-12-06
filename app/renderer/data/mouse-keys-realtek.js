// Funções dos botões para os mouses RealTek (A5 V3), com os mesmos nomes da tabela do
// G3 V2 (data/mouse-keys.js), para reaproveitar as traduções fn.*. Só muda a codificação:
// no M HUB web (/mouse) cada função é { buttonType, buttonValue (24 bits, big-endian) },
// gravada com 0x12 0x52 e guardada assim no bloco de configuração:
//   1 mouse     botão: 01 esquerdo, 02 direito, 04 meio, 08 voltar, 10 avançar (byte 0);
//               rolagem: 00 02 00 para cima, 00 fe 00 para baixo
//   2 teclado   00 <uso HID> 00
//   3 mídia     <uso consumer> 00 00 (volume, mudo, tocar/pausar, faixas, parar)
//   5 DPI       01 trocar, 02 DPI +, 03 DPI -
//   8 sistema   07 <modificadores> <uso HID> (atalhos) ou 0c <uso consumer LE> (o resto)
//   9 desativar ff ff ff
// Ficam de fora as macros (tipo 4) e a troca de perfil (tipo 10).
import G3 from './mouse-keys.js';

export const RT = { mouse: 1, keyboard: 2, media: 3, dpi: 5, system: 8, disabled: 9 };
// Usos de mídia que o M HUB grava como tipo 3; os outros usos consumer vão como tipo 8.
const MEDIA = new Set([0xe9, 0xea, 0xe2, 0xcd, 0xb6, 0xb5, 0xb7]);

const fn = (name, type, code1, code2 = 0, code3 = 0) => ({ name, desc: '', type, code1, code2, code3 });

// Converte uma entrada do G3 V2; null quando não há equivalente.
function convert(k) {
  const { name, type, code1: a, code2: b } = k;
  if (type === 32) return a === 0 ? fn(name, RT.disabled, 0xff, 0xff, 0xff) : fn(name, RT.mouse, a);
  if (type === 33 && a === 56) return fn(name, RT.mouse, 0, b === 1 ? 0x02 : 0xfe);
  if (type === 33 && a === 85) return fn(name, RT.dpi, 1);
  if (type === 240) return fn(name, RT.dpi, b === 1 ? 2 : b === 2 ? 3 : 1);
  if (type === 48) return b === 0 && MEDIA.has(a) ? fn(name, RT.media, a) : fn(name, RT.system, 0x0c, a, b);
  if (type === 16) return a === 0 ? fn(name, RT.keyboard, 0, b) : fn(name, RT.system, 0x07, a, b);
  return null;
}

const table = {};
for (const [cat, groups] of Object.entries(G3)) {
  table[cat] = groups
    .map((g) => ({ ...g, keys: g.keys.map(convert).filter(Boolean) }))
    .filter((g) => g.keys.length);
}
export default table;

// Padrão de fábrica, na ordem dos botões da interface: esquerdo, direito, meio, voltar, avançar.
export const DEFAULT_KEYS = [0x01, 0x02, 0x04, 0x08, 0x10].map((m) => ({ type: RT.mouse, code1: m, code2: 0, code3: 0 }));
