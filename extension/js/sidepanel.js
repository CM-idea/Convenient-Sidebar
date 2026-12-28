const STORAGE_KEY = 'shortcuts';
const floatingView = new URLSearchParams(location.search).has('floating');
document.body.classList.toggle('floating-view', floatingView);
const SETTINGS_KEY = 'settings';

const DEFAULT_SETTINGS = {
  startupPage: 'quickAccess',
  startupCustomUrl: '',
  loadMode: 'sidebar',
  searchEngine: 'google',
  searchCustomTemplate: '',
  toolbarSlotCount: 7,
};

const modalOverlay = document.getElementById('add-modal');
const modalDialog = modalOverlay.querySelector('.modal');
const modalCancel = document.getElementById('modal-cancel');
const modalSave = document.getElementById('modal-save');
const siteTitleInput = document.getElementById('site-title');
const siteUrlInput = document.getElementById('site-url');
const siteMobileInput = document.getElementById('site-mobile');
const iconPreviewImg = document.getElementById('icon-preview-img');
const iconPreview = document.getElementById('icon-preview');
const iconFileInput = document.getElementById('icon-file-input');
const iconHint = document.getElementById('icon-hint');
const shortcutsGrid = document.getElementById('shortcuts-grid');
const homeView = document.getElementById('home-view');
const pageView = document.getElementById('page-view');
const startupFrame = document.getElementById('startup-frame');
const pageLoading = document.getElementById('page-loading');
const embedFallback = document.getElementById('embed-fallback');
const embedFallbackOpenTab = document.getElementById('embed-fallback-open-tab');
const loginTip = document.getElementById('login-tip');
const loginTipOpen = document.getElementById('login-tip-open');
const loginTipRefresh = document.getElementById('login-tip-refresh');
const loginTipClose = document.getElementById('login-tip-close');
const searchInput = document.getElementById('search-input');
const searchEngineButton = document.getElementById('search-engine-button');
const searchEngineBadge = document.getElementById('search-engine-badge');
const searchEngineMenu = document.getElementById('search-engine-menu');
const dropdownBtn = document.getElementById('toolbar-dropdown-btn');
const dropdownMenu = document.getElementById('toolbar-dropdown');
const toolbar = document.querySelector('.toolbar');
const dropdownWrap = document.querySelector('.toolbar-dropdown-wrap');
const slotButtons = [...document.querySelectorAll('.toolbar-btn[data-slot]')];
const adjustModeSlot = document.getElementById('adjust-mode-slot');
const addModeSlot = document.getElementById('add-mode-slot');

let activeSlotIndex = null;
let currentIconUrl = '';
let hasCustomIcon = false;
let visibleSlotCount = slotButtons.length;
let renderedShortcuts = [];
let deleteMode = false;
let draggedShortcut = null;
let gridPointerDrag = null;
let suppressOpenUntil = 0;

function searchEngineBadgeTone(id) {
  return ['google', 'bing', 'baidu'].includes(id) ? id : 'custom';
}

function fillSearchEngineBadge(badge, engine) {
  const iconUrl = SidebarSearchEngines.getEngineIconUrl(engine?.id);
  badge.className = `search-engine-badge search-engine-badge--${searchEngineBadgeTone(engine?.id)}${iconUrl ? ' search-engine-badge--image' : ''}`;
  badge.replaceChildren();
  if (iconUrl) {
    const image = document.createElement('img');
    image.src = iconUrl;
    image.alt = '';
    image.draggable = false;
    badge.appendChild(image);
  } else {
    badge.textContent = engine?.icon || '?';
  }
}

function renderSearchEngine(settings) {
  const engines = SidebarSearchEngines.getVisibleSearchEngines(settings);
  const active = SidebarSearchEngines.getActiveSearchEngine(settings) || engines[0];
  const activeId = active?.id || '';

  fillSearchEngineBadge(searchEngineBadge, active);
  searchEngineButton.title = `当前：${active?.name || '搜索引擎'}，点击切换`;
  searchEngineButton.setAttribute('aria-label', searchEngineButton.title);
  searchEngineButton.disabled = engines.length === 0;
  if (engines.length === 0) {
    searchEngineMenu.hidden = true;
    searchEngineButton.setAttribute('aria-expanded', 'false');
  }

  searchEngineMenu.innerHTML = '';
  engines.forEach((engine) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.dataset.engine = engine.id;
    item.setAttribute('aria-checked', String(engine.id === activeId));

    const badge = document.createElement('span');
    badge.setAttribute('aria-hidden', 'true');
    fillSearchEngineBadge(badge, engine);
    const label = document.createElement('span');
    label.className = 'search-engine-menu__label';
    label.textContent = engine.name;
    item.append(badge, label);
    searchEngineMenu.appendChild(item);
  });
}

function closeSearchEngineMenu() {
  searchEngineMenu.hidden = true;
  searchEngineButton.setAttribute('aria-expanded', 'false');
}

function setModalIconPreview(iconUrl) {
  currentIconUrl = iconUrl || '';
  iconPreview.classList.toggle('icon-preview--custom', hasCustomIcon);
  if (currentIconUrl) {
    iconPreviewImg.src = currentIconUrl;
    iconPreviewImg.hidden = false;
  } else {
    iconPreviewImg.hidden = true;
    iconPreviewImg.removeAttribute('src');
  }
}

function updateIconHint() {
  if (!iconHint) return;
  iconHint.textContent = hasCustomIcon
    ? '已使用自定义图标，点击左侧图标可恢复默认'
    : '支持自定义图标，不上传则使用站点默认';
}

async function refreshModalIconFromUrl(url, remoteIconUrl = '') {
  if (!url || hasCustomIcon) return;

  try {
    const normalizedUrl = normalizeUrl(url);
    const iconUrl = await IconStore.downloadShortcutIcon(normalizedUrl, remoteIconUrl);
    setModalIconPreview(iconUrl);
  } catch (error) {
    console.warn('[便捷边栏] 下载站点图标失败:', error);
    setModalIconPreview('');
  }
}

async function handleCustomIconSelect(event) {
  const file = event.target.files?.[0];
  event.target.value = '';

  if (!file) return;

  try {
    const dataUrl = await IconStore.readImageFileAsDataUrl(file);
    hasCustomIcon = true;
    setModalIconPreview(dataUrl);
    updateIconHint();
  } catch (error) {
    window.alert(error.message || '图标上传失败，请重试');
  }
}

async function resetModalIconToDefault() {
  if (!hasCustomIcon) return;

  hasCustomIcon = false;
  updateIconHint();

  const url = siteUrlInput.value.trim();
  if (url) {
    await refreshModalIconFromUrl(url);
  } else {
    setModalIconPreview('');
  }
}
let currentSettings = { ...DEFAULT_SETTINGS };
let frameLoadGeneration = 0;
let currentPageUrl = '';
let currentPageRequestMobile = false;
let embedFallbackUrl = '';

function setEmbedFallback(visible, url = '') {
  embedFallbackUrl = url || embedFallbackUrl;
  embedFallback.hidden = !visible;
  startupFrame.hidden = visible;
  if (visible) {
    startupFrame.removeAttribute('src');
  }
}

function resolveShortcutIcon(item) {
  if (SidebarHome.isHomeUrl(item?.url)) {
    return SidebarHome.getIconUrl();
  }
  if (IconStore.isLocalIcon(item?.iconUrl)) {
    return item.iconUrl;
  }
  if (typeof item?.iconUrl === 'string' && /^https?:\/\//i.test(item.iconUrl)) {
    return item.iconUrl;
  }
  return '';
}

function getVisibleShortcuts(items) {
  return getValidShortcuts(items).filter((item) => item.hidden !== true);
}

function getGridShortcuts(items) {
  return getVisibleShortcuts(items).filter((item) => !SidebarHome.isHomeUrl(item.url));
}

function migrateHomeShortcuts(shortcuts) {
  return SidebarHome.migrateShortcuts(shortcuts);
}

function createIconFallback(label, className) {
  const fallback = document.createElement('span');
  fallback.className = className;
  fallback.textContent = String(label || '?').charAt(0).toUpperCase();
  return fallback;
}

function normalizeUrl(url) {
  let value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`;
  }
  return new URL(value).href;
}

function resolveSidebarUserAgent(requestMobile = false) {
  const base = navigator.userAgent;
  if (globalThis.SidebarEmbedRules?.resolveEmbedUserAgent) {
    return globalThis.SidebarEmbedRules.resolveEmbedUserAgent(base, requestMobile);
  }
  if (!requestMobile) return base;
  const versionMatch = String(base).match(/(?:Chrome|Chromium|Edg(?:e|A)?)\/(\d+)/i);
  const major = versionMatch ? versionMatch[1] : '131';
  return `Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;
}

async function syncFloatingCookies(url, onlyMissing = true) {
  if (!floatingView) return;
  try {
    await chrome.runtime.sendMessage({ type: 'SYNC_FLOATING_COOKIES', url, onlyMissing });
  } catch (error) {
    console.warn('[便捷边栏] 无法同步悬浮窗口的登录状态:', error);
  }
}

async function getSidebarStorageSnapshot(url) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_SITE_STORAGE_SNAPSHOT', url });
    if (response?.ok && response.entries && typeof response.entries === 'object' &&
        !Array.isArray(response.entries)) return response.entries;
  } catch (error) {
    console.warn('[便捷边栏] 无法读取站点本地存储:', error);
  }
  return {};
}

async function getRequestMobileForUrl(url) {
  if (SidebarHome.isHomeUrl(url)) return false;

  try {
    const normalized = normalizeUrl(url);
    const shortcuts = getValidShortcuts(await loadShortcuts());
    const match = shortcuts.find((item) => {
      try {
        return normalizeUrl(item.url) === normalized;
      } catch {
        return false;
      }
    });
    return Boolean(match?.requestMobile);
  } catch {
    return false;
  }
}

function buildSidebarFrameUrl(target, requestMobile = false, storageEntries = null) {
  const params = new URLSearchParams();
  params.set('anything-copilot_webview', '');
  params.set('ua', resolveSidebarUserAgent(requestMobile));
  params.set('ssc', '1');
  if (storageEntries && typeof storageEntries === 'object' && Object.keys(storageEntries).length) {
    try {
      const serialized = JSON.stringify(storageEntries);
      if (serialized.length <= 250000) params.set('storage', serialized);
    } catch {}
  }
  const url = new URL(target);
  const originalHash = url.hash;
  if (originalHash) params.set('originalHash', originalHash);
  url.hash = params.toString();
  return url.href;
}

function setPageLoading(visible) {
  pageLoading.hidden = !visible;
  pageLoading.setAttribute('aria-busy', visible ? 'true' : 'false');
}

function waitForFrameLoad(frame, timeoutMs = 12000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      frame.onload = null;
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    frame.onload = finish;
  });
}

async function loadUrlInSidebarFrame(url, requestMobile = false, { forceReload = false } = {}) {
  const target = normalizeUrl(url);
  hideLoginTip();
  currentPageUrl = target;
  currentPageRequestMobile = Boolean(requestMobile);
  frameLoadGeneration += 1;
  const generation = frameLoadGeneration;

  await syncFloatingCookies(target);
  if (generation !== frameLoadGeneration) return;

  const storageSnapshot = await getSidebarStorageSnapshot(target);
  if (generation !== frameLoadGeneration) return;

  homeView.hidden = true;
  pageView.hidden = false;
  setEmbedFallback(false);
  startupFrame.hidden = false;
  setPageLoading(true);

  await registerSidebarEmbedContext(target, requestMobile);

  if (generation !== frameLoadGeneration) return;

  if (forceReload) {
    startupFrame.src = 'about:blank';
    await waitForFrameLoad(startupFrame, 1000);
    if (generation !== frameLoadGeneration) return;
  }
  startupFrame.src = buildSidebarFrameUrl(target, requestMobile, storageSnapshot);
  await waitForFrameLoad(startupFrame, 40000);

  if (generation === frameLoadGeneration) {
    setPageLoading(false);
  }
}

async function openUrlInSidebar(url, requestMobile = false) {
  await loadUrlInSidebarFrame(url, requestMobile);
}

async function navigateToUrl(url) {
  const target = normalizeUrl(url);
  window.open(target, '_blank', 'noopener,noreferrer');
}

async function openFloatingPopupWindow(url, requestMobile = false) {
  try {
    const result = await chrome.runtime.sendMessage({
      type: 'FLOATING_OPEN_POPUP',
      url,
      requestMobile: Boolean(requestMobile),
    });
    if (result && result.ok === false) {
      console.warn('[便捷边栏] 打开悬浮小窗失败:', result.error);
    }
  } catch (error) {
    console.warn('[便捷边栏] 打开悬浮小窗失败:', error);
  }
}

async function queryActiveBrowserTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.url || /^(chrome|edge|about):/i.test(tab.url)) return null;
    if (tab.url.startsWith(chrome.runtime.getURL(''))) return null;
    return tab;
  } catch {
    return null;
  }
}

function isBrowserLoadMode(settings = currentSettings) {
  return settings.loadMode === 'browser';
}

async function openUrl(url, options = {}) {
  if (SidebarHome.isHomeUrl(url)) {
    showQuickAccessHome();
    return;
  }

  let requestMobile = options.requestMobile;
  if (requestMobile === undefined) {
    requestMobile = await getRequestMobileForUrl(url);
  }

  if (isBrowserLoadMode()) {
    await navigateToUrl(url);
    return;
  }
  if (floatingView) {
    const saved = await chrome.storage.local.get('floatingPresentation');
    if (saved.floatingPresentation === 'popup') {
      await openFloatingPopupWindow(normalizeUrl(url), Boolean(requestMobile));
      return;
    }
  }
  await openUrlInSidebar(url, requestMobile);
}

function showQuickAccessHome() {
  frameLoadGeneration += 1;
  hideLoginTip();
  currentPageUrl = '';
  startupFrame.removeAttribute('src');
  setEmbedFallback(false);
  setPageLoading(false);
  pageView.hidden = true;
  homeView.hidden = false;
  updateActiveToolbarSlot(-1);
}

async function getCurrentTab() {
  return queryActiveBrowserTab();
}

async function loadAppState() {
  const result = await chrome.storage.local.get([SETTINGS_KEY, STORAGE_KEY]);
  return {
    settings: { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) },
    shortcuts: result[STORAGE_KEY] || [],
  };
}

function buildSearchUrl(query, settings) {
  return SidebarSearchEngines.buildSearchUrl(query, settings);
}

async function applyStartupView(settings) {
  if (settings.startupPage === 'custom' && settings.startupCustomUrl.trim()) {
    try {
      if (isBrowserLoadMode(settings)) {
        await navigateToUrl(settings.startupCustomUrl);
      } else {
        const requestMobile = await getRequestMobileForUrl(settings.startupCustomUrl);
        await loadUrlInSidebarFrame(settings.startupCustomUrl, requestMobile);
        return;
      }
    } catch {
      // fall through to quick access
    }
  }

  showQuickAccessHome();
}

async function handleSearchSubmit() {
  const query = searchInput.value.trim();
  if (!query) return;

  const url = buildSearchUrl(query, currentSettings);
  if (!url) {
    searchInput.focus();
    return;
  }

  await openUrl(url);
  searchInput.value = '';
}

async function loadShortcuts() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || [];
}

async function saveShortcuts(shortcuts) {
  await chrome.storage.local.set({ [STORAGE_KEY]: shortcuts });
}

const TOOLBAR_SLOT_COUNT = 7;

function sortShortcuts(items) {
  return [...items].sort((a, b) => {
    const orderA = a.order ?? Number.MAX_SAFE_INTEGER;
    const orderB = b.order ?? Number.MAX_SAFE_INTEGER;
    const orderDiff = orderA - orderB;
    if (orderDiff !== 0) return orderDiff;
    return (a.createdAt ?? 0) - (b.createdAt ?? 0);
  });
}

function isValidShortcut(item) {
  return Boolean(item?.title?.trim() && item?.url?.trim());
}

function getValidShortcuts(items) {
  return sortShortcuts(items).filter(isValidShortcut);
}

function normalizeShortcutOrder(shortcuts) {
  return getValidShortcuts(shortcuts).map((item, index) => {
    const entry = { ...item, order: index };
    if (index < TOOLBAR_SLOT_COUNT) {
      entry.slotIndex = index;
    } else {
      delete entry.slotIndex;
    }
    return entry;
  });
}

function sameShortcut(a, b) {
  return Boolean(a && b && a.id === b.id && a.url === b.url && a.createdAt === b.createdAt);
}

function normalizeToolbarSlotCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count)) return TOOLBAR_SLOT_COUNT;
  return Math.min(TOOLBAR_SLOT_COUNT, Math.max(1, Math.round(count)));
}

function syncToolbarCapacity() {
  const count = normalizeToolbarSlotCount(currentSettings.toolbarSlotCount);

  while (slotButtons.length < count) {
    const btn = document.createElement('button');
    btn.className = 'toolbar-btn';
    btn.type = 'button';
    btn.dataset.slot = String(slotButtons.length);
    btn.setAttribute('aria-label', `快捷访问 ${slotButtons.length + 1}`);
    btn.innerHTML = '<svg class="icon icon--plus" viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M12 5V19M5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    toolbar.insertBefore(btn, dropdownWrap);
    bindSlotButton(btn);
    slotButtons.push(btn);
  }

  visibleSlotCount = count;
  slotButtons.forEach((btn, index) => { btn.hidden = index >= count; });
  toolbar.style.setProperty('--toolbar-columns', String(count + 1));
}

function clearDragState() {
  draggedShortcut = null;
  document.querySelectorAll('.shortcut--dragging, .shortcut--drag-over').forEach((el) => {
    el.classList.remove('shortcut--dragging', 'shortcut--drag-over');
  });
}

function cleanupGridPointerDrag() {
  const state = gridPointerDrag;
  if (!state) return;
  gridPointerDrag = null;
  window.removeEventListener('pointermove', state.onMove);
  window.removeEventListener('pointerup', state.onUp);
  window.removeEventListener('pointercancel', state.onUp);
  state.ghost?.remove();
  state.card?.classList.remove('shortcut-item--drag-origin');
  try {
    if (state.link?.hasPointerCapture?.(state.pointerId)) {
      state.link.releasePointerCapture(state.pointerId);
    }
  } catch {}
  shortcutsGrid.classList.remove('shortcuts-grid--dragging');
}

async function applyGridPointerOrder(orderedIds) {
  const all = getValidShortcuts(await loadShortcuts());
  const ordered = orderedIds.map((id) => all.find((item) => item.id === id)).filter(Boolean);
  if (ordered.length !== orderedIds.length) return;
  const orderedSet = new Set(orderedIds);
  const queue = [...ordered];
  const next = all.map((item) => (orderedSet.has(item.id) ? queue.shift() : item));
  const reordered = next.map((entry, index) => ({ ...entry, order: index }));
  await saveShortcuts(normalizeShortcutOrder(reordered));
  updateActiveToolbarSlot(-1);
  await refreshUI();
}

function startGridPointerDrag(event, shortcut, card) {
  if (!deleteMode || gridPointerDrag || event.button !== 0) return;
  if (event.isPrimary === false) return;
  const link = event.currentTarget;
  const rect = card.getBoundingClientRect();
  event.preventDefault();
  try { link.setPointerCapture(event.pointerId); } catch {}

  const state = {
    pointerId: event.pointerId,
    card,
    link,
    shortcut,
    startX: event.clientX,
    startY: event.clientY,
    initialOrder: [...shortcutsGrid.querySelectorAll('.shortcut-item[data-shortcut-id]')]
      .map((el) => el.dataset.shortcutId),
    moved: false,
    ghost: null,
    lastReorderAt: 0,
    onMove: null,
    onUp: null,
  };

  state.onMove = (moveEvent) => {
    if (moveEvent.pointerId !== state.pointerId) return;
    const dx = moveEvent.clientX - state.startX;
    const dy = moveEvent.clientY - state.startY;
    if (!state.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      state.moved = true;
      shortcutsGrid.classList.add('shortcuts-grid--dragging');
      const ghost = card.cloneNode(true);
      ghost.classList.add('shortcut-item--drag-ghost');
      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      document.body.appendChild(ghost);
      state.ghost = ghost;
      card.classList.add('shortcut-item--drag-origin');
    }

    moveEvent.preventDefault();
    state.ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.06)`;

    const hit = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
    const target = hit?.closest?.('.shortcut-item');
    if (!target || target === card || !shortcutsGrid.contains(target) ||
        target.classList.contains('shortcut-item--confirm') ||
        target.classList.contains('shortcut-item--drag-ghost')) return;

    const targetRect = target.getBoundingClientRect();
    if (state.lastReorderAt && performance.now() - state.lastReorderAt < 150) return;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    let after;
    if (horizontal) {
      after = dx > 0
        ? moveEvent.clientX > targetRect.left + targetRect.width * 0.68
        : moveEvent.clientX < targetRect.left + targetRect.width * 0.32;
    } else {
      after = dy > 0
        ? moveEvent.clientY > targetRect.top + targetRect.height * 0.68
        : moveEvent.clientY < targetRect.top + targetRect.height * 0.32;
    }
    if (after ? card.previousElementSibling === target : card.nextElementSibling === target) return;

    const beforeRects = new Map(
      [...shortcutsGrid.children].filter((el) => el !== card)
        .map((el) => [el, el.getBoundingClientRect()])
    );
    shortcutsGrid.insertBefore(card, after ? target.nextSibling : target);
    state.lastReorderAt = performance.now();
    if (typeof Element.prototype.animate === 'function') {
      for (const [el, beforeRect] of beforeRects) {
        const afterRect = el.getBoundingClientRect();
        const ox = beforeRect.left - afterRect.left;
        const oy = beforeRect.top - afterRect.top;
        if (!ox && !oy) continue;
        el.animate(
          [{ transform: `translate(${ox}px, ${oy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: 180, easing: 'ease-out' }
        );
      }
    }
  };

  state.onUp = (upEvent) => {
    if (upEvent.pointerId !== state.pointerId) return;
    const newOrder = [...shortcutsGrid.querySelectorAll('.shortcut-item[data-shortcut-id]')]
      .map((el) => el.dataset.shortcutId);
    const changed = state.moved && newOrder.some((id, index) => id !== state.initialOrder[index]);
    cleanupGridPointerDrag();
    if (changed) {
      void applyGridPointerOrder(newOrder).catch((error) => {
        console.warn('[便捷边栏] 保存拖拽顺序失败:', error);
      });
    }
  };

  gridPointerDrag = state;
  window.addEventListener('pointermove', state.onMove);
  window.addEventListener('pointerup', state.onUp);
  window.addEventListener('pointercancel', state.onUp);
}

function startShortcutDrag(event, shortcut) {
  draggedShortcut = shortcut;
  const dragUrl = SidebarHome.isHomeUrl(shortcut.url)
    ? chrome.runtime.getURL('sidepanel.html')
    : shortcut.url;
  event.dataTransfer.effectAllowed = 'copyMove';
  event.dataTransfer.setData('text/uri-list', dragUrl);
  event.dataTransfer.setData('text/plain', dragUrl);
  event.dataTransfer.setData('application/x-convenient-sidebar-shortcut', shortcut.url || '');
  event.currentTarget.classList.add('shortcut--dragging');
  closeDropdown();
}

function allowShortcutDrop(event, target) {
  if (!draggedShortcut || !target || sameShortcut(draggedShortcut, target)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  event.currentTarget.classList.add('shortcut--drag-over');
}

async function moveShortcut(source, target) {
  const sorted = getValidShortcuts(await loadShortcuts());
  const from = sorted.findIndex((item) => sameShortcut(item, source));
  const to = sorted.findIndex((item) => sameShortcut(item, target));
  if (from < 0 || to < 0 || from === to) return;
  const [item] = sorted.splice(from, 1);
  sorted.splice(to, 0, item);
  const reordered = sorted.map((entry, index) => ({ ...entry, order: index }));
  await saveShortcuts(normalizeShortcutOrder(reordered));
  updateActiveToolbarSlot(-1);
  await refreshUI();
}

function dropShortcut(event, target) {
  if (!draggedShortcut || !target || sameShortcut(draggedShortcut, target)) return;
  event.preventDefault();
  suppressOpenUntil = Date.now() + 350;
  const source = draggedShortcut;
  clearDragState();
  void moveShortcut(source, target);
}

function updateActiveToolbarSlot(slotIndex) {
  slotButtons.forEach((btn) => {
    btn.classList.toggle('toolbar-btn--active', Number(btn.dataset.slot) === slotIndex);
  });
}

function createDropdownMenuItem({ title, iconUrl, isHome = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toolbar-dropdown__item';
  btn.setAttribute('role', 'menuitem');
  btn.title = title;

  if (isHome) {
    SidebarHome.appendHomeIcon(btn);
  } else if (iconUrl) {
    const img = document.createElement('img');
    img.className = 'toolbar-dropdown__icon';
    img.src = iconUrl;
    img.alt = '';
    btn.appendChild(img);
  } else {
    const fallback = document.createElement('span');
    fallback.className = 'toolbar-dropdown__icon toolbar-dropdown__icon--fallback';
    fallback.textContent = title.charAt(0).toUpperCase();
    btn.appendChild(fallback);
  }

  const titleEl = document.createElement('span');
  titleEl.className = 'toolbar-dropdown__title';
  titleEl.textContent = title;
  btn.appendChild(titleEl);

  btn.addEventListener('click', () => {
    closeDropdown();
    onClick();
  });

  return btn;
}

async function openModal(slotIndex, tab) {
  activeSlotIndex = slotIndex;
  const title = tab?.title || '';
  const url = tab?.url || '';
  hasCustomIcon = false;

  siteTitleInput.value = title;
  siteUrlInput.value = url;
  if (siteMobileInput) siteMobileInput.checked = false;

  setModalIconPreview('');
  updateIconHint();

  if (url) {
    await refreshModalIconFromUrl(url, tab?.favIconUrl);
  }

  modalOverlay.hidden = false;
  siteTitleInput.focus();
}

function closeModal() {
  modalOverlay.hidden = true;
  activeSlotIndex = null;
  hasCustomIcon = false;
  setModalIconPreview('');
  updateIconHint();
}

function renderToolbarSlot(btn, shortcut) {
  const plusIcon = btn.querySelector('.icon--plus');
  btn.querySelectorAll('.toolbar-btn__icon, .toolbar-btn__icon--fallback').forEach((el) => el.remove());

  if (shortcut) {
    btn.classList.add('toolbar-btn--filled');
    btn.setAttribute('aria-label', shortcut.title);
    btn.title = `${shortcut.title}（拖动排序）`;
    btn.draggable = true;

    const iconUrl = resolveShortcutIcon(shortcut);
    if (iconUrl) {
      const img = document.createElement('img');
      img.className = 'toolbar-btn__icon';
      img.alt = '';
      img.src = iconUrl;
      btn.appendChild(img);
    } else {
      btn.appendChild(createIconFallback(shortcut.title, 'toolbar-btn__icon toolbar-btn__icon--fallback'));
    }

    if (plusIcon) plusIcon.style.display = 'none';
  } else {
    btn.classList.remove('toolbar-btn--filled');
    btn.setAttribute('aria-label', `快捷访问 ${Number(btn.dataset.slot) + 1}`);
    btn.title = '添加快捷访问';
    btn.draggable = false;
    if (plusIcon) plusIcon.style.display = '';
  }
}

function closeDropdown() {
  dropdownMenu.hidden = true;
  dropdownBtn.setAttribute('aria-expanded', 'false');
}

function openDropdown() {
  dropdownMenu.hidden = false;
  dropdownBtn.setAttribute('aria-expanded', 'true');
}

function renderDropdownMenu(shortcuts) {
  dropdownMenu.innerHTML = '';

  const overflowItems = getVisibleShortcuts(shortcuts).slice(visibleSlotCount);

  if (overflowItems.length === 0) {
    closeDropdown();
    dropdownBtn.classList.add('toolbar-btn--dropdown-empty');
    return;
  }

  dropdownBtn.classList.remove('toolbar-btn--dropdown-empty');

  overflowItems.forEach((item) => {
    dropdownMenu.appendChild(
      createDropdownMenuItem({
        title: item.title,
        iconUrl: resolveShortcutIcon(item),
        isHome: SidebarHome.isHomeUrl(item.url),
        onClick: () => openUrl(item.url, { requestMobile: item.requestMobile }),
      })
    );
  });
}

function createGridAddButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'shortcut-item shortcut-item--add';
  btn.title = '添加快捷访问';
  btn.setAttribute('aria-label', '添加快捷访问');

  const icon = document.createElement('div');
  icon.className = 'shortcut-item__icon shortcut-item__icon--add';
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M12 5V19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  btn.appendChild(icon);

  const title = document.createElement('span');
  title.className = 'shortcut-item__title';
  title.textContent = '添加';
  btn.appendChild(title);

  btn.addEventListener('click', () => {
    handleGridAddClick();
  });

  return btn;
}

function createGridDeleteButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `shortcut-item shortcut-item--manage${deleteMode ? ' shortcut-item--manage-active' : ''}`;
  btn.title = deleteMode ? '退出调整模式' : '进入调整模式';
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', String(deleteMode));

  const icon = document.createElement('div');
  icon.className = 'shortcut-item__icon shortcut-item__icon--manage';
  icon.innerHTML = '';
  btn.appendChild(icon);

  const title = document.createElement('span');
  title.className = 'shortcut-item__title';
  title.textContent = '调整';
  btn.appendChild(title);
  btn.addEventListener('click', () => {
    deleteMode = !deleteMode;
    if (deleteMode) closeDropdown();
    renderShortcutsGrid(renderedShortcuts);
    adjustModeSlot?.querySelector('.shortcut-item--manage')?.focus();
  });
  return btn;
}

function createGridConfirmButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'shortcut-item shortcut-item--confirm';
  btn.title = '确认调整并退出';
  btn.setAttribute('aria-label', btn.title);

  const icon = document.createElement('div');
  icon.className = 'shortcut-item__icon shortcut-item__icon--confirm';
  icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M5 12L10 17L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  btn.appendChild(icon);

  const title = document.createElement('span');
  title.className = 'shortcut-item__title';
  title.textContent = '确认';
  btn.appendChild(title);

  btn.addEventListener('click', () => {
    deleteMode = false;
    renderShortcutsGrid(renderedShortcuts);
    adjustModeSlot?.querySelector('.shortcut-item--manage')?.focus();
  });
  return btn;
}

async function handleGridAddClick() {
  const tab = await getCurrentTab();
  if (
    !tab?.url ||
    tab.url.startsWith('chrome://') ||
    tab.url.startsWith('edge://') ||
    tab.url.startsWith('about:')
  ) {
    alert('无法获取当前页面信息，请切换到普通网页后再试。');
    return;
  }

  openModal(null, tab);
}

function renderShortcutsGrid(shortcuts) {
  if (gridPointerDrag) cleanupGridPointerDrag();
  shortcutsGrid.innerHTML = '';
  shortcutsGrid.classList.toggle('shortcuts-grid--adjust', deleteMode);

  const items = getGridShortcuts(shortcuts);

  items.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'shortcut-item';
    card.dataset.shortcutId = item.id;
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'shortcut-item__link';
    link.title = deleteMode ? `${item.title}（拖动调整顺序）` : item.title;
    link.draggable = !deleteMode;
    if (deleteMode) {
      link.style.touchAction = 'none';
      link.addEventListener('pointerdown', (event) => startGridPointerDrag(event, item, card));
    } else {
      link.addEventListener('dragstart', (event) => startShortcutDrag(event, item));
      card.addEventListener('dragover', (event) => allowShortcutDrop(event, item));
      card.addEventListener('dragleave', () => card.classList.remove('shortcut--drag-over'));
      card.addEventListener('drop', (event) => dropShortcut(event, item));
    }

    const iconUrl = resolveShortcutIcon(item);
    if (iconUrl) {
      const img = document.createElement('img');
      img.className = 'shortcut-item__icon';
      img.src = iconUrl;
      img.alt = '';
      img.draggable = false;
      link.appendChild(img);
    } else {
      const fallback = document.createElement('div');
      fallback.className = 'shortcut-item__icon shortcut-item__icon--fallback';
      fallback.textContent = item.title.charAt(0).toUpperCase();
      link.appendChild(fallback);
    }

    const title = document.createElement('span');
    title.className = 'shortcut-item__title';
    title.textContent = item.title;
    link.appendChild(title);
    link.addEventListener('click', () => {
      if (!deleteMode && Date.now() > suppressOpenUntil) {
        openUrl(item.url, { requestMobile: item.requestMobile });
      }
    });
    card.appendChild(link);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'shortcut-item__remove';
    removeBtn.title = `删除 ${item.title}`;
    removeBtn.setAttribute('aria-label', `删除 ${item.title}`);
    removeBtn.hidden = !deleteMode;
    removeBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none"><path d="M6 6L14 14M14 6L6 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    removeBtn.addEventListener('click', () => removeShortcut(item));
    card.appendChild(removeBtn);
    shortcutsGrid.appendChild(card);
  });

  adjustModeSlot?.replaceChildren(createGridDeleteButton());
  if (addModeSlot) {
    addModeSlot.replaceChildren(createGridAddButton());
    addModeSlot.hidden = false;
  }
  if (deleteMode) shortcutsGrid.appendChild(createGridConfirmButton());
}

async function removeShortcut(shortcut) {
  const sorted = getValidShortcuts(await loadShortcuts());
  const index = sorted.findIndex((item) =>
    item.id === shortcut.id && item.url === shortcut.url && item.title === shortcut.title
  );
  if (index < 0) return;

  sorted.splice(index, 1);
  await saveShortcuts(normalizeShortcutOrder(sorted));
  updateActiveToolbarSlot(-1);
  await refreshUI();
}

function renderUI(shortcuts) {
  syncToolbarCapacity();
  const sorted = getVisibleShortcuts(shortcuts);
  renderedShortcuts = sorted;

  slotButtons.forEach((btn) => {
    if (btn.hidden) return;
    const slotIndex = Number(btn.dataset.slot);
    renderToolbarSlot(btn, sorted[slotIndex]);
  });

  renderDropdownMenu(shortcuts);
  renderShortcutsGrid(shortcuts);
}

async function refreshUI() {
  const { shortcuts: migrated, changed: homeChanged } =
    SidebarHome.migrateShortcuts(await loadShortcuts());
  const { shortcuts: withHome, changed: homeDefaultChanged } =
    SidebarHome.ensureDefaultShortcuts(migrated);
  const { shortcuts, changed: defaultChanged } = await DefaultShortcuts.ensureDefaults(withHome);
  const normalized = normalizeShortcutOrder(shortcuts);
  renderUI(normalized);
  if (homeChanged || homeDefaultChanged || defaultChanged) await saveShortcuts(normalized);
}

async function migrateLegacyShortcutIcons(shortcuts) {
  return IconStore.migrateShortcutIcons(shortcuts);
}

async function handleSlotClick(slotIndex) {
  const sorted = getVisibleShortcuts(await loadShortcuts());
  const existing = sorted[slotIndex];

  if (existing) {
    updateActiveToolbarSlot(slotIndex);
    openUrl(existing.url, { requestMobile: existing.requestMobile });
    return;
  }

  const tab = await getCurrentTab();
  if (!tab?.url || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
    alert('无法获取当前页面信息，请切换到普通网页后再试。');
    return;
  }

  openModal(slotIndex, tab);
}

async function handleSave() {
  const title = siteTitleInput.value.trim();
  const url = siteUrlInput.value.trim();

  if (!title) {
    siteTitleInput.focus();
    return;
  }

  if (!url) {
    siteUrlInput.focus();
    return;
  }

  let normalizedUrl;
  try {
    normalizedUrl = normalizeUrl(url);
  } catch {
    siteUrlInput.focus();
    return;
  }

  modalSave.disabled = true;

  try {
    let iconUrl = currentIconUrl;
    if (!IconStore.isLocalIcon(iconUrl)) {
      iconUrl = await IconStore.downloadShortcutIcon(normalizedUrl, currentIconUrl);
    }

    const sorted = getValidShortcuts(await loadShortcuts());
    const entry = {
      id: Date.now().toString(),
      title,
      url: normalizedUrl,
      iconUrl,
      requestMobile: Boolean(siteMobileInput?.checked),
      createdAt: Date.now(),
      order: sorted.length,
    };

    const normalized = normalizeShortcutOrder([...sorted, entry]);
    const shouldOpenAfterSave = activeSlotIndex != null;
    await saveShortcuts(normalized);
    closeModal();
    await refreshUI();

    const newIndex = normalized.findIndex((item) => item.id === entry.id);
    if (newIndex >= 0 && newIndex < visibleSlotCount) {
      updateActiveToolbarSlot(newIndex);
    }

    if (shouldOpenAfterSave) {
      openUrl(normalizedUrl, { requestMobile: entry.requestMobile });
    }
  } finally {
    modalSave.disabled = false;
  }
}

function bindSlotButton(btn) {
  btn.addEventListener('click', () => {
    if (deleteMode || Date.now() <= suppressOpenUntil) return;
    closeDropdown();
    handleSlotClick(Number(btn.dataset.slot));
  });
  btn.addEventListener('dragstart', (event) => {
    const shortcut = renderedShortcuts[Number(btn.dataset.slot)];
    if (!shortcut) { event.preventDefault(); return; }
    startShortcutDrag(event, shortcut);
  });
  btn.addEventListener('dragover', (event) => {
    allowShortcutDrop(event, renderedShortcuts[Number(btn.dataset.slot)]);
  });
  btn.addEventListener('dragleave', () => btn.classList.remove('shortcut--drag-over'));
  btn.addEventListener('drop', (event) => {
    dropShortcut(event, renderedShortcuts[Number(btn.dataset.slot)]);
  });
}

slotButtons.forEach(bindSlotButton);
document.addEventListener('dragend', clearDragState);
new ResizeObserver(() => { if (!draggedShortcut) void refreshUI(); }).observe(toolbar);

dropdownBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (deleteMode) return;
  if (dropdownBtn.classList.contains('toolbar-btn--dropdown-empty')) return;

  if (dropdownMenu.hidden) {
    openDropdown();
  } else {
    closeDropdown();
  }
});

document.addEventListener('click', () => {
  if (!dropdownMenu.hidden) {
    closeDropdown();
  }
});

dropdownMenu.addEventListener('click', (event) => {
  event.stopPropagation();
});

modalCancel.addEventListener('click', closeModal);
modalSave.addEventListener('click', handleSave);
iconFileInput.addEventListener('change', handleCustomIconSelect);
iconPreview.addEventListener('click', resetModalIconToDefault);

siteUrlInput.addEventListener('blur', () => {
  const url = siteUrlInput.value.trim();
  if (url) {
    refreshModalIconFromUrl(url);
  }
});

modalDialog.addEventListener('click', (event) => {
  event.stopPropagation();
});

modalOverlay.addEventListener('click', closeModal);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!modalOverlay.hidden) {
      closeModal();
    } else if (deleteMode) {
      deleteMode = false;
      renderShortcutsGrid(renderedShortcuts);
    } else if (!searchEngineMenu.hidden) {
      closeSearchEngineMenu();
      searchEngineButton.focus();
    } else if (!dropdownMenu.hidden) {
      closeDropdown();
    }
  }
});

// 首次 iframe 加载由扩展页面发起，可以用 initiatorDomains=[扩展 ID] 精确命中。
// 但站点内部点击登录后的跳转由站点自己的文档发起，必须按侧边栏所在的标签页
// 放行 X-Frame-Options / CSP，否则登录页会被浏览器拒绝显示，看起来就是“点击无效”。
// 每个侧边栏页面分配自己的 session 规则 ID，页面卸载时清理，彼此互不覆盖。
let embedNavigationRuleIds = null;
let embedNavigationRuleIdsPromise = null;
let embedHostTabRequest = null;
let embedNavigationRuleUpdate = Promise.resolve();
let embedNavigationRefreshTimer = 0;
let embedNavigationDisposed = false;

function allocateEmbedNavigationRuleIds(existingRules) {
  const used = new Set(existingRules.map((rule) => rule.id));
  let base = 1000 + Math.floor(Math.random() * 500000000) * 2;
  while (used.has(base) || used.has(base + 1)) base += 2;
  return { desktop: base, mobile: base + 1 };
}

async function getEmbedNavigationRuleIds() {
  if (embedNavigationRuleIds) return embedNavigationRuleIds;
  if (!embedNavigationRuleIdsPromise) {
    embedNavigationRuleIdsPromise = chrome.declarativeNetRequest.getSessionRules()
      .then(allocateEmbedNavigationRuleIds)
      .catch((error) => {
        embedNavigationRuleIdsPromise = null;
        throw error;
      });
  }
  embedNavigationRuleIds = await embedNavigationRuleIdsPromise;
  return embedNavigationRuleIds;
}

async function resolveEmbedHostTabInfo() {
  if (embedHostTabRequest) return embedHostTabRequest;
  embedHostTabRequest = chrome.runtime.sendMessage({
    type: 'GET_EMBED_HOST_TAB',
    floating: floatingView,
  }).then((result) => {
    if (result && Number.isInteger(result.tabId) && result.tabId > 0) return result;
    return null;
  }).catch(() => {
    // Service Worker 正在唤醒或暂时不可用时允许下次重试。
    embedHostTabRequest = null;
    return null;
  });
  return embedHostTabRequest;
}

async function resolveEmbedNavigationTabIds() {
  const hostTab = await resolveEmbedHostTabInfo();
  if (hostTab?.tabId) return [hostTab.tabId];

  // 原生侧边栏不是标签页：请求可能归属活动标签页，也可能不带 tabId（-1），
  // 所以把 -1 和侧边栏所在窗口的全部标签页都纳入范围。
  const ids = new Set([-1]);
  try {
    const currentWindow = await chrome.windows.getCurrent();
    if (currentWindow?.id != null) {
      const tabs = await chrome.tabs.query({ windowId: currentWindow.id });
      for (const tab of tabs) {
        if (Number.isInteger(tab.id) && tab.id > 0) ids.add(tab.id);
      }
    }
  } catch {}
  return [...ids];
}

async function syncEmbedNavigationRules(requestMobile = false) {
  const run = async () => {
    if (embedNavigationDisposed) return;
    const ids = await getEmbedNavigationRuleIds();
    const tabIds = await resolveEmbedNavigationTabIds();
    if (embedNavigationDisposed) return;
    const rules = [];
    const builder = globalThis.SidebarEmbedRules?.buildSidebarNavigationRule;
    if (builder && tabIds.length) {
      const ruleId = requestMobile ? ids.mobile : ids.desktop;
      rules.push(builder(ruleId, navigator.userAgent, Boolean(requestMobile), tabIds));
    }
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ids.desktop, ids.mobile],
      addRules: rules,
    });
  };
  embedNavigationRuleUpdate = embedNavigationRuleUpdate.catch(() => {}).then(run);
  return embedNavigationRuleUpdate;
}

async function releaseEmbedNavigationRules() {
  const ids = embedNavigationRuleIds;
  embedNavigationRuleIds = null;
  embedNavigationRuleIdsPromise = null;
  embedHostTabRequest = null;
  if (!ids) return;
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ids.desktop, ids.mobile],
    });
  } catch {}
}

function scheduleEmbedNavigationRuleRefresh() {
  if (floatingView) return;
  clearTimeout(embedNavigationRefreshTimer);
  embedNavigationRefreshTimer = setTimeout(() => {
    embedNavigationRefreshTimer = 0;
    if (!currentPageUrl) return;
    syncEmbedNavigationRules(currentPageRequestMobile).catch((error) => {
      console.warn('[便捷边栏] 刷新内嵌页面跳转规则失败:', error);
    });
  }, 250);
}

if (!floatingView && chrome.tabs?.onCreated) {
  chrome.tabs.onCreated.addListener(scheduleEmbedNavigationRuleRefresh);
  chrome.tabs.onRemoved.addListener(scheduleEmbedNavigationRuleRefresh);
  chrome.tabs.onAttached.addListener(scheduleEmbedNavigationRuleRefresh);
  chrome.tabs.onDetached.addListener(scheduleEmbedNavigationRuleRefresh);
}

window.addEventListener('pagehide', () => {
  embedNavigationDisposed = true;
  clearTimeout(embedNavigationRefreshTimer);
  void releaseEmbedNavigationRules();
});

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  embedNavigationDisposed = false;
  if (!currentPageUrl) return;
  syncEmbedNavigationRules(currentPageRequestMobile).catch((error) => {
    console.warn('[便捷边栏] 恢复内嵌页面跳转规则失败:', error);
  });
});

async function registerSidebarEmbedContext(url, requestMobile = false) {
  const ua = navigator.userAgent;

  try {
    const rules = globalThis.SidebarEmbedRules;

    if (rules?.registerSidebarEmbedContext) {
      await rules.registerSidebarEmbedContext(-1, url || '', ua, requestMobile);
    } else {
      const response = await chrome.runtime.sendMessage({
        type: 'REGISTER_SIDEBAR_EMBED',
        tabId: -1,
        url: url || '',
        userAgent: ua,
        requestMobile,
      });
      if (response && !response.ok) {
        console.warn('[便捷边栏] 注册嵌入规则失败:', response.error);
      }
    }
  } catch (error) {
    console.warn('[便捷边栏] 注册嵌入规则失败:', error);
  }

  try {
    await syncEmbedNavigationRules(requestMobile);
  } catch (error) {
    console.warn('[便捷边栏] 注册内嵌页面跳转规则失败:', error);
  }
}

async function init() {
  const { settings, shortcuts } = await loadAppState();
  currentSettings = settings;
  renderSearchEngine(settings);

  const { shortcuts: homeMigrated, changed: homeChanged } = migrateHomeShortcuts(shortcuts);
  const { shortcuts: withHome, changed: homeDefaultChanged } =
    SidebarHome.ensureDefaultShortcuts(homeMigrated);
  const { shortcuts: withDefault, changed: defaultChanged } =
    await DefaultShortcuts.ensureDefaults(withHome);
  const workingShortcuts = withDefault;

  const normalized = normalizeShortcutOrder(workingShortcuts);
  renderUI(normalized);

  if (homeChanged || homeDefaultChanged || defaultChanged) {
    await saveShortcuts(normalized);
  }

  migrateLegacyShortcutIcons(workingShortcuts)
    .then(async ({ shortcuts: migrated, changed }) => {
      if (!changed) return;
      // 图标下载可能在用户删除快捷访问后才结束，只更新仍存在的项目。
      const latest = await loadShortcuts();
      const next = normalizeShortcutOrder(latest.map((item) => {
        const index = workingShortcuts.findIndex((old) => old.id === item.id && old.url === item.url);
        if (index < 0 || item.iconUrl !== workingShortcuts[index].iconUrl) return item;
        return { ...item, iconUrl: migrated[index].iconUrl };
      }));
      await saveShortcuts(next);
      renderUI(next);
    })
    .catch((error) => {
      console.warn('[便捷边栏] 迁移快捷访问图标失败:', error);
    });

  registerSidebarEmbedContext().catch((error) => {
    console.warn('[便捷边栏] 初始化嵌入规则失败:', error);
  });
  applyToolbarIcon(currentSettings).catch(() => {});

  const floatingParams = floatingView ? new URLSearchParams(location.search) : null;
  const dockIntent = floatingView ? null : await consumeDockIntent();
  const railShortcut = floatingParams?.get('rail') || dockIntent?.shortcutId || '';
  const floatingUrl = floatingParams?.get('url') || dockIntent?.pageUrl || '';
  const floatingMobile = floatingView
    ? floatingParams?.get('mobile') === '1'
    : dockIntent?.pageMobile === true;
  if (railShortcut === '__add__') {
    showQuickAccessHome();
    await openModal(null, await getCurrentTab());
  } else if (railShortcut) {
    const selected = normalized.find((item) => item.id === railShortcut);
    if (!selected || SidebarHome.isHomeUrl(selected.url)) {
      showQuickAccessHome();
    } else {
      try {
        await loadUrlInSidebarFrame(selected.url, Boolean(selected.requestMobile));
      } catch (error) {
        console.warn('[便捷边栏] 无法加载快捷访问:', error);
        showQuickAccessHome();
      }
    }
  } else if (floatingUrl) {
    try {
      await loadUrlInSidebarFrame(floatingUrl, floatingMobile);
    } catch (error) {
      console.warn('[便捷边栏] 无法加载当前页面:', error);
      showQuickAccessHome();
    }
  } else {
    await applyStartupView(currentSettings);
  }
}

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    handleSearchSubmit();
  }
});

searchInput.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types?.includes('application/x-convenient-sidebar-shortcut')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});

searchInput.addEventListener('drop', (event) => {
  const shortcutUrl = event.dataTransfer?.getData('application/x-convenient-sidebar-shortcut');
  if (!shortcutUrl) return;
  event.preventDefault();
  searchInput.value = '';
  if (SidebarHome.isHomeUrl(shortcutUrl)) {
    showQuickAccessHome();
    return;
  }
  void openUrl(shortcutUrl);
});

window.addEventListener('message', async (event) => {
  if (!floatingView) return;
  if (event.source !== startupFrame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'SIDEBAR_SITE_COOKIE') return;
  if (typeof data.cookie !== 'string' || data.cookie.length > 8192) return;
  if (typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) return;
  try {
    await chrome.runtime.sendMessage({
      type: 'SET_FLOATING_SITE_COOKIE',
      cookie: data.cookie,
      url: data.url,
    });
  } catch (error) {
    console.warn('[便捷边栏] 无法写入悬浮窗口 Cookie:', error);
  }
});

window.addEventListener('message', (event) => {
  if (event.source !== startupFrame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'SIDEBAR_LOGIN_HINT') return;
  if (typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) return;
  if (pageView.hidden) return;
  showLoginTip(data.url);
});

window.addEventListener('message', (event) => {
  if (!floatingView || window.parent === window) return;
  if (event.source !== window.parent || event.data?.type !== 'SIDEBAR_FLOATING_REFRESH') return;
  if (pageView.hidden) {
    window.location.reload();
    return;
  }
  const url = currentPageUrl || embedFallbackUrl;
  if (!url) {
    window.location.reload();
    return;
  }
  void loadUrlInSidebarFrame(url, currentPageRequestMobile, { forceReload: true }).catch((error) => {
    console.warn('[便捷边栏] 刷新悬浮页面失败:', error);
  });
});

window.addEventListener('message', (event) => {
  if (event.source !== startupFrame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'SIDEBAR_SITE_STORAGE') return;
  if (typeof data.origin !== 'string' || !/^https?:\/\//i.test(data.origin)) return;
  if (!data.entries || typeof data.entries !== 'object' || Array.isArray(data.entries)) return;
  let frameOrigin = '';
  try { frameOrigin = new URL(currentPageUrl || startupFrame.src).origin; } catch {}
  if (data.origin !== frameOrigin) return;
  void chrome.runtime.sendMessage({
    type: 'SAVE_SITE_STORAGE',
    origin: data.origin,
    entries: data.entries,
  }).catch(() => {});
});

searchEngineButton.addEventListener('click', (event) => {
  event.stopPropagation();
  searchEngineMenu.hidden = !searchEngineMenu.hidden;
  searchEngineButton.setAttribute('aria-expanded', String(!searchEngineMenu.hidden));
});

searchEngineMenu.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-engine]');
  if (!button || button.disabled) return;
  event.stopPropagation();
  const settings = { ...currentSettings, searchEngine: button.dataset.engine };
  currentSettings = settings;
  renderSearchEngine(settings);
  closeSearchEngineMenu();
  searchInput.focus();
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.search-box')) closeSearchEngineMenu();
});

embedFallbackOpenTab.addEventListener('click', () => {
  if (embedFallbackUrl) {
    navigateToUrl(embedFallbackUrl);
  }
});

let loginTipUrl = '';

function hideLoginTip() {
  loginTip.hidden = true;
  loginTipUrl = '';
}

function showLoginTip(url) {
  if (!/^https?:\/\//i.test(url || '')) return;
  loginTipUrl = url;
  loginTip.hidden = false;
}

loginTipClose.addEventListener('click', hideLoginTip);
loginTipOpen.addEventListener('click', () => {
  if (!/^https?:\/\//i.test(loginTipUrl)) return;
  void chrome.tabs.create({ url: loginTipUrl }).catch((error) => {
    console.warn('[便捷边栏] 无法在新标签页打开登录页:', error);
  });
});
loginTipRefresh.addEventListener('click', () => {
  hideLoginTip();
  const target = currentPageUrl || embedFallbackUrl || loginTipUrl;
  if (!target) return;
  void (async () => {
    // 像 AI Sidebar 的“修复 Cookie”一样，登录后刷新时用普通浏览器的 Cookie
    // 覆盖悬浮分区里的旧值（仅缺失时补副本会保留登录前的旧 Cookie）。
    await syncFloatingCookies(target, false);
    await loadUrlInSidebarFrame(target, currentPageRequestMobile, { forceReload: true });
  })().catch((error) => {
    console.warn('[便捷边栏] 登录后刷新内嵌页面失败:', error);
  });
});

function getCurrentEmbeddedPageContext() {
  if (pageView.hidden) return null;
  const pageUrl = currentPageUrl || startupFrame.src || '';
  if (!/^https?:\/\//i.test(pageUrl)) return null;

  let match = null;
  try {
    const currentUrl = new URL(pageUrl).href;
    match = getVisibleShortcuts(renderedShortcuts).find((item) => {
      if (SidebarHome.isHomeUrl(item.url)) return false;
      try { return new URL(item.url).href === currentUrl; } catch { return false; }
    }) || null;
  } catch {}

  let pageTitle = match?.title || '';
  if (!pageTitle) {
    try { pageTitle = new URL(pageUrl).hostname; } catch {}
  }
  return {
    shortcutId: match?.id || '',
    pageUrl,
    pageTitle,
    pageMobile: Boolean(match?.requestMobile),
  };
}

async function consumeDockIntent() {
  try {
    const window = await chrome.windows.getCurrent();
    if (window?.id == null) return null;
    const key = `sidebarDockIntent:${window.id}`;
    let intent = (await chrome.storage.session.get(key))[key];
    if (!intent) return null;
    const deadline = Date.now() + 8000;
    while (intent && !intent.ready && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      intent = (await chrome.storage.session.get(key))[key];
    }
    await chrome.storage.session.remove(key).catch(() => {});
    if (!intent || Date.now() - Number(intent.createdAt || 0) > 15000) return null;
    return intent;
  } catch (error) {
    console.warn('[便捷边栏] 读取侧栏恢复信息失败:', error);
    return null;
  }
}

document.getElementById('float-mode-button').addEventListener('click', async () => {
  const button = document.getElementById('float-mode-button');
  button.disabled = true;
  try {
    const pageContext = getCurrentEmbeddedPageContext();
    const result = await chrome.runtime.sendMessage({
      type: 'FLOATING_FROM_DOCK',
      ...(pageContext || {}),
    });
    if (!result?.ok) throw new Error(result?.error || '无法打开悬浮边栏');
  } catch (error) {
    window.alert(error.message || '悬浮边栏暂不可用');
  } finally {
    button.disabled = false;
  }
});

init();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) {
    refreshUI();
  }
  if (area === 'local' && changes[SETTINGS_KEY]) {
    const previous = currentSettings;
    currentSettings = { ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) };
    renderSearchEngine(currentSettings);
    if (previous.startupPage !== currentSettings.startupPage ||
        previous.startupCustomUrl !== currentSettings.startupCustomUrl ||
        previous.loadMode !== currentSettings.loadMode) {
      applyStartupView(currentSettings).catch(() => {});
    }
    if (previous.toolbarSlotCount !== currentSettings.toolbarSlotCount) {
      void refreshUI();
    }
  }
});
