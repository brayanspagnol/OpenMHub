# Development

The app is plain JavaScript on Electron: no build step and no npm dependencies. You only need `electron42`.

```sh
git clone https://github.com/brayanspagnol/OpenMHub.git
cd OpenMHub
sudo cp udev/70-mhub-linux.rules /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger
./mhub-linux            # run from the checkout, nothing is installed
```

- `./install.sh` installs from the checkout with the same layout as the installer (`--gui` opens the installer window, `--help` lists the options). `./uninstall.sh` removes it.
- Only one copy runs at a time. If the installed app is open, `./mhub-linux` just brings it to the front: quit it from the tray first.
- F12 opens DevTools. Settings > debug mode shows the raw HID responses.
- `MHUB_UPDATE_FROM=0.4.0 ./mhub-linux` makes the app believe it is that version, to see the update notice. Running from the checkout never installs updates; it only shows `git pull`.
- Checks: `node tools/check-i18n.mjs` (every language has every key) `node tools/check-headset.mjs` (headset driver against a simulated headset) and `node tools/check-realtek.mjs` (A5 V3 mouse driver against a simulated mouse, using replies read from a real one).

## Project layout

| Path | What it is |
|---|---|
| `app/main.js` | Electron main process: window, WebHID permissions, tray, notifications, preferences, and the `mhub-img://` protocol that downloads and caches product pictures |
| `app/audio.js` | Headset audio effects: one `pipewire -c` filter-chain process per headset |
| `app/updater.js` | Updates from the app: checks the latest GitHub release and, for installer installs, downloads `OpenMHub-Installer.run`, checks its SHA-256 and runs it |
| `app/preload.js` | The `window.mhub` bridge between the UI and the main process |
| `app/renderer/app.js` | Screens (home, device page, settings) and device polling |
| `app/renderer/drivers/` | One driver per protocol: `g3v2.js` (G3 V2 mouse), `realtek.js` (A5 V3 mouse), `sinowealth.js` (UT98 / G98 V2 keyboard), `headset.js` (headsets and the V9 TURBO+ base), `base.js` (shared HID request/response code) |
| `app/renderer/views/` | Device tabs and the settings screen (`settings.js`) |
| `app/renderer/data/` | Tables taken from M HUB: mouse button functions (`mouse-keys.js` for the G3 V2, converted to the A5 V3's encoding in `mouse-keys-realtek.js`), the UT98 key layout and the device catalog |
| `app/renderer/i18n/` | Interface texts in English, Brazilian Portuguese, Spanish and French |
| `tools/fetch-device-assets.py` | Rebuilds the device catalog from M HUB's web app: `uv run --with pillow tools/fetch-device-assets.py` |
| `udev/`, `install.sh`, `uninstall.sh`, `packaging/` | udev rule, install scripts, GTK installer, desktop entry, PKGBUILD, AUR package, `nfpm.yaml` and `build-installer.sh` |

Files the app writes: preferences in `~/.config/mhub-linux/prefs.json`, product pictures in `~/.config/mhub-linux/device-images/`, headset audio settings in `~/.config/mhub-linux/audio/`, the update state and the installer log in `~/.config/mhub-linux/update/`, and the surround head model in `~/.local/share/mhub-linux/hrtf/`.

## Adding a device

1. Grant access: add its USB vendor and product ID to `udev/70-mhub-linux.rules` and to `VENDORS` in `app/main.js`.
2. Add a driver in `app/renderer/drivers/` that extends `HidDriver` from `base.js`. `match(vendorId, productId)` claims the device; `poll()` returns `{ online, battery, charging, mode }`, which alone gives the device its card, battery and tray entry.
3. Register it in `app/renderer/drivers/index.js`, then add settings once the status works.

M HUB groups devices into a few protocol families, so each family needs one driver, not one per model:

- **Mice:** FRK (G3, G3 V2, G7, A7e), RY (M7, L7, A7, K7) and NDK (A5 V3, A7 V3, K7 V2, G3 V3). The A5 V3 answers the same feature-report protocol as the RY mice (inverted payloads on reports `0x11` and `0x12`), which `realtek.js` speaks.
- A mouse driver sets `caps` to say which options its screens show: the polling rates, DPI range and factory defaults, the button function table and default buttons, and whether it has macros, sensor options, lift-off distance, scroll direction, profiles and a receiver firmware. `g3v2.js` and `realtek.js` are the two examples.
- **Keyboards:** BY, the Sinowealth boards (K99, G98, G87, X75, UT98…), and CZ, the magnetic Ace, Jet and Mix boards.
- **Headsets:** C-Media (S9 PRO, G9 PRO, V9, V9 PRO, X9, G9 wired), V9 TURBO, and MC (V9 PRO 2, R9). All three are in `headset.js`.

## Translations

A new language needs a dictionary in `app/renderer/i18n/` (registered in `app/renderer/i18n.js`), the tray texts in `app/main.js`, and the installer texts in `install.sh` and `packaging/installer.py`. `node tools/check-i18n.mjs` checks that no key is missing.

## Releases

The project follows [Semantic Versioning](https://semver.org/). The version lives only in `app/package.json`; the PKGBUILD, the installer and the app read it from there.

1. Set the new version in `app/package.json` and move the `Unreleased` entries in `CHANGELOG.md` under it, with the date.
2. Commit, tag and push: `git tag -a v0.4.0 -m "v0.4.0" && git push --follow-tags`.
3. Run `packaging/build-installer.sh` and attach `dist/OpenMHub-Installer.run` and the `.deb` and `.rpm` packages to the GitHub release for the tag. Keep those file names: the app updates itself from `OpenMHub-Installer.run`, and points `.deb` and `.rpm` installs to their package. The `.deb` and `.rpm` need [nfpm](https://nfpm.goreleaser.com) and download Electron.
4. Set `pkgver` and the `sha256sums` of the tag's source tarball in `packaging/aur/PKGBUILD`. To publish on the AUR, regenerate `.SRCINFO` with `makepkg --printsrcinfo > .SRCINFO` and push both files to `ssh://aur@aur.archlinux.org/openmhub.git`.
