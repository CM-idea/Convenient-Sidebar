const SIDEBAR_SESSION_RULE_ID = 100;
const SIDEBAR_DYNAMIC_RULE_ID = 2;

const FALLBACK_CHROME_MAJOR = '131';

function resolveMobileUserAgent(baseUserAgent) {
  const base = String(baseUserAgent || '');
  const versionMatch = base.match(/(?:Chrome|Chromium|Edg(?:e|A)?)\/(\d+)/i);
  const major = versionMatch ? versionMatch[1] : FALLBACK_CHROME_MAJOR;
  return `Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;
}

const MOBILE_USER_AGENT = resolveMobileUserAgent('');

function resolveEmbedUserAgent(baseUserAgent, requestMobile) {
  if (requestMobile) return resolveMobileUserAgent(baseUserAgent);
  return baseUserAgent || navigator.userAgent;
}

function buildMobileClientHintHeaders(userAgent) {
  // 让请求头里的 UA Client Hints 与模拟的 Android Chrome 保持一致。
  const versionMatch = String(userAgent).match(/Chrome\/(\d+)/);
  const major = versionMatch ? versionMatch[1] : FALLBACK_CHROME_MAJOR;
  const fullVersion = `${major}.0.0.0`;

  return [
    {
      header: 'Sec-CH-UA',
      operation: 'set',
      value: `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not_A Brand";v="24"`,
    },
    { header: 'Sec-CH-UA-Mobile', operation: 'set', value: '?1' },
    { header: 'Sec-CH-UA-Platform', operation: 'set', value: '"Android"' },
    { header: 'Sec-CH-UA-Platform-Version', operation: 'set', value: '"13.0.0"' },
    { header: 'Sec-CH-UA-Model', operation: 'set', value: '"Pixel 7"' },
    { header: 'Sec-CH-UA-Arch', operation: 'set', value: '"arm"' },
    { header: 'Sec-CH-UA-Bitness', operation: 'set', value: '"64"' },
    {
      header: 'Sec-CH-UA-Full-Version-List',
      operation: 'set',
      value: `"Chromium";v="${fullVersion}", "Google Chrome";v="${fullVersion}", "Not_A Brand";v="24.0.0.0"`,
    },
    { header: 'Sec-CH-UA-WoW64', operation: 'remove' },
    { header: 'Sec-CH-UA-Full-Version', operation: 'remove' },
  ];
}

function buildRequestHeaders(userAgent, requestMobile = false, { fetchMetadata = true } = {}) {
  const headers = [{ header: 'User-Agent', operation: 'set', value: userAgent }];

  if (fetchMetadata) {
    // 仅用于扩展发起的首次 iframe 加载：伪装成顶层同源文档。
    // 站点内部跳转的 Sec-Fetch-* 是浏览器按真实场景计算的，不能改写。
    headers.push(
      { header: 'Sec-Fetch-Dest', operation: 'set', value: 'document' },
      { header: 'Sec-Fetch-Site', operation: 'set', value: 'same-origin' }
    );
  }

  headers.push(
    { header: 'If-None-Match', operation: 'remove' },
    { header: 'If-Modified-Since', operation: 'remove' }
  );

  if (requestMobile) headers.push(...buildMobileClientHintHeaders(userAgent));

  return headers;
}

const RESPONSE_STRIP_HEADERS = [
  { header: 'X-Frame-Options', operation: 'remove' },
  { header: 'Content-Security-Policy', operation: 'remove' },
  { header: 'Content-Security-Policy-Report-Only', operation: 'remove' },
];

const SIDEBAR_RULE_CONDITION = {
  initiatorDomains: [chrome.runtime.id],
  resourceTypes: ['sub_frame'],
};

// 站点内部点击登录等跳转由站点文档发起，initiator 不再是扩展 ID，
// 上面的 initiatorDomains 条件匹配不到。这类 sub_frame 导航需要按
// “侧边栏所在的标签页”限定范围，单独放宽；否则就会变成全局移除 iframe 保护。
function buildSidebarNavigationRule(ruleId, userAgent, requestMobile, tabIds) {
  const ua = resolveEmbedUserAgent(userAgent, requestMobile);
  return {
    id: ruleId,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: buildRequestHeaders(ua, requestMobile, { fetchMetadata: false }),
      responseHeaders: RESPONSE_STRIP_HEADERS,
    },
    condition: {
      tabIds: [...tabIds],
      resourceTypes: ['sub_frame'],
      excludedInitiatorDomains: [chrome.runtime.id],
    },
  };
}

function buildSidebarSessionRules(userAgent, requestMobile = false) {
  return [
    {
      id: SIDEBAR_SESSION_RULE_ID,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: buildRequestHeaders(userAgent, requestMobile),
        responseHeaders: RESPONSE_STRIP_HEADERS,
      },
      condition: SIDEBAR_RULE_CONDITION,
    },
  ];
}

function buildSidebarDynamicRules(userAgent, requestMobile = false) {
  return [
    {
      id: SIDEBAR_DYNAMIC_RULE_ID,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: buildRequestHeaders(userAgent, requestMobile),
        responseHeaders: RESPONSE_STRIP_HEADERS,
      },
      condition: SIDEBAR_RULE_CONDITION,
    },
  ];
}

async function registerSidebarSessionRules(userAgent, requestMobile = false) {
  const ua = resolveEmbedUserAgent(userAgent, requestMobile);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [SIDEBAR_SESSION_RULE_ID],
    addRules: buildSidebarSessionRules(ua, requestMobile),
  });
}

async function registerSidebarDynamicRules(userAgent, requestMobile = false) {
  const ua = resolveEmbedUserAgent(userAgent, requestMobile);
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [SIDEBAR_DYNAMIC_RULE_ID],
    addRules: buildSidebarDynamicRules(ua, requestMobile),
  });
}

async function ensureContentScriptsAllFrames() {
  if (!chrome.scripting?.getRegisteredContentScripts) return;

  try {
    const scripts = await chrome.scripting.getRegisteredContentScripts();
    if (scripts.some((script) => !script.allFrames)) {
      await chrome.scripting.updateContentScripts(
        scripts.map((script) => ({ ...script, allFrames: true }))
      );
    }
  } catch (error) {
    console.warn('[便捷边栏] 更新 content scripts 失败:', error);
  }
}

async function initEmbedRules() {
  // 只保留随当前侧边栏上下文更新的 session 规则。
  // 旧版本同时写入的 dynamic 规则可能在其他页面打开时把 UA 重置回桌面端，这里将其清理。
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [SIDEBAR_DYNAMIC_RULE_ID],
    });
  } catch (error) {
    console.warn('[便捷边栏] 清理旧的嵌入规则失败:', error);
  }
}

async function registerSidebarEmbedContext(_tabId, _url, userAgent, requestMobile = false) {
  const ua = resolveEmbedUserAgent(userAgent, requestMobile);
  await Promise.all([
    registerSidebarSessionRules(ua, requestMobile),
    ensureContentScriptsAllFrames(),
  ]);
}

async function registerEmbedContentScripts() {
  if (!chrome.scripting?.registerContentScripts) return;

  const scripts = [
    {
      id: 'sidebar-frame-main',
      js: ['js/frame-bypass.js'],
      matches: ['<all_urls>'],
      runAt: 'document_start',
      allFrames: true,
      world: 'MAIN',
    },
  ];

  try {
    await chrome.scripting.unregisterContentScripts({ ids: ['sidebar-frame-main'] });
  } catch (_) {
    // ignore
  }

  try {
    await chrome.scripting.registerContentScripts(scripts);
  } catch (error) {
    console.warn('[便捷边栏] 注册 content scripts 失败:', error);
  }
}

const SidebarEmbedRules = {
  registerSidebarEmbedContext,
  registerSidebarSessionRules,
  registerSidebarDynamicRules,
  initEmbedRules,
  ensureContentScriptsAllFrames,
  resolveEmbedUserAgent,
  resolveMobileUserAgent,
  buildRequestHeaders,
  buildMobileClientHintHeaders,
  buildSidebarNavigationRule,
  buildSidebarSessionRules,
  buildSidebarDynamicRules,
  MOBILE_USER_AGENT,
};

if (typeof globalThis !== 'undefined') {
  globalThis.SidebarEmbedRules = SidebarEmbedRules;
}
