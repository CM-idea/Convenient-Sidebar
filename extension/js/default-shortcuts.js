(function (global) {
  'use strict';

  const DEFAULTS_VERSION_KEY = 'defaultAiShortcutsVersion';
  const DEFAULTS_VERSION = 8;
  const GEMINI_URL = 'https://gemini.google.com/app';
  const GEMINI_ICON_URL =
    'https://www.gstatic.com/lamda/images/gemini_sparkle_4g_512_lt_f94943af3be039176192d.png';
  const YOUDAO_TRANSLATE_URL = 'https://fanyi.youdao.com/#/TextTranslate';
  // 早期版本使用过这个 id 且已经写入了用户存储，迁移时需要一并识别。
  const GEMINI_SHORTCUT_IDS = new Set(['bm-default-gemini', 'bm-default-google-gemini']);
  const ADDED_AI_SHORTCUT_IDS = new Set([
    'bm-default-claude',
    'bm-default-kimi',
    'bm-default-doubao',
  ]);

  function getBuiltinShortcuts() {
    return [
      {
        id: 'bm-default-gemini',
        title: 'Gemini',
        url: GEMINI_URL,
        // 与浏览器标签页一致的 Gemini 站点图标；稍后由图标抓取逻辑转存到本地。
        iconUrl: GEMINI_ICON_URL,
        requestMobile: false,
      },
      {
        id: 'bm-default-chatgpt',
        title: 'ChatGPT',
        url: 'https://chatgpt.com/',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-deepseek',
        title: 'DeepSeek',
        url: 'https://chat.deepseek.com/',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-google-translate',
        title: '谷歌翻译',
        url: 'https://translate.google.com/',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-microsoft-translator',
        title: '微软翻译',
        url: 'https://www.bing.com/translator',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-youdao-translate',
        title: '有道翻译',
        url: YOUDAO_TRANSLATE_URL,
        iconUrl: '',
        // 有道翻译开启移动端模拟，在窄侧边栏中直接使用移动页
        requestMobile: true,
      },
      {
        id: 'bm-default-claude',
        title: 'Claude',
        url: 'https://claude.ai/',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-kimi',
        title: 'Kimi',
        url: 'https://www.kimi.com/',
        iconUrl: '',
        requestMobile: false,
      },
      {
        id: 'bm-default-doubao',
        title: '豆包',
        url: 'https://www.doubao.com/chat/',
        iconUrl: '',
        requestMobile: false,
      },
    ];
  }

  function normalizeComparableUrl(value) {
    try {
      const parsed = new URL(String(value || '').trim());
      const path = parsed.pathname.replace(/\/+$/, '');
      return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${path}${parsed.search}`.toLowerCase();
    } catch {
      return '';
    }
  }

  function merge(shortcuts, allowedIds = null) {
    const list = Array.isArray(shortcuts) ? shortcuts : [];
    const existingIds = new Set();
    const existingUrls = new Set();

    for (const item of list) {
      if (item?.id) existingIds.add(item.id);
      const comparableUrl = normalizeComparableUrl(item?.url);
      if (comparableUrl) existingUrls.add(comparableUrl);
    }

    const missing = getBuiltinShortcuts().filter(
      (item) =>
        (!allowedIds || allowedIds.has(item.id)) &&
        !existingIds.has(item.id) &&
        !existingUrls.has(normalizeComparableUrl(item.url))
    );

    if (missing.length === 0) {
      return { shortcuts: list, changed: false };
    }

    const maxOrder = list.reduce((max, item) => {
      const order = Number(item?.order);
      return Number.isFinite(order) ? Math.max(max, order) : max;
    }, -1);
    const now = Date.now();
    const additions = missing.map((item, index) => ({
      ...item,
      createdAt: now + index,
      order: maxOrder + 1 + index,
    }));

    return { shortcuts: [...list, ...additions], changed: true };
  }

  function isLegacyYoudaoUrl(value) {
    try {
      const parsed = new URL(String(value || '').trim());
      return (
        parsed.protocol === 'https:' &&
        parsed.hostname === 'fanyi.youdao.com' &&
        (parsed.pathname === '/' || parsed.pathname === '') &&
        !parsed.search &&
        !parsed.hash
      );
    } catch {
      return false;
    }
  }

  function isLegacyGeminiUrl(value) {
    try {
      const parsed = new URL(String(value || '').trim());
      return (
        parsed.protocol === 'https:' &&
        parsed.hostname === 'gemini.google.com' &&
        (parsed.pathname === '/' || parsed.pathname === '') &&
        !parsed.search &&
        !parsed.hash
      );
    } catch {
      return false;
    }
  }

  /**
   * 首次加载内置通用 AI 快捷方式（仅执行一次）。
   * 用户之后手动删除这些快捷方式时，不会再被自动加回。
   * 内置快捷方式不携带打包好的图标，图标由现有的站点 favicon 抓取逻辑
   * 从目标网站读取，并保存到对应快捷方式的 iconUrl 中。
   */
  async function ensureDefaults(shortcuts) {
    const stored = await chrome.storage.local.get(DEFAULTS_VERSION_KEY);
    const appliedVersion = Number(stored?.[DEFAULTS_VERSION_KEY] || 0);
    if (appliedVersion >= DEFAULTS_VERSION) {
      return { shortcuts, changed: false };
    }

    let next = Array.isArray(shortcuts) ? shortcuts : [];
    let changed = false;

    if (appliedVersion < 1) {
      const result = merge(next);
      next = result.shortcuts;
      changed = result.changed;
    }

    if (appliedVersion < 3) {
      // 有道翻译改用文本翻译页地址；只更新仍为旧默认地址的内置快捷方式。
      const hasLegacyYoudao = next.some(
        (item) => item?.id === 'bm-default-youdao-translate' && isLegacyYoudaoUrl(item.url)
      );
      if (hasLegacyYoudao) {
        next = next.map((item) =>
          item?.id === 'bm-default-youdao-translate' && isLegacyYoudaoUrl(item.url)
            ? { ...item, url: YOUDAO_TRANSLATE_URL }
            : item
        );
        changed = true;
      }
    }

    if (appliedVersion < 4) {
      // Gemini 改用 /app 地址；只更新仍为旧默认地址的内置快捷方式。
      const hasLegacyGemini = next.some(
        (item) => GEMINI_SHORTCUT_IDS.has(item?.id) && isLegacyGeminiUrl(item.url)
      );
      if (hasLegacyGemini) {
        next = next.map((item) =>
          GEMINI_SHORTCUT_IDS.has(item?.id) && isLegacyGeminiUrl(item.url)
            ? { ...item, url: GEMINI_URL }
            : item
        );
        changed = true;
      }
    }

    if (appliedVersion < 5) {
      // 旧版本只猜固定的 /favicon.ico 等路径，可能缓存了旧图标或错误图标。
      // 清空仍然存在的内置快捷方式图标，交给站点声明的 <link rel="icon"> 重新抓取并保存。
      const builtinIds = new Set(getBuiltinShortcuts().map((item) => item.id));
      let iconCleared = false;
      next = next.map((item) => {
        if (!builtinIds.has(item?.id) || !item.iconUrl) return item;
        iconCleared = true;
        return { ...item, iconUrl: '' };
      });
      if (iconCleared) changed = true;
    }

    if (appliedVersion < 7) {
      // Gemini 使用浏览器标签页同款的多色星形图标，替换之前缓存的错误图标。
      // 同时兼容早期写入的 bm-default-google-gemini id。
      next = next.map((item) => {
        if (!GEMINI_SHORTCUT_IDS.has(item?.id) || item.iconUrl === GEMINI_ICON_URL) return item;
        changed = true;
        return { ...item, iconUrl: GEMINI_ICON_URL };
      });
    }

    if (appliedVersion < 8) {
      // 新增 Claude、Kimi、豆包；只补这三个，不会把用户之前删除的旧快捷方式加回来。
      const result = merge(next, ADDED_AI_SHORTCUT_IDS);
      next = result.shortcuts;
      if (result.changed) changed = true;
    }

    await chrome.storage.local.set({ [DEFAULTS_VERSION_KEY]: DEFAULTS_VERSION });
    return { shortcuts: next, changed };
  }

  global.DefaultShortcuts = {
    VERSION_KEY: DEFAULTS_VERSION_KEY,
    VERSION: DEFAULTS_VERSION,
    getBuiltinShortcuts,
    normalizeComparableUrl,
    merge,
    ensureDefaults,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
