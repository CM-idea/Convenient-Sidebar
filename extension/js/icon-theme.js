const ICON_PATHS = {
  light: {
    16: 'icons/icon-light16.png',
    48: 'icons/icon-light48.png',
    128: 'icons/icon-light128.png',
  },
  dark: {
    16: 'icons/icon16.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  blue: {
    16: 'icons/icon-dark16.png',
    48: 'icons/icon-dark48.png',
    128: 'icons/icon-dark128.png',
  },
};

const ICON_SIZES = [16, 48, 128];
const DEFAULT_CUSTOM_ICON_COLOR = '#2563EB';

function normalizeIconTheme(theme) {
  if (theme === 'dark') return 'dark';
  if (theme === 'blue') return 'blue';
  if (theme === 'color') return 'color';
  if (theme === 'custom') return 'custom';
  return 'light';
}

function normalizeCustomIconColor(value) {
  const text = String(value || '').trim();
  const match = text.match(/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  return match ? `#${match[1].toUpperCase()}` : '';
}

function parseCustomIconColor(value) {
  const normalized = normalizeCustomIconColor(value);
  if (!normalized) return null;
  let hex = normalized.slice(1);
  if (hex.length === 3 || hex.length === 4) {
    hex = [...hex].map((part) => part + part).join('');
  }
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
    a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255,
  };
}

function colorizeImageData(imageData, color) {
  const data = imageData?.data;
  if (!data || !color) return imageData;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] === 0) continue;
    data[index] = color.r;
    data[index + 1] = color.g;
    data[index + 2] = color.b;
    data[index + 3] = Math.round((data[index + 3] * color.a) / 255);
  }
  return imageData;
}

function resolveIconSettings(themeOrSettings, customIconUrl) {
  if (typeof themeOrSettings === 'object' && themeOrSettings !== null) {
    return {
      iconTheme: normalizeIconTheme(themeOrSettings.iconTheme),
      iconCustomUrl: themeOrSettings.iconCustomUrl || '',
      iconCustomColor: normalizeCustomIconColor(themeOrSettings.iconCustomColor),
    };
  }

  return {
    iconTheme: normalizeIconTheme(themeOrSettings),
    iconCustomUrl: customIconUrl || '',
    iconCustomColor: '',
  };
}

async function createImageDataFromUrl(url, size) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load toolbar icon: ${url} (${response.status})`);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob, {
    resizeWidth: size,
    resizeHeight: size,
    resizeQuality: 'high',
  });

  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(size, size)
      : (() => {
          const element = document.createElement('canvas');
          element.width = size;
          element.height = size;
          return element;
        })();

  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, size, size);
  bitmap.close?.();

  return ctx.getImageData(0, 0, size, size);
}

async function buildToolbarImageDataFromDataUrl(dataUrl) {
  const imageData = {};

  for (const size of ICON_SIZES) {
    imageData[size] = await createImageDataFromUrl(dataUrl, size);
  }

  return imageData;
}

async function buildToolbarImageDataFromPaths(paths) {
  const imageData = {};

  for (const size of ICON_SIZES) {
    imageData[size] = await createImageDataFromUrl(chrome.runtime.getURL(paths[size]), size);
  }

  return imageData;
}

let pageFaviconRequest = 0;

function imageDataToPngDataUrl(imageData) {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  canvas.getContext('2d').putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

async function createPageFaviconUrl(themeOrSettings, customIconUrl) {
  const { iconTheme, iconCustomUrl, iconCustomColor } = resolveIconSettings(themeOrSettings, customIconUrl);
  if (iconTheme === 'custom' && typeof iconCustomUrl === 'string' && iconCustomUrl.startsWith('data:')) {
    return iconCustomUrl;
  }
  if (iconTheme === 'color') {
    const color = parseCustomIconColor(iconCustomColor) || parseCustomIconColor(DEFAULT_CUSTOM_ICON_COLOR);
    const imageData = await createImageDataFromUrl(chrome.runtime.getURL(ICON_PATHS.light[128]), 128);
    colorizeImageData(imageData, color);
    return imageDataToPngDataUrl(imageData);
  }
  const paths = ICON_PATHS[iconTheme] || ICON_PATHS.light;
  return chrome.runtime.getURL(paths[128]);
}

async function applyPageFavicon(themeOrSettings, customIconUrl) {
  if (typeof document === 'undefined' || !document.head) return;
  const request = ++pageFaviconRequest;
  const href = await createPageFaviconUrl(themeOrSettings, customIconUrl);
  if (request !== pageFaviconRequest) return;
  let link = document.head.querySelector('link[data-sidebar-favicon]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.dataset.sidebarFavicon = '';
    document.head.appendChild(link);
  }
  link.removeAttribute('type');
  link.href = href;
}

async function applyToolbarIcon(themeOrSettings, customIconUrl) {
  const { iconTheme, iconCustomUrl, iconCustomColor } = resolveIconSettings(themeOrSettings, customIconUrl);

  if (iconTheme === 'color') {
    const color = parseCustomIconColor(iconCustomColor) || parseCustomIconColor(DEFAULT_CUSTOM_ICON_COLOR);
    const imageData = await buildToolbarImageDataFromPaths(ICON_PATHS.light);
    for (const size of ICON_SIZES) colorizeImageData(imageData[size], color);
    await chrome.action.setIcon({ imageData });
    return;
  }

  if (iconTheme === 'custom') {
    if (typeof iconCustomUrl === 'string' && iconCustomUrl.startsWith('data:')) {
      await chrome.action.setIcon({
        imageData: await buildToolbarImageDataFromDataUrl(iconCustomUrl),
      });
      return;
    }

    await chrome.action.setIcon({ imageData: await buildToolbarImageDataFromPaths(ICON_PATHS.light) });
    return;
  }

  await chrome.action.setIcon({ imageData: await buildToolbarImageDataFromPaths(ICON_PATHS[iconTheme]) });
}

if (typeof globalThis !== 'undefined') {
  globalThis.applyToolbarIcon = applyToolbarIcon;
  globalThis.applyPageFavicon = applyPageFavicon;
  globalThis.normalizeIconTheme = normalizeIconTheme;
  globalThis.normalizeCustomIconColor = normalizeCustomIconColor;
  globalThis.DEFAULT_CUSTOM_ICON_COLOR = DEFAULT_CUSTOM_ICON_COLOR;
}

if (typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
  chrome.storage.local.get('settings')
    .then(({ settings }) => applyPageFavicon(settings || {}))
    .catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      void applyPageFavicon(changes.settings.newValue || {}).catch(() => {});
    }
  });
}
