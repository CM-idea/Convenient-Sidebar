// An always-visible icon rail over normal webpages; the panel opens to its left.
if (!globalThis.__convenientSidebarFloating) {
  globalThis.__convenientSidebarFloating = true;
  const RAIL = 48;
  const HOME_URL = 'sidebar-home://quick-access';
  const FLOATING_PAGE_ID = '__page__';
  let host, rail, panel, frame, titleElement;
  let width = 420;
  let selectedId = null;
  let selectedPage = null;
  let shortcuts = [];
  let originalPageStyle = null;
  let pageObserver = null;
  let scanTimer = 0;
  // 'embedded': 在侧边栏面板的 iframe 里打开（不弹小窗，靠分区 Cookie 同步登录态）
  // 'popup': 像 Stay 一样打开独立的真实浏览器小窗（顶层页面，最稳）
  let floatingPresentation = 'embedded';
  const shiftedFixed = new Map();
  const maxWidth = () => Math.max(160, innerWidth - RAIL - 12);
  const clamp = (value) => Math.min(Math.max(value, Math.min(280, maxWidth())), maxWidth());
  const isHome = (item) => item?.url === HOME_URL || item?.url === 'home';
  const readLocalStorageEntries = () => {
    const entries = {};
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (typeof key !== 'string') continue;
        const value = localStorage.getItem(key);
        if (typeof value === 'string') entries[key] = value;
      }
    } catch {}
    return entries;
  };

  function resizeHost() {
    if (!host) return;
    const visible = selectedId ? clamp(width) : 0;
    host.style.setProperty('width', `${RAIL + visible}px`, 'important');
    panel.style.setProperty('--panel-width', `${visible}px`);
  }
  function markSelected() {
    rail?.querySelectorAll('[data-shortcut]').forEach((button) => {
      const active = Boolean(selectedId && button.dataset.shortcut === selectedId);
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  function hidePanel() {
    selectedId = null;
    selectedPage = null;
    frame?.removeAttribute('src');
    if (panel) panel.hidden = true;
    resizeHost();
    markSelected();
  }
  function hideRail() {
    host?.remove();
    host = rail = panel = frame = null;
    selectedId = null;
    selectedPage = null;
    restorePageSpace();
  }

  function restoreInline(el, property, old) {
    if (old.value) el.style.setProperty(property, old.value, old.priority);
    else el.style.removeProperty(property);
  }
  function restorePageSpace() {
    pageObserver?.disconnect();
    pageObserver = null;
    clearTimeout(scanTimer);
    scanTimer = 0;
    for (const [el, old] of shiftedFixed) {
      if (el.style.getPropertyValue('right') === old.applied) restoreInline(el, 'right', old);
      if (el.dataset.sidebarOriginalRight) delete el.dataset.sidebarOriginalRight;
    }
    shiftedFixed.clear();
    if (!originalPageStyle) return;
    const root = document.documentElement;
    if (root.style.getPropertyValue('width') === originalPageStyle.appliedWidth) {
      restoreInline(root, 'width', originalPageStyle.width);
    }
    if (root.style.getPropertyValue('margin-right') === originalPageStyle.appliedMargin) {
      restoreInline(root, 'margin-right', originalPageStyle.margin);
    }
    originalPageStyle = null;
  }
  function scanFixedAtEdge() {
    if (!host?.isConnected || !document.elementsFromPoint) return;
    const seen = new Set();
    for (let y = 16; y < innerHeight; y += 32) {
      for (const x of [innerWidth - RAIL + 5, innerWidth - RAIL / 2]) {
        for (const hit of document.elementsFromPoint(x, y)) {
          let el = hit;
          while (el && el !== document.body && el !== document.documentElement && el !== host) {
            if (!seen.has(el)) {
              seen.add(el);
              const style = getComputedStyle(el);
              const box = el.getBoundingClientRect();
              if (!shiftedFixed.has(el) && style.position === 'fixed' && style.right !== 'auto' &&
                  box.right > innerWidth - RAIL + 1 && box.right <= innerWidth + 2) {
                const applied = `calc(${style.right} + ${RAIL}px)`;
                const original = {
                  value: el.style.getPropertyValue('right'),
                  priority: el.style.getPropertyPriority('right'),
                  applied,
                };
                shiftedFixed.set(el, original);
                el.dataset.sidebarOriginalRight = JSON.stringify(original);
                el.style.setProperty('right', applied, 'important');
              }
            }
            el = el.parentElement;
          }
        }
      }
    }
  }
  function scheduleFixedScan() {
    if (scanTimer || !host?.isConnected) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      scanFixedAtEdge();
    }, 120);
  }
  function reservePageSpace() {
    if (originalPageStyle) return;
    const root = document.documentElement;
    const appliedWidth = `calc(100% - ${RAIL}px)`;
    const appliedMargin = `${RAIL}px`;
    originalPageStyle = {
      width: { value: root.style.getPropertyValue('width'), priority: root.style.getPropertyPriority('width') },
      margin: { value: root.style.getPropertyValue('margin-right'), priority: root.style.getPropertyPriority('margin-right') },
      appliedWidth,
      appliedMargin,
    };
    host.dataset.pageOriginalWidth = JSON.stringify(originalPageStyle.width);
    host.dataset.pageOriginalMargin = JSON.stringify(originalPageStyle.margin);
    root.style.setProperty('width', appliedWidth, 'important');
    root.style.setProperty('margin-right', appliedMargin, 'important');
    pageObserver = new MutationObserver(scheduleFixedScan);
    if (document.body) pageObserver.observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'],
    });
    scheduleFixedScan();
  }
  function openFloatingPopup(url, title = '', requestMobile = false, shortcutId = '') {
    if (!/^https?:\/\//i.test(url || '')) return;
    chrome.runtime.sendMessage({
      type: 'FLOATING_OPEN_POPUP',
      url,
      title,
      requestMobile: Boolean(requestMobile),
      shortcutId,
    }, (reply) => {
      if (chrome.runtime.lastError || reply?.ok === false) {
        console.warn('[便捷边栏] 打开悬浮小窗失败:', chrome.runtime.lastError || reply?.error);
      }
    });
  }

  function showPanel(id) {
    if (!panel || (id !== '__add__' && id !== 'bm-default-home' &&
      !shortcuts.some((item) => item.id === id))) return;
    const shortcut = shortcuts.find((item) => item.id === id);
    // 选择“独立小窗”时，站点快捷方式用真实 popup 窗口加载顶层页面（Stay 的做法）。
    if (floatingPresentation === 'popup' && shortcut && !isHome(shortcut) && /^https?:\/\//i.test(shortcut.url || '')) {
      openFloatingPopup(shortcut.url, shortcut.title || '', Boolean(shortcut.requestMobile), shortcut.id);
      return;
    }
    if (selectedId === id) { hidePanel(); return; }
    selectedId = id;
    selectedPage = null;
    updatePanelTitle(id);
    panel.hidden = false;
    resizeHost();
    markSelected();
    frame.src = chrome.runtime.getURL(`sidepanel.html?floating=1&rail=${encodeURIComponent(id)}`);
  }
  function updatePanelTitle(id) {
    const shortcut = shortcuts.find((item) => item.id === id);
    const label = id === '__add__' ? '添加快捷访问' : (shortcut?.title || '便捷边栏');
    setPanelTitle(label);
  }
  function setPanelTitle(label) {
    if (titleElement) titleElement.textContent = label;
    if (frame) frame.title = label;
  }
  function showPageUrl(url, title = '', requestMobile = false) {
    if (!panel || !/^https?:\/\//i.test(url || '')) return;
    if (floatingPresentation === 'popup') {
      openFloatingPopup(url, title || '', Boolean(requestMobile));
      return;
    }
    selectedId = FLOATING_PAGE_ID;
    let fallbackTitle = '便捷边栏';
    try { fallbackTitle = new URL(url).hostname || fallbackTitle; } catch {}
    const label = title || fallbackTitle;
    setPanelTitle(label);
    selectedPage = { url, title: label, requestMobile: Boolean(requestMobile) };
    panel.hidden = false;
    resizeHost();
    markSelected();
    const params = new URLSearchParams({ floating: '1', url });
    if (requestMobile) params.set('mobile', '1');
    frame.src = chrome.runtime.getURL(`sidepanel.html?${params.toString()}`);
  }
  function getDockTargetContext() {
    if (!selectedId) return {};
    if (selectedId === FLOATING_PAGE_ID) {
      if (!selectedPage) return {};
      return {
        pageUrl: selectedPage.url,
        pageTitle: selectedPage.title,
        pageMobile: selectedPage.requestMobile,
      };
    }
    if (selectedId === '__add__') return { shortcutId: '__add__' };
    const shortcut = shortcuts.find((item) => item.id === selectedId);
    if (!shortcut) return {};
    return {
      shortcutId: shortcut.id,
      ...(isHome(shortcut) ? {} : { pageUrl: shortcut.url }),
      pageTitle: shortcut.title,
      pageMobile: Boolean(shortcut.requestMobile),
    };
  }
  function button(label, title, onClick, className = 'rail-button') {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = className;
    el.title = title;
    el.setAttribute('aria-label', title);
    el.textContent = label;
    el.addEventListener('click', onClick);
    return el;
  }
  function iconButton(iconClass, title, onClick, className = 'rail-button') {
    const el = button('', title, onClick, className);
    const icon = document.createElement('span');
    icon.className = `icon ${iconClass}`;
    icon.setAttribute('aria-hidden', 'true');
    el.appendChild(icon);
    return el;
  }
  function renderRail() {
    if (!rail) return;
    const list = rail.querySelector('.rail-list');
    list.replaceChildren();
    const home = shortcuts.find(isHome) || { id: 'bm-default-home', title: '主页', url: HOME_URL };
    for (const item of [home, ...shortcuts.filter((entry) => !isHome(entry))]) {
      const el = button('', item.title, () => showPanel(item.id));
      el.dataset.shortcut = item.id;
      el.draggable = true;
      el.addEventListener('dragstart', (event) => {
        const dragUrl = isHome(item) ? chrome.runtime.getURL('sidepanel.html') : item.url;
        if (!dragUrl) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/uri-list', dragUrl);
        event.dataTransfer.setData('text/plain', dragUrl);
        event.dataTransfer.setData('application/x-convenient-sidebar-shortcut', item.url || '');
      });
      const iconUrl = isHome(item) ? chrome.runtime.getURL('icons/home.svg') : item.iconUrl;
      if (typeof iconUrl === 'string' && /^(?:https?:\/\/|data:image\/|chrome-extension:\/\/)/i.test(iconUrl)) {
        const img = document.createElement('img');
        img.src = iconUrl;
        img.alt = '';
        img.draggable = false;
        img.onerror = () => {
          img.remove();
          el.textContent = (item.title || '?').slice(0, 1).toUpperCase();
        };
        el.appendChild(img);
      } else {
        el.textContent = (item.title || '?').slice(0, 1).toUpperCase();
      }
      list.appendChild(el);
    }
    markSelected();
  }
  async function refreshShortcuts() {
    const { shortcuts: stored } = await chrome.storage.local.get('shortcuts');
    shortcuts = (Array.isArray(stored) ? stored : [])
      .filter((item) => item && typeof item.id === 'string' &&
        typeof item.title === 'string' && typeof item.url === 'string')
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    renderRail();
    if (selectedId && selectedId !== '__add__' && selectedId !== FLOATING_PAGE_ID &&
        !shortcuts.some((item) => item.id === selectedId)) hidePanel();
    if (selectedId && selectedId !== FLOATING_PAGE_ID) updatePanelTitle(selectedId);
  }

  function cleanupStaleHosts() {
    const staleHosts = [...document.querySelectorAll('#convenient-sidebar-floating-host')]
      .filter((el) => el !== host);
    if (!staleHosts.length) return;
    const root = document.documentElement;
    for (const stale of staleHosts) {
      let savedWidth = null;
      let savedMargin = null;
      try { savedWidth = JSON.parse(stale.dataset.pageOriginalWidth || 'null'); } catch {}
      try { savedMargin = JSON.parse(stale.dataset.pageOriginalMargin || 'null'); } catch {}
      if (savedWidth) restoreInline(root, 'width', savedWidth);
      else if (root.style.getPropertyValue('width').replace(/\s+/g, '') === `calc(100%-${RAIL}px)`) {
        root.style.removeProperty('width');
      }
      if (savedMargin) restoreInline(root, 'margin-right', savedMargin);
      else if (root.style.getPropertyValue('margin-right') === `${RAIL}px`) {
        root.style.removeProperty('margin-right');
      }
      stale.remove();
    }
    for (const el of document.querySelectorAll('[data-sidebar-original-right]')) {
      try {
        const original = JSON.parse(el.dataset.sidebarOriginalRight || 'null');
        if (original && el.style.getPropertyValue('right') === original.applied) {
          restoreInline(el, 'right', original);
        }
      } catch {}
      delete el.dataset.sidebarOriginalRight;
    }
  }

  async function showRail() {
    if (host?.isConnected) return;
    const saved = await chrome.storage.local.get('floatingWidth');
    width = clamp(Number(saved.floatingWidth) || 420);
    if (host?.isConnected) return;
    cleanupStaleHosts();
    host = document.createElement('div');
    host.id = 'convenient-sidebar-floating-host';
    host.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;right:0!important;bottom:0!important;width:48px!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important';
    const shadow = host.attachShadow({ mode: 'closed' });
    const css = document.createElement('style');
    css.textContent = `
      *,*::before,*::after{box-sizing:border-box}
      .rail{position:absolute;right:0;top:0;bottom:0;display:flex;flex-direction:column;width:${RAIL}px;background:#f9fafb;border-left:1px solid #e3e5e8;box-shadow:-2px 0 10px #0000000d;font:14px system-ui,-apple-system,"Segoe UI",sans-serif}
      .rail-list{display:flex;flex:1;flex-direction:column;align-items:center;gap:7px;min-height:0;overflow-y:auto;overflow-x:hidden;padding:10px 3px;scrollbar-width:thin}
      .rail-footer{display:flex;flex-direction:column;align-items:center;gap:5px;padding:9px 3px;border-top:1px solid #e3e5e8}
      button{border:0;color:#5c6778;background:transparent;cursor:pointer;font:inherit}
      button:focus-visible,.handle:focus-visible{outline:2px solid #1673d2;outline-offset:-2px}
      .rail-button{display:flex;flex:none;align-items:center;justify-content:center;width:38px;height:38px;border-radius:10px;font-size:22px;line-height:1}
      .rail-button:hover,.rail-button.active{background:#e8f1ff;color:#1164b0}
      .rail-button.active{box-shadow:inset 0 0 0 2px #1673d2}
      .rail-button img{width:24px;height:24px;object-fit:contain;border-radius:5px}
      .panel{position:absolute;top:0;bottom:0;right:${RAIL}px;display:flex;flex-direction:column;width:var(--panel-width);overflow:visible;background:#fff;color:#202124;font:14px system-ui,-apple-system,"Segoe UI",sans-serif;border:1px solid #d5d9e0;border-radius:12px 0 0 12px;box-shadow:-9px 4px 26px #0003}
      .panel[hidden]{display:none}
      .header{display:flex;align-items:center;gap:8px;height:48px;min-height:48px;padding:0 9px 0 16px;border-bottom:1px solid #e5e7eb}
      .title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;font-weight:600}
      .dock{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:6px}
      .icon{display:inline-block;flex:none;width:18px;height:18px;background-color:currentColor;-webkit-mask-position:center;mask-position:center;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-size:contain;mask-size:contain}
      .icon--dock{-webkit-mask-image:url("${chrome.runtime.getURL('icons/fold.svg')}");mask-image:url("${chrome.runtime.getURL('icons/fold.svg')}")}
      .icon--refresh{-webkit-mask-image:url("${chrome.runtime.getURL('icons/refresh.svg')}");mask-image:url("${chrome.runtime.getURL('icons/refresh.svg')}")}
      .refresh{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:6px;font-size:23px;line-height:1}
      .close{display:flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:6px;font-size:24px;line-height:1}
      .header button:hover{background:#eef3f8}
      .handle{position:absolute;z-index:2;left:-6px;top:0;bottom:0;width:11px;cursor:ew-resize;touch-action:none}
      iframe{display:block;flex:1;min-height:0;width:100%;border:0;border-radius:0 0 0 12px;background:#fff}
    `;
    shadow.appendChild(css);
    panel = document.createElement('section');
    panel.className = 'panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', '便捷边栏悬浮窗口');
    const header = document.createElement('div');
    header.className = 'header';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = '便捷边栏';
    titleElement = title;
    const dockToNative = () => {
      chrome.runtime.sendMessage({ type: 'FLOATING_DOCK', ...getDockTargetContext() }, (reply) => {
        if (chrome.runtime.lastError || !reply?.ok) console.warn('[便捷边栏] 停靠失败', chrome.runtime.lastError || reply?.error);
      });
    };
    const reload = iconButton('icon--refresh', '刷新悬浮窗口', () => {
      frame?.contentWindow?.postMessage(
        { type: 'SIDEBAR_FLOATING_REFRESH' },
        new URL(chrome.runtime.getURL('')).origin
      );
    }, 'refresh');
    header.append(title, reload, button('×', '关闭悬浮窗口', hidePanel, 'close'));
    const handle = document.createElement('div');
    handle.className = 'handle';
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-label', '拖动调整面板宽度');
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      width = clamp(innerWidth - event.clientX - RAIL);
      resizeHost();
    });
    handle.addEventListener('pointerup', (event) => {
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      chrome.storage.local.set({ floatingWidth: width }).catch(() => {});
    });
    frame = document.createElement('iframe');
    frame.title = '便捷边栏';
    panel.append(handle, header, frame);
    rail = document.createElement('aside');
    rail.className = 'rail';
    rail.setAttribute('aria-label', '便捷边栏图标栏');
    const list = document.createElement('div');
    list.className = 'rail-list';
    const footer = document.createElement('div');
    footer.className = 'rail-footer';
    footer.append(
      iconButton('icon--dock', '展开', dockToNative),
      button('+', '添加快捷访问', () => showPanel('__add__')),
      button('×', '隐藏图标栏（点击扩展图标重新打开）', () => {
        chrome.runtime.sendMessage({ type: 'FLOATING_DISMISS' });
        hideRail();
      })
    );
    rail.append(list, footer);
    shadow.append(panel, rail);
    (document.documentElement || document.body).appendChild(host);
    reservePageSpace();
    try { await refreshShortcuts(); }
    catch (error) { hideRail(); throw error; }
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 'READ_TOP_LEVEL_STORAGE') {
      let entries = null;
      try {
        if (window.top === window.self && (!message.origin || message.origin === location.origin)) {
          entries = readLocalStorageEntries();
        }
      } catch {}
      respond({ entries });
      return;
    }
    if (message?.type === 'FLOATING_OPEN') {
      showRail().then(() => {
        if (message.shortcutId &&
            (message.shortcutId === '__add__' || message.shortcutId === 'bm-default-home' ||
              shortcuts.some((item) => item.id === message.shortcutId))) {
          showPanel(message.shortcutId);
        } else if (message.pageUrl) {
          showPageUrl(message.pageUrl, message.pageTitle || '', message.pageMobile === true);
        }
        respond({ ok: true });
      }).catch((error) => respond({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === 'FLOATING_CLOSE') {
      hideRail();
      respond({ ok: true });
      return;
    }
    if (message?.type === 'FLOATING_REFRESH_FRAME') {
      try {
        frame?.contentWindow?.postMessage(
          { type: 'SIDEBAR_FLOATING_REFRESH' },
          new URL(chrome.runtime.getURL('')).origin
        );
        respond({ ok: true });
      } catch (error) {
        respond({ ok: false, error: String(error) });
      }
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.shortcuts) refreshShortcuts().catch(() => {});
    if (area === 'local' && changes.floatingPresentation) {
      floatingPresentation = changes.floatingPresentation.newValue === 'popup' ? 'popup' : 'embedded';
    }
    if (area === 'local' && changes.panelDisplayMode) {
      if (changes.panelDisplayMode.newValue !== 'floating') hideRail();
      else chrome.runtime.sendMessage({ type: 'FLOATING_STATE' }, (state) => {
        if (!chrome.runtime.lastError && state?.open) showRail().catch(() => {});
      });
    }
    if (area !== 'session' || !changes.floatingWindows) return;
    chrome.runtime.sendMessage({ type: 'FLOATING_STATE' }, (state) => {
      if (chrome.runtime.lastError) return;
      if (state?.open) showRail().catch(() => {});
      else hideRail();
    });
  });
  chrome.storage.local.get('floatingPresentation').then((saved) => {
    floatingPresentation = saved.floatingPresentation === 'popup' ? 'popup' : 'embedded';
  }).catch(() => {});
  chrome.runtime.sendMessage({ type: 'FLOATING_STATE' }, (state) => {
    if (!chrome.runtime.lastError && state?.open) showRail().catch(() => {});
  });
  cleanupStaleHosts();
  addEventListener('resize', () => {
    if (host?.isConnected) { resizeHost(); scheduleFixedScan(); }
  });
  addEventListener('scroll', scheduleFixedScan, true);
}
