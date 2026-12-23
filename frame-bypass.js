(function () {
  'use strict';

  if (window.top === window.self) return;

  const params = new URLSearchParams(window.name);
  if (!params.has('anything-copilot_webview')) return;

  const ua = params.get('ua');
  const isMobileUa = Boolean(ua && /Mobile/i.test(ua));
  const sscEnabled = params.get('ssc') === '1';

  // 读取完嵌入配置后立即清空 window.name，避免站点通过它发现插件的注入参数。
  try {
    window.name = '';
  } catch (_) {
    // ignore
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
          setter.call(document, parts.join('; '));
        },
        configurable: true,
      });
    } catch (_) {
      // ignore
    }
  }
})();
