<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="OpenMHub 标志">
  <h1>OpenMHub</h1>
  <p><strong>一款非官方的开源 Linux 配置工具，适用于 MCHOSE 鼠标、键盘和耳机。</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="最新版本" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="平台：Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <strong>简体中文</strong> · <a href="README.ja.md">日本語</a></p>
</div>

![OpenMHub 主界面](docs/screenshots/home.png)

MCHOSE 官方应用 M HUB 在 Windows 上能做的事，OpenMHub 在 Linux 上也能做：显示每台设备的电量和连接方式，并修改保存在设备上的设置。

> **非官方项目：与 MCHOSE 无关联，也未获得 MCHOSE 的赞助或认可。** MCHOSE 和 M HUB 是其所有者的商标。OpenMHub 发送的 HID 命令与 M HUB 相同。固件更新被有意排除在外：如需更新固件，请使用官方应用。

| 鼠标按键 | 鼠标 DPI |
|---|---|
| ![按键重映射](docs/screenshots/mouse-buttons.png) | ![DPI 档位](docs/screenshots/mouse-dpi.png) |
| **设备概览** | **键盘灯光** |
| ![电量与连接概览](docs/screenshots/mouse-overview.png) | ![灯光效果](docs/screenshots/keyboard-lighting.png) |

## 功能

- **所有设备**：电量、充电状态、休眠状态、有线或 2.4G 连接、固件版本，以及官方产品图片。与 M HUB 一样，无法访问通过蓝牙连接的设备。
- **鼠标**：按键重映射、DPI 档位、回报率与性能设置、宏、恢复出厂设置。
- **键盘**：灯光与单键颜色、三层按键重映射、宏、休眠时间、Top Speed、Mac 模式、Win 键锁定。
- **耳机**：音效模式、保存在耳机中的 EQ、灯光、自动关机、提示音音量。Audio 标签页通过 PipeWire 提供：带 M HUB 预设的 10 段均衡器、低音、明亮度、人声、虚拟 7.1 环绕声、音量均衡，以及麦克风的监听、清晰度、电平均衡和降噪。
- **此外**：每台设备 6 个配置文件并支持导出为 JSON、键盘和鼠标测试工具、显示电量的托盘图标和低电量通知、开机自启、浅色和深色主题。

应用界面支持英语、巴西葡萄牙语、西班牙语和法语。

## 支持的设备

| 设备 | USB ID | 状态 |
|---|---|---|
| G3 V2 鼠标（有线和 2.4G 接收器） | 3837:418c, 3837:4245 | 全部支持 |
| A5 V3 鼠标（有线和 2.4G 接收器） | 3837:4022, 3837:100b, 3837:100a | DPI、回报率、按键防抖、休眠和按键重映射；暂不支持宏；1K 接收器未测试 |
| UT98 / G98 V2 键盘（2.4G 接收器和有线） | 41e4:2004, 41e4:2203 | 全部支持 |
| X9 耳机 | 3837:6045 | 电量和音效模式已由用户确认；灯光未测试 |
| V9 PRO 耳机 | 291d:385d, 0d8c:0343 | 电量、固件、声音模式和音频页已测试 |
| G9 PRO、S9 PRO、V9 耳机（与 V9 PRO 共用接收器） | 291d:385d | 未测试 |
| V9 TURBO、V9 TURBO+ 耳机 | 3837:600d, 3837:600a | 未测试 |
| V9 PRO 2、R9 耳机 | 3837:6011, 3837:6013 | 未测试 |
| V9 TURBO+ 充电底座（灯光） | 3837:6008 | 未测试 |

其他 MCHOSE 设备会显示产品图片，但在有人为其添加驱动之前，不会显示电量，也无法修改设置。如果你有未经测试的设备，请提交 issue 说明哪些功能可用。

## 安装

快速安装，适用于任何基于 glibc 的发行版（Arch、Debian、Ubuntu、Fedora、openSUSE…），x86-64 或 ARM：

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

安装程序会请求你的密码，用于安装一条 udev 规则（让应用无需 root 即可运行），并在需要时安装 Electron 42：Arch 上从软件仓库安装，其他发行版上安装经 SHA-256 校验的官方构建。其余内容都放在你的主目录中。你也可以从[最新版本](../../releases/latest)下载 `OpenMHub-Installer.run` 并双击运行。要更新，运行较新版本的安装程序；要卸载，再次运行它并点击“Uninstall”。

Debian、Ubuntu、Fedora 和 openSUSE 可以使用[最新版本](../../releases/latest)中的 `.deb` 和 `.rpm` 软件包，其中已包含 Electron：

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

然后从应用菜单打开“OpenMHub”，或运行 `mhub-linux`。关闭窗口后应用会留在托盘中，电量监控会继续运行；托盘需要 StatusNotifierItem 宿主（waybar 的 `tray`、KDE 或 GNOME 扩展）。

## 参与贡献

如需从源码运行、添加设备或发布新版本，请参阅 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)（英文）。更新记录见 [CHANGELOG.md](CHANGELOG.md)。

大部分代码是在维护者的指导下，借助 AI 编程助手（Claude）编写的。设备协议来自对 MCHOSE 官方配置工具的研究。如果发现任何错误，请告诉我们。

## 许可证

源代码采用 [MIT 许可证](LICENSE)。以下内容不在其范围内：

- **产品图片** © MCHOSE：不随应用分发；应用会像 M HUB 一样从 MCHOSE 的 CDN 下载并缓存。
- **MiSans 字体**位于 `app/renderer/assets/fonts/`，© Xiaomi，采用 MiSans 字体许可协议。
- **环绕声头部模型**：MIT KEMAR（Bill Gardner 和 Keith Martin，MIT Media Lab，1994），首次开启环绕声时从 sofacoustics.org 下载。

如果你是相关权利人并希望移除其中任何内容，请提交 issue。
