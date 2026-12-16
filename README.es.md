<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="Logotipo de OpenMHub">
  <h1>OpenMHub</h1>
  <p><strong>Un configurador no oficial y de código abierto para ratones, teclados y auriculares MCHOSE en Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Última versión" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Plataforma: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <strong>Español</strong> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Pantalla de inicio de OpenMHub](docs/screenshots/home.png)

OpenMHub hace en Linux lo que la aplicación oficial M HUB de MCHOSE hace en Windows: muestra la batería y la conexión de cada dispositivo y cambia los ajustes guardados en el propio dispositivo.

> **No oficial: sin vínculo, patrocinio ni aprobación de MCHOSE.** MCHOSE y M HUB son marcas de su propietario. OpenMHub envía los mismos comandos HID que M HUB. Las actualizaciones de firmware se dejaron fuera a propósito: para eso, usa la aplicación oficial.

| Botones del ratón | DPI del ratón |
|---|---|
| ![Reasignación de botones](docs/screenshots/mouse-buttons.png) | ![Niveles de DPI](docs/screenshots/mouse-dpi.png) |
| **Vista general del dispositivo** | **Iluminación del teclado** |
| ![Resumen de batería y conexión](docs/screenshots/mouse-overview.png) | ![Efectos de iluminación](docs/screenshots/keyboard-lighting.png) |

## Funciones

- **Todos los dispositivos:** batería, carga, estado de reposo, conexión por cable o 2.4G, firmware y la imagen oficial del producto. Igual que con M HUB, no se puede acceder a los dispositivos conectados por Bluetooth.
- **Ratones:** reasignación de botones, niveles de DPI, tasa de sondeo y ajustes de rendimiento, macros, restablecimiento de fábrica.
- **Teclados:** iluminación y color por tecla, reasignación de teclas en tres capas, macros, temporizador de reposo, Top Speed, modo Mac, bloqueo de la tecla Win.
- **Auriculares:** modo de sonido, el EQ guardado en los auriculares, luces, apagado automático, volumen de los avisos. En la pestaña Audio, a través de PipeWire: ecualizador de 10 bandas con los preajustes de M HUB, graves, brillo, voz, sonido envolvente virtual 7.1, nivelación del volumen y, para el micrófono, monitoreo, claridad, nivelación y reducción de ruido.
- **Además:** 6 perfiles por dispositivo con exportación a JSON, herramientas de prueba de teclado y ratón, icono en la bandeja del sistema con la batería y avisos de batería baja, inicio con el sistema, temas claro y oscuro.

La aplicación está en inglés, portugués de Brasil, español y francés.

## Dispositivos compatibles

| Dispositivo | ID USB | Estado |
|---|---|---|
| Ratón G3 V2 (cable y receptor 2.4G) | 3837:418c, 3837:4245 | Completo |
| Ratón A5 V3 (cable y receptor 2.4G) | 3837:4022, 3837:100b, 3837:100a | DPI, tasa de sondeo, debounce, suspensión y reasignación de botones; aún sin macros; receptor 1K sin probar |
| Teclado UT98 / G98 V2 (dongle 2.4G y cable) | 41e4:2004, 41e4:2203 | Completo |
| Auriculares X9 | 3837:6045 | Batería y modo de sonido confirmados por un usuario; luces sin probar |
| Auriculares V9 PRO | 291d:385d, 0d8c:0343 | Batería, firmware, modo de sonido y pestaña Audio probados |
| Auriculares G9 PRO, S9 PRO, V9 (mismo dongle que el V9 PRO) | 291d:385d | Sin probar |
| Auriculares V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Sin probar |
| Auriculares V9 PRO 2, R9 | 3837:6011, 3837:6013 | Sin probar |
| Base de carga de los V9 TURBO+ (luces) | 3837:6008 | Sin probar |

Otros dispositivos MCHOSE aparecen con su imagen, pero sin batería ni ajustes, hasta que alguien agregue un controlador. Si tienes un dispositivo sin probar, abre un issue contando qué funciona.

## Instalación

Instalación rápida en cualquier distribución basada en glibc (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 o ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

El instalador pide tu contraseña para instalar una regla udev (para que la aplicación funcione sin root) y, si hace falta, Electron 42: en Arch desde los repositorios, en las demás la compilación oficial, verificada con SHA-256. Todo lo demás va en tu carpeta personal. También puedes descargar `OpenMHub-Installer.run` desde la [última versión](../../releases/latest) y abrirlo con doble clic. Para actualizar, ejecuta un instalador más reciente; para desinstalar, ejecútalo de nuevo y haz clic en "Uninstall".

Debian, Ubuntu, Fedora y openSUSE pueden usar los paquetes `.deb` y `.rpm` de la [última versión](../../releases/latest), que ya incluyen Electron:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Después abre "OpenMHub" desde el menú de aplicaciones o ejecuta `mhub-linux`. Al cerrar la ventana, la aplicación queda en la bandeja y el monitoreo de la batería sigue funcionando; la bandeja necesita un host de StatusNotifierItem (`tray` de waybar, KDE o una extensión de GNOME).

## Contribuir

Consulta [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (en inglés) para ejecutar desde el código fuente, agregar un dispositivo o publicar una versión. Los cambios se registran en [CHANGELOG.md](CHANGELOG.md).

La mayor parte del código se escribió con la ayuda de un asistente de programación con IA (Claude), dirigido por el mantenedor. Los protocolos de los dispositivos provienen del estudio del propio configurador de MCHOSE. Si algo parece incorrecto, avísanos.

## Licencia

El código fuente está bajo la [Licencia MIT](LICENSE). Quedan fuera de ella:

- **Imágenes de los productos** © MCHOSE: no se incluyen; la aplicación las descarga de la CDN de MCHOSE y las guarda en caché, como hace M HUB.
- **Fuentes MiSans** en `app/renderer/assets/fonts/` © Xiaomi, bajo la licencia de las fuentes MiSans.
- **Modelo de cabeza para el sonido envolvente**: MIT KEMAR (Bill Gardner y Keith Martin, MIT Media Lab, 1994), descargado de sofacoustics.org la primera vez que se activa el sonido envolvente.

Si eres titular de alguno de estos derechos y quieres que se retire algo, abre un issue.
