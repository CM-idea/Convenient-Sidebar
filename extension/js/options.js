const SETTINGS_KEY = 'settings';
const SHORTCUTS_KEY = 'shortcuts';

const DRAG_ICON_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none"><circle cx="5.5" cy="4" r="1.25" fill="currentColor"/><circle cx="10.5" cy="4" r="1.25" fill="currentColor"/><circle cx="5.5" cy="8" r="1.25" fill="currentColor"/><circle cx="10.5" cy="8" r="1.25" fill="currentColor"/><circle cx="5.5" cy="12" r="1.25" fill="currentColor"/><circle cx="10.5" cy="12" r="1.25" fill="currentColor"/></svg>';
const PLUS_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M12 5V19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M5 12H19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const CLOSE_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path d="M8 8L16 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M16 8L8 16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const DEFAULT_SETTINGS = {
  startupPage: 'quickAccess',
  startupCustomUrl: '',
  loadMode: 'sidebar',
  searchEngine: 'google',
  searchCustomTemplate: '',
  searchEngines: [],
  toolbarSlotCount: 7,
  iconTheme: 'light',
  iconCustomUrl: '',
  iconCustomColor: '',
};

const settingsNavItems = document.querySelectorAll('.options-nav__item');
const settingsPanels = document.querySelectorAll('.options-panel');
const startupCustomUrlInput = document.getElementById('startup-custom-url');
const searchEngineListEl = document.getElementById('search-engine-list');
const toolbarSlotCountInput = document.getElementById('toolbar-slot-count');
const bookmarkListEl = document.getElementById('bookmark-list');
const bookmarkModalOverlay = document.getElementById('bookmark-edit-modal');
const bookmarkModalDialog = bookmarkModalOverlay.querySelector('.modal');
const bookmarkModalCancel = document.getElementById('bookmark-modal-cancel');
const bookmarkModalSave = document.getElementById('bookmark-modal-save');
const bookmarkModalTitleInput = document.getElementById('bookmark-modal-title');
const bookmarkModalUrlInput = document.getElementById('bookmark-modal-url');
const bookmarkModalMobileInput = document.getElementById('bookmark-modal-mobile');
const bookmarkIconPreview = document.getElementById('bookmark-icon-preview');
const bookmarkIconPreviewImg = document.getElementById('bookmark-icon-preview-img');
const bookmarkIconFileInput = document.getElementById('bookmark-icon-file-input');
const bookmarkIconHint = document.getElementById('bookmark-icon-hint');
const optionsVersionEl = document.getElementById('options-version');
const iconThemeCustomFileInput = document.getElementById('icon-theme-custom-file');
const iconThemeCustomPreviewImg = document.getElementById('icon-theme-custom-preview-img');
const iconThemeCustomPreview = document.getElementById('icon-theme-custom-preview');
const iconThemeCustomColorInput = document.getElementById('icon-theme-custom-color');
const iconThemeColorPreview = document.getElementById('icon-theme-color-preview');
const backupFileInput = document.getElementById('backup-file');
const backupStatus = document.getElementById('backup-status');
const syncStatus = document.getElementById('sync-status');
let customColorSaveTimer = 0;
let iconThemeApplyToken = 0;
let toolbarSlotSaveTimer = 0;
let searchEngineRows = [];
let activeSearchEngineId = '';
let searchEngineDragIndex = null;
let searchEngineSaveTimer = 0;

function showSyncStatus(status) {
  if (!syncStatus) return;
  syncStatus.textContent = status?.message || '正在等待同步配置…';
  syncStatus.style.color = status?.ok === false ? '#b42318' : '#267049';
}

chrome.storage.local.get('sidebarSyncStatus').then((value) =>
  showSyncStatus(value.sidebarSyncStatus)).catch(() => showSyncStatus(null));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.sidebarSyncStatus) {
    showSyncStatus(changes.sidebarSyncStatus.newValue);
  }
});

if (optionsVersionEl) {
  optionsVersionEl.textContent = `V ${chrome.runtime.getManifest().version}`;
}

function updateCustomIconThemePreview(iconUrl) {
  const placeholder = iconThemeCustomPreview?.querySelector('.options-icon-preview__placeholder');
  if (!iconThemeCustomPreviewImg) return;

  if (iconUrl) {
    iconThemeCustomPreviewImg.src = iconUrl;
    iconThemeCustomPreviewImg.hidden = false;
    placeholder?.setAttribute('hidden', '');
  } else {
    iconThemeCustomPreviewImg.hidden = true;
    iconThemeCustomPreviewImg.removeAttribute('src');
    placeholder?.removeAttribute('hidden');
  }
}

function updateCustomIconColorPreview(color) {
  if (!iconThemeColorPreview) return;
  iconThemeColorPreview.style.backgroundColor =
    normalizeCustomIconColor(color) || DEFAULT_CUSTOM_ICON_COLOR;
}

async function applyToolbarIconSettings(settings) {
  await applyToolbarIcon({
    iconTheme: settings.iconTheme,
    iconCustomUrl: settings.iconCustomUrl || '',
    iconCustomColor: settings.iconCustomColor || '',
  });
}

async function saveCustomToolbarIcon(dataUrl) {
  const settings = await loadSettings();
  settings.iconCustomUrl = dataUrl;
  await saveSettings(settings);
  updateCustomIconThemePreview(dataUrl);

  if (settings.iconTheme === 'custom') {
    await applyToolbarIconSettings(settings);
  }
}

async function handleCustomIconThemeFileSelect(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    const dataUrl = await IconStore.readImageFileAsDataUrl(file);
    await saveCustomToolbarIcon(dataUrl);
  } catch (error) {
    window.alert(error.message || '图标上传失败，请重试');
  }
}

function openCustomIconThemeFilePicker() {
  iconThemeCustomFileInput?.click();
}

async function saveCustomIconColor(rawColor) {
  const color = normalizeCustomIconColor(rawColor);
  if (!color) return false;
  updateCustomIconColorPreview(color);

  const token = ++iconThemeApplyToken;
  const settings = await loadSettings();
  if (token !== iconThemeApplyToken) return false;

  settings.iconTheme = 'color';
  settings.iconCustomColor = color;
  await saveSettings(settings);
  if (token !== iconThemeApplyToken) return false;

  document.querySelectorAll('input[name="icon-theme"]').forEach((input) => {
    input.checked = input.value === 'color';
  });
  try {
    await applyToolbarIconSettings(settings);
  } catch (error) {
    console.error('切换自定义图标颜色失败:', error);
  }
  return true;
}

iconThemeCustomFileInput?.addEventListener('change', handleCustomIconThemeFileSelect);

iconThemeCustomColorInput?.addEventListener('input', () => {
  const rawColor = iconThemeCustomColorInput.value;
  const color = normalizeCustomIconColor(rawColor);
  if (color) updateCustomIconColorPreview(color);
  iconThemeCustomColorInput.classList.toggle(
    'options-icon-option__color-input--invalid',
    Boolean(rawColor.trim()) && !color,
  );
  clearTimeout(customColorSaveTimer);
  if (!color) return;

  document.querySelectorAll('input[name="icon-theme"]').forEach((input) => {
    input.checked = input.value === 'color';
  });
  customColorSaveTimer = setTimeout(() => {
    customColorSaveTimer = 0;
    void saveCustomIconColor(color);
  }, 180);
});

iconThemeCustomColorInput?.addEventListener('change', async () => {
  clearTimeout(customColorSaveTimer);
  customColorSaveTimer = 0;
  const rawColor = iconThemeCustomColorInput.value;
  const color = normalizeCustomIconColor(rawColor);
  if (color) {
    const saved = await saveCustomIconColor(color);
    if (saved) iconThemeCustomColorInput.value = color;
    iconThemeCustomColorInput.classList.remove('options-icon-option__color-input--invalid');
  } else if (rawColor.trim()) {
    const settings = await loadSettings();
    iconThemeCustomColorInput.value = normalizeCustomIconColor(settings.iconCustomColor) || '';
    updateCustomIconColorPreview(settings.iconCustomColor);
    iconThemeCustomColorInput.classList.remove('options-icon-option__color-input--invalid');
  }
});

iconThemeCustomColorInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    iconThemeCustomColorInput.blur();
  }
});

iconThemeCustomPreview?.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  openCustomIconThemeFilePicker();
});

document.getElementById('icon-theme-custom-upload-text')?.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  openCustomIconThemeFilePicker();
});

let bookmarkRows = [];
let bookmarkSaveTimer = null;
let dragSourceIndex = null;
let editingBookmarkIndex = null;
let bookmarkModalMode = 'edit';
let bookmarkModalIconUrl = '';
let bookmarkModalHasCustomIcon = false;

function setBookmarkModalMode(mode) {
  bookmarkModalMode = mode;
  bookmarkModalSave.textContent = mode === 'add' ? '添加' : '修改';
}

function setBookmarkModalIconPreview(iconUrl) {
  bookmarkModalIconUrl = iconUrl || '';
  bookmarkIconPreview.classList.toggle('icon-preview--custom', bookmarkModalHasCustomIcon);
  if (bookmarkModalIconUrl) {
    bookmarkIconPreviewImg.src = bookmarkModalIconUrl;
    bookmarkIconPreviewImg.hidden = false;
  } else {
    bookmarkIconPreviewImg.hidden = true;
    bookmarkIconPreviewImg.removeAttribute('src');
  }
}

function updateBookmarkModalIconHint() {
  if (!bookmarkIconHint) return;
  bookmarkIconHint.textContent = bookmarkModalHasCustomIcon
    ? '已使用自定义图标，点击左侧图标可恢复默认'
    : '支持自定义图标，不上传则使用站点默认';
}

async function refreshBookmarkModalIconFromUrl(url, remoteIconUrl = '') {
  if (!url || bookmarkModalHasCustomIcon) return;

  if (SidebarHome.isHomeInput(url) || SidebarHome.isHomeUrl(url)) {
    setBookmarkModalIconPreview(SidebarHome.getIconUrl());
    return;
  }

  try {
    const normalizedUrl = normalizeUrl(url);
    const iconUrl = await IconStore.downloadShortcutIcon(normalizedUrl, remoteIconUrl);
    setBookmarkModalIconPreview(iconUrl);
  } catch {
    setBookmarkModalIconPreview('');
  }
}

async function handleBookmarkModalIconSelect(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    const dataUrl = await IconStore.readImageFileAsDataUrl(file);
    bookmarkModalHasCustomIcon = true;
    setBookmarkModalIconPreview(dataUrl);
    updateBookmarkModalIconHint();
  } catch (error) {
    window.alert(error.message || '图标上传失败，请重试');
  }
}

async function resetBookmarkModalIconToDefault() {
  if (!bookmarkModalHasCustomIcon) return;

  bookmarkModalHasCustomIcon = false;
  updateBookmarkModalIconHint();

  const url = bookmarkModalUrlInput.value.trim();
  if (url) {
    await refreshBookmarkModalIconFromUrl(url);
  } else {
    setBookmarkModalIconPreview('');
  }
}

function closeBookmarkEditModal() {
  bookmarkModalOverlay.hidden = true;
  editingBookmarkIndex = null;
  bookmarkModalMode = 'edit';
  bookmarkModalHasCustomIcon = false;
  setBookmarkModalIconPreview('');
  updateBookmarkModalIconHint();
  setBookmarkModalMode('edit');
  if (bookmarkModalMobileInput) bookmarkModalMobileInput.checked = false;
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

async function openBookmarkAddModal() {
  setBookmarkModalMode('add');
  editingBookmarkIndex = null;
  bookmarkModalHasCustomIcon = false;

  bookmarkModalTitleInput.value = '';
  bookmarkModalUrlInput.value = '';
  if (bookmarkModalMobileInput) bookmarkModalMobileInput.checked = false;
  setBookmarkModalIconPreview('');
  updateBookmarkModalIconHint();

  try {
    const tab = await queryActiveBrowserTab();
    const tabUrl = tab?.url || '';
    if (tabUrl && /^https?:\/\//i.test(tabUrl)) {
      bookmarkModalTitleInput.value = tab.title || '';
      bookmarkModalUrlInput.value = tabUrl;
      await refreshBookmarkModalIconFromUrl(tabUrl, tab.favIconUrl);
    }
  } catch {
    // ignore tab query errors
  }

  bookmarkModalOverlay.hidden = false;
  bookmarkModalTitleInput.focus();
}

async function openBookmarkEditModal(index) {
  const row = bookmarkRows[index];
  if (!row) return;

  setBookmarkModalMode('edit');
  editingBookmarkIndex = index;
  bookmarkModalHasCustomIcon = IconStore.isLocalIcon(row.iconUrl);

  bookmarkModalTitleInput.value = row.title;
  bookmarkModalUrlInput.value = SidebarHome.formatUrlForDisplay(row.url);
  if (bookmarkModalMobileInput) bookmarkModalMobileInput.checked = Boolean(row.requestMobile);
  updateBookmarkModalIconHint();

  if (bookmarkModalHasCustomIcon) {
    setBookmarkModalIconPreview(row.iconUrl);
  } else if (row.url.trim()) {
    setBookmarkModalIconPreview('');
    await refreshBookmarkModalIconFromUrl(row.url);
  } else {
    setBookmarkModalIconPreview('');
  }

  bookmarkModalOverlay.hidden = false;
  bookmarkModalTitleInput.focus();
}

async function handleBookmarkModalSave() {
  let title = bookmarkModalTitleInput.value.trim();
  const url = bookmarkModalUrlInput.value.trim();

  if (!url) {
    bookmarkModalUrlInput.focus();
    return;
  }

  let normalizedUrl;
  if (SidebarHome.isHomeInput(url)) {
    normalizedUrl = SidebarHome.URL;
    if (!title) title = SidebarHome.DEFAULT_TITLE;
  } else {
    if (!title) {
      bookmarkModalTitleInput.focus();
      return;
    }

    try {
      normalizedUrl = normalizeUrl(url);
    } catch {
      bookmarkModalUrlInput.focus();
      return;
    }
  }

  if (SidebarHome.isHomeUrl(normalizedUrl)) {
    const current = bookmarkRows[editingBookmarkIndex];
    if (bookmarkModalMode === 'add' || !SidebarHome.isHomeUrl(current?.url)) {
      window.alert('主页已存在，无需重复添加。');
      return;
    }
  }

  bookmarkModalSave.disabled = true;

  try {
    let iconUrl = bookmarkModalIconUrl;
    if (SidebarHome.isHomeUrl(normalizedUrl)) {
      iconUrl = SidebarHome.getIconUrl();
    } else if (!IconStore.isLocalIcon(iconUrl)) {
      iconUrl = await IconStore.downloadShortcutIcon(normalizedUrl, bookmarkModalIconUrl);
    }

    if (bookmarkModalMode === 'add') {
      bookmarkRows.push({
        id: `bm-${Date.now()}`,
        title,
        url: normalizedUrl,
        iconUrl,
        requestMobile: Boolean(bookmarkModalMobileInput?.checked),
        createdAt: Date.now(),
        order: bookmarkRows.length,
      });
    } else if (editingBookmarkIndex != null) {
      bookmarkRows[editingBookmarkIndex] = {
        ...bookmarkRows[editingBookmarkIndex],
        title,
        url: normalizedUrl,
        iconUrl,
        requestMobile: Boolean(bookmarkModalMobileInput?.checked),
      };
    }

    closeBookmarkEditModal();
    renderBookmarkList();
    await persistQuickAccessRows(bookmarkRows);
  } finally {
    bookmarkModalSave.disabled = false;
  }
}

bookmarkModalCancel.addEventListener('click', closeBookmarkEditModal);
bookmarkModalSave.addEventListener('click', handleBookmarkModalSave);
bookmarkIconFileInput.addEventListener('change', handleBookmarkModalIconSelect);
bookmarkIconPreview.addEventListener('click', resetBookmarkModalIconToDefault);

bookmarkModalUrlInput.addEventListener('blur', () => {
  const url = bookmarkModalUrlInput.value.trim();
  if (!url) return;

  if (SidebarHome.isHomeInput(url)) {
    if (!bookmarkModalTitleInput.value.trim()) {
      bookmarkModalTitleInput.value = SidebarHome.DEFAULT_TITLE;
    }
    refreshBookmarkModalIconFromUrl(url);
    return;
  }

  refreshBookmarkModalIconFromUrl(url);
});

bookmarkModalDialog.addEventListener('click', (event) => {
  event.stopPropagation();
});

bookmarkModalOverlay.addEventListener('click', closeBookmarkEditModal);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !bookmarkModalOverlay.hidden) {
    closeBookmarkEditModal();
  }
});

async function loadSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

function normalizeToolbarSlotCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count)) return TOOLBAR_SLOT_COUNT;
  return Math.min(TOOLBAR_SLOT_COUNT, Math.max(1, Math.round(count)));
}

function readToolbarSlotCountInput() {
  const count = Number(toolbarSlotCountInput?.value);
  return Number.isInteger(count) && count >= 1 && count <= TOOLBAR_SLOT_COUNT ? count : null;
}

function getSearchEngineBadgeClass(id) {
  return `search-engine-badge search-engine-badge--${['google', 'bing', 'baidu'].includes(id) ? id : 'custom'}`;
}

function isSearchEngineRowValid(row) {
  return Boolean(String(row?.name || '').trim()) &&
    Boolean(SidebarSearchEngines.normalizeTemplate(row?.urlTemplate));
}

function applySearchEngineSettings(settings) {
  searchEngineRows = SidebarSearchEngines.getSearchEngines(settings).map((engine) => ({ ...engine }));
  activeSearchEngineId = SidebarSearchEngines.getActiveSearchEngine(settings)?.id || '';
  renderSearchEngineList();
}

async function persistSearchEngineRows() {
  const engines = SidebarSearchEngines.normalizeSearchEngines(searchEngineRows);
  if (!engines.length) return false;

  const settings = await loadSettings();
  const visibleEngines = engines.filter((engine) => engine.hidden !== true);
  if (!visibleEngines.some((engine) => engine.id === activeSearchEngineId)) {
    activeSearchEngineId = visibleEngines[0]?.id || '';
  }
  settings.searchEngines = engines.map((engine) => ({ ...engine }));
  settings.searchEngine = activeSearchEngineId;
  await saveSettings(settings);
  return true;
}

function scheduleSearchEngineSave() {
  clearTimeout(searchEngineSaveTimer);
  searchEngineSaveTimer = setTimeout(() => {
    searchEngineSaveTimer = 0;
    void persistSearchEngineRows();
  }, 300);
}

function createSearchEngineAddButton() {
  const addBtn = document.createElement('button');
  addBtn.className = 'bookmark-row__add';
  addBtn.type = 'button';
  addBtn.title = '添加搜索引擎';
  addBtn.setAttribute('aria-label', '添加搜索引擎');
  addBtn.innerHTML = PLUS_ICON_SVG;
  addBtn.disabled = searchEngineRows.length >= SidebarSearchEngines.MAX_SEARCH_ENGINES;
  addBtn.addEventListener('click', () => {
    if (searchEngineRows.length >= SidebarSearchEngines.MAX_SEARCH_ENGINES) return;
    let id = `search-${Date.now()}`;
    let suffix = 1;
    while (searchEngineRows.some((engine) => engine.id === id)) {
      id = `search-${Date.now()}-${suffix++}`;
    }
    searchEngineRows.push({ id, name: '', icon: '⌕', urlTemplate: '' });
    renderSearchEngineList();
    searchEngineListEl
      ?.querySelector(`.search-engine-row[data-index="${searchEngineRows.length - 1}"] .bookmark-row__title`)
      ?.focus();
  });
  return addBtn;
}

function renderSearchEngineList() {
  if (!searchEngineListEl) return;
  searchEngineListEl.innerHTML = '';

  let activeRowNumber = 0;
  searchEngineRows.forEach((engine, index) => {
    const isHidden = engine.hidden === true;
    const isDefaultEngine = ['google', 'bing', 'baidu'].includes(engine.id);
    if (!isHidden) activeRowNumber += 1;
    const rowEl = document.createElement('div');
    rowEl.className = 'bookmark-row search-engine-row';
    rowEl.classList.toggle('search-engine-row--invalid', !isSearchEngineRowValid(engine));
    rowEl.classList.toggle('search-engine-row--hidden', isHidden);
    rowEl.dataset.index = String(index);

    const mainEl = document.createElement('div');
    mainEl.className = 'bookmark-row__main search-engine-row__main';
    mainEl.draggable = !isHidden;

    let canDragRow = false;
    mainEl.addEventListener('mousedown', (event) => {
      canDragRow = !event.target.closest(
        'input, .bookmark-row__remove, .bookmark-row__add, .bookmark-row__icon'
      );
    });

    const indexEl = document.createElement('span');
    indexEl.className = 'bookmark-row__index search-engine-row__index';
    indexEl.textContent = isHidden ? '' : String(activeRowNumber);

    const iconEl = document.createElement('div');
    iconEl.className = 'bookmark-row__icon search-engine-row__icon';
    const builtinIconUrl = SidebarSearchEngines.getEngineIconUrl(engine.id);
    if (builtinIconUrl) {
      iconEl.classList.add('search-engine-row__icon--builtin');
      const image = document.createElement('img');
      image.src = builtinIconUrl;
      image.alt = '';
      image.draggable = false;
      iconEl.appendChild(image);
    } else {
      iconEl.title = '点击修改图标';
      const badge = document.createElement('span');
      badge.className = getSearchEngineBadgeClass(engine.id);
      badge.textContent = engine.icon || '⌕';
      badge.setAttribute('aria-hidden', 'true');
      iconEl.appendChild(badge);
      iconEl.addEventListener('click', async (event) => {
        event.stopPropagation();
        const next = window.prompt('请输入图标文字（支持文字或 emoji）', engine.icon || '');
        if (next === null) return;
        engine.icon = SidebarSearchEngines.normalizeIcon(next) || Array.from(engine.name.trim())[0] || '⌕';
        if (await persistSearchEngineRows()) renderSearchEngineList();
      });
    }

    const titleInput = document.createElement('input');
    titleInput.className = 'bookmark-row__title';
    titleInput.type = 'text';
    titleInput.placeholder = '请输入名字';
    titleInput.value = engine.name;
    titleInput.disabled = isHidden;
    titleInput.setAttribute('aria-label', `搜索引擎 ${index + 1} 名字`);
    titleInput.addEventListener('mousedown', () => { canDragRow = false; });
    titleInput.addEventListener('input', () => {
      engine.name = titleInput.value;
      const valid = isSearchEngineRowValid(engine);
      rowEl.classList.toggle('search-engine-row--invalid', !valid);
      if (valid) scheduleSearchEngineSave();
    });

    const urlWrap = document.createElement('div');
    urlWrap.className = 'bookmark-row__url-wrap';

    const urlInput = document.createElement('input');
    urlInput.className = 'bookmark-row__url';
    urlInput.type = 'text';
    urlInput.placeholder = '请输入搜索网址，%s 代表搜索词';
    urlInput.value = engine.urlTemplate;
    urlInput.disabled = isHidden;
    urlInput.readOnly = isDefaultEngine;
    urlInput.tabIndex = isDefaultEngine ? -1 : 0;
    urlInput.title = isDefaultEngine ? '默认搜索引擎的网址不可修改' : '';
    urlInput.setAttribute('aria-label', `搜索引擎 ${index + 1} 网址`);
    urlInput.addEventListener('mousedown', (event) => {
      canDragRow = false;
      if (isDefaultEngine) event.preventDefault();
    });
    urlInput.addEventListener('input', () => {
      engine.urlTemplate = urlInput.value;
      const valid = isSearchEngineRowValid(engine);
      rowEl.classList.toggle('search-engine-row--invalid', !valid);
      if (valid) scheduleSearchEngineSave();
    });

    const dragBtn = document.createElement('button');
    dragBtn.className = 'bookmark-row__drag';
    dragBtn.type = 'button';
    dragBtn.disabled = isHidden;
    dragBtn.setAttribute('aria-label', '拖拽排序');
    dragBtn.innerHTML = DRAG_ICON_SVG;

    urlWrap.appendChild(urlInput);
    urlWrap.appendChild(dragBtn);

    mainEl.appendChild(indexEl);
    mainEl.appendChild(iconEl);
    mainEl.appendChild(titleInput);
    mainEl.appendChild(urlWrap);
    rowEl.appendChild(mainEl);

    const actionsEl = document.createElement('div');
    actionsEl.className = 'bookmark-row__actions';

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    if (isDefaultEngine) {
      removeBtn.className = isHidden ? 'bookmark-row__add bookmark-row__restore' : 'bookmark-row__remove';
      removeBtn.title = isHidden ? '恢复搜索引擎' : '移除搜索引擎';
      removeBtn.setAttribute('aria-label', removeBtn.title);
      removeBtn.innerHTML = isHidden ? '' : CLOSE_ICON_SVG;
      removeBtn.addEventListener('click', async () => {
        engine.hidden = engine.hidden !== true;
        if (await persistSearchEngineRows()) renderSearchEngineList();
      });
    } else {
      removeBtn.className = 'bookmark-row__remove';
      removeBtn.title = '删除搜索引擎';
      removeBtn.setAttribute('aria-label', removeBtn.title);
      removeBtn.innerHTML = CLOSE_ICON_SVG;
      removeBtn.addEventListener('click', async () => {
        searchEngineRows.splice(index, 1);
        if (await persistSearchEngineRows()) renderSearchEngineList();
      });
    }
    actionsEl.appendChild(removeBtn);

    if (index === searchEngineRows.length - 1) {
      actionsEl.appendChild(createSearchEngineAddButton());
    }
    rowEl.appendChild(actionsEl);

    mainEl.addEventListener('dragstart', (event) => {
      if (!canDragRow || event.target.closest('input')) {
        event.preventDefault();
        return;
      }
      searchEngineDragIndex = index;
      rowEl.classList.add('bookmark-row--dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    });

    mainEl.addEventListener('dragend', () => {
      canDragRow = false;
      searchEngineDragIndex = null;
      rowEl.classList.remove('bookmark-row--dragging');
      searchEngineListEl.querySelectorAll('.bookmark-row--drag-over').forEach((el) => {
        el.classList.remove('bookmark-row--drag-over');
      });
    });

    rowEl.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (searchEngineDragIndex !== null && searchEngineDragIndex !== index) {
        rowEl.classList.add('bookmark-row--drag-over');
      }
    });

    rowEl.addEventListener('dragleave', () => {
      rowEl.classList.remove('bookmark-row--drag-over');
    });

    rowEl.addEventListener('drop', async (event) => {
      event.preventDefault();
      rowEl.classList.remove('bookmark-row--drag-over');
      const fromIndex = searchEngineDragIndex ?? Number(event.dataTransfer.getData('text/plain'));
      if (Number.isNaN(fromIndex) || fromIndex === index) return;
      const [moved] = searchEngineRows.splice(fromIndex, 1);
      searchEngineRows.splice(index, 0, moved);
      searchEngineDragIndex = null;
      renderSearchEngineList();
      if (await persistSearchEngineRows()) renderSearchEngineList();
    });

    searchEngineListEl.appendChild(rowEl);
  });
}

function applySettingsToForm(settings) {
  document.querySelectorAll('input[name="startup-page"]').forEach((input) => {
    input.checked = input.value === settings.startupPage;
  });
  startupCustomUrlInput.value = settings.startupCustomUrl || '';

  document.querySelectorAll('input[name="load-mode"]').forEach((input) => {
    input.checked = input.value === (settings.loadMode || 'sidebar');
  });

  if (toolbarSlotCountInput) {
    toolbarSlotCountInput.value = String(normalizeToolbarSlotCount(settings.toolbarSlotCount));
  }

  document.querySelectorAll('input[name="icon-theme"]').forEach((input) => {
    input.checked = input.value === (settings.iconTheme || 'light');
  });
  if (iconThemeCustomColorInput) {
    iconThemeCustomColorInput.value = normalizeCustomIconColor(settings.iconCustomColor) || '';
    iconThemeCustomColorInput.classList.remove('options-icon-option__color-input--invalid');
  }
  updateCustomIconColorPreview(settings.iconCustomColor);
  updateCustomIconThemePreview(settings.iconCustomUrl || '');
  applySearchEngineSettings(settings);
}

function applyDisplayModeToForm(mode) {
  const value = mode === 'floating' ? 'floating' : 'docked';
  document.querySelectorAll('input[name="display-mode"]').forEach((input) => {
    input.checked = input.value === value;
  });
}

function applyFloatingPresentationToForm(value) {
  const selected = value === 'popup' ? 'popup' : 'embedded';
  document.querySelectorAll('input[name="floating-presentation"]').forEach((input) => {
    input.checked = input.value === selected;
  });
}

async function applyExtensionIconTheme(theme) {
  clearTimeout(customColorSaveTimer);
  customColorSaveTimer = 0;
  const token = ++iconThemeApplyToken;
  const settings = await loadSettings();
  if (token !== iconThemeApplyToken) return;
  const nextTheme = normalizeIconTheme(theme);
  if (nextTheme === 'color') {
    const inputColor = normalizeCustomIconColor(iconThemeCustomColorInput?.value || '');
    const savedColor = normalizeCustomIconColor(settings.iconCustomColor);
    settings.iconCustomColor = inputColor || savedColor || DEFAULT_CUSTOM_ICON_COLOR;
    updateCustomIconColorPreview(settings.iconCustomColor);
    if (iconThemeCustomColorInput) {
      iconThemeCustomColorInput.value = settings.iconCustomColor;
      iconThemeCustomColorInput.classList.remove('options-icon-option__color-input--invalid');
    }
  }
  settings.iconTheme = nextTheme;
  await saveSettings(settings);
  if (token !== iconThemeApplyToken) return;
  updateCustomIconThemePreview(settings.iconCustomUrl || '');

  try {
    await applyToolbarIconSettings(settings);
  } catch (error) {
    console.error('切换工具栏扩展图标失败:', error);
  }
}

async function collectSettingsFromForm() {
  const startupPage = document.querySelector('input[name="startup-page"]:checked')?.value || 'quickAccess';
  const loadMode = document.querySelector('input[name="load-mode"]:checked')?.value || 'sidebar';
  const iconTheme = document.querySelector('input[name="icon-theme"]:checked')?.value || 'light';
  const currentSettings = await loadSettings();
  const toolbarSlotCount = readToolbarSlotCountInput();
  const engines = SidebarSearchEngines.normalizeSearchEngines(searchEngineRows);
  const visibleEngines = engines.filter((engine) => engine.hidden !== true);
  const searchEngine = visibleEngines.some((engine) => engine.id === activeSearchEngineId)
    ? activeSearchEngineId
    : visibleEngines[0]?.id || '';

  return {
    startupPage,
    startupCustomUrl: startupCustomUrlInput.value.trim(),
    loadMode: loadMode === 'browser' ? 'browser' : 'sidebar',
    searchEngine,
    searchCustomTemplate: currentSettings.searchCustomTemplate || '',
    searchEngines: engines,
    toolbarSlotCount: toolbarSlotCount ?? normalizeToolbarSlotCount(currentSettings.toolbarSlotCount),
    iconTheme,
    iconCustomUrl: currentSettings.iconCustomUrl || '',
    iconCustomColor: currentSettings.iconCustomColor || '',
  };
}

async function persistSettingsFromForm() {
  const settings = await collectSettingsFromForm();
  await saveSettings(settings);
}

function switchSettingsTab(tabId) {
  settingsNavItems.forEach((item) => {
    item.classList.toggle('options-nav__item--active', item.dataset.tab === tabId);
  });
  settingsPanels.forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tabId;
  });

  if (tabId === 'bookmark') {
    loadShortcuts().then((shortcuts) => {
      bookmarkRows = buildBookmarkRowsFromStorage(shortcuts);
      renderBookmarkList();
    });
  }
}

settingsNavItems.forEach((item) => {
  item.addEventListener('click', () => {
    switchSettingsTab(item.dataset.tab);
  });
});

document.querySelectorAll('input[name="startup-page"], input[name="load-mode"]').forEach((input) => {
  input.addEventListener('change', persistSettingsFromForm);
});

document.querySelectorAll('input[name="display-mode"]').forEach((input) => {
  input.addEventListener('change', async () => {
    if (!input.checked) return;
    try {
      await chrome.storage.local.set({
        panelDisplayMode: input.value === 'floating' ? 'floating' : 'docked',
      });
    } catch (error) {
      console.error('切换显示方式失败:', error);
    }
  });
});

document.querySelectorAll('input[name="floating-presentation"]').forEach((input) => {
  input.addEventListener('change', async () => {
    if (!input.checked) return;
    try {
      await chrome.storage.local.set({
        floatingPresentation: input.value === 'popup' ? 'popup' : 'embedded',
      });
    } catch (error) {
      console.error('切换悬浮显示方式失败:', error);
    }
  });
});

if (toolbarSlotCountInput) {
  toolbarSlotCountInput.addEventListener('input', () => {
    const count = readToolbarSlotCountInput();
    if (count === null) return;
    clearTimeout(toolbarSlotSaveTimer);
    toolbarSlotSaveTimer = setTimeout(() => {
      toolbarSlotSaveTimer = 0;
      void persistSettingsFromForm();
    }, 200);
  });

  toolbarSlotCountInput.addEventListener('change', async () => {
    clearTimeout(toolbarSlotSaveTimer);
    toolbarSlotSaveTimer = 0;
    const raw = toolbarSlotCountInput.value.trim();
    const value = Number(raw);
    if (raw !== '' && Number.isFinite(value)) {
      toolbarSlotCountInput.value = String(normalizeToolbarSlotCount(value));
      await persistSettingsFromForm();
    } else {
      const settings = await loadSettings();
      toolbarSlotCountInput.value = String(normalizeToolbarSlotCount(settings.toolbarSlotCount));
    }
  });
}

document.querySelectorAll('input[name="icon-theme"]').forEach((input) => {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    void applyExtensionIconTheme(input.value);
  });
});

startupCustomUrlInput.addEventListener('focus', () => {
  document.querySelector('input[name="startup-page"][value="custom"]').checked = true;
});

startupCustomUrlInput.addEventListener('change', () => {
  document.querySelector('input[name="startup-page"][value="custom"]').checked = true;
  persistSettingsFromForm();
});

loadSettings().then(async (settings) => {
  applySettingsToForm(settings);
  try {
    await applyToolbarIconSettings(settings);
  } catch (error) {
    console.error('恢复工具栏扩展图标失败:', error);
  }
});
chrome.storage.local.get('panelDisplayMode')
  .then((value) => applyDisplayModeToForm(value.panelDisplayMode))
  .catch((error) => console.warn('读取显示方式失败:', error));
chrome.storage.local.get('floatingPresentation')
  .then((value) => applyFloatingPresentationToForm(value.floatingPresentation))
  .catch((error) => console.warn('读取悬浮显示方式失败:', error));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[SETTINGS_KEY] &&
      !document.activeElement?.matches('input[type="text"], input[type="url"], input[type="number"]') &&
      !searchEngineListEl?.contains(document.activeElement)) {
    applySettingsToForm({ ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) });
  }
  if (area === 'local' && changes.panelDisplayMode) {
    applyDisplayModeToForm(changes.panelDisplayMode.newValue);
  }
  if (area === 'local' && changes.floatingPresentation) {
    applyFloatingPresentationToForm(changes.floatingPresentation.newValue);
  }
});
initBookmarkSettings();

function showBackupStatus(message, isError = false) {
  backupStatus.textContent = message;
  backupStatus.style.color = isError ? '#b42318' : '#267049';
}

document.getElementById('backup-export').addEventListener('click', async () => {
  try {
    const presentation = await chrome.storage.local.get(['panelDisplayMode', 'floatingWidth']);
    const data = SidebarBackup.create(await loadSettings(), await loadShortcuts(), {
      mode: presentation.panelDisplayMode,
      width: presentation.floatingWidth,
    });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `convenient-sidebar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showBackupStatus('备份已导出。');
  } catch (error) {
    showBackupStatus(`导出失败：${error.message}`, true);
  }
});

document.getElementById('backup-import').addEventListener('click', () => backupFileInput.click());
backupFileInput.addEventListener('change', async () => {
  const file = backupFileInput.files?.[0];
  backupFileInput.value = '';
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('备份文件不能超过 20 MB。');
    const { settings, shortcuts, display } = SidebarBackup.parse(await file.text(), DEFAULT_SETTINGS);
    if (!window.confirm(`导入将覆盖当前设置和快捷访问，确定导入 ${shortcuts.length} 个项目吗？`)) return;

    clearTimeout(bookmarkSaveTimer);
    bookmarkSaveTimer = null;
    const normalized = normalizeShortcutOrder(shortcuts);
    await chrome.storage.local.set({
      [SETTINGS_KEY]: settings,
      [SHORTCUTS_KEY]: normalized,
      ...(display ? { panelDisplayMode: display.mode, floatingWidth: display.width } : {}),
    });
    applySettingsToForm(settings);
    bookmarkRows = buildBookmarkRowsFromStorage(normalized);
    renderBookmarkList();
    try { await applyToolbarIconSettings(settings); } catch (error) {
      console.warn('导入后更新扩展图标失败:', error);
    }
    showBackupStatus(`导入成功，已恢复 ${normalized.length} 个项目。`);
  } catch (error) {
    showBackupStatus(`导入失败：${error.message}`, true);
  }
});

function resolveBookmarkIcon(row) {
  if (SidebarHome.isHomeUrl(row?.url)) {
    return SidebarHome.getIconUrl();
  }
  return IconStore.resolveDisplayIcon(row?.iconUrl);
}

async function ensureLocalBookmarkIcon(row) {
  if (SidebarHome.isHomeUrl(row.url)) {
    return SidebarHome.getIconUrl();
  }

  if (!row.url.trim() || IconStore.isLocalIcon(row.iconUrl)) {
    return row.iconUrl || '';
  }

  try {
    const normalizedUrl = normalizeUrl(row.url);
    const iconUrl = await IconStore.downloadShortcutIcon(normalizedUrl, row.iconUrl);
    return iconUrl || '';
  } catch {
    return row.iconUrl || '';
  }
}

async function enrichBookmarkRowsWithLocalIcons(rows) {
  const next = [];

  for (const row of rows) {
    if (isRowEmpty(row)) {
      next.push(row);
      continue;
    }

    const iconUrl = await ensureLocalBookmarkIcon(row);
    next.push({ ...row, iconUrl });
  }

  return next;
}

function createBookmarkRowFromItem(item) {
  return {
    id: item.id,
    title: item.title || '',
    url: item.url || '',
    iconUrl: item.iconUrl || '',
    requestMobile: Boolean(item.requestMobile),
    createdAt: item.createdAt || Date.now(),
    order: item.order ?? 0,
    hidden: item.hidden === true,
  };
}

function buildBookmarkRowsFromStorage(shortcuts) {
  return sortShortcuts(shortcuts)
    .filter((item) => item.url?.trim())
    .map(createBookmarkRowFromItem);
}

async function loadShortcuts() {
  const result = await chrome.storage.local.get(SHORTCUTS_KEY);
  return result[SHORTCUTS_KEY] || [];
}

async function saveShortcuts(shortcuts) {
  await chrome.storage.local.set({ [SHORTCUTS_KEY]: shortcuts });
}

function normalizeUrl(url) {
  let value = String(url || '').trim();
  if (!value) return '';
  const homeUrl = SidebarHome.resolveUrlInput(value);
  if (homeUrl) return homeUrl;
  if (SidebarHome.isHomeUrl(value)) return SidebarHome.URL;
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`;
  }
  return new URL(value).href;
}

function isRowEmpty(row) {
  return !row.title.trim() && !row.url.trim();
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

function normalizeShortcutOrder(shortcuts) {
  return sortShortcuts(shortcuts).map((item, index) => {
    const entry = { ...item, order: index };
    if (index < TOOLBAR_SLOT_COUNT) {
      entry.slotIndex = index;
    } else {
      delete entry.slotIndex;
    }
    return entry;
  });
}

function serializeBookmarkRows(rows) {
  return rows
    .filter((row) => !isRowEmpty(row))
    .map((row, index) => {
      const title = row.title.trim();
      const url = row.url.trim();
      if (!title || !url) return null;

      try {
        const normalizedUrl = normalizeUrl(url);

        return {
          id: row.id.startsWith('draft-') ? `bm-${Date.now()}-${index}` : row.id,
          title,
          url: normalizedUrl,
          iconUrl: IconStore.isLocalIcon(row.iconUrl) ? row.iconUrl : '',
          requestMobile: Boolean(row.requestMobile),
          createdAt: row.createdAt || Date.now(),
          order: index,
          ...(row.hidden === true ? { hidden: true } : {}),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function persistQuickAccessRows(rows) {
  const filledRows = rows.filter((row) => row.url.trim());
  const withIcons = await enrichBookmarkRowsWithLocalIcons(filledRows);
  bookmarkRows = withIcons;
  const { shortcuts } = SidebarHome.ensureDefaultShortcuts(serializeBookmarkRows(withIcons));
  await saveShortcuts(normalizeShortcutOrder(shortcuts));
}

function scheduleBookmarkSave() {
  clearTimeout(bookmarkSaveTimer);
  bookmarkSaveTimer = setTimeout(async () => {
    await persistQuickAccessRows(bookmarkRows);
  }, 300);
}

function renderBookmarkIconCell(cell, row) {
  cell.innerHTML = '';
  const iconUrl = resolveBookmarkIcon(row);

  if (iconUrl) {
    const img = document.createElement('img');
    img.src = iconUrl;
    img.alt = '';
    cell.appendChild(img);
    return;
  }

  cell.textContent = row.title.trim() ? row.title.trim().charAt(0).toUpperCase() : '图标';
}

function renderBookmarkList() {
  bookmarkListEl.innerHTML = '';

  const visibleRows = bookmarkRows.filter((row) => row.url.trim());

  if (visibleRows.length === 0) {
    bookmarkListEl.appendChild(createBookmarkAddButtonRow());
    return;
  }

  let activeRowNumber = 0;
  visibleRows.forEach((row, index) => {
    const sourceIndex = bookmarkRows.indexOf(row);
    const isLast = index === visibleRows.length - 1;
    const isHome = SidebarHome.isHomeUrl(row.url);
    const isHomeHidden = isHome && row.hidden === true;
    if (row.hidden !== true) activeRowNumber += 1;
    const rowEl = document.createElement('div');
    rowEl.className = `bookmark-row${isHome ? ' bookmark-row--home' : ''}${isHomeHidden ? ' bookmark-row--home-hidden' : ''}`;
    rowEl.dataset.index = String(index);

    const mainEl = document.createElement('div');
    mainEl.className = 'bookmark-row__main';
    mainEl.draggable = !isHomeHidden;

    let canDragRow = false;

    const mainElMouseDown = (event) => {
      canDragRow = !event.target.closest(
        'input, .bookmark-row__remove, .bookmark-row__add, .bookmark-row__icon'
      );
    };

    mainEl.addEventListener('mousedown', mainElMouseDown);

    const indexEl = document.createElement('span');
    indexEl.className = 'bookmark-row__index';
    indexEl.textContent = row.hidden === true ? '' : String(activeRowNumber);

    const iconEl = document.createElement('div');
    iconEl.className = 'bookmark-row__icon';
    iconEl.title = isHome ? '主页快捷方式图标' : '点击修改图标';
    renderBookmarkIconCell(iconEl, row);
    iconEl.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!isHome) openBookmarkEditModal(sourceIndex);
    });

    const titleInput = document.createElement('input');
    titleInput.className = 'bookmark-row__title';
    titleInput.type = 'text';
    titleInput.placeholder = '请输入标题';
    titleInput.value = row.title;
    titleInput.readOnly = isHome;
    titleInput.addEventListener('mousedown', () => {
      canDragRow = false;
    });
    titleInput.addEventListener('input', () => {
      bookmarkRows[sourceIndex].title = titleInput.value;
      scheduleBookmarkSave();
    });

    const urlWrap = document.createElement('div');
    urlWrap.className = 'bookmark-row__url-wrap';

    const urlInput = document.createElement('input');
    urlInput.className = 'bookmark-row__url';
    urlInput.type = 'text';
    urlInput.placeholder = '请输入网址';
    urlInput.value = SidebarHome.formatUrlForDisplay(row.url);
    urlInput.readOnly = isHome;
    urlInput.addEventListener('mousedown', () => {
      canDragRow = false;
    });
    urlInput.addEventListener('input', () => {
      bookmarkRows[sourceIndex].url = urlInput.value;
      renderBookmarkIconCell(iconEl, bookmarkRows[sourceIndex]);
      scheduleBookmarkSave();
    });
    urlInput.addEventListener('blur', async () => {
      const value = urlInput.value.trim();
      if (!value) return;
      try {
        const normalized = normalizeUrl(value);
        bookmarkRows[sourceIndex].url = normalized;
        urlInput.value = SidebarHome.formatUrlForDisplay(normalized);

        if (SidebarHome.isHomeUrl(normalized)) {
          if (!bookmarkRows[sourceIndex].title.trim()) {
            bookmarkRows[sourceIndex].title = SidebarHome.DEFAULT_TITLE;
            titleInput.value = SidebarHome.DEFAULT_TITLE;
          }
          bookmarkRows[sourceIndex].iconUrl = SidebarHome.getIconUrl();
        } else {
          bookmarkRows[sourceIndex].iconUrl = await IconStore.downloadShortcutIcon(
            normalized,
            bookmarkRows[sourceIndex].iconUrl
          );
        }

        renderBookmarkIconCell(iconEl, bookmarkRows[sourceIndex]);
        scheduleBookmarkSave();
      } catch {
        urlInput.focus();
      }
    });

    const dragBtn = document.createElement('button');
    dragBtn.className = 'bookmark-row__drag';
    dragBtn.type = 'button';
    dragBtn.disabled = isHomeHidden;
    dragBtn.setAttribute('aria-label', '拖拽排序');
    dragBtn.innerHTML = DRAG_ICON_SVG;

    urlWrap.appendChild(urlInput);
    urlWrap.appendChild(dragBtn);

    mainEl.appendChild(indexEl);
    mainEl.appendChild(iconEl);
    mainEl.appendChild(titleInput);
    mainEl.appendChild(urlWrap);
    rowEl.appendChild(mainEl);

    const actionsEl = document.createElement('div');
    actionsEl.className = 'bookmark-row__actions';

    if (isHome) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = isHomeHidden ? 'bookmark-row__add bookmark-row__restore' : 'bookmark-row__remove';
      toggleBtn.title = isHomeHidden ? '恢复主页快捷访问' : '删除主页快捷访问';
      toggleBtn.setAttribute('aria-label', toggleBtn.title);
      toggleBtn.innerHTML = isHomeHidden ? '' : CLOSE_ICON_SVG;
      toggleBtn.addEventListener('click', async () => {
        bookmarkRows[sourceIndex].hidden = bookmarkRows[sourceIndex].hidden !== true;
        renderBookmarkList();
        await persistQuickAccessRows(bookmarkRows);
      });
      actionsEl.appendChild(toggleBtn);
    } else {
      const removeBtn = document.createElement('button');
      removeBtn.className = 'bookmark-row__remove';
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', '删除快捷访问');
      removeBtn.innerHTML = CLOSE_ICON_SVG;
      removeBtn.addEventListener('click', async () => {
        bookmarkRows.splice(sourceIndex, 1);
        renderBookmarkList();
        await persistQuickAccessRows(bookmarkRows);
      });
      actionsEl.appendChild(removeBtn);
    }

    if (isLast) {
      actionsEl.appendChild(createBookmarkAddButton());
    }

    rowEl.appendChild(actionsEl);

    mainEl.addEventListener('dragstart', (event) => {
      if (!canDragRow || event.target.closest('input')) {
        event.preventDefault();
        return;
      }
      dragSourceIndex = sourceIndex;
      rowEl.classList.add('bookmark-row--dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    });

    mainEl.addEventListener('dragend', () => {
      canDragRow = false;
      dragSourceIndex = null;
      rowEl.classList.remove('bookmark-row--dragging');
      bookmarkListEl.querySelectorAll('.bookmark-row--drag-over').forEach((el) => {
        el.classList.remove('bookmark-row--drag-over');
      });
    });

    rowEl.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (dragSourceIndex !== null && dragSourceIndex !== sourceIndex) {
        rowEl.classList.add('bookmark-row--drag-over');
      }
    });

    rowEl.addEventListener('dragleave', () => {
      rowEl.classList.remove('bookmark-row--drag-over');
    });

    rowEl.addEventListener('drop', (event) => {
      event.preventDefault();
      rowEl.classList.remove('bookmark-row--drag-over');
      const fromIndex = dragSourceIndex ?? Number(event.dataTransfer.getData('text/plain'));
      const toIndex = sourceIndex;
      if (Number.isNaN(fromIndex) || fromIndex === toIndex) return;

      const [moved] = bookmarkRows.splice(fromIndex, 1);
      bookmarkRows.splice(toIndex, 0, moved);
      renderBookmarkList();
      persistQuickAccessRows(bookmarkRows);
    });

    bookmarkListEl.appendChild(rowEl);
  });
}

function createBookmarkAddButton() {
  const addBtn = document.createElement('button');
  addBtn.className = 'bookmark-row__add';
  addBtn.type = 'button';
  addBtn.setAttribute('aria-label', '添加快捷访问');
  addBtn.innerHTML = PLUS_ICON_SVG;
  addBtn.addEventListener('click', openBookmarkAddModal);
  return addBtn;
}

function createBookmarkAddButtonRow() {
  const rowEl = document.createElement('div');
  rowEl.className = 'bookmark-row bookmark-row--add-only';

  const actionsEl = document.createElement('div');
  actionsEl.className = 'bookmark-row__actions bookmark-row__actions--add-only';
  actionsEl.appendChild(createBookmarkAddButton());
  rowEl.appendChild(actionsEl);

  return rowEl;
}

async function initBookmarkSettings() {
  let shortcuts = await loadShortcuts();

  const { shortcuts: homeMigrated, changed: homeChanged } = SidebarHome.migrateShortcuts(shortcuts);
  const { shortcuts: withHome, changed: homeDefaultChanged } =
    SidebarHome.ensureDefaultShortcuts(homeMigrated);
  const { shortcuts: withDefault, changed: defaultChanged } =
    await DefaultShortcuts.ensureDefaults(withHome);
  shortcuts = withDefault;

  if (homeChanged || homeDefaultChanged || defaultChanged) {
    shortcuts = normalizeShortcutOrder(shortcuts);
    await saveShortcuts(shortcuts);
  }

  const migrated = await IconStore.migrateShortcutIcons(shortcuts);
  if (migrated.changed) {
    const latest = await loadShortcuts();
    shortcuts = latest.map((item) => {
      const index = shortcuts.findIndex((old) => old.id === item.id && old.url === item.url);
      if (index < 0 || item.iconUrl !== shortcuts[index].iconUrl) return item;
      return { ...item, iconUrl: migrated.shortcuts[index].iconUrl };
    });
    await saveShortcuts(normalizeShortcutOrder(shortcuts));
  }

  shortcuts = await loadShortcuts();
  bookmarkRows = buildBookmarkRowsFromStorage(shortcuts);
  renderBookmarkList();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[SHORTCUTS_KEY]) return;
    const bookmarkPanel = document.querySelector('[data-panel="bookmark"]');
    if (bookmarkPanel?.hidden) return;
    if (bookmarkListEl.contains(document.activeElement)) return;

    bookmarkRows = buildBookmarkRowsFromStorage(changes[SHORTCUTS_KEY].newValue || []);
    renderBookmarkList();
  });
}
