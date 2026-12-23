(() => {
  const DEFAULT_SEARCH_ENGINES = [
    {
      id: 'google',
      name: '谷歌搜索',
      icon: 'G',
      urlTemplate: 'https://www.google.com/search?q=%s',
    },
    {
      id: 'bing',
      name: '必应搜索',
      icon: 'b',
      urlTemplate: 'https://www.bing.com/search?q=%s',
    },
    {
      id: 'baidu',
      name: '百度搜索',
      icon: '度',
      urlTemplate: 'https://www.baidu.com/s?wd=%s',
    },
  ];
  const MAX_SEARCH_ENGINES = 32;
  const SEARCH_ENGINE_ICON_URLS = {
    google: 'icons/search-google.png',
    bing: 'icons/search-bing.png',
    baidu: 'icons/search-baidu.png',
  };

  function cloneDefaults() {
    return DEFAULT_SEARCH_ENGINES.map((engine) => ({ ...engine }));
  }

  function normalizeTemplate(value) {
    const text = String(value || '').trim();
    if (!text || !text.includes('%s')) return '';
    try {
      const probe = new URL(text.replace(/%s/g, 'test'));
      if (!['http:', 'https:'].includes(probe.protocol)) return '';
    } catch {
      return '';
    }
    return text;
  }

  function normalizeName(value) {
    return String(value || '').trim().slice(0, 60);
  }

  function normalizeIcon(value) {
    const characters = Array.from(String(value || '').trim());
    return characters.slice(0, 2).join('');
  }

  function normalizeSearchEngines(value) {
    if (!Array.isArray(value)) return [];
    const result = [];
    const seenIds = new Set();

    for (const item of value) {
      if (result.length >= MAX_SEARCH_ENGINES) break;
      if (!item || typeof item !== 'object') continue;

      const name = normalizeName(item.name);
      const urlTemplate = normalizeTemplate(item.urlTemplate ?? item.template ?? item.url);
      if (!name || !urlTemplate) continue;

      let id = String(item.id || '').trim();
      if (!id || seenIds.has(id)) {
        let suffix = result.length + 1;
        id = `search-${suffix}`;
        while (seenIds.has(id)) id = `search-${++suffix}`;
      }
      seenIds.add(id);

      result.push({
        id,
        name,
        icon: normalizeIcon(item.icon) || Array.from(name)[0] || '⌕',
        urlTemplate,
        ...(item.hidden === true ? { hidden: true } : {}),
      });
    }

    return result;
  }

  function getSearchEngines(settings) {
    const saved = normalizeSearchEngines(settings?.searchEngines);
    if (saved.length) {
      const savedIds = new Set(saved.map((engine) => engine.id));
      const missingDefaults = cloneDefaults().filter((engine) => !savedIds.has(engine.id));
      return missingDefaults.length ? [...saved, ...missingDefaults] : saved;
    }

    const engines = cloneDefaults();
    const legacyTemplate = normalizeTemplate(settings?.searchCustomTemplate);
    if (legacyTemplate) {
      engines.push({
        id: 'custom',
        name: '自定义搜索',
        icon: '⌕',
        urlTemplate: legacyTemplate,
      });
    }
    return engines;
  }

  function getActiveSearchEngine(settings) {
    const engines = getVisibleSearchEngines(settings);
    return engines.find((engine) => engine.id === settings?.searchEngine) || engines[0] || null;
  }

  function getVisibleSearchEngines(settings) {
    return getSearchEngines(settings).filter((engine) => engine.hidden !== true);
  }

  function buildSearchUrl(query, settings) {
    const encoded = encodeURIComponent(String(query || '').trim());
    if (!encoded) return '';
    const engine = getActiveSearchEngine(settings);
    if (!engine) return '';
    return engine.urlTemplate.replace(/%s/g, encoded);
  }

  function getEngineIconUrl(id) {
    return SEARCH_ENGINE_ICON_URLS[id] || '';
  }

  globalThis.SidebarSearchEngines = {
    MAX_SEARCH_ENGINES,
    cloneDefaults,
    normalizeTemplate,
    normalizeIcon,
    normalizeSearchEngines,
    getSearchEngines,
    getVisibleSearchEngines,
    getActiveSearchEngine,
    buildSearchUrl,
    getEngineIconUrl,
  };
})();
