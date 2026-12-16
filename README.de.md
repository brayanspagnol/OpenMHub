<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="OpenMHub-Logo">
  <h1>OpenMHub</h1>
  <p><strong>Ein inoffizielles Open-Source-Konfigurationstool für MCHOSE-Mäuse, -Tastaturen und -Headsets unter Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Neueste Version" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="MIT-Lizenz" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Plattform: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <strong>Deutsch</strong> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Startbildschirm von OpenMHub](docs/screenshots/home.png)

OpenMHub macht unter Linux, was die offizielle App M HUB von MCHOSE unter Windows macht: Es zeigt Akkustand und Verbindung jedes Geräts an und ändert die Einstellungen, die auf dem Gerät gespeichert sind.

> **Inoffiziell: weder mit MCHOSE verbunden noch von MCHOSE gesponsert oder unterstützt.** MCHOSE und M HUB sind Marken ihres Inhabers. OpenMHub sendet dieselben HID-Befehle wie M HUB. Firmware-Updates sind bewusst nicht enthalten: Verwenden Sie dafür die offizielle App.

| Maustasten | Maus-DPI |
|---|---|
| ![Tastenbelegung](docs/screenshots/mouse-buttons.png) | ![DPI-Stufen](docs/screenshots/mouse-dpi.png) |
| **Geräteübersicht** | **Tastaturbeleuchtung** |
| ![Übersicht über Akku und Verbindung](docs/screenshots/mouse-overview.png) | ![Lichteffekte](docs/screenshots/keyboard-lighting.png) |

## Funktionen

- **Alle Geräte:** Akkustand, Ladezustand, Ruhezustand, Verbindung per Kabel oder 2.4G, Firmware und das offizielle Produktbild. Wie bei M HUB sind Geräte über Bluetooth nicht erreichbar.
- **Mäuse:** Tastenbelegung, DPI-Stufen, Polling-Rate und Leistungseinstellungen, Makros, Zurücksetzen auf Werkseinstellungen.
- **Tastaturen:** Beleuchtung und Farbe pro Taste, Tastenbelegung auf drei Ebenen, Makros, Ruhezustands-Timer, Top Speed, Mac-Modus, Win-Sperre.
- **Headsets:** Soundmodus, der auf dem Headset gespeicherte EQ, Beleuchtung, automatische Abschaltung, Lautstärke der Hinweistöne. Im Tab Audio, über PipeWire: 10-Band-Equalizer mit den Presets von M HUB, Bass, Brillanz, Stimme, virtueller 7.1-Surround, Lautstärkeausgleich sowie für das Mikrofon Mithören, Klarheit, Pegelausgleich und Rauschunterdrückung.
- **Außerdem:** 6 Profile pro Gerät mit JSON-Export, Testwerkzeuge für Tastatur und Maus, Tray-Symbol mit Akkustand und Warnung bei niedrigem Akku, Autostart mit dem System, helles und dunkles Design.

Die App ist auf Englisch, brasilianischem Portugiesisch, Spanisch und Französisch verfügbar.

## Unterstützte Geräte

| Gerät | USB-ID | Status |
|---|---|---|
| Maus G3 V2 (Kabel und 2.4G-Empfänger) | 3837:418c, 3837:4245 | Vollständig |
| Maus A5 V3 (Kabel und 2.4G-Empfänger) | 3837:4022, 3837:100b, 3837:100a | DPI, Abfragerate, Entprellung, Ruhezustand und Tastenbelegung; noch keine Makros; 1K-Empfänger ungetestet |
| Tastatur UT98 / G98 V2 (2.4G-Dongle und Kabel) | 41e4:2004, 41e4:2203 | Vollständig |
| Headset X9 | 3837:6045 | Akku und Soundmodus von einem Nutzer bestätigt; Beleuchtung ungetestet |
| Headset V9 PRO | 291d:385d, 0d8c:0343 | Akku, Firmware, Klangmodus und Audio-Tab getestet |
| Headsets G9 PRO, S9 PRO, V9 (gleicher Dongle wie beim V9 PRO) | 291d:385d | Ungetestet |
| Headsets V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Ungetestet |
| Headsets V9 PRO 2, R9 | 3837:6011, 3837:6013 | Ungetestet |
| Ladestation des V9 TURBO+ (Beleuchtung) | 3837:6008 | Ungetestet |

Andere MCHOSE-Geräte erscheinen mit ihrem Bild, aber ohne Akkustand und Einstellungen, bis jemand einen Treiber ergänzt. Wenn Sie ein ungetestetes Gerät besitzen, eröffnen Sie bitte ein Issue und schreiben Sie, was funktioniert.

## Installation

Schnellinstallation auf jeder glibc-basierten Distribution (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 oder ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

Das Installationsprogramm fragt nach Ihrem Passwort, um eine udev-Regel zu installieren (damit die App ohne Root-Rechte läuft) und bei Bedarf Electron 42: unter Arch aus den Paketquellen, sonst den offiziellen Build, per SHA-256 geprüft. Alles andere landet in Ihrem Home-Verzeichnis. Sie können `OpenMHub-Installer.run` auch aus dem [neuesten Release](../../releases/latest) herunterladen und per Doppelklick starten. Zum Aktualisieren führen Sie ein neueres Installationsprogramm aus; zum Deinstallieren führen Sie es erneut aus und klicken auf „Uninstall“.

Debian, Ubuntu, Fedora und openSUSE können die `.deb`- und `.rpm`-Pakete aus dem [neuesten Release](../../releases/latest) verwenden, die Electron bereits enthalten:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Öffnen Sie danach „OpenMHub“ über das Anwendungsmenü oder starten Sie `mhub-linux`. Beim Schließen des Fensters bleibt die App im Tray, sodass die Akkuüberwachung weiterläuft; der Tray braucht einen StatusNotifierItem-Host (`tray` von waybar, KDE oder eine GNOME-Erweiterung).

## Mitwirken

In [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (auf Englisch) steht, wie Sie das Projekt aus dem Quellcode starten, ein Gerät hinzufügen oder ein Release erstellen. Änderungen stehen im [CHANGELOG.md](CHANGELOG.md).

Der Großteil des Codes wurde mit Hilfe eines KI-Programmierassistenten (Claude) unter Anleitung des Maintainers geschrieben. Die Geräteprotokolle stammen aus der Untersuchung des Konfigurationstools von MCHOSE selbst. Bitte melden Sie alles, was falsch aussieht.

## Lizenz

Der Quellcode steht unter der [MIT-Lizenz](LICENSE). Nicht davon abgedeckt sind:

- **Produktbilder** © MCHOSE: nicht enthalten; die App lädt sie wie M HUB vom CDN von MCHOSE herunter und speichert sie im Cache.
- **MiSans-Schriften** in `app/renderer/assets/fonts/` © Xiaomi, unter der MiSans-Schriftlizenz.
- **Kopfmodell für den Surround**: MIT KEMAR (Bill Gardner und Keith Martin, MIT Media Lab, 1994), wird beim ersten Einschalten des Surrounds von sofacoustics.org heruntergeladen.

Wenn Sie Rechteinhaber sind und möchten, dass etwas davon entfernt wird, eröffnen Sie bitte ein Issue.
