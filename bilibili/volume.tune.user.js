// ==UserScript==
// @name         Bilibili 音量突破100% (最高300%)
// @namespace    https://www.bilibili.com/
// @version      2026-12-05.8
// @description  稳定版音量增强，GainNode最高300%，带左下角控制条
// @author       zeemood
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        unsafeWindow
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const MAX_BOOST = 3.0;
  const win = unsafeWindow || window;

  let audioCtx = null;
  let gainNode = null;
  let currentVideo = null;
  let boost = 1.0;
  let bound = false;

  // 样式
  GM_addStyle(`
    #bili-boost-panel {
      position: fixed;
      left: 16px;
      bottom: 90px;
      z-index: 999999;
      background: rgba(0,0,0,0.82);
      color: #fff;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 13px;
      font-family: system-ui, sans-serif;
      display: flex;
      align-items: center;
      gap: 10px;
      user-select: none;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    }
    #bili-boost-panel .boost-label {
      min-width: 52px;
      font-weight: 600;
      text-align: center;
    }
    #bili-boost-panel .boost-label.boosted {
      color: #00a1d6;
    }
    #bili-boost-panel input[type="range"] {
      width: 120px;
      cursor: pointer;
    }
    #bili-boost-panel .boost-btn {
      background: rgba(255,255,255,0.15);
      border: none;
      color: #fff;
      width: 28px;
      height: 28px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #bili-boost-panel .boost-btn:hover {
      background: rgba(255,255,255,0.28);
    }
  `);

  // 创建面板（只创建一次）
  const panel = document.createElement('div');
  panel.id = 'bili-boost-panel';
  panel.innerHTML = `
    <button class="boost-btn" data-delta="-0.1">−</button>
    <input type="range" min="1" max="3" step="0.05" value="1">
    <button class="boost-btn" data-delta="0.1">+</button>
    <span class="boost-label">100%</span>
  `;
  document.documentElement.appendChild(panel);

  const range = panel.querySelector('input');
  const label = panel.querySelector('.boost-label');

  function updateUI() {
    const percent = Math.round(boost * 100);
    range.value = boost;
    label.textContent = percent + '%';
    label.classList.toggle('boosted', boost > 1.01);
  }

  function setBoost(val) {
    boost = Math.max(1, Math.min(MAX_BOOST, +val || 1));
    if (gainNode) gainNode.gain.value = boost;
    updateUI();
  }

  range.addEventListener('input', () => setBoost(+range.value));
  panel.querySelectorAll('.boost-btn').forEach(btn => {
    btn.addEventListener('click', () => setBoost(boost + parseFloat(btn.dataset.delta)));
  });
  panel.addEventListener('wheel', e => {
    e.preventDefault();
    setBoost(boost + (e.deltaY < 0 ? 0.05 : -0.05));
  }, { passive: false });

  // 连接 GainNode（只连接一次）
  function connectVideo(video) {
    if (!video || video.__biliBoostConnected) return;

    try {
      if (!audioCtx) {
        audioCtx = new (win.AudioContext || win.webkitAudioContext)();
      }

      const source = audioCtx.createMediaElementSource(video);
      gainNode = audioCtx.createGain();
      gainNode.gain.value = boost;

      source.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      video.__biliBoostConnected = true;
      currentVideo = video;
      console.log('%c[Bilibili Volume+] GainNode 连接成功', 'color:#00a1d6');
    } catch (err) {
      console.warn('[Bilibili Volume+] 连接失败:', err.message);
    }
  }

  // 绑定原生音量按钮滚轮（只绑定一次）
  function bindVolumeWheel() {
    if (bound) return;
    const btn = document.querySelector('.bpx-player-ctrl-volume');
    if (!btn) return;

    bound = true;
    btn.addEventListener('wheel', e => {
      const video = document.querySelector('video');
      if (!video) return;

      connectVideo(video);

      // 原生音量未满时不干预
      if (video.volume < 0.97 && boost <= 1) return;

      e.preventDefault();
      e.stopPropagation();
      setBoost(boost + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });

    console.log('[Bilibili Volume+] 音量按钮滚轮已绑定');
  }

  // 启动：延迟执行，避免干扰页面加载
  function start() {
    const video = document.querySelector('video');
    if (video) connectVideo(video);
    bindVolumeWheel();
  }

  // 延迟启动 + 有限次重试
  setTimeout(start, 1500);

  let retry = 0;
  const retryTimer = setInterval(() => {
    start();
    retry++;
    if (retry >= 10) clearInterval(retryTimer);
  }, 2000);

  // 用户点击后恢复 AudioContext
  document.addEventListener('click', () => {
    if (audioCtx?.state === 'suspended') audioCtx.resume();
  }, { once: true });

  console.log('%c[Bilibili Volume+] 稳定版 2026-12-05.8 已加载', 'color:#00a1d6');
})();
