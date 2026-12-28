// Keep the website session usable in both the native side panel and floating panel.
// Native side panels treat embedded sites as extension-context cookies; floating
// panels are third-party frames and may only receive partitioned cookies.
const SidebarCookieBridge = (() => {
  const canUse = () => Boolean(chrome.cookies?.getAll && chrome.cookies?.set);
  const cookieKey = (cookie) => `${cookie.name}\u0000${cookie.domain}\u0000${cookie.path}`;

  async function getPartitionKey(tab) {
    if (!/^https?:\/\//i.test(tab?.url || '')) return null;
    if (typeof chrome.cookies.getPartitionKey === 'function') {
      try {
        const key = await chrome.cookies.getPartitionKey({ tabId: tab.id, frameId: 0 });
        if (key?.topLevelSite) return { topLevelSite: key.topLevelSite };
      } catch (error) {
        console.warn('[便捷边栏] 获取 Cookie 分区失败:', error);
      }
    }
    try {
      return { topLevelSite: new URL(tab.url).origin };
    } catch {
      return null;
    }
  }

  function cookieToDetails(cookie, partitionKey) {
    const host = String(cookie.domain || '').replace(/^\./, '');
    if (!host) return null;
    const path = cookie.path || '/';
    const secure = partitionKey ? true : Boolean(cookie.secure);
    const details = {
      url: `${secure ? 'https' : 'http'}://${host}${path}`,
      name: cookie.name,
      value: cookie.value,
      path,
      secure,
      httpOnly: Boolean(cookie.httpOnly),
      sameSite: partitionKey ? 'no_restriction' : cookie.sameSite,
    };
    if (!cookie.hostOnly) details.domain = cookie.domain;
    if (!cookie.session && Number.isFinite(cookie.expirationDate)) {
      details.expirationDate = cookie.expirationDate;
    }
    if (cookie.storeId) details.storeId = cookie.storeId;
    if (partitionKey) details.partitionKey = partitionKey;
    return details;
  }

  async function copyCookies(url, tab, direction, onlyMissing = false) {
    if (!canUse() || !/^https?:\/\//i.test(url || '')) return 0;
    const partitionKey = await getPartitionKey(tab);
    if (!partitionKey) return 0;
    const toPartition = direction === 'to-floating';
    const source = toPartition ? { url } : { url, partitionKey };
    const target = toPartition ? { url, partitionKey } : { url };
    const existing = onlyMissing
      ? new Set((await chrome.cookies.getAll(target)).map(cookieKey))
      : new Set();
    const cookies = await chrome.cookies.getAll(source);
    let copied = 0;
    for (const cookie of cookies) {
      if (onlyMissing && existing.has(cookieKey(cookie))) continue;
      const details = cookieToDetails(cookie, toPartition ? partitionKey : null);
      if (!details) continue;
      try {
        await chrome.cookies.set(details);
        copied += 1;
      } catch (error) {
        console.warn('[便捷边栏] 同步 Cookie 失败:', cookie.domain, cookie.name, error);
      }
    }
    return copied;
  }

  // 把某个普通 Cookie 镜像到指定标签页所在的分区（悬浮模式）。
  // 用来跟随登录弹窗/标签页里新写入的会话 Cookie，包括第三方登录域名的 Cookie。
  async function mirrorToFloating(cookie, tab) {
    if (!canUse() || !cookie) return false;
    const partitionKey = await getPartitionKey(tab);
    if (!partitionKey) return false;
    const details = cookieToDetails(cookie, partitionKey);
    if (!details) return false;
    try {
      await chrome.cookies.set(details);
      return true;
    } catch (error) {
      console.warn('[便捷边栏] 同步 Cookie 到悬浮窗口失败:', cookie.domain, cookie.name, error);
      return false;
    }
  }

  async function removeFromFloating(cookie, tab) {
    if (!canUse() || !cookie) return false;
    const partitionKey = await getPartitionKey(tab);
    if (!partitionKey) return false;
    const host = String(cookie.domain || '').replace(/^\./, '');
    if (!host) return false;
    try {
      await chrome.cookies.remove({
        url: `https://${host}${cookie.path || '/'}`,
        name: cookie.name,
        partitionKey,
        ...(cookie.storeId ? { storeId: cookie.storeId } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }

  function parseCookieString(cookieText) {
    const segments = String(cookieText || '').trim().split(';');
    const first = segments.shift() || '';
    const equals = first.indexOf('=');
    if (equals <= 0) return null;
    const name = first.slice(0, equals).trim();
    if (!name) return null;
    const parsed = {
      name,
      value: first.slice(equals + 1).trim(),
      path: '/',
      domain: '',
      httpOnly: false,
      expires: null,
    };
    for (const segment of segments) {
      const part = segment.trim();
      if (!part) continue;
      const index = part.indexOf('=');
      const key = (index < 0 ? part : part.slice(0, index)).trim().toLowerCase();
      const val = index < 0 ? '' : part.slice(index + 1).trim();
      if (key === 'path' && val) parsed.path = val;
      else if (key === 'domain' && val) parsed.domain = val.toLowerCase();
      else if (key === 'httponly') parsed.httpOnly = true;
      else if (key === 'max-age') {
        const seconds = Number(val);
        if (Number.isFinite(seconds)) parsed.expires = Date.now() / 1000 + seconds;
      } else if (key === 'expires') {
        const time = Date.parse(val);
        if (Number.isFinite(time)) parsed.expires = time / 1000;
      }
    }
    return parsed;
  }

  // 第三方 iframe 里浏览器会拒收 SameSite=Lax 的 Set-Cookie / document.cookie。
  // 悬浮模式改为把 Cookie 直接写进当前宿主的 Cookie 分区，登录后的请求才带得上会话。
  async function setFloatingCookie(cookieString, pageUrl, tab) {
    if (!canUse() || !tab) return false;
    const parsed = parseCookieString(cookieString);
    if (!parsed) return false;
    let page;
    try { page = new URL(pageUrl); } catch { return false; }
    if (!/^https?:$/.test(page.protocol)) return false;
    const partitionKey = await getPartitionKey(tab);
    if (!partitionKey) return false;
    const host = parsed.domain ? parsed.domain.replace(/^\./, '') : page.hostname;
    const path = parsed.path || '/';
    const url = `${page.protocol}//${host}${path}`;
    let existing = null;
    try {
      try {
        existing = await chrome.cookies.get({ url, name: parsed.name, partitionKey });
      } catch {}
      if (parsed.expires !== null && parsed.expires <= Date.now() / 1000) {
        if (!existing) return false;
        await chrome.cookies.remove({ url, name: parsed.name, partitionKey });
        return true;
      }
      if (existing && existing.value === parsed.value && existing.path === path) return false;
      const details = {
        url,
        name: parsed.name,
        value: parsed.value,
        path,
        secure: true,
        httpOnly: Boolean(parsed.httpOnly),
        sameSite: 'no_restriction',
        partitionKey,
      };
      if (parsed.domain) details.domain = parsed.domain;
      if (parsed.expires !== null) details.expirationDate = parsed.expires;
      await chrome.cookies.set(details);
      return true;
    } catch (error) {
      console.warn('[便捷边栏] 写入悬浮窗口 Cookie 失败:', parsed.name, error);
      return false;
    }
  }

  return {
    toFloating: (url, tab, onlyMissing = false) => copyCookies(url, tab, 'to-floating', onlyMissing),
    toNative: (url, tab) => copyCookies(url, tab, 'to-native', false),
    mirrorToFloating,
    removeFromFloating,
    parseCookieString,
    setFloatingCookie,
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.SidebarCookieBridge = SidebarCookieBridge;
}
