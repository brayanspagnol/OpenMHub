# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is below 1.0.0, a minor release (0.x.0) may change behaviour or settings formats.

## [Unreleased]

## [0.8.2] - 2026-12-17

### Fixed

- V9 PRO by USB cable: the battery no longer shows a frozen 20%. Over the cable the headset always reports 20% even when full, so the app now shows only what the headset's own status says: charging, or full once it finishes.

## [0.8.1] - 2026-12-16

### Added

- V9 PRO by USB cable (0d8c:0343, the headset's own C-Media chip): battery, charging, firmware and the Audio tab. The udev rule covers this one product ID only, since 0d8c is used by many C-Media sound cards. The sound mode stored on the headset is hidden over the cable, because the headset does not answer that command there.

## [0.8.0] - 2026-12-07

### Added

- A5 V3 mouse, by cable or on its 2.4G receiver: battery, charging, firmware, DPI stages and the active stage, polling rate up to 8000 Hz, debounce, sleep and button remapping (mouse buttons, scroll, DPI, media, keys and shortcuts, with the same list of functions as the G3 V2). Every change is read back from the mouse before it shows as saved, and the mouse's original settings are kept before the first change. The protocol was ported from [mchose-linux](https://github.com/alexfrih/mchose-linux) (MIT). Profiles work too and keep the DPI stages, polling rate, debounce, sleep and buttons. Macros, lift-off distance and sensor options are not available on this mouse yet, and the 1K receiver (3837:100a) is untested.
- Quick profile switching from the tray: each device with profiles gets a submenu that lists them, with the active one checked. Picking one applies it the same way as the side panel, and "On the device" goes back to what is on the device.

### Changed

- The mouse screens now ask each mouse's driver what it supports, so a mouse only shows the options it has. Nothing changes on the G3 V2.

## [0.7.0] - 2026-12-07

### Added

- Headset overview as a sound desk: the headset picture sits inside the battery ring, with the connection, firmware and the sound mode stored on the headset right below it. Headphones, Microphone and Monitoring channels each have a volume fader, a mute button, a live level meter and the effects in use. A "Volume per app" card lists the apps playing right now with a volume slider for each, and the equalizer card shows the curve, the pre-gain and quick presets. Volumes and mute are the system's own (PipeWire), so they match the desktop's volume controls.

### Changed

- Audio tab presets are tiles with a small curve of each preset, a custom tile appears when you change the bands by hand, and the categories are a vertical switch. "Up to" for the bass boost is now a slider.
- Smoother screens: the Audio tab shows placeholders in its own shape while it loads and fades in, changing a setting updates only the panel instead of the whole window, and screen transitions are shorter and no longer cut off.

### Fixed

- Virtual 7.1 surround sounded muffled and hollow and quieter than stereo. A correction after the spatializer evens out the dummy-head ear resonance it adds, and the level now matches stereo.

## [0.6.0] - 2026-12-07

### Added

- Headset microphone noise reduction now works without extra packages: when rnnoise (`noise-suppression-for-voice`) is not installed, OpenMHub uses the WebRTC filter that ships with PipeWire, which also handles microphone levelling. When both are available you can pick the engine.
- Headset Audio tab: "Hold to compare" switches the sound to the headset without effects while you hold the button, "Test speakers" plays a short, quiet tone on each virtual 7.1 speaker, a live meter shows the microphone before and after cleaning with the background noise level, and "Record 5 s and play back" lets you hear your own microphone.

### Changed

- The headset Audio tab was redesigned: a status bar shows what is active, Sound and Microphone are separate views, the equalizer shows the resulting frequency curve and the automatic pre-gain while you drag the bands, presets are grouped into games and music, and the 7.1 surround card shows the virtual speakers around your head. Changing any sound effect turns the effects on.
- The sound mode stored on the headset moved to the Audio tab, so headsets without other on-board settings no longer have a Settings tab.
- The V9 PRO is now tested on real hardware: battery, firmware versions, sound mode and the Audio tab work.

### Fixed

- A battery between 20% and 49% was described as "about half full".
- Volume levelling reacts faster when loud sound follows a quiet passage (1 s window instead of 3 s).
- Microphone levelling, alone or with clarity, no longer clips when you start talking after a pause.

## [0.5.0] - 2026-12-01

### Added

- Updates from inside the app: OpenMHub looks for a new release on GitHub when it opens (at most once a day), shows a dot on the settings button, a notice on the home screen and one tray notification per version. When it was installed with `OpenMHub-Installer.run`, "Update now" downloads the new installer, checks it against the SHA-256 that GitHub publishes for the release, runs it and reopens the app on the new version. Installs from `.deb`, `.rpm`, pacman or the source code get the command to run instead.
- Settings: a "System" theme that follows the desktop's light or dark mode, an on/off switch for the low battery alert, a preview of that alert, links to the code, issues and version history, and the licenses.

### Changed

- The settings screen was redesigned: grouped options, icons that match each section and choices shown side by side instead of in a list. "Refresh interval" is now "Reading interval", so it is not confused with app updates.
- Animations: screens slide in and out when you move between them, the settings menu and the side-by-side choices slide to the new option, switches move with a spring, settings sections come in one after the other, and the home screen shows placeholder cards while it looks for devices.
- Secondary text is darker, so it is easier to read (it was below the 4.5:1 contrast ratio), and switches that are off are easier to tell apart from the background.

## [0.4.1] - 2026-12-01

### Changed

- The installer no longer stops when pacman cannot install `electron42` (for example on Arch Linux ARM or a mirror that is behind): it downloads the official Electron instead, checked by SHA-256.
- The README is now available in ten languages.

### Security

- The window only shows the app: dragging a link or a file onto it no longer navigates away, new windows are blocked, and WebHID and other permissions are only granted to the app itself. Before, a page loaded this way got the app's bridge and access to the MCHOSE devices.
- Imported profiles are checked before anything is written to the device: mouse settings must be in range, keys and keyboard blocks must be whole bytes of the right size, macros must have known actions, and an import cannot disable the left button. A crafted macro delay could also inject HTML into the macro editor.
- The installer no longer makes a file in the user's folder setuid root. On distributions where it downloads Electron, root checks the archive again and installs Electron in `/usr/local/lib/mhub-linux/electron`; uninstalling removes it.
- The install command in the README downloads to a private temporary file instead of a fixed path in `/tmp`.

### Fixed

- Two quick changes in a row (for example two keys remapped one after the other) could undo each other on the keyboard: writes to a device now run one at a time.
- Mouse: a periodic read could put an old DPI back into the app and the next change wrote it to the mouse; a change the mouse never acknowledged (out of range on 2.4G) was shown as saved; the polling-rate byte is now kept in range; clearing the DPI field no longer writes 200.
- Mouse: saving macros warns before erasing macros made in M HUB that the app cannot read.
- Macro editor: entering a name that is already taken did nothing.
- V9 TURBO+: its Audio tab failed, and with it plugged in the audio effects of every headset stopped following plug and unplug.
- Headsets: the firmware query is no longer repeated forever when the headset does not answer.
- Audio tab: a change that failed (for example the surround download) is shown back as it was; PipeWire processes left by a session that did not close cleanly are stopped at start.
- Keyboard profiles no longer re-read the whole keyboard on every screen refresh.
- Updating while the app is open in the tray now restarts it on the new version.
- Preferences and audio settings are written atomically.
- Deleting a macro that the device then refused to save no longer leaves the keys or buttons of the next macro running the deleted one: they are put back.
- Audio: when the effects stop, the default output and input go back to the device chosen before, by name, even if PipeWire renumbered it; a headset whose sound card appears a little after its HID interface is picked up; a failed start is reported instead of shown as working; a failed read can be retried from the tab.
- Installer: paths with spaces or quotes no longer break the launcher, the menu shortcut or the root commands; the downloaded Electron archive is removed even if the installer stops halfway; uninstalling also removes a start-up line with trailing spaces from the Hyprland config.
- The start-up entry follows `XDG_CONFIG_HOME`, like the uninstaller; the Hyprland config is written in one step, keeping dotfile links.
- Product pictures and the surround head model stop downloading as soon as they pass their size limit.
- The profile menu no longer piles up click listeners while it stays open; settings stored by an older version can no longer put invalid colours or values in the headset light and test pages.

## [0.4.0] - 2026-12-01

### Added

- Headset support, not yet tested on hardware: battery, charging, firmware and the onboard EQ preset for the V9, V9 PRO, G9 PRO, S9 PRO, X9, V9 TURBO and V9 TURBO+, plus auto power-off, prompt tone volume and factory reset on the V9 TURBO models. The udev rule now also covers the 291d dongle shared by several headsets.
- `tools/check-headset.mjs`, which checks the headset driver against a simulated headset.
- V9 PRO 2 and R9 headsets (3837:6011, 3837:6013), with the protocol M HUB uses for them: battery, charging, auto power-off with a "never" option, prompt tone volume, factory reset, firmware, and the 10-band EQ stored on the headset, with its 3 modes, their names, restore and starting curves. Untested on hardware.
- Lights on the S9 PRO, G9 PRO and X9 headsets: static, cycle, breathing and music, with the 7-colour palette and speed, sent the way M HUB sends them.
- The G9 wired headset (3837:8080), and the V9 TURBO on its cable and the V9 TURBO+ charging base, which are shown but not configured, as in M HUB.
- Audio tab on headsets: equalizer with M HUB's 10 bands and presets, bass boost, brilliance, hearing your own microphone and microphone noise reduction, run through PipeWire on this computer. They stop when OpenMHub closes or the headset is unplugged.
- Audio tab: voice, virtual 7.1 surround with the MIT KEMAR head model (downloaded once, SHA-256 checked), volume levelling capped at +6 dB, microphone clarity and microphone levelling.
- Lights on the V9 TURBO+ charging base (3837:6008), read back from the base.

### Changed

- The README uses the English names of the installer and tray buttons.
- The README is shorter; running from source, adding a device and making a release moved to `docs/DEVELOPMENT.md`.

### Fixed

- Headsets: battery and sound mode are only asked of the models and dongle versions that answer them (X9, G9 PRO with dongle 6+, V9 PRO with dongle 8+), as M HUB does.
- Headsets: factory reset is only offered on the V9 TURBO models, the only C-Media ones that accept it. The V9 TURBO on its cable (3837:6009) no longer gets settings it does not take.
- Headsets: the prompt tone volume is kept between 1 and 16.

## [0.3.2] - 2026-10-15

### Added

- The installer works on any glibc-based distribution: when `electron42` is not installed and there is no pacman, it downloads the official Electron 42 build, checks its SHA-256 checksum, and sets up its sandbox helper.
- `.deb` and `.rpm` packages for x86-64 and ARM64, with Electron included.
- AUR package `openmhub`.
- One-line install command in the README.

### Changed

- The release installer is now named `OpenMHub-Installer.run` in every release, so the latest one has a stable download link.
- The UT98 / G98 V2 keyboard over its cable is listed as supported: it uses the same protocol as the 2.4G dongle.

### Removed

- Flatpak packaging, the Flatpak CI workflow and the Flatpak-only code in the app. A Flathub release is not planned for now.

## [0.3.1] - 2026-09-29

### Added

- Spanish and French interface. The Language setting, tray, notifications, installer and desktop entries support all four languages.

## [0.3.0] - 2026-09-29

### Added

- Complete English interface, with a Language setting (Automatic, English, Português (Brasil)). The tray, notifications and installer follow the same language.

## [0.2.0] - 2026-09-29

### Changed

- Renamed to OpenMHub, with a new icon and titlebar that no longer use the MCHOSE logo, and a clearer "unofficial" note in Settings > Sobre. The launcher, preferences folder and window class stay `mhub-linux`.
- Product pictures are no longer bundled: they are downloaded from MCHOSE's CDN when first shown and cached in `~/.config/mhub-linux/device-images`. Offline, the generic icon is shown.

### Added

- Flatpak support: the app detects the sandbox, hides "Iniciar com o sistema" and shows the udev command to run on the host when no device is found.

## [0.1.0] - 2026-09-29

First public release.

### Added

- Home screen with one card per device: official product picture, colour variant, battery level, charging state and connection mode (wired or 2.4G), sleeping and offline states, in grid or list view.
- Device catalog with the official pictures and colours of 86 MCHOSE mice, keyboards and headsets, matched by HID product name or USB ID the same way M HUB does it, and `tools/fetch-device-assets.py` to rebuild it.
- MCHOSE G3 V2 mouse, wired and over its 2.4G receiver: button remapping, DPI stages, polling rate, debounce, LOD, sleep timer, Motion Sync, angle snapping, ripple control, scroll direction, macros and factory reset.
- MCHOSE UT98 / G98 V2 keyboard over its 2.4G dongle: lighting effects and per-key colour, key remapping on the normal, Fn and Fn2 layers, macros, sleep timer, Top Speed, Mac mode, Win lock and factory reset. Wired mode is implemented but not yet tested on hardware.
- Up to 6 local profiles per device, with JSON export and import.
- Keyboard and mouse test tools.
- Tray icon, low-battery and full-charge notifications, DPI and lock-key notifications, start with the system.
- Graphical installer (`MHUB-Linux-Installer.run`), Arch package, and a udev rule so the app runs without root.

[Unreleased]: https://github.com/brayanspagnol/OpenMHub/compare/v0.8.2...HEAD
[0.8.2]: https://github.com/brayanspagnol/OpenMHub/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/brayanspagnol/OpenMHub/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/brayanspagnol/OpenMHub/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/brayanspagnol/OpenMHub/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/brayanspagnol/OpenMHub/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/brayanspagnol/OpenMHub/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/brayanspagnol/OpenMHub/releases/tag/v0.1.0
