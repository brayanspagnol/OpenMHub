// Ícones em traço fino (1.5px), no estilo do iconfont do M HUB.
const P = {
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/>',
  gear: '<path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><circle cx="12" cy="12" r="3.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  min: '<path d="M5 12h14"/>',
  max: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20H4z"/><path d="M10 20v-5h4v5"/>',
  devices: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M6 10h1M9 10h1M12 10h1M6 13h7"/><rect x="17" y="8" width="4" height="8" rx="2"/>',
  settings2: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  keymap: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12M9 4.5l10.5 10.5"/>',
  dpi: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><path d="M12 9l2 3-2 3-2-3z"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9.2a3.8 3.8 0 0 1 0 5.6M18 6.8a7.3 7.3 0 0 1 0 10.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  orbit: '<circle cx="12" cy="12" r="2.6"/><path d="M5 12a7 7 0 0 1 14 0M19 12a7 7 0 0 1-14 0" stroke-dasharray="2.2 2.6"/><circle cx="5" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/><circle cx="12" cy="5" r="1.3"/>',
  level: '<path d="M3 12h2l2-5 3 10 3-12 3 9 2-4h3"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
  perf: '<path d="M6 4v16M12 4v16M18 4v16"/><path d="M4 9h4M10 15h4M16 7h4"/>',
  others: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
  light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  wired: '<path d="M7 4h10v7H7z"/><path d="M9 4v3M15 4v3"/><path d="M5 11h14v3a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z"/><path d="M12 18v3"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.2a9.5 9.5 0 0 1 13 0"/><path d="M8.6 15.4a5 5 0 0 1 6.8 0"/><circle cx="12" cy="18.6" r=".9" fill="currentColor"/>',
  bluetooth: '<path d="M7 7l10 10-5 4V3l5 4L7 17"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  list: '<rect x="4" y="5" width="16" height="5.5" rx="1.5"/><rect x="4" y="13.5" width="16" height="5.5" rx="1.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  upgrade: '<circle cx="12" cy="12" r="9"/><path d="M12 16.5v-9M8.5 11 12 7.5l3.5 3.5"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  update: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v8M8.5 12.5 12 16l3.5-3.5"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  bug: '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M12 8V4.5M3.5 13H7M17 13h3.5M4.5 18.5 7.5 17M19.5 18.5 16.5 17M4.5 8.5l3 1.5M19.5 8.5l-3 1.5"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  shield: '<path d="M12 3 19 6v5.5c0 4.3-3 7.7-7 9.5-4-1.8-7-5.2-7-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4"/>',
  package: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.2v.3"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  offline: '<path d="M2.5 9a14 14 0 0 1 5-3M11 4.1a14 14 0 0 1 10.5 4.9"/><path d="M8.6 15.4a5 5 0 0 1 6.8 0"/><path d="M3 3l18 18"/>',
};

export function icon(name) {
  return `<svg class="i" viewBox="0 0 24 24">${P[name] || ''}</svg>`;
}

// Bateria desenhada com o nível real preenchido.
// Bateria em pé, como no M HUB atual, com o nível real preenchido de baixo para cima.
export function batteryIcon(pct, charging) {
  const h = Math.max(0, Math.min(100, pct ?? 0)) / 100 * 13;
  const fill = charging
    ? '<path d="M12.8 9 10.4 12.6h3.2L11.2 16.2" stroke-width="1.5"/>'
    : `<rect x="9" y="${(19 - h).toFixed(1)}" width="6" height="${h.toFixed(1)}" rx=".6" fill="currentColor" stroke="none"/>`;
  return `<svg class="i" viewBox="0 0 24 24"><rect x="7" y="4.5" width="10" height="16.5" rx="1.8"/><path d="M10 2.5h4"/>${fill}</svg>`;
}

