// ==UserScript==
// @name         Javrate Subtitle Track Copier
// @namespace    http://tampermonkey.net/
// @version      2026-12-03
// @description  在右下角显示按钮，点击复制 v2-player iframe 内 main-video 下 subtitles track 的 src
// @author       You
// @match        https://www.javrate.com/movie/detail/*.html
// @icon         https://www.google.com/s2/favicons?sz=64&domain=javrate.com
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    let buttonCreated = false;
    let lastSrc = null;

    function createCopyButton(src) {
        if (buttonCreated) {
            // 如果已经创建过按钮，只更新 src
            const btn = document.getElementById('tm-copy-subtitle-src');
            if (btn) {
                btn.dataset.src = src;
                lastSrc = src;
            }
            return;
        }

        const btn = document.createElement('button');
        btn.id = 'tm-copy-subtitle-src';
        btn.textContent = '复制字幕链接';
        btn.dataset.src = src;
        lastSrc = src;

        Object.assign(btn.style, {
            position: 'fixed',
            right: '20px',
            bottom: '20px',
            zIndex: '999999',
            padding: '10px 16px',
            background: '#1a73e8',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 'bold',
            boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            transition: 'background 0.2s',
        });

        btn.addEventListener('mouseenter', () => {
            btn.style.background = '#1557b0';
        });
        btn.addEventListener('mouseleave', () => {
            btn.style.background = '#1a73e8';
        });

        btn.addEventListener('click', async () => {
            const currentSrc = btn.dataset.src || lastSrc;
            if (!currentSrc) {
                alert('未找到字幕 src');
                return;
            }

            try {
                await navigator.clipboard.writeText(currentSrc);
                const originalText = btn.textContent;
                btn.textContent = '已复制！';
                btn.style.background = '#0f9d58';
                setTimeout(() => {
                    btn.textContent = originalText;
                    btn.style.background = '#1a73e8';
                }, 1500);
            } catch (err) {
                // 降级方案
                const ta = document.createElement('textarea');
                ta.value = currentSrc;
                ta.style.position = 'fixed';
                ta.style.left = '-9999px';
                document.body.appendChild(ta);
                ta.select();
                try {
                    document.execCommand('copy');
                    const originalText = btn.textContent;
                    btn.textContent = '已复制！';
                    btn.style.background = '#0f9d58';
                    setTimeout(() => {
                        btn.textContent = originalText;
                        btn.style.background = '#1a73e8';
                    }, 1500);
                } catch (e) {
                    alert('复制失败，请手动复制：\n' + currentSrc);
                }
                document.body.removeChild(ta);
            }
        });

        document.body.appendChild(btn);
        buttonCreated = true;
    }

    function findSubtitleTrack() {
        const iframe = document.getElementById('v2-player');
        if (!iframe) return null;

        let doc = null;
        try {
            doc = iframe.contentDocument || iframe.contentWindow?.document;
        } catch (e) {
            // 跨域无法访问
            return null;
        }
        if (!doc) return null;

        const video = doc.getElementById('main-video');
        if (!video) return null;

        // 优先找 kind="subtitles" 的 track
        const track = video.querySelector('track[kind="subtitles"]') ||
                      video.querySelector('track[kind="subtitles" i]'); // 兼容大小写

        if (track && track.src) {
            return track.src;
        }

        // 有些情况 src 可能在 attribute 里
        if (track) {
            const srcAttr = track.getAttribute('src');
            if (srcAttr) return srcAttr;
        }

        return null;
    }

    function checkAndShow() {
        const src = findSubtitleTrack();
        if (src) {
            createCopyButton(src);
        }
    }

    // 页面加载后先检查一次
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', checkAndShow);
    } else {
        checkAndShow();
    }

    // 因为播放器通常是异步加载的，使用 MutationObserver + 定时轮询双重保障
    const observer = new MutationObserver(() => {
        checkAndShow();
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
    });

    // 定时检查（应对 iframe 内部内容动态插入）
    const intervalId = setInterval(() => {
        checkAndShow();
        // 找到后可以适当降低检查频率，这里保持一段时间后停止
    }, 1000);

    // 30 秒后停止高频轮询，只保留 MutationObserver
    setTimeout(() => {
        clearInterval(intervalId);
    }, 30000);
})();
