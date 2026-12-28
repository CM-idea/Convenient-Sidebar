(function () {
  'use strict';

  if (window.top === window.self) return;

  const hashParams = location.hash.includes('anything-copilot_webview')
    ? new URLSearchParams(location.hash.slice(1)) : null;
  const params = hashParams || new URLSearchParams(window.name);
  if (!params.has('anything-copilot_webview')) return;

  const ua = params.get('ua');
  const isMobileUa = Boolean(ua && /Mobile/i.test(ua));
  const sscEnabled = params.get('ssc') === '1';
  const serializedStorage = params.get('storage');
  if (hashParams) {
    try {
      const originalHash = params.get('originalHash') || '';
      history.replaceState(history.state, '', `${location.pathname}${location.search}${originalHash}`);
    } catch (_) {
      // ignore
    }
  }

  // 站内后续跳转（例如点击登录）不会带上首次加载时的 hash。把精简后的嵌入配置
  // 保存在 window.name 中，让每个新文档都能继续应用移动端 UA 与 Cookie 处理；
  // 不保留 storage / originalHash 等一次性参数。
  try {
    const persistentParams = new URLSearchParams();
    persistentParams.set('anything-copilot_webview', '');
    if (ua) persistentParams.set('ua', ua);
    if (sscEnabled) persistentParams.set('ssc', '1');
    window.name = persistentParams.toString();
  } catch (_) {
    // ignore
  }

  if (serializedStorage) {
    try {
      const entries = JSON.parse(serializedStorage);
      if (entries && typeof entries === 'object' && !Array.isArray(entries)) {
        for (const [key, value] of Object.entries(entries)) {
          if (typeof value !== 'string') continue;
          try {
            const current = localStorage.getItem(key);
            const trimmed = (current || '').trim();
            const isBlank = current === null || !trimmed ||
              ['null', 'undefined', '{}', '[]'].includes(trimmed) ||
              /"value"\s*:\s*null/.test(trimmed);
            if (isBlank) localStorage.setItem(key, value);
          } catch (_) {
            // ignore
          }
        }
      }
    } catch (_) {
      // ignore
    }
  }

  if (ua) {
    try {
      Object.defineProperty(navigator, 'userAgent', {
        get() {
          return ua;
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }
  }

  if (isMobileUa) {
    try {
      Object.defineProperty(navigator, 'platform', {
        get() {
          return 'Linux armv81';
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }

    try {
      Object.defineProperty(navigator, 'maxTouchPoints', {
        get() {
          return 5;
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }

    try {
      if (!('ontouchstart' in window)) window.ontouchstart = null;
      if (!('ontouchstart' in document)) document.ontouchstart = null;
    } catch (_) {
      // ignore
    }

    const versionMatch = String(ua || '').match(/Chrome\/(\d+)/);
    const chromeMajor = versionMatch ? versionMatch[1] : '131';
    const chromeFullVersion = `${chromeMajor}.0.0.0`;
    const mobileBrands = [
      { brand: 'Chromium', version: chromeMajor },
      { brand: 'Google Chrome', version: chromeMajor },
      { brand: 'Not_A Brand', version: '24' },
    ];
    const mobileFullVersionList = mobileBrands.map((brand) => ({
      brand: brand.brand,
      version: brand.brand === 'Not_A Brand' ? '24.0.0.0' : chromeFullVersion,
    }));

    try {
      Object.defineProperty(navigator, 'userAgentData', {
        get() {
          return {
            brands: mobileBrands,
            mobile: true,
            platform: 'Android',
            getHighEntropyValues(hints) {
              const values = {
                brands: mobileBrands,
                mobile: true,
                platform: 'Android',
                platformVersion: '13.0.0',
                architecture: 'arm',
                bitness: '64',
                model: 'Pixel 7',
                uaFullVersion: chromeFullVersion,
                fullVersionList: mobileFullVersionList,
                wow64: false,
                formFactors: ['Mobile'],
              };
              const result = { brands: mobileBrands, mobile: true, platform: 'Android' };
              for (const hint of hints || []) {
                if (Object.prototype.hasOwnProperty.call(values, hint)) {
                  result[hint] = values[hint];
                }
              }
              return Promise.resolve(result);
            },
            toJSON() {
              return { brands: mobileBrands, mobile: true, platform: 'Android' };
            },
          };
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }
  }

  if (sscEnabled) {
    try {
      const getter = document.__lookupGetter__('cookie');
      const setter = document.__lookupSetter__('cookie');
      Object.defineProperty(document, 'cookie', {
        get() {
          return getter.call(document);
        },
        set(value) {
          let parts = String(value).split(/;\s*/);
          parts = parts.filter(
            (part) =>
              !(/SameSite=/i.test(part) || /^Secure$/i.test(part) || /^Partitioned$/i.test(part))
          );
          parts.push('SameSite=None', 'Secure', 'Partitioned');
          // 悬浮模式的第三方 iframe 里，浏览器可能拒收 Partitioned 的 document.cookie。
          // 同时通知侧边栏页面，由扩展用 chrome.cookies 写入当前宿主的 Cookie 分区。
          try {
            window.parent.postMessage({
              type: 'SIDEBAR_SITE_COOKIE',
              cookie: String(value),
              url: location.href,
            }, '*');
          } catch (_) {
            // ignore
          }
          setter.call(document, parts.join('; '));
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }
  }

  if (location.protocol === 'http:' || location.protocol === 'https:') {
    let lastStorageSnapshot = '';
    const postStorageSnapshot = () => {
      try {
        const entries = {};
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index);
          if (typeof key !== 'string') continue;
          const value = localStorage.getItem(key);
          if (typeof value === 'string') entries[key] = value;
        }
        const serialized = JSON.stringify(entries);
        if (serialized === lastStorageSnapshot) return;
        lastStorageSnapshot = serialized;
        window.parent.postMessage({
          type: 'SIDEBAR_SITE_STORAGE',
          origin: location.origin,
          entries,
        }, '*');
      } catch (_) {
        // ignore
      }
    };
    postStorageSnapshot();
    setInterval(postStorageSnapshot, 750);
    window.addEventListener('pagehide', postStorageSnapshot);
  }

  // 侧边栏 iframe 里的登录流程可能受第三方 Cookie / 弹窗限制，完全在 iframe 内
  // 完成并不可靠。检测到登录按钮或登录页时，提示到普通标签页完成登录/扫码，
  // 再回来刷新（Cookie 会由扩展同步）。
  (function setupLoginHint() {
    const LOGIN_TEXT = /登录|登入|登錄|\blog\s*in\b|\bsign\s*in\b|\blogin\b|\bsignin\b/i;
    const normalizedText = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const isVisible = (el) => {
      try {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      } catch {
        return false;
      }
    };
    let reportedUrl = '';
    const report = () => {
      try {
        const href = location.href;
        if (href === reportedUrl) return;
        reportedUrl = href;
        window.parent.postMessage({ type: 'SIDEBAR_LOGIN_HINT', url: href }, '*');
      } catch {
        // ignore
      }
    };
    const isLoginPage = () => {
      try {
        const host = location.hostname.toLowerCase();
        const path = location.pathname.toLowerCase();
        if (/(^|\/)(login|signin|sign_in|sign-in|passport|oauth|authorize|sso)(\/|$)/.test(path)) return true;
        if (['accounts.google.com', 'auth.openai.com', 'login.live.com', 'passport.baidu.com',
             'passport.weibo.com', 'graph.qq.com', 'open.weixin.qq.com'].includes(host)) return true;
        for (const input of document.querySelectorAll('input[type="password"]')) {
          if (isVisible(input)) return true;
        }
      } catch {
        // ignore
      }
      return false;
    };
    const hasLoginControl = () => {
      try {
        for (const el of document.querySelectorAll('a,button,[role="button"],input[type="submit"],input[type="button"]')) {
          if (!isVisible(el)) continue;
          const text = normalizedText(el.innerText || el.value || el.getAttribute('aria-label') || '');
          if (LOGIN_TEXT.test(text)) return true;
        }
      } catch {
        // ignore
      }
      return false;
    };
    const check = () => {
      if (isLoginPage() || hasLoginControl()) report();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => setTimeout(check, 350), { once: true });
    } else {
      setTimeout(check, 350);
    }
    window.addEventListener('click', (event) => {
      const el = event.target?.closest?.('a,button,[role="button"],input[type="submit"],input[type="button"]');
      if (!el) return;
      const text = normalizedText(el.innerText || el.value || el.getAttribute('aria-label') || '');
      if (LOGIN_TEXT.test(text)) report();
    }, true);
  })();
})();
