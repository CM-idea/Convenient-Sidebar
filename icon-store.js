const IconStore = {
  isLocalIcon(iconUrl) {
    return typeof iconUrl === 'string' && iconUrl.startsWith('data:');
  },

  resolveDisplayIcon(iconUrl) {
    if (this.isLocalIcon(iconUrl)) return iconUrl;
    return '';
  },

  buildIconCandidates(siteUrl, remoteIconUrl) {
    const candidates = [];

    if (typeof remoteIconUrl === 'string' && remoteIconUrl.startsWith('data:')) {
      return [remoteIconUrl];
    }

    if (typeof remoteIconUrl === 'string' && /^https?:\/\//i.test(remoteIconUrl)) {
      candidates.push(remoteIconUrl);
    }

    try {
      const parsed = new URL(siteUrl);
      candidates.push(`${parsed.origin}/favicon.ico`);
      candidates.push(`${parsed.origin}/favicon.png`);
      candidates.push(`https://www.google.com/s2/favicons?domain=${parsed.hostname}&sz=64`);
    } catch (_) {
      // ignore invalid url
    }

    return [...new Set(candidates)];
  },

  decodeHtmlEntities(value) {
    return String(value || '')
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(parseInt(code, 10)))
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  },

  /**
   * 从网页 HTML 的 <link rel="icon"> 中解析站点自己声明的图标地址。
   * 普通 favicon 优先于 apple-touch-icon，并跳过深色模式专用图标。
   */
  extractDeclaredIconUrls(html, pageUrl = '') {
    if (typeof html !== 'string' || !html) return [];

    const entries = [];
    const seen = new Set();
    const linkTags = html.match(/<link\b[^>]*>/gi) || [];

    for (const tag of linkTags) {
      const attrs = {};
      const attrText = tag.replace(/^<link\b/i, '').replace(/\/?>$/, '');
      const attrRegex = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let attrMatch;
      while ((attrMatch = attrRegex.exec(attrText))) {
        attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      }

      const rel = String(attrs.rel || '').toLowerCase();
      if (!rel || rel.includes('mask')) continue;
      const tokens = rel.split(/\s+/);
      const isRegularIcon = tokens.includes('icon');
      const isAppleTouchIcon =
        tokens.includes('apple-touch-icon') || tokens.includes('apple-touch-icon-precomposed');
      if (!isRegularIcon && !isAppleTouchIcon) continue;

      const media = String(attrs.media || '').toLowerCase();
      if (media.includes('dark')) continue;

      const href = this.decodeHtmlEntities(String(attrs.href || '').trim());
      if (!href || /^(javascript|mailto|tel|data):/i.test(href)) continue;

      let resolvedUrl = '';
      try {
        resolvedUrl = new URL(href, pageUrl || undefined).href;
      } catch (_) {
        continue;
      }
      if (!/^https?:\/\//i.test(resolvedUrl) || seen.has(resolvedUrl)) continue;

      seen.add(resolvedUrl);
      entries.push({ url: resolvedUrl, isAppleTouchIcon });
    }

    return [
      ...entries.filter((entry) => !entry.isAppleTouchIcon),
      ...entries.filter((entry) => entry.isAppleTouchIcon),
    ].map((entry) => entry.url);
  },

  async readHtmlPrefix(response, maxBytes = 262144) {
    if (!response.body?.getReader) {
      const text = await response.text();
      return text.slice(0, maxBytes);
    }

    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;

    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || !value.byteLength) continue;
        chunks.push(value);
        total += value.byteLength;
      }
    } finally {
      try {
        await reader.cancel();
      } catch (_) {
        // ignore cancel errors
      }
    }

    const merged = new Uint8Array(Math.min(total, maxBytes));
    let offset = 0;
    for (const chunk of chunks) {
      const remaining = merged.length - offset;
      if (remaining <= 0) break;
      const part = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
      merged.set(part, offset);
      offset += part.byteLength;
    }

    return new TextDecoder('utf-8').decode(merged);
  },

  async discoverDeclaredIconUrls(siteUrl) {
    try {
      const response = await fetch(siteUrl, {
        credentials: 'omit',
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (!response.ok) return [];

      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
        return [];
      }

      const html = await this.readHtmlPrefix(response);
      return this.extractDeclaredIconUrls(html, response.url || siteUrl);
    } catch (_) {
      return [];
    }
  },

  blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  },

  async readImageFileAsDataUrl(file) {
    const isImageFile =
      (file?.type && file.type.startsWith('image/')) ||
      /\.(png|jpe?g|gif|webp|svg)$/i.test(file?.name || '');

    if (!file || !isImageFile) {
      throw new Error('请选择图片文件');
    }

    if (file.size > 512 * 1024) {
      throw new Error('图片大小不能超过 512KB');
    }

    return this.blobToDataUrl(file);
  },

  async detectImageMime(blob) {
    try {
      const bytes = new Uint8Array(await blob.slice(0, 512).arrayBuffer());
      if (!bytes.length) return '';

      if (
        bytes.length >= 4 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
      ) {
        return 'image/png';
      }
      if (
        bytes.length >= 4 &&
        bytes[0] === 0 &&
        bytes[1] === 0 &&
        (bytes[2] === 1 || bytes[2] === 2) &&
        bytes[3] === 0
      ) {
        return 'image/x-icon';
      }
      if (
        bytes.length >= 4 &&
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38
      ) {
        return 'image/gif';
      }
      if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
      }

      const head = new TextDecoder('utf-8').decode(bytes).trimStart().toLowerCase();
      if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
        return 'image/svg+xml';
      }

      // 未识别的图片格式（如 webp / avif）沿用服务器声明的类型。
      const declaredType = String(blob.type || '').toLowerCase().split(';')[0].trim();
      return declaredType.startsWith('image/') ? declaredType : '';
    } catch (_) {
      return '';
    }
  },

  async fetchIconAsDataUrl(sourceUrl) {
    if (sourceUrl.startsWith('data:')) return sourceUrl;

    try {
      const response = await fetch(sourceUrl, { credentials: 'omit' });
      if (!response.ok) return '';

      const blob = await response.blob();
      if (!blob.size || blob.size > 512 * 1024) return '';
      const mime = await this.detectImageMime(blob);
      if (!mime) return '';

      // 有些站点把 favicon 以 application/octet-stream 返回，
      // 这里用嗅探到的真实图片类型重建 Blob，确保 <img> 能正常显示。
      return await this.blobToDataUrl(new Blob([blob], { type: mime }));
    } catch (_) {
      return '';
    }
  },

  async downloadShortcutIcon(siteUrl, remoteIconUrl = '') {
    if (typeof remoteIconUrl === 'string' && remoteIconUrl.startsWith('data:')) {
      return remoteIconUrl;
    }

    const tried = new Set();
    const tryCandidate = async (candidate) => {
      if (!candidate || tried.has(candidate)) return '';
      tried.add(candidate);
      return this.fetchIconAsDataUrl(candidate);
    };

    if (typeof remoteIconUrl === 'string' && /^https?:\/\//i.test(remoteIconUrl)) {
      const dataUrl = await tryCandidate(remoteIconUrl);
      if (dataUrl) return dataUrl;
    }

    // 先读取站点自己声明的 favicon（<link rel="icon">），
    // 再回退到固定路径猜测，避免拿到旧版或无关图标。
    const declaredCandidates = await this.discoverDeclaredIconUrls(siteUrl);
    for (const candidate of declaredCandidates) {
      const dataUrl = await tryCandidate(candidate);
      if (dataUrl) return dataUrl;
    }

    for (const candidate of this.buildIconCandidates(siteUrl)) {
      const dataUrl = await tryCandidate(candidate);
      if (dataUrl) return dataUrl;
    }

    return '';
  },

  async migrateShortcutIcons(shortcuts) {
    let changed = false;
    const next = new Array(shortcuts.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < shortcuts.length) {
        const index = cursor;
        cursor += 1;
        const item = shortcuts[index];

        if (globalThis.SidebarHome?.isHomeUrl?.(item.url)) {
          const iconUrl = globalThis.SidebarHome.getIconUrl();
          if (item.iconUrl !== iconUrl) {
            changed = true;
            next[index] = { ...item, iconUrl };
          } else {
            next[index] = item;
          }
          continue;
        }

        if (this.isLocalIcon(item.iconUrl)) {
          next[index] = item;
          continue;
        }

        const iconUrl = await this.downloadShortcutIcon(item.url, item.iconUrl);
        if (iconUrl && iconUrl !== item.iconUrl) {
          changed = true;
          next[index] = { ...item, iconUrl };
        } else {
          next[index] = item;
        }
      }
    };

    const workerCount = Math.min(4, shortcuts.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return { shortcuts: changed ? next : shortcuts, changed };
  },
};

if (typeof globalThis !== 'undefined') {
  globalThis.IconStore = IconStore;
}
