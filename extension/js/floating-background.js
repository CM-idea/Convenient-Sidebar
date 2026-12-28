const DISPLAY_MODE_KEY = 'panelDisplayMode';
const FLOATING_WINDOWS_KEY = 'floatingWindows';
const FLOATING_SITE_WINDOWS_KEY = 'floatingSiteWindows';
const DOCK_INTENT_PREFIX = 'sidebarDockIntent:';
const SITE_STORAGE_PREFIX = 'sidebarSiteStorage:';
const FLOATING_UNSUPPORTED_MESSAGE =
  '当前页面受浏览器安全策略保护，竖向悬浮模式不可用。请切换至普通网页后重试。';

function getPagePayload(message = {}) {
  const payload = {};
  if (typeof message.shortcutId === 'string' && message.shortcutId) payload.shortcutId = message.shortcutId;
  if (typeof message.pageUrl === 'string' && /^https?:\/\//i.test(message.pageUrl)) payload.pageUrl = message.pageUrl;
  if (typeof message.pageTitle === 'string' && message.pageTitle) payload.pageTitle = message.pageTitle;
  if (message.pageMobile === true) payload.pageMobile = true;
  return payload;
}

function isPlaceholderStorageValue(value) {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (!trimmed || ['null', 'undefined', '{}', '[]'].includes(trimmed)) return true;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed === null) return true;
    if (parsed && typeof parsed === 'object' && 'value' in parsed &&
        (parsed.value === null || parsed.value === undefined || parsed.value === '')) return true;
  } catch {}
  return /"value"\s*:\s*null/.test(trimmed);
}

function mergeSiteStorageSnapshots(saved, live) {
  const merged = { ...(saved && typeof saved === 'object' ? saved : {}) };
  if (live && typeof live === 'object' && !Array.isArray(live)) {
    for (const [key, value] of Object.entries(live)) {
      if (typeof value !== 'string') continue;
      if (!(key in merged) || !isPlaceholderStorageValue(value) || isPlaceholderStorageValue(merged[key])) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

async function getSiteStorageSnapshot(url, tab) {
  let origin;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return {};
    origin = parsed.origin;
  } catch {
    return {};
  }
  const key = `${SITE_STORAGE_PREFIX}${origin}`;
  const stored = (await chrome.storage.session.get(key))[key];
  let live = null;
  try {
    let sourceTab = tab;
    if (!sourceTab?.id || !sourceTab.url || new URL(sourceTab.url).origin !== origin) {
      const tabs = await chrome.tabs.query({});
      const activeTab = tabs.find((entry) => entry.active);
      if (activeTab?.id && activeTab.url && new URL(activeTab.url).origin === origin) {
        sourceTab = activeTab;
      } else {
        sourceTab = tabs.find((entry) => {
          try { return entry.url && new URL(entry.url).origin === origin; } catch { return false; }
        });
      }
    }
    if (sourceTab?.id && sourceTab.url && new URL(sourceTab.url).origin === origin) {
      const response = await chrome.tabs.sendMessage(sourceTab.id, { type: 'READ_TOP_LEVEL_STORAGE', origin });
      if (response?.entries && typeof response.entries === 'object' && !Array.isArray(response.entries)) {
        live = response.entries;
      }
    }
  } catch {}
  return mergeSiteStorageSnapshots(stored?.entries, live);
}

async function getFloatingWindows() {
  return (await chrome.storage.session.get(FLOATING_WINDOWS_KEY))[FLOATING_WINDOWS_KEY] || {};
}

async function getFloatingSiteWindows() {
  const stored = await chrome.storage.session.get(FLOATING_SITE_WINDOWS_KEY);
  const map = stored[FLOATING_SITE_WINDOWS_KEY];
  return map && typeof map === 'object' ? map : {};
}

// 悬浮小窗是真实浏览器窗口（popup），里面不应再注入图标栏。
async function isFloatingPopupWindow(windowId) {
  if (!Number.isInteger(windowId)) return false;
  try {
    const win = await chrome.windows.get(windowId);
    if (win?.type === 'popup') return true;
  } catch {
    return false;
  }
  const windows = await getFloatingSiteWindows();
  return Object.values(windows).some((entry) => entry?.windowId === windowId);
}

// Stay 的悬浮小窗本质是：用 chrome.windows.create({ type: 'popup' }) 打开一个
// 真实顶层窗口，里面直接加载网站（不是第三方 iframe）。这样 Cookie、登录、
// 扫码、OAuth 都走普通标签页的第一方流程，也不会触发 iframe 嵌入检测。
async function getFloatingPopupBounds(sourceWindowId) {
  const width = 430;
  try {
    const win = await chrome.windows.get(sourceWindowId);
    const popupWidth = Math.min(width, Math.max(320, (win.width || 1280) - 24));
    const popupHeight = Math.max(420, (win.height || 800) - 16);
    return {
      width: popupWidth,
      height: popupHeight,
      left: Math.max(0, (win.left || 0) + (win.width || 1280) - popupWidth - 8),
      top: Math.max(0, (win.top || 0) + 8),
    };
  } catch {
    return { width, height: 760 };
  }
}

async function openFloatingSiteWindow(message, sender) {
  const url = String(message.url || '');
  if (!/^https?:\/\//i.test(url)) throw new Error('无效的悬浮窗口地址');
  const sourceWindowId = sender.tab?.windowId;
  const key = `${sourceWindowId ?? ''}|${message.shortcutId || url}`;
  const windows = await getFloatingSiteWindows();
  const existing = windows[key];
  if (existing?.windowId) {
    try {
      const win = await chrome.windows.get(existing.windowId);
      const [tab] = await chrome.tabs.query({ windowId: win.id });
      if (tab) {
        if (tab.url !== url) await chrome.tabs.update(tab.id, { url, active: true });
        await chrome.windows.update(win.id, { focused: true });
        return { windowId: win.id, reused: true };
      }
    } catch {}
    delete windows[key];
  }
  const bounds = await getFloatingPopupBounds(sourceWindowId);
  const created = await chrome.windows.create({ url, type: 'popup', ...bounds });
  if (created?.id != null) {
    windows[key] = { windowId: created.id, url, createdAt: Date.now() };
    await chrome.storage.session.set({ [FLOATING_SITE_WINDOWS_KEY]: windows });
  }
  return { windowId: created?.id ?? null, reused: false };
}

async function getDisplayMode() {
  return (await chrome.storage.local.get(DISPLAY_MODE_KEY))[DISPLAY_MODE_KEY] === 'floating'
    ? 'floating' : 'docked';
}

async function setDisplayMode(mode) {
  await chrome.storage.local.set({ [DISPLAY_MODE_KEY]: mode });
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: mode === 'docked' });
  await chrome.action.setTitle({ title: mode === 'floating' ? '显示或隐藏右侧图标栏' : '打开侧边栏' });
}

function isOwnExtensionPage(tab) {
  return Boolean(tab?.url && tab.url.startsWith(chrome.runtime.getURL('')));
}

function canFloatOn(tab) {
  return Boolean(tab?.id && (/^(?:https?|file):\/\//i.test(tab.url || '') || isOwnExtensionPage(tab)));
}

async function tellFloatingTab(tab, type, payload = {}) {
  if (!canFloatOn(tab)) throw new Error(FLOATING_UNSUPPORTED_MESSAGE);
  const message = { type, ...payload };
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (error) {
    if (type !== 'FLOATING_OPEN') throw error;
    if (isOwnExtensionPage(tab)) {
      // 扩展自身设置页通过 runtime 消息驱动悬浮脚本。
      return chrome.runtime.sendMessage(message);
    }
    try {
      // A newly opened tab can receive a click before its content script loads.
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['js/floating-content.js'] });
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch (injectError) {
      throw new Error(FLOATING_UNSUPPORTED_MESSAGE);
    }
  }
}

function refreshFloatingContentInOpenTabs() {
  chrome.tabs.query({}).then((tabs) => Promise.allSettled(
    tabs.filter((tab) => canFloatOn(tab) && !isOwnExtensionPage(tab)).map((tab) =>
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['js/floating-content.js'] })
    )
  )).catch((error) => console.warn('[便捷边栏] 刷新已有标签页的悬浮脚本失败:', error));
}

async function updateFloatingWindow(windowId, isOpen) {
  const windows = await getFloatingWindows();
  windows[windowId] = Boolean(isOpen);
  await chrome.storage.session.set({ [FLOATING_WINDOWS_KEY]: windows });
  if (!isOpen) {
    const tabs = await chrome.tabs.query({ windowId });
    await Promise.allSettled(tabs.filter(canFloatOn).map((tab) =>
      chrome.tabs.sendMessage(tab.id, { type: 'FLOATING_CLOSE' })
    ));
  }
}

function showFloatingError(error) {
  console.warn('[便捷边栏] 悬浮模式不可用:', error);
  chrome.action.setBadgeBackgroundColor({ color: '#bd3b3b' });
  chrome.action.setBadgeText({ text: '!' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 3500);
}

async function switchFromSidePanel(sendResponse, message = {}) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const payload = getPagePayload(message);
    if (payload.pageUrl) {
      try {
        await SidebarCookieBridge.toFloating(payload.pageUrl, tab, false);
      } catch (error) {
        console.warn('[便捷边栏] 无法将登录状态同步到悬浮窗口:', error);
      }
    }
    const result = await tellFloatingTab(tab, 'FLOATING_OPEN', payload);
    if (!result?.ok) throw new Error(result?.error || '无法显示悬浮窗口');
    await updateFloatingWindow(tab.windowId, true);
    await setDisplayMode('floating');
    try {
      if (chrome.sidePanel.close) {
        await chrome.sidePanel.close({ windowId: tab.windowId });
      } else {
        // Older Edge versions can hide the native panel by disabling its page.
        await chrome.sidePanel.setOptions({ enabled: false });
        await chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: true });
      }
    } catch (error) {
      console.warn('[便捷边栏] 请手动关闭原侧边栏:', error);
    }
    sendResponse({ ok: true });
  } catch (error) {
    sendResponse({ ok: false, error: error?.message || String(error) });
  }
}

function initFloatingPanelBehavior() {
  getDisplayMode().then(async (mode) => {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: mode === 'docked' });
    await chrome.action.setTitle({ title: mode === 'floating' ? '显示或隐藏右侧图标栏' : '打开侧边栏' });
  }).catch(console.warn);
}

chrome.action.onClicked.addListener(async (tab) => {
  if (await getDisplayMode() !== 'floating') return;
  try {
    if (!canFloatOn(tab)) throw new Error(FLOATING_UNSUPPORTED_MESSAGE);
    const windows = await getFloatingWindows();
    if (windows[tab.windowId] !== false) {
      await updateFloatingWindow(tab.windowId, false);
      return;
    }
    const result = await tellFloatingTab(tab, 'FLOATING_OPEN');
    if (!result?.ok) throw new Error(result?.error || '无法显示悬浮窗口');
    await updateFloatingWindow(tab.windowId, true);
  } catch (error) { showFloatingError(error); }
});

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  try {
    if (await getDisplayMode() !== 'floating') return;
    if (await isFloatingPopupWindow(windowId)) return;
    if ((await getFloatingWindows())[windowId] === false) return;
    const tab = await chrome.tabs.get(tabId);
    if (canFloatOn(tab)) await tellFloatingTab(tab, 'FLOATING_OPEN');
  } catch { /* restricted or loading tab; its content script retries at document_idle */ }
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const windows = await getFloatingWindows();
  if (Object.hasOwn(windows, windowId)) {
    delete windows[windowId];
    await chrome.storage.session.set({ [FLOATING_WINDOWS_KEY]: windows });
  }
  const siteWindows = await getFloatingSiteWindows();
  let changed = false;
  for (const [key, entry] of Object.entries(siteWindows)) {
    if (entry?.windowId === windowId) {
      delete siteWindows[key];
      changed = true;
    }
  }
  if (changed) await chrome.storage.session.set({ [FLOATING_SITE_WINDOWS_KEY]: siteWindows });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[DISPLAY_MODE_KEY]) return;
  const floating = changes[DISPLAY_MODE_KEY].newValue === 'floating';
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !floating }).catch(console.warn);
  chrome.action.setTitle({ title: floating ? '显示或隐藏右侧图标栏' : '打开侧边栏' });
  if (!floating) {
    (async () => {
      for (const id of Object.keys(await getFloatingWindows())) {
        await updateFloatingWindow(Number(id), false);
      }
    })().catch(console.warn);
  }
});

// 悬浮模式的内嵌站点是第三方 iframe：登录页在标签页/弹窗里写入的普通 Cookie
// 不会自动出现在分区 Cookie 里。监听 Cookie 变更并同步分区副本，登录后刷新
// 内嵌页面就能直接保持登录态，而不是又跳回登录页。
let floatingCookieMirrorTimer = 0;
const pendingFloatingCookies = new Map();

async function getFloatingHostTabs() {
  if (await getDisplayMode() !== 'floating') return [];
  const windows = await getFloatingWindows();
  const tabs = await chrome.tabs.query({});
  return tabs.filter((tab) =>
    // 与 content script 的 FLOATING_STATE 保持一致：没有记录 / 记录为 true 都算开启，
    // 只有显式关闭（false）的窗口才跳过。扩展重载后 storage.session 会被清空，
    // 此时不能把悬浮模式当成“没有任何窗口”。
    windows[tab.windowId] !== false && tab.id && /^https?:\/\//i.test(tab.url || '')
  );
}

async function flushFloatingCookieMirror() {
  floatingCookieMirrorTimer = 0;
  const pending = [...pendingFloatingCookies.values()];
  pendingFloatingCookies.clear();
  if (!pending.length) return;
  try {
    const tabs = await getFloatingHostTabs();
    for (const tab of tabs) {
      for (const { cookie, removed } of pending) {
        if (removed) await SidebarCookieBridge.removeFromFloating(cookie, tab);
        else await SidebarCookieBridge.mirrorToFloating(cookie, tab);
      }
    }
  } catch (error) {
    console.warn('[便捷边栏] 同步悬浮窗口登录状态失败:', error);
  }
}

if (chrome.cookies?.onChanged) {
  chrome.cookies.onChanged.addListener((changeInfo) => {
    const cookie = changeInfo?.cookie;
    if (!cookie) return;
    // 分区 Cookie（自己写入或已镜像）不再重复处理，避免循环。
    if (cookie.partitionKey?.topLevelSite) return;
    const key = `${cookie.storeId || ''}\u0000${cookie.name}\u0000${cookie.domain}\u0000${cookie.path || '/'}`;
    pendingFloatingCookies.set(key, { cookie, removed: Boolean(changeInfo.removed) });
    clearTimeout(floatingCookieMirrorTimer);
    floatingCookieMirrorTimer = setTimeout(() => {
      void flushFloatingCookieMirror();
    }, 250);
  });
}

// 悬浮 iframe 里浏览器会拒收第三方响应的 Set-Cookie（SameSite=Lax 等）。
// 直接观察悬浮标签页里的响应头，把 Set-Cookie 写成分区 Cookie，扫码登录轮询、
// XHR 登录等站内流程才能把会话带下去。
function splitSetCookieValues(value) {
  return String(value || '')
    .split(/\n|,(?=\s*[^;,=\s]+=)/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const floatingLoginRefreshHistory = new Map();

async function scheduleFloatingLoginRefresh(tabId) {
  const now = Date.now();
  const history = (floatingLoginRefreshHistory.get(tabId) || []).filter((time) => now - time < 20000);
  if (history.length >= 4) return;
  if (history.length && now - history[history.length - 1] < 1200) return;
  history.push(now);
  floatingLoginRefreshHistory.set(tabId, history);
  // 留一点时间让同一次登录响应的其余 Cookie 全部写入分区。
  await new Promise((resolve) => setTimeout(resolve, 350));
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'FLOATING_REFRESH_FRAME' });
  } catch {}
}

async function importFloatingSetCookies(url, tabId, cookieStrings, frameId = 0) {
  try {
    if (await getDisplayMode() !== 'floating') return;
    const windows = await getFloatingWindows();
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || windows[tab.windowId] === false || !/^https?:\/\//i.test(tab.url || '')) return;
    let changed = false;
    for (const cookieString of cookieStrings) {
      if (await SidebarCookieBridge.setFloatingCookie(cookieString, url, tab)) changed = true;
    }
    // 浏览器拒绝第三方 Set-Cookie 后，落地页可能已经停在未登录状态；
    // 站点自身的登录请求（不是宿主页的请求）写入新会话后刷新一下内嵌页面。
    if (changed && frameId > 0) scheduleFloatingLoginRefresh(tabId).catch(() => {});
  } catch (error) {
    console.warn('[便捷边栏] 处理悬浮窗口登录 Cookie 失败:', error);
  }
}

if (chrome.webRequest?.onHeadersReceived) {
  chrome.webRequest.onHeadersReceived.addListener((details) => {
    if (!Number.isInteger(details.tabId) || details.tabId < 0) return;
    const headers = details.responseHeaders;
    if (!Array.isArray(headers) || !headers.length) return;
    const cookieStrings = [];
    for (const header of headers) {
      if (String(header.name || '').toLowerCase() !== 'set-cookie') continue;
      if (typeof header.value === 'string') cookieStrings.push(...splitSetCookieValues(header.value));
    }
    if (!cookieStrings.length) return;
    void importFloatingSetCookies(details.url, details.tabId, cookieStrings, details.frameId);
  }, { urls: ['http://*/*', 'https://*/*'] }, ['responseHeaders', 'extraHeaders']);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'FLOATING_OPEN_POPUP' && sender.tab) {
    openFloatingSiteWindow(message, sender)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'SET_FLOATING_SITE_COOKIE' && sender.tab) {
    const cookie = typeof message.cookie === 'string' ? message.cookie : '';
    const url = typeof message.url === 'string' ? message.url : '';
    if (!cookie || cookie.length > 8192 || !/^https?:\/\//i.test(url)) {
      sendResponse({ ok: false });
      return;
    }
    importFloatingSetCookies(url, sender.tab.id, [cookie], sender.frameId || 1)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message?.type === 'FLOATING_STATE') {
    Promise.all([getDisplayMode(), getFloatingWindows(), isFloatingPopupWindow(sender.tab?.windowId)]).then(([mode, windows, popup]) => {
      sendResponse({ open: mode === 'floating' && windows[sender.tab?.windowId] !== false && !popup });
    }).catch(() => sendResponse({ open: false }));
    return true;
  }
  if (message?.type === 'FLOATING_FROM_DOCK') {
    switchFromSidePanel(sendResponse, message);
    return true;
  }
  if (message?.type === 'SYNC_FLOATING_COOKIES' && sender.tab) {
    SidebarCookieBridge.toFloating(String(message.url || ''), sender.tab, message.onlyMissing !== false)
      .then((copied) => sendResponse({ ok: true, copied }))
      .catch((error) => sendResponse({ ok: false, copied: 0, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'GET_SITE_STORAGE_SNAPSHOT') {
    getSiteStorageSnapshot(message.url, sender.tab)
      .then((entries) => sendResponse({ ok: true, entries }))
      .catch((error) => sendResponse({ ok: false, entries: {}, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === 'SAVE_SITE_STORAGE' &&
      typeof message.origin === 'string' && /^https?:\/\//i.test(message.origin) &&
      message.entries && typeof message.entries === 'object' && !Array.isArray(message.entries)) {
    chrome.storage.session.set({
      [`${SITE_STORAGE_PREFIX}${message.origin}`]: { entries: message.entries, updatedAt: Date.now() },
    }).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message?.type === 'FLOATING_DISMISS' && sender.tab) {
    updateFloatingWindow(sender.tab.windowId, false).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message?.type === 'FLOATING_DOCK' && sender.tab) {
    const tab = sender.tab;
    const payload = getPagePayload(message);
    const hasContext = Object.keys(payload).length > 0;
    const intentKey = `${DOCK_INTENT_PREFIX}${tab.windowId}`;
    const intentId = crypto.randomUUID();
    const intentWrite = hasContext
      ? chrome.storage.session.set({
          [intentKey]: { ...payload, id: intentId, createdAt: Date.now(), ready: !payload.pageUrl },
        })
      : Promise.resolve();
    const preparation = (async () => {
      if (!hasContext) return;
      try {
        await intentWrite;
        if (payload.pageUrl) {
          await SidebarCookieBridge.toNative(payload.pageUrl, tab);
        }
        const stored = (await chrome.storage.session.get(intentKey))[intentKey];
        if (stored?.id === intentId) {
          await chrome.storage.session.set({ [intentKey]: { ...stored, ready: true } });
        }
      } catch (error) {
        console.warn('[便捷边栏] 无法恢复原侧边栏的登录状态:', error);
      }
    })();
    // Call open immediately in the click event's message chain to preserve user activation.
    chrome.sidePanel.open({ tabId: tab.id }).then(async () => {
      await preparation;
      await setDisplayMode('docked');
      await updateFloatingWindow(tab.windowId, false);
      sendResponse({ ok: true });
    }).catch(async (error) => {
      if (hasContext) await chrome.storage.session.remove(intentKey).catch(() => {});
      sendResponse({ ok: false, error: error?.message || String(error) });
    });
    return true;
  }
});
