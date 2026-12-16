<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="Logo di OpenMHub">
  <h1>OpenMHub</h1>
  <p><strong>Un configuratore non ufficiale e open source per mouse, tastiere e cuffie MCHOSE su Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Ultima versione" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="Licenza MIT" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Piattaforma: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <strong>Italiano</strong> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Schermata iniziale di OpenMHub](docs/screenshots/home.png)

OpenMHub fa su Linux quello che l'app ufficiale M HUB di MCHOSE fa su Windows: mostra la batteria e la connessione di ogni dispositivo e modifica le impostazioni salvate sul dispositivo stesso.

> **Non ufficiale: non affiliato a MCHOSE, né da essa sponsorizzato o approvato.** MCHOSE e M HUB sono marchi del rispettivo proprietario. OpenMHub invia gli stessi comandi HID di M HUB. Gli aggiornamenti del firmware sono esclusi di proposito: per quelli usa l'app ufficiale.

| Tasti del mouse | DPI del mouse |
|---|---|
| ![Rimappatura dei tasti](docs/screenshots/mouse-buttons.png) | ![Livelli DPI](docs/screenshots/mouse-dpi.png) |
| **Panoramica del dispositivo** | **Illuminazione della tastiera** |
| ![Panoramica di batteria e connessione](docs/screenshots/mouse-overview.png) | ![Effetti di luce](docs/screenshots/keyboard-lighting.png) |

## Funzionalità

- **Tutti i dispositivi:** batteria, ricarica, stato di sospensione, connessione via cavo o 2.4G, firmware e l'immagine ufficiale del prodotto. Come con M HUB, i dispositivi collegati via Bluetooth non sono raggiungibili.
- **Mouse:** rimappatura dei tasti, livelli DPI, frequenza di polling e impostazioni delle prestazioni, macro, ripristino alle impostazioni di fabbrica.
- **Tastiere:** illuminazione e colore per tasto, rimappatura dei tasti su tre livelli, macro, timer di sospensione, Top Speed, modalità Mac, blocco del tasto Win.
- **Cuffie:** modalità audio, l'EQ salvato nelle cuffie, luci, spegnimento automatico, volume degli avvisi sonori. Nella scheda Audio, tramite PipeWire: equalizzatore a 10 bande con i preset di M HUB, bassi, brillantezza, voce, surround virtuale 7.1, livellamento del volume e, per il microfono, monitoraggio, chiarezza, livellamento e riduzione del rumore.
- **Inoltre:** 6 profili per dispositivo con esportazione in JSON, strumenti di test per tastiera e mouse, icona nell'area di notifica con la batteria e avvisi di batteria scarica, avvio con il sistema, temi chiaro e scuro.

L'app è disponibile in inglese, portoghese brasiliano, spagnolo e francese.

## Dispositivi supportati

| Dispositivo | ID USB | Stato |
|---|---|---|
| Mouse G3 V2 (cavo e ricevitore 2.4G) | 3837:418c, 3837:4245 | Completo |
| Mouse A5 V3 (cavo e ricevitore 2.4G) | 3837:4022, 3837:100b, 3837:100a | DPI, frequenza di polling, debounce, sospensione e rimappatura dei tasti; macro non ancora disponibili; ricevitore 1K non testato |
| Tastiera UT98 / G98 V2 (dongle 2.4G e cavo) | 41e4:2004, 41e4:2203 | Completo |
| Cuffie X9 | 3837:6045 | Batteria e modalità audio confermate da un utente; luci da testare |
| Cuffie V9 PRO | 291d:385d, 0d8c:0343 | Batteria, firmware, modalità audio e scheda Audio testati |
| Cuffie G9 PRO, S9 PRO, V9 (stesso dongle delle V9 PRO) | 291d:385d | Da testare |
| Cuffie V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Da testare |
| Cuffie V9 PRO 2, R9 | 3837:6011, 3837:6013 | Da testare |
| Base di ricarica delle V9 TURBO+ (luci) | 3837:6008 | Da testare |

Gli altri dispositivi MCHOSE compaiono con la loro immagine, ma senza batteria né impostazioni, finché qualcuno non aggiunge un driver. Se hai un dispositivo ancora da testare, apri una issue indicando cosa funziona.

## Installazione

Installazione rapida su qualsiasi distribuzione basata su glibc (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 o ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

L'installer chiede la tua password per installare una regola udev (così l'app funziona senza root) e, se serve, Electron 42: su Arch dai repository, altrove la build ufficiale, verificata tramite SHA-256. Tutto il resto finisce nella tua cartella home. Puoi anche scaricare `OpenMHub-Installer.run` dalla [release più recente](../../releases/latest) e aprirlo con un doppio clic. Per aggiornare, esegui un installer più recente; per disinstallare, eseguilo di nuovo e fai clic su "Uninstall".

Debian, Ubuntu, Fedora e openSUSE possono usare i pacchetti `.deb` e `.rpm` della [release più recente](../../releases/latest), che includono già Electron:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Poi apri "OpenMHub" dal menu delle applicazioni oppure esegui `mhub-linux`. Quando chiudi la finestra, l'app resta nell'area di notifica e il monitoraggio della batteria continua; l'area di notifica richiede un host StatusNotifierItem (`tray` di waybar, KDE o un'estensione di GNOME).

## Contribuire

Consulta [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (in inglese) per eseguire dal codice sorgente, aggiungere un dispositivo o pubblicare una release. Le modifiche sono elencate in [CHANGELOG.md](CHANGELOG.md).

Gran parte del codice è stata scritta con l'aiuto di un assistente di programmazione basato su IA (Claude), sotto la guida del maintainer. I protocolli dei dispositivi derivano dallo studio del configuratore ufficiale di MCHOSE. Segnala qualsiasi cosa ti sembri sbagliata.

## Licenza

Il codice sorgente è rilasciato con [Licenza MIT](LICENSE). Non sono coperti dalla licenza:

- **Immagini dei prodotti** © MCHOSE: non incluse; l'app le scarica dalla CDN di MCHOSE e le salva in cache, come fa M HUB.
- **Font MiSans** in `app/renderer/assets/fonts/` © Xiaomi, sotto la licenza dei font MiSans.
- **Modello di testa per il surround**: MIT KEMAR (Bill Gardner e Keith Martin, MIT Media Lab, 1994), scaricato da sofacoustics.org la prima volta che si attiva il surround.

Se sei titolare di uno di questi diritti e vuoi che qualcosa venga rimosso, apri una issue.
