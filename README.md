<h1 align="center">Convenient Sidebar</h1>

<p align="center">A lightweight Chrome / Edge side panel extension with quick access, in-sidebar web browsing, search engines, custom icons, and a floating icon rail. Keep your favorite sites within reach without leaving the current page.</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#contributors">Contributors</a>
</p>

<p align="center"><a href="README.CN.md">简体中文</a> | English</p>

<p align="center">
  <a href="https://github.com/CM-idea/Convenient-Sidebar/releases/latest"><img src="https://img.shields.io/github/v/release/CM-idea/Convenient-Sidebar?label=release&style=flat-square&color=2ea44f" alt="release"></a>
  <a href="https://github.com/CM-idea/Convenient-Sidebar/releases"><img src="https://img.shields.io/github/downloads/CM-idea/Convenient-Sidebar/total?label=downloads&style=flat-square&color=0969da" alt="downloads"></a>
  <a href="https://github.com/CM-idea/Convenient-Sidebar/stargazers"><img src="https://img.shields.io/github/stars/CM-idea/Convenient-Sidebar?label=stars&style=flat-square&color=fe7d37" alt="stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-8b5cf6?style=flat-square" alt="license"></a>
  <img src="https://img.shields.io/badge/platform-Chrome%20%2F%20Edge-1683c7?style=flat-square" alt="platform">
</p>

## Features

- **Quick access**: Manage favorite sites across the grid and top toolbar, with drag-and-drop ordering, custom icons, adjust mode, and overflow shortcuts. Built-in AI and translation shortcuts are included on first run.
- **In-sidebar browsing**: Open pages directly in the sidebar with optional mobile user-agent emulation, iframe compatibility handling, or choose to open them in new tabs. Site login sessions stay in sync between the docked sidebar and floating panel.
- **Search engines**: Manage Google, Bing, Baidu, and custom search engines in a dedicated list, with reordering, add/remove, and restore support.
- **Floating rail**: Show a shortcut rail on the right side of supported pages and open full-height floating panels that can be resized, keep the current page, and switch back to the native sidebar.
- **Personalization**: Pick light, dark, blue, custom color, or a custom image icon; the choice also applies to extension page tab icons.
- **Data sync and backup**: Export or import JSON backups and sync settings, shortcuts, and display preferences across devices with an Edge account.

> The floating rail is available on supported web pages (`http://`, `https://`, permitted `file://` pages, and the extension settings page). Browser-protected pages such as `edge://` and `chrome://` cannot host the floating interface.

## Installation

**Upgrading from a build without a fixed ID:** Export a JSON backup from the old extension's settings page before installing this build, then import it into the new extension. The manifest key changes the unpacked extension ID once, so the old local data cannot migrate automatically. Import on one computer and allow sync to finish before adding the same build on other computers. The Edge Store version has a separate ID and cannot share this sync storage.

### Chrome
1. Navigate to `chrome://extensions/`
2. Enable **Developer mode**
3. Click **Load unpacked** and select the `extension/` directory (the folder containing `manifest.json`)

### Edge

Available on the Edge Add-ons Store: <a href="https://microsoftedge.microsoft.com/addons/detail/%E4%BE%BF%E6%8D%B7%E8%BE%B9%E6%A0%8F/ljdhdniijekhmmanmpbipnbogolilcdo" target="_blank">Convenient Sidebar - Edge Add-ons</a>

## Usage

1. Click the extension toolbar icon to open the side panel
2. Click the **+** button on the toolbar or the **Add** button in the grid to quickly add the current page
3. Click a shortcut to open it in the sidebar
4. Customize startup page, search engine, icon theme, etc. in the settings page

## Project Structure

```
convenient-sidebar/
├── extension/             # Load this folder as the unpacked extension
│   ├── manifest.json      # Extension manifest (Manifest V3)
│   ├── sidepanel.html      # Side panel entry page
│   ├── options.html        # Settings page
│   ├── viewer.html         # Standalone page viewer
│   ├── css/               # Page styles
│   │   ├── sidepanel.css
│   │   └── options.css
│   ├── js/                # Background, content, and page scripts
│   │   ├── background.js
│   │   ├── floating-content.js
│   │   ├── embed-rules.js
│   │   ├── default-shortcuts.js # Built-in AI / translation shortcuts (one-time seeding)
│   │   └── ...
│   └── icons/             # Icon assets
└── scripts/
    └── generate-icons.mjs # Generates icons in extension/icons/
```

## Tech Stack

- **Manifest V3** — Latest extension specification
- **Service Worker** — Background event-driven script
- **declarativeNetRequest** — Declarative network request modification (User-Agent, security header removal)
- **chrome.sidePanel** — Side panel API
- **chrome.storage** — Local cache and cross-device configuration sync
- **chrome.cookies** — Sync site cookie partitions between the native sidebar and floating panel
- **Content Script (MAIN world)** — UA spoofing and cookie handling injected into iframes

## Contributors

<table>
  <tr>
    <td align="center"><a href="https://github.com/CM-idea"><img src="https://github.com/CM-idea.png" width="80" height="80" alt="CM-idea"><br><sub>CM-idea</sub></a></td>
    <td align="center"><a href="https://github.com/PEIT98"><img src="https://github.com/PEIT98.png" width="80" height="80" alt="PEIT98"><br><sub>PEIT98</sub></a></td>
  </tr>
</table>

## License

Convenient Sidebar is open source under the GPL-3.0 license. The full text is in [LICENSE](LICENSE).
