> [简体中文](README.CN.md)

# Convenient Sidebar

A Chrome / Edge browser side panel extension that provides quick access shortcuts and in-sidebar web page embedding.

## Features

### Quick Access Management
- Add frequently used websites to the sidebar toolbar (up to 7 slots) and grid view
- Custom site icons — auto-fetch favicon or upload locally
- Drag-and-drop reordering
- Drag a toolbar shortcut, grid card, or floating-rail shortcut onto the browser tab strip or address bar to open its web page. Dropping onto the sidebar search field opens it directly as well. The behavior is the same in the embedded sidebar and the floating panel
- Manage mode (“调整”) reveals the remove controls for shortcuts in one place; a “确认” card appears at the end of the grid while the bottom action cards stay unchanged
- The home shortcut can be removed with a greyed placeholder that restores it via the restore button
- Overflow shortcuts are automatically tucked into a dropdown menu

### Built-in Quick Access
- First launch includes handy general-purpose AI and translation shortcuts: Gemini, ChatGPT, DeepSeek, Google Translate, Microsoft Translator, Youdao Translate, Claude, Kimi, and Doubao
- No bundled brand logos — after seeding, each shortcut reads the favicon declared by its own website (preferring `<link rel="icon">`) and stores it as the shortcut icon in extension storage
- Youdao Translate defaults to mobile simulation (Android Chrome)
- Built-in shortcuts are seeded only once — edit or delete them freely afterwards without them being re-added

### In-Sidebar Browsing
- Open web pages inside the sidebar via iframe without leaving the current page
- **Bypass iframe detection**: Automatically strips `X-Frame-Options`, `Content-Security-Policy`, and cookie same-site restrictions (`SameSite`/`Secure`/`Partitioned`) to circumvent iframe blocking
- Optional mobile User-Agent simulation (Android Chrome)

### Search Engine
- Search settings is its own tab and uses the same manageable list style as quick access
- Each row has an index, icon, name, and URL; drag to reorder, or add, remove, and edit entries. URLs of the three default engines are read-only; `%s` in the URL is replaced with the search term
- The default Google, Bing, and Baidu engines behave like the home shortcut: removal leaves a greyed row whose delete button becomes a restore button
- Row numbers are display-only; the sidebar search box switches between configured engines

### Load Mode
- **Sidebar mode**: Open pages in an embedded iframe within the sidebar
- **Browser mode**: Open pages in a new tab

### Display Mode
- Choose **默认** (the native Edge side panel) or **竖向悬浮** (vertical floating rail) under Settings → Basic → Display mode
- The centered **收起** card at the bottom of the side panel toggles the same mode; in floating mode, a persistent icon rail appears on the right side of supported pages
- If the side panel is currently showing a web page, clicking **收起** carries that page into the floating panel's embedded view
- Pages reserve 48 px for the rail, and fixed buttons near the right edge try to move out of its way
- Click an icon to open a full-height panel to the left of the rail; the title shows the current shortcut name, and the title bar contains only refresh (using reset.svg) and close. The horizontal navigation toolbar is hidden in floating mode
- The rail footer can switch back to the native sidebar, add shortcuts, or hide the rail, in that order; click the extension toolbar icon to show it again
- Drag the left edge of the floating panel to resize it; its width is limited to the available page area
- The “标签数量” setting under Basic controls how many shortcuts appear horizontally at the top (1–7, default 7; the more menu is not counted)
- **Supported**: `http://` and `https://` pages, `file://` pages when file access is permitted, and the extension's own settings page
- **Not supported**: Built-in browser pages such as `edge://settings` and `chrome://extensions`, plus other extensions' pages and web stores. Chromium security policy prevents extensions from injecting scripts or styles into these protected pages, so the floating interface cannot be rendered there

### Startup Page
- Quick access home view
- Custom startup URL

### Toolbar Icon
- Light / Dark / Blue / Custom icon (upload your own image)
- Custom color: enter a hex color in the custom color input (placeholder “请输入自定义颜色”) to recolor the toolbar icon immediately (`#RGB`, `#RRGGBB`, and `#RRGGBBAA` are supported)

### Cross-device Sync
- With sync enabled on the same Edge account and this unpacked build installed on each device, preferences, shortcut URLs/order, floating mode and width sync automatically
- Uploaded icons and downloaded favicon image data stay on each device; site icons can be fetched again
- Sync status appears in Settings → Import/Export; JSON backup remains available if the browser sync quota is exceeded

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
- **Content Script (MAIN world)** — UA spoofing and cookie handling injected into iframes

## Author

- [Liu Yiran](https://cheng.me/)

## License

GPL
