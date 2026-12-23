const DISPLAY_MODE_KEY = 'panelDisplayMode';
const FLOATING_WINDOWS_KEY = 'floatingWindows';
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'FLOATING_STATE') {
    Promise.all([getDisplayMode(), getFloatingWindows()]).then(([mode, windows]) => {
      sendResponse({ open: mode === 'floating' && windows[sender.tab?.windowId] !== false });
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
