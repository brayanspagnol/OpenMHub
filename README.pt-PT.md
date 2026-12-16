<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="Logótipo do OpenMHub">
  <h1>OpenMHub</h1>
  <p><strong>Um configurador não oficial e de código aberto para ratos, teclados e auscultadores MCHOSE em Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Versão mais recente" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Plataforma: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <strong>Português (Portugal)</strong> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Ecrã inicial do OpenMHub](docs/screenshots/home.png)

O OpenMHub faz em Linux o que a aplicação oficial M HUB, da MCHOSE, faz no Windows: mostra a bateria e a ligação de cada dispositivo e altera as definições guardadas no próprio dispositivo.

> **Não oficial: sem qualquer ligação, patrocínio ou aprovação da MCHOSE.** MCHOSE e M HUB são marcas do respetivo titular. O OpenMHub envia os mesmos comandos HID que o M HUB. As atualizações de firmware ficaram de fora de propósito: para isso, use a aplicação oficial.

| Botões do rato | DPI do rato |
|---|---|
| ![Remapeamento de botões](docs/screenshots/mouse-buttons.png) | ![Níveis de DPI](docs/screenshots/mouse-dpi.png) |
| **Vista geral do dispositivo** | **Iluminação do teclado** |
| ![Vista geral da bateria e da ligação](docs/screenshots/mouse-overview.png) | ![Efeitos de iluminação](docs/screenshots/keyboard-lighting.png) |

## Funcionalidades

- **Todos os dispositivos:** bateria, carregamento, estado de suspensão, ligação por cabo ou 2.4G, firmware e a imagem oficial do produto. Tal como no M HUB, não é possível aceder a dispositivos ligados por Bluetooth.
- **Ratos:** remapeamento de botões, níveis de DPI, taxa de polling e definições de desempenho, macros, reposição de fábrica.
- **Teclados:** iluminação e cor por tecla, remapeamento de teclas em três camadas, macros, temporizador de suspensão, Top Speed, modo Mac, bloqueio da tecla Win.
- **Auscultadores:** modo de som, o EQ guardado nos auscultadores, luzes, desligar automático, volume dos avisos sonoros. No separador Áudio, através do PipeWire: equalizador de 10 bandas com as predefinições do M HUB, graves, brilho, voz, som surround virtual 7.1, nivelamento do volume e, no microfone, monitorização, clareza, nivelamento e redução de ruído.
- **E ainda:** 6 perfis por dispositivo com exportação em JSON, ferramentas de teste do teclado e do rato, ícone na área de notificação com a bateria e avisos de bateria fraca, arranque com o sistema, temas claro e escuro.

A aplicação está disponível em inglês, português do Brasil, espanhol e francês.

## Dispositivos compatíveis

| Dispositivo | ID USB | Estado |
|---|---|---|
| Rato G3 V2 (cabo e recetor 2.4G) | 3837:418c, 3837:4245 | Completo |
| Rato A5 V3 (cabo e recetor 2.4G) | 3837:4022, 3837:100b, 3837:100a | DPI, taxa de polling, debounce, suspensão e remapeamento de botões; macros ainda não; recetor 1K não testado |
| Teclado UT98 / G98 V2 (dongle 2.4G e cabo) | 41e4:2004, 41e4:2203 | Completo |
| Auscultadores X9 | 3837:6045 | Bateria e modo de som confirmados por um utilizador; luzes por testar |
| Auscultadores V9 PRO | 291d:385d, 0d8c:0343 | Bateria, firmware, modo de som e separador Áudio testados |
| Auscultadores G9 PRO, S9 PRO, V9 (mesmo dongle do V9 PRO) | 291d:385d | Por testar |
| Auscultadores V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Por testar |
| Auscultadores V9 PRO 2, R9 | 3837:6011, 3837:6013 | Por testar |
| Base de carregamento dos V9 TURBO+ (luzes) | 3837:6008 | Por testar |

Os outros dispositivos MCHOSE aparecem com a respetiva imagem, mas sem bateria nem definições, até alguém adicionar um driver. Se tiver um dispositivo por testar, abra uma issue a dizer o que funciona.

## Instalação

Instalação rápida em qualquer distribuição baseada em glibc (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 ou ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

O instalador pede a sua palavra-passe para instalar uma regra udev (para que a aplicação funcione sem root) e, se for preciso, o Electron 42: no Arch a partir dos repositórios, nas restantes distribuições a versão oficial, verificada por SHA-256. Tudo o resto fica na sua pasta pessoal. Também pode transferir o `OpenMHub-Installer.run` da [versão mais recente](../../releases/latest) e abri-lo com um duplo clique. Para atualizar, execute um instalador mais recente; para desinstalar, execute-o novamente e clique em "Uninstall".

O Debian, o Ubuntu, o Fedora e o openSUSE podem usar os pacotes `.deb` e `.rpm` da [versão mais recente](../../releases/latest), que já incluem o Electron:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Depois, abra o "OpenMHub" a partir do menu de aplicações ou execute `mhub-linux`. Ao fechar a janela, a aplicação fica na área de notificação e a monitorização da bateria continua; a área de notificação precisa de um anfitrião StatusNotifierItem (`tray` do waybar, KDE ou uma extensão do GNOME).

## Contribuir

Consulte o [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (em inglês) para executar a partir do código-fonte, adicionar um dispositivo ou publicar uma versão. As alterações estão registadas no [CHANGELOG.md](CHANGELOG.md).

A maior parte do código foi escrita com a ajuda de um assistente de programação com IA (Claude), dirigido pelo responsável pelo projeto. Os protocolos dos dispositivos resultam do estudo do próprio configurador da MCHOSE. Se algo lhe parecer errado, avise.

## Licença

O código-fonte está sob a [Licença MIT](LICENSE). Não estão abrangidos por ela:

- **Imagens dos produtos** © MCHOSE: não estão incluídas; a aplicação transfere-as da CDN da MCHOSE e guarda-as em cache, tal como o M HUB.
- **Tipos de letra MiSans** em `app/renderer/assets/fonts/` © Xiaomi, ao abrigo da licença dos tipos de letra MiSans.
- **Modelo de cabeça do surround**: MIT KEMAR (Bill Gardner e Keith Martin, MIT Media Lab, 1994), transferido de sofacoustics.org na primeira vez que o surround é ativado.

Se for titular de algum destes direitos e quiser que algo seja removido, abra uma issue.
