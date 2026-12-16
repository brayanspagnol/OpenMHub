<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="Logo d'OpenMHub">
  <h1>OpenMHub</h1>
  <p><strong>Un configurateur non officiel et open source pour les souris, claviers et casques MCHOSE sous Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Dernière version" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Plateforme : Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Écran d'accueil d'OpenMHub](docs/screenshots/home.png)

OpenMHub fait sous Linux ce que l'application officielle M HUB de MCHOSE fait sous Windows : il affiche la batterie et la connexion de chaque appareil, et modifie les réglages enregistrés dans l'appareil.

> **Non officiel : aucun lien avec MCHOSE, qui ne le sponsorise ni ne l'approuve.** MCHOSE et M HUB sont des marques de leur propriétaire. OpenMHub envoie les mêmes commandes HID que M HUB. Les mises à jour du firmware sont volontairement exclues : utilisez l'application officielle pour cela.

| Boutons de la souris | DPI de la souris |
|---|---|
| ![Réassignation des boutons](docs/screenshots/mouse-buttons.png) | ![Paliers de DPI](docs/screenshots/mouse-dpi.png) |
| **Vue d'ensemble de l'appareil** | **Éclairage du clavier** |
| ![Vue d'ensemble de la batterie et de la connexion](docs/screenshots/mouse-overview.png) | ![Effets lumineux](docs/screenshots/keyboard-lighting.png) |

## Fonctionnalités

- **Tous les appareils :** batterie, charge, état de veille, connexion filaire ou 2.4G, firmware et la photo officielle du produit. Comme avec M HUB, les appareils connectés en Bluetooth sont inaccessibles.
- **Souris :** réassignation des boutons, paliers de DPI, taux de rapport et réglages de performance, macros, réinitialisation d'usine.
- **Claviers :** éclairage et couleur par touche, réassignation des touches sur trois couches, macros, délai de mise en veille, Top Speed, mode Mac, verrouillage de la touche Win.
- **Casques :** mode audio, l'EQ enregistré dans le casque, éclairage, extinction automatique, volume des notifications sonores. Dans l'onglet Audio, via PipeWire : égaliseur 10 bandes avec les préréglages de M HUB, basses, brillance, voix, surround virtuel 7.1, normalisation du volume et, pour le micro, retour, clarté, normalisation et réduction du bruit.
- **Et aussi :** 6 profils par appareil avec export JSON, outils de test du clavier et de la souris, icône dans la zone de notification avec la batterie et des alertes de batterie faible, lancement au démarrage du système, thèmes clair et sombre.

L'application est disponible en anglais, en portugais du Brésil, en espagnol et en français.

## Appareils pris en charge

| Appareil | ID USB | État |
|---|---|---|
| Souris G3 V2 (câble et récepteur 2.4G) | 3837:418c, 3837:4245 | Complet |
| Souris A5 V3 (câble et récepteur 2.4G) | 3837:4022, 3837:100b, 3837:100a | DPI, taux d’interrogation, anti-rebond, veille et réassignation des boutons ; pas encore de macros ; récepteur 1K non testé |
| Clavier UT98 / G98 V2 (dongle 2.4G et câble) | 41e4:2004, 41e4:2203 | Complet |
| Casque X9 | 3837:6045 | Batterie et mode audio confirmés par un utilisateur ; éclairage non testé |
| Casque V9 PRO | 291d:385d, 0d8c:0343 | Batterie, firmware, mode sonore et onglet Audio testés |
| Casques G9 PRO, S9 PRO, V9 (même dongle que le V9 PRO) | 291d:385d | Non testé |
| Casques V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Non testé |
| Casques V9 PRO 2, R9 | 3837:6011, 3837:6013 | Non testé |
| Base de charge du V9 TURBO+ (éclairage) | 3837:6008 | Non testé |

Les autres appareils MCHOSE s'affichent avec leur photo, mais sans batterie ni réglages, tant que personne n'a ajouté de pilote. Si vous possédez un appareil non testé, ouvrez une issue pour indiquer ce qui fonctionne.

## Installation

Installation rapide sur toute distribution basée sur glibc (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 ou ARM :

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

L'installateur demande votre mot de passe pour installer une règle udev (pour que l'application fonctionne sans root) et, si besoin, Electron 42 : sur Arch depuis les dépôts, ailleurs la version officielle, vérifiée par SHA-256. Tout le reste va dans votre dossier personnel. Vous pouvez aussi télécharger `OpenMHub-Installer.run` depuis la [dernière version](../../releases/latest) et double-cliquer dessus. Pour mettre à jour, lancez un installateur plus récent ; pour désinstaller, relancez-le et cliquez sur « Uninstall ».

Debian, Ubuntu, Fedora et openSUSE peuvent utiliser les paquets `.deb` et `.rpm` de la [dernière version](../../releases/latest), qui incluent Electron :

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Ouvrez ensuite « OpenMHub » depuis le menu des applications, ou lancez `mhub-linux`. Quand vous fermez la fenêtre, l'application reste dans la zone de notification et la surveillance de la batterie continue ; la zone de notification nécessite un hôte StatusNotifierItem (`tray` de waybar, KDE ou une extension GNOME).

## Contribuer

Consultez [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (en anglais) pour lancer le projet depuis les sources, ajouter un appareil ou publier une version. Les changements sont listés dans [CHANGELOG.md](CHANGELOG.md).

La majeure partie du code a été écrite avec l'aide d'un assistant de programmation IA (Claude), sous la direction du mainteneur. Les protocoles des appareils viennent de l'étude du configurateur de MCHOSE lui-même. Merci de signaler tout ce qui semble incorrect.

## Licence

Le code source est sous [licence MIT](LICENSE). Elle ne couvre pas :

- **Photos des produits** © MCHOSE : non incluses ; l'application les télécharge depuis le CDN de MCHOSE et les met en cache, comme M HUB.
- **Polices MiSans** dans `app/renderer/assets/fonts/` © Xiaomi, sous la licence des polices MiSans.
- **Modèle de tête pour le surround** : MIT KEMAR (Bill Gardner et Keith Martin, MIT Media Lab, 1994), téléchargé depuis sofacoustics.org la première fois que le surround est activé.

Si vous êtes titulaire de droits et souhaitez qu'un de ces éléments soit retiré, ouvrez une issue.
