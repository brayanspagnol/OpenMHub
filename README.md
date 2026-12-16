<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="OpenMHub logo">
  <h1>OpenMHub</h1>
  <p><strong>An unofficial, open-source Linux configurator for MCHOSE mice, keyboards and headsets.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Platform: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><strong>English</strong> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![OpenMHub home screen](docs/screenshots/home.png)

OpenMHub does on Linux what MCHOSE's official M HUB app does on Windows: it shows each device's battery and connection, and changes the settings stored on the device.

> **Unofficial: not affiliated with, sponsored or endorsed by MCHOSE.** MCHOSE and M HUB are trademarks of their owner. OpenMHub sends the same HID commands as M HUB. Firmware updates are deliberately left out: use the official app for those.

| Mouse buttons | Mouse DPI |
|---|---|
| ![Button remapping](docs/screenshots/mouse-buttons.png) | ![DPI stages](docs/screenshots/mouse-dpi.png) |
| **Device overview** | **Keyboard lighting** |
| ![Battery and connection overview](docs/screenshots/mouse-overview.png) | ![Lighting effects](docs/screenshots/keyboard-lighting.png) |

## Features

- **All devices:** battery, charging, sleep state, wired or 2.4G connection, firmware, and the official product picture. Like M HUB, devices on Bluetooth cannot be reached.
- **Mice:** button remapping, DPI stages, polling rate and performance settings, macros, factory reset.
- **Keyboards:** lighting and per-key colour, key remapping on three layers, macros, sleep timer, Top Speed, Mac mode, Win lock.
- **Headsets:** sound mode, the EQ stored on the headset, lights, auto power-off, prompt volume. In the Audio tab, through PipeWire: 10-band equalizer with M HUB's presets, bass, brilliance, voice, virtual 7.1 surround, volume levelling, and microphone monitoring, clarity, levelling and noise reduction.
- **Also:** 6 profiles per device with JSON export, keyboard and mouse test tools, tray icon with battery and low-battery notifications, start with the system, light and dark themes.

The app is in English, Brazilian Portuguese, Spanish and French.

## Supported devices

| Device | USB ID | Status |
|---|---|---|
| G3 V2 mouse (cable and 2.4G receiver) | 3837:418c, 3837:4245 | Everything |
| A5 V3 mouse (cable and 2.4G receiver) | 3837:4022, 3837:100b, 3837:100a | DPI, polling rate, debounce, sleep and button remapping; no macros yet; 1K receiver untested |
| UT98 / G98 V2 keyboard (2.4G dongle and cable) | 41e4:2004, 41e4:2203 | Everything |
| X9 headset | 3837:6045 | Battery and sound mode confirmed by a user; lights untested |
| V9 PRO headset | 291d:385d, 0d8c:0343 | Battery, firmware, sound mode and the Audio tab tested |
| G9 PRO, S9 PRO, V9 headsets (same dongle as the V9 PRO) | 291d:385d | Untested |
| V9 TURBO, V9 TURBO+ headsets | 3837:600d, 3837:600a | Untested |
| V9 PRO 2, R9 headsets | 3837:6011, 3837:6013 | Untested |
| V9 TURBO+ charging base (lights) | 3837:6008 | Untested |

Other MCHOSE devices show up with their picture but without battery or settings until someone adds a driver. If you own an untested device, please open an issue saying what works.

## Install

Quick install, on any glibc-based distribution (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 or ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

It asks for your password to install a udev rule (so the app works without root) and, if needed, Electron 42: on Arch from the repositories, elsewhere the official build, checked by SHA-256. Everything else goes in your home folder. You can also download `OpenMHub-Installer.run` from the [latest release](../../releases/latest) and double-click it. To update, run a newer installer; to uninstall, run it again and click "Uninstall".

Debian, Ubuntu, Fedora and openSUSE can use the `.deb` and `.rpm` packages from the [latest release](../../releases/latest), which include Electron:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Then open "OpenMHub" from the application menu, or run `mhub-linux`. Closing the window keeps it in the tray, so battery monitoring keeps running; the tray needs a StatusNotifierItem host (waybar `tray`, KDE, or a GNOME extension).

## Contributing

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) to run from source, add a device or make a release. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

Most of the code was written with the help of an AI coding assistant (Claude), directed by the maintainer. The device protocols come from studying MCHOSE's own configurator. Please report anything that looks wrong.

## License

The source code is under the [MIT License](LICENSE). Not covered by it:

- **Product pictures** © MCHOSE: not bundled; the app downloads them from MCHOSE's CDN and caches them, as M HUB does.
- **MiSans fonts** in `app/renderer/assets/fonts/` © Xiaomi, under the MiSans font license.
- **Surround head model**: MIT KEMAR (Bill Gardner and Keith Martin, MIT Media Lab, 1994), downloaded from sofacoustics.org the first time surround is turned on.

If you are a rights holder and want any of them removed, please open an issue.
