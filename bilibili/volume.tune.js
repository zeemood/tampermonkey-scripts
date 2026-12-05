// ==UserScript==
// @name         Bilibili 音量突破100% (最高200%)
// @namespace    https://www.bilibili.com/
// @version      2026-12-05.2
// @description  修改B站播放器音量上限到200%，支持滚轮和拖动滑块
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

  GM_addStyle(`
    /* 高音量时数字更醒目 */
    .bpx-player-ctrl-volume-number,
    .bpx-player-ctrl-volume-percent {
      color: #00a1d6 !important;
      font-weight: 700 !important;
    }
  `);

  // ---------------------- GainNode 真正放大声音 ----------------------
  function enhanceVideo(video) {
    if (!video || video.__volEnhanced) return;

    try {
      const AudioContext = win.AudioContext || win.webkitAudioContext;
      if (!AudioContext) return;

      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(video);
      const gainNode = ctx.createGain();
      gainNode.gain.value = 1;

      source.connect(gainNode);
      gainNode.connect(ctx.destination);

      video.__gainNode = gainNode;
      video.__volEnhanced = true;
      video.__logicalVolume = video.volume || 1;

      // 统一设置逻辑音量（0 ~ 2）
      video.setLogicalVolume = function (v) {
        v = Math.max(0, Math.min(MAX_VOLUME, +v || 0));
        this.__logicalVolume = v;
        this.volume = Math.min(1, v);          // 浏览器原生最高1
        this.__gainNode.gain.value = v;        // 超出部分用Gain补
      };

      console.log('%c[Bilibili Volume+] GainNode 已挂载，支持真实200%音量', 'color:#00a1d6');
    } catch (err) {
      // createMediaElementSource 只能调用一次，失败就忽略
    }
  }

  // ---------------------- 修改音量滑块 max ----------------------
  function patchVolumeSlider() {
    // 新版播放器音量条
    const selectors = [
      '.bpx-player-ctrl-volume-box input[type="range"]',
      '.bpx-player-ctrl-volume input[type="range"]',
      '.bilibili-player-video-volumebar-wrp input',
      '.bpx-player-volume-slider input',
      '.volume-bar input[type="range"]'
    ];

    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(slider => {
        if (slider.__maxPatched) return;
        slider.max = MAX_VOLUME;
        slider.step = 0.01;
        slider.__maxPatched = true;

        // 重新绑定 input 事件，防止被原逻辑 clamp
        slider.addEventListener('input', function (e) {
          const v = Math.max(0, Math.min(MAX_VOLUME, +this.value));
          this.value = v;

          // 同步到 video
          const video = document.querySelector('video');
          if (video?.setLogicalVolume) {
            video.setLogicalVolume(v);
          }
        }, true); // 捕获阶段，尽量早执行
      });
    });
  }

  // ---------------------- 拦截滚轮 ----------------------
  function patchWheel() {
    const volumeAreaSelectors = [
      '.bpx-player-ctrl-volume',
      '.bpx-player-ctrl-volume-box',
      '.bilibili-player-video-btn-volume',
      '.bpx-player-volume'
    ];

    volumeAreaSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        if (el.__wheelPatched) return;
        el.__wheelPatched = true;

        el.addEventListener('wheel', function (e) {
          e.preventDefault();
          e.stopPropagation();

          const video = document.querySelector('video');
          if (!video) return;

          const current = video.__logicalVolume ?? video.volume ?? 1;
          const delta = e.deltaY < 0 ? 0.05 : -0.05; // 向上滚增加
          const next = Math.max(0, Math.min(MAX_VOLUME, current + delta));

          if (video.setLogicalVolume) {
            video.setLogicalVolume(next);
          } else {
            video.volume = Math.min(1, next);
          }

          // 尝试更新UI上的数字（尽最大努力）
          const numEl = document.querySelector('.bpx-player-ctrl-volume-number, .bpx-player-ctrl-volume-percent');
          if (numEl) {
            numEl.textContent = Math.round(next * 100) + '%';
          }

          // 同步滑块位置
          const slider = document.querySelector('.bpx-player-ctrl-volume input[type="range"], .bpx-player-ctrl-volume-box input[type="range"]');
          if (slider) {
            slider.value = next;
          }
        }, { passive: false, capture: true });
      });
    });
  }

  // ---------------------- 尝试改内部 setVolume / tuneVolume ----------------------
  function patchInternalMethods() {
    const targets = [win.player, win.__PLAYER__, win.nano];

    targets.forEach(p => {
      if (!p) return;

      // settingStore
      if (p.settingStore) {
        if (typeof p.settingStore.setVolume === 'function' && !p.settingStore.setVolume.__patched) {
          const original = p.settingStore.setVolume.bind(p.settingStore);
          p.settingStore.setVolume = function (v, ...args) {
            v = Math.max(0, Math.min(MAX_VOLUME, +v || 0));
            return original(v, ...args);
          };
          p.settingStore.setVolume.__patched = true;
          console.log('[Bilibili Volume+] settingStore.setVolume 已放宽');
        }
      }
    });
  }

  // ---------------------- 主循环 ----------------------
  function mainPatch() {
    // 1. 给所有 video 挂 GainNode
    document.querySelectorAll('video').forEach(enhanceVideo);

    // 2. 修改滑块
    patchVolumeSlider();

    // 3. 拦截滚轮
    patchWheel();

    // 4. 尝试改内部方法
    patchInternalMethods();
  }

  // 尽早启动 + 持续重试（播放器是动态加载的）
  mainPatch();

  let count = 0;
  const timer = setInterval(() => {
    mainPatch();
    count++;
    if (count > 30) clearInterval(timer); // 大约24秒后停止
  }, 800);

  // 监听 DOM 变化
  const observer = new MutationObserver(mainPatch);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  window.addEventListener('load', mainPatch);
})();
