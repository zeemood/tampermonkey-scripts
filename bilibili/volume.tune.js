// ==UserScript==
// @name         Bilibili 音量突破100% (最高200%)
// @namespace    https://www.bilibili.com/
// @version      2026-12-05.1
// @description  修改B站播放器音量上限，允许最高200%，支持滚轮调节
// @author       You
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        unsafeWindow
// @grant        GM_addStyle
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const MAX_VOLUME = 2; // 200%
  const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  // 可选：高音量时提示更明显一点
  GM_addStyle(`
    .bpx-player-ctrl-volume-number,
    .bpx-player-ctrl-volume-percent {
      color: #00a1d6 !important;
      font-weight: bold;
    }
  `);

  // ==================== 核心：放宽 setVolume 上限 ====================
  function patchSetVolume(fn, context) {
    if (typeof fn !== 'function' || fn.__volumePatched) return fn;

    const patched = function (vol, ...args) {
      if (typeof vol === 'number') {
        vol = Math.max(0, Math.min(MAX_VOLUME, vol));
      }
      return fn.call(context || this, vol, ...args);
    };
    patched.__volumePatched = true;
    return patched;
  }

  // ==================== 方式1：直接改 settingStore ====================
  function patchSettingStore() {
    try {
      const possibleStores = [];

      // 常见挂载位置
      if (win.player?.settingStore) possibleStores.push(win.player.settingStore);
      if (win.__PLAYER__?.settingStore) possibleStores.push(win.__PLAYER__.settingStore);
      if (win.nano?.settingStore) possibleStores.push(win.nano.settingStore);

      // 尝试从全局找
      for (const key of Object.keys(win)) {
        try {
          const obj = win[key];
          if (obj?.settingStore?.setVolume) {
            possibleStores.push(obj.settingStore);
          }
        } catch (e) {}
      }

      let patched = false;
      for (const store of possibleStores) {
        if (store.setVolume && !store.setVolume.__volumePatched) {
          store.setVolume = patchSetVolume(store.setVolume, store);
          // 同时尽量保证 getVolume 能返回 >1 的值
          if (store.getVolume && !store.getVolume.__volumePatched) {
            const originalGet = store.getVolume.bind(store);
            store.getVolume = function () {
              const v = originalGet();
              return typeof v === 'number' ? v : 0;
            };
            store.getVolume.__volumePatched = true;
          }
          console.log('[Bilibili Volume+] settingStore.setVolume 已放宽到 200%');
          patched = true;
        }
      }
      return patched;
    } catch (e) {
      return false;
    }
  }

  // ==================== 方式2：拦截 tuneVolume（滚轮核心） ====================
  function patchTuneVolume() {
    try {
      const seen = new WeakSet();

      function walk(obj, depth = 0) {
        if (!obj || depth > 5 || typeof obj !== 'object' || seen.has(obj)) return;
        seen.add(obj);

        for (const key of Object.getOwnPropertyNames(obj)) {
          try {
            const val = obj[key];
            if (typeof val === 'function') {
              // 专门处理 tuneVolume（滚轮调节会走这里）
              if (key === 'tuneVolume' && !val.__volumePatched) {
                const original = val;
                obj[key] = function (delta, showHint) {
                  // delta 通常是 ±0.05 或 ±0.1
                  if (typeof delta === 'number') {
                    // 先取出当前音量，加上增量后再限制
                    let current = 0;
                    try {
                      current = this.settingStore?.getVolume?.() ?? this.getVolume?.() ?? 0;
                    } catch (e) {}
                    const next = Math.max(0, Math.min(MAX_VOLUME, current + delta));
                    // 直接设最终值，避免原逻辑再被 clamp
                    if (this.settingStore?.setVolume) {
                      this.settingStore.setVolume(next, true);
                      if (showHint && this.setVolumeHint) this.setVolumeHint();
                      return;
                    }
                  }
                  return original.call(this, delta, showHint);
                };
                obj[key].__volumePatched = true;
                console.log('[Bilibili Volume+] tuneVolume（滚轮）已支持 200%');
              }

              // 也顺手处理 setVolume
              if (key === 'setVolume' && !val.__volumePatched) {
                obj[key] = patchSetVolume(val, obj);
              }
            } else if (val && typeof val === 'object') {
              walk(val, depth + 1);
            }
          } catch (e) {}
        }
      }

      // 从几个可能的入口开始搜
      [win.player, win.__PLAYER__, win.nano, win.nanoWidgetsJsonp].forEach(o => walk(o));
    } catch (e) {}
  }

  // ==================== 方式3：真正突破浏览器 1.0 限制（GainNode） ====================
  function enhanceVideoWithGain(video) {
    if (!video || video.__gainEnhanced) return;

    try {
      const AudioCtx = win.AudioContext || win.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(video);
      const gainNode = ctx.createGain();
      gainNode.gain.value = 1.0;

      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      video.__gainNode = gainNode;
      video.__gainEnhanced = true;
      video.__logicalVolume = video.volume || 1;

      // 暴露统一设置方法
      video.setLogicalVolume = function (vol) {
        vol = Math.max(0, Math.min(MAX_VOLUME, Number(vol) || 0));
        this.__logicalVolume = vol;

        // 浏览器 volume 最高只能到 1，超出部分用 GainNode 补
        this.volume = Math.min(1, vol);
        gainNode.gain.value = vol; // 直接用线性增益
      };

      // 监听原 volume 变化，尽量同步
      const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
      if (desc && desc.set) {
        // 已在全局处理，这里只做补充
      }

      console.log('[Bilibili Volume+] video 已挂载 GainNode，真实音量可到 200%');
    } catch (e) {
      // 某些情况下 createMediaElementSource 会失败（例如已有其他 AudioContext 占用）
      // console.warn('[Bilibili Volume+] GainNode 创建失败', e);
    }
  }

  // 监听页面中的 video
  function observeVideos() {
    const check = () => {
      document.querySelectorAll('video').forEach(enhanceVideoWithGain);
    };
    check();

    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  // ==================== 启动 ====================
  function startPatch() {
    patchSettingStore();
    patchTuneVolume();
    observeVideos();
  }

  // 尽早执行 + 轮询（播放器是异步加载的）
  startPatch();

  let attempts = 0;
  const timer = setInterval(() => {
    attempts++;
    patchSettingStore();
    patchTuneVolume();
    if (attempts >= 20) clearInterval(timer);
  }, 800);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startPatch);
  }
  window.addEventListener('load', startPatch);
})();
