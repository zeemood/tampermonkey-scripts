/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const CONFIG_KEY = 'foxbili.webdav.config.v1';
  const DEFAULT_DIRECTORY = 'FoxBili';
  const REQUEST_TIMEOUT = 15000;
  const HOST_ID = 'foxbili-webdav-settings-host';

  let cssText = '';
  let cachedConfig = null;
  let ensuredKey = '';
  let settingsHost = null;
  let settingsShadow = null;

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function errorText(error) {
    return String(error && error.message ? error.message : error || '未知错误');
  }

  function storeGet(key) {
    try {
      const value = GM_getValue(key, null);
      if (value !== null && value !== undefined) return String(value);
    } catch (err) { /* 退回 localStorage */ }
    try {
      const value = localStorage.getItem(key);
      if (value !== null && value !== undefined) return String(value);
    } catch (err) { /* ignore */ }
    return null;
  }

  function storeSet(key, value) {
    let ok = false;
    try { GM_setValue(key, String(value)); ok = true; } catch (err) { /* ignore */ }
    try { localStorage.setItem(key, String(value)); ok = true; } catch (err) { /* ignore */ }
    return ok;
  }

  function storeRemove(key) {
    try { if (typeof GM_deleteValue === 'function') GM_deleteValue(key); } catch (err) { /* ignore */ }
    try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
  }

  function normalizeConfig(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const url = String(input.url == null ? '' : input.url).trim().replace(/\/+$/, '');
    const username = String(input.username == null ? '' : input.username).trim();
    const password = String(input.password == null ? '' : input.password);
    let directory = String(input.directory == null ? '' : input.directory)
      .trim()
      .replace(/^\/+|\/+$/g, '');
    if (!directory) directory = DEFAULT_DIRECTORY;
    if (
      /^https?:\/\/dav\.jianguoyun\.com(?:\/|$)/i.test(url) &&
      directory.indexOf('/') === -1 &&
      directory !== '我的坚果云'
    ) {
      directory = '我的坚果云/' + directory;
    }
    return { url, username, password, directory, draftSync: input.draftSync === true };
  }

  function getConfig(refresh = false) {
    if (!refresh && cachedConfig) return Object.assign({}, cachedConfig);
    let parsed = null;
    try {
      const raw = storeGet(CONFIG_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch (err) { parsed = null; }
    cachedConfig = normalizeConfig(parsed);
    return Object.assign({}, cachedConfig);
  }

  function saveConfig(raw) {
    const next = normalizeConfig(raw);
    cachedConfig = next;
    ensuredKey = '';
    storeSet(CONFIG_KEY, JSON.stringify(next));
    return Object.assign({}, next);
  }

  function clearConfig() {
    cachedConfig = normalizeConfig(null);
    ensuredKey = '';
    storeRemove(CONFIG_KEY);
    return Object.assign({}, cachedConfig);
  }

  function isConfigured() {
    const config = getConfig();
    return !!(config.url && config.username);
  }

  function joinUrl(base, path) {
    const root = String(base || '').replace(/\/+$/, '');
    const suffix = String(path || '')
      .split('/')
      .filter(Boolean)
      .map((part) => encodeURIComponent(part))
      .join('/');
    return suffix ? root + '/' + suffix : root + '/';
  }

  function fileUrl(config, fileName) {
    const cleanName = String(fileName || '').replace(/^\/+/, '');
    return joinUrl(config.url, config.directory + '/' + cleanName);
  }

  function utf8Base64(value) {
    const text = String(value == null ? '' : value);
    try {
      if (typeof TextEncoder === 'function' && typeof btoa === 'function') {
        const bytes = new TextEncoder().encode(text);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        return btoa(binary);
      }
    } catch (err) { /* 使用兼容实现 */ }
    try { return btoa(unescape(encodeURIComponent(text))); } catch (err) { return btoa(text); }
  }

  function extractEtag(headers) {
    const match = /^etag:\s*(.+)$/im.exec(String(headers || ''));
    return match ? match[1].trim() : null;
  }

  function request(config, method, url, headers, body) {
    const cfg = normalizeConfig(config);
    const requestHeaders = Object.assign({}, headers || {});
    if (cfg.username) {
      requestHeaders.Authorization = 'Basic ' + utf8Base64(cfg.username + ':' + cfg.password);
    }

    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error('WebDAV 请求超时'));
        }, REQUEST_TIMEOUT + 1000);

        const finish = (fn, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          fn(value);
        };

        try {
          GM_xmlhttpRequest({
            method,
            url,
            headers: requestHeaders,
            data: body === undefined || body === null ? undefined : String(body),
            timeout: REQUEST_TIMEOUT,
            responseType: 'text',
            onload(res) {
              const status = res && typeof res.status === 'number' ? res.status : 0;
              finish(resolve, {
                status,
                ok: status >= 200 && status < 300,
                text: res && res.responseText != null ? String(res.responseText) : '',
                headers: res && res.responseHeaders ? String(res.responseHeaders) : '',
              });
            },
            onerror() { finish(reject, new Error('WebDAV 网络错误')); },
            ontimeout() { finish(reject, new Error('WebDAV 请求超时')); },
          });
        } catch (err) {
          finish(reject, err);
        }
      });
    }

    return fetch(url, {
      method,
      headers: requestHeaders,
      body: body === undefined || body === null ? undefined : String(body),
      cache: 'no-store',
    }).then(async (response) => {
      const text = await response.text();
      const responseHeaders = [];
      response.headers.forEach((value, key) => responseHeaders.push(key + ': ' + value));
      return {
        status: response.status,
        ok: response.ok,
        text,
        headers: responseHeaders.join('\r\n'),
      };
    });
  }

  function authError(status) {
    return new Error('WebDAV 认证失败（HTTP ' + status + '），坚果云请使用应用密码');
  }

  async function ensureDirectory(config, force) {
    const cfg = normalizeConfig(config || getConfig());
    if (!cfg.url) throw new Error('请先配置 WebDAV 服务器地址');
    const key = cfg.url + '|' + cfg.directory;
    if (!force && ensuredKey === key) return;

    let current = cfg.url.replace(/\/+$/, '');
    const segments = cfg.directory.split('/').filter(Boolean);
    for (const segment of segments) {
      current += '/' + encodeURIComponent(segment);
      const response = await request(cfg, 'MKCOL', current, {}, undefined);
      if ([200, 201, 202, 204, 301, 405].indexOf(response.status) >= 0) continue;
      if (response.status === 401 || response.status === 403) throw authError(response.status);
      if (response.status === 409) throw new Error('WebDAV 上级目录不存在（HTTP 409）');
      throw new Error('无法创建 WebDAV 目录（HTTP ' + response.status + '）');
    }
    ensuredKey = key;
  }

  async function readFile(config, fileName) {
    const cfg = normalizeConfig(config || getConfig());
    const response = await request(cfg, 'GET', fileUrl(cfg, fileName), { 'Cache-Control': 'no-store' }, undefined);
    if (response.status === 404) {
      return { exists: false, status: 404, text: '', etag: null };
    }
    if (response.status === 401 || response.status === 403) throw authError(response.status);
    if (!response.ok) throw new Error('WebDAV 读取失败（HTTP ' + response.status + '）');
    return {
      exists: true,
      status: response.status,
      text: response.text,
      etag: extractEtag(response.headers),
    };
  }

  async function writeFile(config, fileName, text, options) {
    const cfg = normalizeConfig(config || getConfig());
    const opts = options && typeof options === 'object' ? options : {};
    await ensureDirectory(cfg);
    if (opts.isCurrent && !opts.isCurrent()) throw new Error('同步配置已变更');
    const headers = { 'Content-Type': 'application/json;charset=utf-8' };
    if (opts.etag) headers['If-Match'] = opts.etag;
    else if (!opts.exists) headers['If-None-Match'] = '*';

    const targetUrl = fileUrl(cfg, fileName);
    let response = await request(cfg, 'PUT', targetUrl, headers, text);
    if (response.status === 409) {
      ensuredKey = '';
      await ensureDirectory(cfg, true);
      if (opts.isCurrent && !opts.isCurrent()) throw new Error('同步配置已变更');
      response = await request(cfg, 'PUT', targetUrl, headers, text);
    }
    if (response.status === 401 || response.status === 403) throw authError(response.status);
    return {
      ok: response.ok,
      status: response.status,
      etag: extractEtag(response.headers),
    };
  }

  async function testConnection(raw) {
    const cfg = normalizeConfig(raw);
    if (!cfg.url) return { ok: false, error: '请填写服务器地址' };
    if (!cfg.username) return { ok: false, error: '请填写账号' };

    const base = cfg.url + '/';
    const body = '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>';
    let response = await request(cfg, 'PROPFIND', base, {
      Depth: '0',
      'Content-Type': 'application/xml;charset=utf-8',
    }, body);

    if (response.status === 405 || response.status === 501) {
      response = await request(cfg, 'OPTIONS', base, {}, undefined);
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: '认证失败（HTTP ' + response.status + '），坚果云请使用应用密码' };
    }
    if (response.ok || response.status === 207) {
      return { ok: true, status: response.status };
    }
    return { ok: false, error: '连接失败（HTTP ' + response.status + '）' };
  }

  function configure(nextCss) {
    cssText = String(nextCss || '');
    if (settingsShadow) {
      const style = settingsShadow.querySelector('style');
      if (style) style.textContent = cssText;
    }
  }

  function closeSettings() {
    if (settingsHost) {
      settingsHost.remove();
      settingsHost = null;
      settingsShadow = null;
    }
  }

  function ensureSettingsHost() {
    if (settingsHost && settingsHost.isConnected) return;
    settingsHost = document.createElement('div');
    settingsHost.id = HOST_ID;
    settingsShadow = settingsHost.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = cssText;
    settingsShadow.appendChild(style);
    document.documentElement.appendChild(settingsHost);
  }

  async function syncAllData(options = {}) {
    const cfg = getConfig(true);
    if (!isConfigured(cfg)) return { ok: false, conflict: false, message: '请先配置 WebDAV', counts: {} };
    const focus = globalThis.__FoxBiliAssistantModules?.focusPractice;
    if (focus && typeof focus.syncDraftOnExit === 'function') {
      const result = await focus.syncDraftOnExit(null);
      return { ...result, counts: { drafts: result.ok ? 1 : 0 } };
    }
    return { ok: true, conflict: false, message: '同步完成', counts: {} };
  }

  function openSettings() {
    closeSettings();
    ensureSettingsHost();
    const cfg = getConfig();
    const root = document.createElement('div');
    root.className = 'ew-mask';
    root.innerHTML = `
      <div class="ew-dialog" role="dialog" aria-modal="true" aria-label="WebDAV设置">
        <div class="ew-head">
          <span class="ew-title">WebDAV设置</span>
          <button class="ew-close" type="button" aria-label="关闭">×</button>
        </div>
        <div class="ew-body">
          <label class="ew-field"><span>服务器地址</span><input data-field="url" type="url" autocomplete="off" placeholder="https://dav.jianguoyun.com/dav/" value="${esc(cfg.url)}"></label>
          <label class="ew-field"><span>账号</span><input data-field="username" type="text" autocomplete="username" placeholder="WebDAV 账号" value="${esc(cfg.username)}"></label>
          <div class="ew-field"><label for="foxbili-webdav-password">密码</label><span class="ew-password-wrap"><input id="foxbili-webdav-password" data-field="password" type="password" autocomplete="current-password" placeholder="坚果云应用密码" value="${esc(cfg.password)}"><button class="ew-password-toggle" type="button" data-password-toggle aria-label="显示密码" aria-pressed="false">显示</button></span></div>
          <label class="ew-field"><span>保存目录</span><input data-field="directory" type="text" autocomplete="off" placeholder="FoxBili" value="${esc(cfg.directory)}"></label>
          <div class="ew-hint">坚果云密码请填写应用密码；目录由所有模块共用。</div>
          <label><input type="checkbox" data-field="draftSync" ${cfg.draftSync ? 'checked' : ''}> 同步专注模式草稿（按 WebDAV 账号及目录隔离，下次打开专注模式生效）</label>
          <div class="ew-status" role="status"></div>
        </div>
        <div class="ew-actions">
          <button class="ew-btn" type="button" data-action="test">测试连接</button>
          <button class="ew-btn primary" type="button" data-action="save">保存</button>
          <button class="ew-btn danger" type="button" data-action="clear">清空</button>
        </div>
      </div>
    `;

    root.addEventListener('pointerdown', (event) => event.stopPropagation());
    root.addEventListener('click', (event) => event.stopPropagation());
    root.addEventListener('keydown', (event) => event.stopPropagation());
    root.querySelector('.ew-close').addEventListener('click', closeSettings);
    settingsShadow.appendChild(root);

    const statusEl = root.querySelector('.ew-status');
    const fields = {};
    root.querySelectorAll('[data-field]').forEach((input) => {
      fields[input.getAttribute('data-field')] = input;
    });
    const actionButtons = Array.from(root.querySelectorAll('[data-action]'));
    const passwordToggle = root.querySelector('[data-password-toggle]');

    passwordToggle.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const visible = fields.password.type === 'text';
      fields.password.type = visible ? 'password' : 'text';
      passwordToggle.textContent = visible ? '显示' : '隐藏';
      passwordToggle.setAttribute('aria-label', visible ? '显示密码' : '隐藏密码');
      passwordToggle.setAttribute('aria-pressed', visible ? 'false' : 'true');
      fields.password.focus();
    });

    const setStatus = (message, isError) => {
      statusEl.textContent = message || '';
      statusEl.classList.toggle('is-error', !!isError);
    };
    const setBusy = (busy) => {
      actionButtons.forEach((button) => { button.disabled = busy; });
    };
    const readForm = () => ({
      url: fields.url.value.trim(),
      username: fields.username.value.trim(),
      password: fields.password.value,
      directory: fields.directory.value.trim(),
      draftSync: fields.draftSync.checked,
    });

    root.querySelector('[data-action="test"]').addEventListener('click', async () => {
      const form = readForm();
      if (!form.url || !form.username) {
        setStatus('请填写服务器地址和账号', true);
        return;
      }
      setBusy(true);
      setStatus('正在测试…', false);
      try {
        const result = await testConnection(form);
        if (result.ok) setStatus('连接成功（HTTP ' + result.status + '）', false);
        else setStatus(result.error || '连接失败', true);
      } catch (err) {
        setStatus('连接失败：' + errorText(err), true);
      } finally {
        setBusy(false);
      }
    });

    root.querySelector('[data-action="save"]').addEventListener('click', () => {
      const form = readForm();
      if (!form.url || !form.username) {
        setStatus('请填写服务器地址和账号', true);
        return;
      }
      const saved = saveConfig(form);
      fields.directory.value = saved.directory;
      setStatus('已保存', false);
    });

    root.querySelector('[data-action="clear"]').addEventListener('click', () => {
      const cleared = clearConfig();
      fields.url.value = cleared.url;
      fields.username.value = cleared.username;
      fields.password.value = cleared.password;
      fields.directory.value = cleared.directory;
      fields.draftSync.checked = false;
      setStatus('已清空配置', false);
    });

    setTimeout(() => {
      const target = !fields.url.value ? fields.url : !fields.username.value ? fields.username : fields.url;
      if (target) target.focus();
    }, 0);
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.webdav = {
    configure,
    normalizeConfig,
    getConfig,
    saveConfig,
    clearConfig,
    isConfigured,
    request,
    ensureDirectory,
    readFile,
    writeFile,
    syncAllData,
    testConnection,
    openSettings,
    closeSettings,
  };
})();
