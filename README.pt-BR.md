<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="Logo do OpenMHub">
  <h1>OpenMHub</h1>
  <p><strong>Um configurador não oficial e de código aberto para mouses, teclados e headsets MCHOSE no Linux.</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="Versão mais recente" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="Plataforma: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <strong>Português (Brasil)</strong> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![Tela inicial do OpenMHub](docs/screenshots/home.png)

O OpenMHub faz no Linux o que o app oficial M HUB, da MCHOSE, faz no Windows: mostra a bateria e a conexão de cada aparelho e muda os ajustes gravados nele.

> **Não oficial: sem vínculo, patrocínio ou aprovação da MCHOSE.** MCHOSE e M HUB são marcas dos seus donos. O OpenMHub manda os mesmos comandos HID do M HUB. Atualização de firmware ficou de fora de propósito: use o app oficial para isso.

| Botões do mouse | DPI do mouse |
|---|---|
| ![Remapeamento de botões](docs/screenshots/mouse-buttons.png) | ![Estágios de DPI](docs/screenshots/mouse-dpi.png) |
| **Visão geral do aparelho** | **Iluminação do teclado** |
| ![Bateria e conexão](docs/screenshots/mouse-overview.png) | ![Efeitos de luz](docs/screenshots/keyboard-lighting.png) |

## Recursos

- **Todos os aparelhos:** bateria, carregamento, repouso, conexão por cabo ou 2.4G, firmware e a foto oficial do produto. Como no M HUB, aparelhos no Bluetooth não são alcançados.
- **Mouses:** remapeamento de botões, estágios de DPI, taxa de polling e ajustes de desempenho, macros, restauração de fábrica.
- **Teclados:** iluminação e cor por tecla, remapeamento em três camadas, macros, tempo de repouso, Top Speed, modo Mac, trava do Win.
- **Headsets:** modo de som, o EQ gravado no headset, luzes, desligamento automático, volume dos avisos. Na aba Áudio, pelo PipeWire: equalizador de 10 bandas com as predefinições do M HUB, grave, brilho, voz, surround virtual 7.1, nivelamento de volume, e retorno, clareza, nivelamento e redução de ruído do microfone.
- **Também:** 6 perfis por aparelho com exportação em JSON, testes de teclado e mouse, ícone na bandeja com bateria e aviso de bateria fraca, iniciar com o sistema, temas claro e escuro.

O app está em inglês, português do Brasil, espanhol e francês.

## Aparelhos compatíveis

| Aparelho | ID USB | Situação |
|---|---|---|
| Mouse G3 V2 (cabo e receptor 2.4G) | 3837:418c, 3837:4245 | Tudo |
| Mouse A5 V3 (cabo e receptor 2.4G) | 3837:4022, 3837:100b, 3837:100a | DPI, taxa de polling, debounce, repouso e remapeamento de botões; macros ainda não; receptor 1K não testado |
| Teclado UT98 / G98 V2 (dongle 2.4G e cabo) | 41e4:2004, 41e4:2203 | Tudo |
| Headset X9 | 3837:6045 | Bateria e modo de som confirmados por um usuário; luzes não testadas |
| Headset V9 PRO | 291d:385d, 0d8c:0343 | Bateria, firmware, modo de som e aba Áudio testados |
| Headsets G9 PRO, S9 PRO, V9 (mesmo dongle do V9 PRO) | 291d:385d | Não testado |
| Headsets V9 TURBO, V9 TURBO+ | 3837:600d, 3837:600a | Não testado |
| Headsets V9 PRO 2, R9 | 3837:6011, 3837:6013 | Não testado |
| Base de carregamento do V9 TURBO+ (luzes) | 3837:6008 | Não testado |

Outros aparelhos MCHOSE aparecem com a foto, mas sem bateria nem ajustes, até alguém escrever um driver. Se você tem um aparelho não testado, abra uma issue contando o que funciona.

## Instalação

Instalação rápida, em qualquer distribuição baseada em glibc (Arch, Debian, Ubuntu, Fedora, openSUSE…), x86-64 ou ARM:

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

Ele pede a sua senha para instalar uma regra udev (para o app funcionar sem root) e, se precisar, o Electron 42: no Arch pelos repositórios, nas outras a versão oficial, conferida por SHA-256. O resto fica na sua pasta pessoal. Você também pode baixar o `OpenMHub-Installer.run` da [última release](../../releases/latest) e dar dois cliques. Para atualizar, rode um instalador mais novo; para desinstalar, rode de novo e clique em "Uninstall".

Debian, Ubuntu, Fedora e openSUSE podem usar os pacotes `.deb` e `.rpm` da [última release](../../releases/latest), que já trazem o Electron:

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

Depois abra o "OpenMHub" pelo menu de aplicativos ou rode `mhub-linux`. Fechar a janela deixa o app na bandeja, então o monitoramento de bateria continua; a bandeja precisa de um host StatusNotifierItem (`tray` do waybar, KDE ou uma extensão do GNOME).

## Contribuindo

Veja [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (em inglês) para rodar pelo código-fonte, adicionar um aparelho ou fazer uma release. As mudanças ficam no [CHANGELOG.md](CHANGELOG.md).

A maior parte do código foi escrita com a ajuda de um assistente de programação com IA (Claude), dirigido pelo mantenedor. Os protocolos vêm do estudo do próprio configurador da MCHOSE. Avise se algo parecer errado.

## Licença

O código-fonte está sob a [Licença MIT](LICENSE). Não estão cobertos por ela:

- **Fotos dos produtos** © MCHOSE: não vêm junto; o app baixa da CDN da MCHOSE e guarda em cache, como o M HUB.
- **Fontes MiSans** em `app/renderer/assets/fonts/` © Xiaomi, sob a licença das fontes MiSans.
- **Modelo de cabeça do surround**: MIT KEMAR (Bill Gardner e Keith Martin, MIT Media Lab, 1994), baixado do sofacoustics.org na primeira vez que o surround é ligado.

Se você é dono de algum desses direitos e quer que algo seja removido, abra uma issue.
