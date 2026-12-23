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

  return {
    toFloating: (url, tab, onlyMissing = false) => copyCookies(url, tab, 'to-floating', onlyMissing),
    toNative: (url, tab) => copyCookies(url, tab, 'to-native', false),
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.SidebarCookieBridge = SidebarCookieBridge;
}
