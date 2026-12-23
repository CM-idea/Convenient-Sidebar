<h1 align="center">便捷边栏</h1>

<p align="center">一款轻量化的 Chrome / Edge 浏览器侧边栏扩展，集成快捷访问、网页嵌入浏览、搜索引擎、自定义图标和竖向悬浮模式，让你无需切换页面即可快速访问常用网站。</p>

<p align="center">
  <a href="#功能特性">功能特性</a> ·
  <a href="#安装">安装</a> ·
  <a href="#使用">使用</a> ·
  <a href="#贡献者">贡献者</a>
</p>

<p align="center">简体中文 | <a href="README.md">English</a></p>

<p align="center">
  <a href="https://github.com/CM-idea/Convenient-Sidebar/releases/latest"><img src="https://img.shields.io/github/v/release/CM-idea/Convenient-Sidebar?label=release&style=flat-square&color=2ea44f" alt="release"></a>
  <a href="https://github.com/CM-idea/Convenient-Sidebar/releases"><img src="https://img.shields.io/github/downloads/CM-idea/Convenient-Sidebar/total?label=downloads&style=flat-square&color=0969da" alt="downloads"></a>
  <a href="https://github.com/CM-idea/Convenient-Sidebar/stargazers"><img src="https://img.shields.io/github/stars/CM-idea/Convenient-Sidebar?label=stars&style=flat-square&color=fe7d37" alt="stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-8b5cf6?style=flat-square" alt="license"></a>
  <img src="https://img.shields.io/badge/platform-Chrome%20%2F%20Edge-1683c7?style=flat-square" alt="platform">
</p>

## 功能特性

- **快捷访问**：在网格与顶部工具栏中管理常用网站，支持拖拽排序、自定义图标、调整模式和溢出收纳；首次使用内置常用 AI 与翻译快捷方式。
- **网页嵌入**：在侧边栏内直接打开网页，可选移动端 UA 模拟，也可切换为在新标签页打开；内嵌侧栏与悬浮窗口会同步站点登录状态。
- **搜索引擎**：独立管理 Google、Bing、百度及自定义搜索引擎，支持排序、增删和恢复默认项。
- **竖向悬浮**：在受支持的网页右侧显示快捷图标栏，以贴合边缘的浮窗打开页面，可调整宽度、保留当前页面并切换回原生侧栏。
- **个性化**：提供亮色、暗色、蓝色、自定义颜色及自定义图标，设置同时应用于工具栏和扩展页面标签图标。
- **数据同步与备份**：支持 JSON 导入导出，并通过 Edge 账号跨设备同步设置、快捷访问和显示方式。

> 竖向悬浮仅适用于受支持的普通网页（`http://`、`https://`、已授权的 `file://` 页面及扩展设置页）；`edge://`、`chrome://` 等浏览器内置页面受安全策略保护，无法注入悬浮界面。

## 安装

**旧版迁移到固定 ID 版本：** 先在旧扩展的设置页导出 JSON 备份，再安装新版并导入。新增的清单公钥会使本地加载的扩展 ID 改变一次，旧 ID 下的本地数据不会自动迁移。先在一台电脑完成导入并等待同步，再在其他电脑安装相同版本。商店版是另一扩展 ID，无法共享此同步空间。

### Chrome
1. 打开 Chrome 浏览器，进入 `chrome://extensions/`
2. 开启 **开发者模式**
3. 点击 **加载已解压的扩展程序**，选择仓库内的 `extension/` 目录（里面有 `manifest.json`）

### Edge 商店一键安装

已上传 Edge 商店，可直接一键安装：<a href="https://microsoftedge.microsoft.com/addons/detail/%E4%BE%BF%E6%8D%B7%E8%BE%B9%E6%A0%8F/ljdhdniijekhmmanmpbipnbogolilcdo" target="_blank">便捷边栏 - Edge 商店</a>

## 使用

1. 点击工具栏插件图标打开侧边栏
2. 点击工具栏上的 **+** 按钮或快捷访问网格中的 **添加** 按钮，从当前页面快速添加站点
3. 点击快捷方式在侧边栏中打开，或右键在新标签页中打开
4. 在设置页中自定义启动页、搜索引擎、图标主题等

## 项目结构

```
便捷边栏/
├── extension/             # 加载已解压扩展时选择此目录
│   ├── manifest.json      # 插件清单（Manifest V3）
│   ├── sidepanel.html      # 侧边栏入口页面
│   ├── options.html        # 设置页面
│   ├── viewer.html         # 独立页面查看器
│   ├── css/               # 页面样式
│   │   ├── sidepanel.css
│   │   └── options.css
│   ├── js/                # 后台脚本、内容脚本和页面逻辑
│   │   ├── background.js
│   │   ├── floating-content.js
│   │   ├── embed-rules.js
│   │   ├── default-shortcuts.js # 默认通用 AI / 翻译快捷方式及一次性初始化
│   │   └── ...
│   └── icons/             # 图标资源
└── scripts/
    └── generate-icons.mjs # 在 extension/icons/ 内生成图标
```

## 技术栈

- **Manifest V3** — 最新扩展标准
- **Service Worker** — 后台常驻脚本
- **declarativeNetRequest** — 声明式网络请求修改（User-Agent、安全头移除）
- **chrome.sidePanel** — 侧边栏 API
- **chrome.storage** — 本地缓存与跨设备同步配置
- **chrome.cookies** — 在原生侧栏与悬浮窗口之间同步站点 Cookie 分区
- **Content Script (MAIN world)** — 在 iframe 中注入 UA 模拟与 Cookie 处理

## 贡献者

<table>
  <tr>
    <td align="center"><a href="https://github.com/CM-idea"><img src="https://github.com/CM-idea.png" width="80" height="80" alt="CM-idea"><br><sub>CM-idea</sub></a></td>
    <td align="center"><a href="https://github.com/PEIT98"><img src="https://github.com/PEIT98.png" width="80" height="80" alt="PEIT98"><br><sub>PEIT98</sub></a></td>
  </tr>
</table>

## 许可证

便捷边栏以 GPL-3.0 协议开源，全文见 [LICENSE](LICENSE)。
