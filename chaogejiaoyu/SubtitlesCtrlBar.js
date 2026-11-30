// ==UserScript==
// @name         超格教育字幕调整按钮
// @namespace    http://tampermonkey.net/
// @version      2026-11-30.2
// @description  超格教育网页播放器字幕大小调整 + 底部居中半透明底色 + 倍速下拉控制（挂在原父容器下，兼容双窗口）
// @author       You
// @match        https://chaogejiaoyu.com/course/room/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=chaogejiaoyu.com
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    if (document.getElementById('font-control-bar')) return;

    const SELECTOR = 'div.subtitles';

    // 倍速选项
    const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
    let desiredSpeed = 1;

    // ==================== 操作栏 ====================
    const bar = document.createElement('div');
    bar.id = 'font-control-bar';
    Object.assign(bar.style, {
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        zIndex: '2147483647',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: 'rgba(0, 0, 0, 0.85)',
        padding: '8px 12px',
        borderRadius: '8px',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        userSelect: 'none',
        cursor: 'move'
    });

    function createBtn(text, title) {
        const btn = document.createElement('button');
        btn.textContent = text;
        btn.title = title;
        Object.assign(btn.style, {
            width: '38px',
            height: '38px',
            fontSize: '22px',
            fontWeight: 'bold',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            background: '#fff',
            color: '#222',
            lineHeight: '1',
            padding: '0'
        });
        btn.onmouseenter = function () { btn.style.background = '#eee'; };
        btn.onmouseleave = function () { btn.style.background = '#fff'; };
        btn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        return btn;
    }

    const btnPlus = createBtn('+', '放大 +4px');
    const btnMinus = createBtn('-', '缩小 -4px');

    // 倍速下拉
    const speedSelect = document.createElement('select');
    speedSelect.title = '选择倍速';
    Object.assign(speedSelect.style, {
        height: '38px',
        minWidth: '72px',
        fontSize: '14px',
        fontWeight: 'bold',
        border: 'none',
        borderRadius: '6px',
        cursor: 'pointer',
        background: '#fff',
        color: '#222',
        padding: '0 6px',
        outline: 'none'
    });
    SPEED_OPTIONS.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s + 'x';
        if (s === 1) opt.selected = true;
        speedSelect.appendChild(opt);
    });
    speedSelect.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    speedSelect.addEventListener('click', function (e) { e.stopPropagation(); });

    bar.appendChild(btnMinus);
    bar.appendChild(btnPlus);
    bar.appendChild(speedSelect);
    document.body.appendChild(bar);

    // ==================== 拖拽 ====================
    let isDragging = false;
    let startX = 0, startY = 0, startLeft = 0, startTop = 0;

    bar.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        if (e.target.tagName === 'SELECT' || e.target.tagName === 'OPTION') return;

        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = bar.getBoundingClientRect();
        startLeft = rect.left;
        startTop = rect.top;
        bar.style.right = 'auto';
        bar.style.bottom = 'auto';
        bar.style.left = startLeft + 'px';
        bar.style.top = startTop + 'px';
        document.body.style.userSelect = 'none';
    });

    document.addEventListener('mousemove', function (e) {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        let newLeft = startLeft + dx;
        let newTop = startTop + dy;
        const maxLeft = window.innerWidth - bar.offsetWidth;
        const maxTop = window.innerHeight - bar.offsetHeight;
        newLeft = Math.max(0, Math.min(newLeft, maxLeft));
        newTop = Math.max(0, Math.min(newTop, maxTop));
        bar.style.left = newLeft + 'px';
        bar.style.top = newTop + 'px';
    });

    document.addEventListener('mouseup', function () {
        if (isDragging) {
            isDragging = false;
            document.body.style.userSelect = '';
        }
    });

    // ==================== 查找元素（支持 iframe） ====================
    function findAllDocuments(win) {
        win = win || window;
        const docs = [win.document];
        try {
            for (let i = 0; i < win.frames.length; i++) {
                try {
                    const childDocs = findAllDocuments(win.frames[i]);
                    for (let j = 0; j < childDocs.length; j++) {
                        docs.push(childDocs[j]);
                    }
                } catch (e) {}
            }
        } catch (e) {}
        return docs;
    }

    function querySelectorAllDeep(selector) {
        const results = [];
        const docs = findAllDocuments();
        for (let i = 0; i < docs.length; i++) {
            try {
                const nodes = docs[i].querySelectorAll(selector);
                for (let j = 0; j < nodes.length; j++) {
                    results.push(nodes[j]);
                }
            } catch (e) {}
        }
        return results;
    }

    function queryAllSubtitles() {
        return querySelectorAllDeep(SELECTOR);
    }

    // ==================== 倍速控制 ====================
    function setPlaybackRate(speed) {
        desiredSpeed = speed;
        let ok = false;

        if (window.$ && $.DW && typeof $.DW.playbackRate === 'function') {
            try {
                $.DW.playbackRate(speed);
                ok = true;
            } catch (e) {}
        }

        const videos = querySelectorAllDeep('video');
        videos.forEach(v => {
            try {
                v.playbackRate = speed;
                ok = true;
            } catch (e) {}
        });

        const byId = document.getElementById('playbackVideo');
        if (byId) {
            try {
                byId.playbackRate = speed;
                ok = true;
            } catch (e) {}
        }

        return ok;
    }

    speedSelect.addEventListener('change', function () {
        const speed = parseFloat(speedSelect.value);
        setPlaybackRate(speed);
        localStorage.setItem('subtitlePlaybackRate', String(speed));
    });

    // 隐藏整个原倍速控件 div.rate.speed（避免 hover 仍弹出 li）
    function disableOriginalSpeedUI() {
        const rateSpeeds = querySelectorAllDeep('div.rate.speed');
        rateSpeeds.forEach(el => {
            el.style.display = 'none';
            el.style.visibility = 'hidden';
            el.style.pointerEvents = 'none';
        });

        // 再保险藏一下内部元素
        const btns = querySelectorAllDeep('.speed-btn');
        btns.forEach(btn => {
            btn.style.display = 'none';
            btn.style.pointerEvents = 'none';
            btn.disabled = true;
        });
        const boxes = querySelectorAllDeep('.speed-box');
        boxes.forEach(box => {
            box.style.display = 'none';
            box.style.visibility = 'hidden';
        });
    }

    // 监听 video 的 play，防止被重置为 1 倍速
    function hookVideoRateKeep() {
        const videos = querySelectorAllDeep('video');
        videos.forEach(v => {
            if (v._rateKeepHooked) return;
            v._rateKeepHooked = true;

            v.addEventListener('play', function () {
                if (desiredSpeed && Math.abs(v.playbackRate - desiredSpeed) > 0.01) {
                    v.playbackRate = desiredSpeed;
                    if (window.$ && $.DW && typeof $.DW.playbackRate === 'function') {
                        try { $.DW.playbackRate(desiredSpeed); } catch (e) {}
                    }
                }
            });

            v.addEventListener('ratechange', function () {
                if (desiredSpeed && Math.abs(v.playbackRate - desiredSpeed) > 0.01) {
                    setTimeout(() => {
                        if (Math.abs(v.playbackRate - desiredSpeed) > 0.01) {
                            v.playbackRate = desiredSpeed;
                        }
                    }, 50);
                }
            });
        });
    }

    // 初始化恢复上次倍速 + 禁用原按钮
    (function initSpeed() {
        const saved = parseFloat(localStorage.getItem('subtitlePlaybackRate'));
        if (saved && !isNaN(saved)) {
            desiredSpeed = saved;
            if (!SPEED_OPTIONS.includes(saved)) {
                const opt = document.createElement('option');
                opt.value = saved;
                opt.textContent = saved + 'x';
                speedSelect.appendChild(opt);
            }
            speedSelect.value = String(saved);
        }

        setTimeout(() => {
            setPlaybackRate(desiredSpeed);
            hookVideoRateKeep();
            disableOriginalSpeedUI();
        }, 1200);

        setTimeout(() => {
            setPlaybackRate(desiredSpeed);
            hookVideoRateKeep();
            disableOriginalSpeedUI();
        }, 3000);
    })();

    setInterval(() => {
        hookVideoRateKeep();
        disableOriginalSpeedUI();
    }, 5000);

    // ==================== 包装字幕 + 样式（挂在原父容器下） ====================
    let currentSubtitleEl = null;
    let contentObserver = null;

    function hasContent(el) {
        if (!el) return false;
        return (el.textContent || '').trim().length > 0;
    }

    function applySubtitleStyle(el) {
        if (!el) return;

        // 绝不碰 display，交给原网页控制 show/hide
        const hasText = hasContent(el);

        if (hasText) {
            Object.assign(el.style, {
                background: 'rgba(0, 0, 0, 0.65)',
                borderRadius: '20px',
                padding: '8px 20px',
                textAlign: 'center',
                maxWidth: '90%',
                boxSizing: 'border-box',
                pointerEvents: 'auto'
            });
        } else {
            Object.assign(el.style, {
                background: 'transparent',
                borderRadius: '0',
                padding: '0',
                maxWidth: '90%',
                boxSizing: 'border-box',
                pointerEvents: 'none'
            });
        }

        const saved = localStorage.getItem('subtitleFontSize');
        if (saved) {
            el.style.setProperty('font-size', saved, 'important');
        }
    }

    function enhanceSubtitle() {
        const nodes = queryAllSubtitles();
        if (nodes.length === 0) return false;

        const el = nodes[0];

        // 已经正确包装过
        if (el.parentElement && el.parentElement.classList.contains('subtitle-wrapper')) {
            applySubtitleStyle(el);
            setupContentObserver(el);
            return true;
        }

        const originalParent = el.parentElement;
        if (!originalParent) return false;

        // 确保原父容器可以作为定位参考
        const parentPos = getComputedStyle(originalParent).position;
        if (parentPos === 'static') {
            originalParent.style.position = 'relative';
        }

        // 创建 wrapper，插在原父容器下、字幕原来的位置
        const wrapper = document.createElement('div');
        wrapper.className = 'subtitle-wrapper';
        Object.assign(wrapper.style, {
            position: 'absolute',
            left: '0',
            right: '0',
            bottom: '30px',
            width: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            pointerEvents: 'none',
            zIndex: '1'
        });

        // 把 wrapper 插到字幕原来的位置，再把字幕移进 wrapper
        originalParent.insertBefore(wrapper, el);
        wrapper.appendChild(el);

        applySubtitleStyle(el);
        setupContentObserver(el);
        return true;
    }

    function setupContentObserver(el) {
        if (currentSubtitleEl === el && contentObserver) return;

        if (contentObserver) {
            contentObserver.disconnect();
            contentObserver = null;
        }

        currentSubtitleEl = el;

        contentObserver = new MutationObserver(() => {
            applySubtitleStyle(el);
        });

        contentObserver.observe(el, {
            childList: true,
            characterData: true,
            subtree: true
        });
    }

    function changeFontSize(delta) {
        const nodes = queryAllSubtitles();
        if (nodes.length === 0) {
            alert('没有找到字幕元素');
            return;
        }
        const el = nodes[0];
        const current = parseFloat(getComputedStyle(el).fontSize) || 16;
        const next = Math.max(10, current + delta);
        el.style.setProperty('font-size', next + 'px', 'important');
        localStorage.setItem('subtitleFontSize', next + 'px');
        applySubtitleStyle(el);
    }

    btnPlus.addEventListener('click', function () { changeFontSize(4); });
    btnMinus.addEventListener('click', function () { changeFontSize(-4); });

    // ==================== 初始化 + 持续监听 ====================
    function tryEnhance() {
        return enhanceSubtitle();
    }

    setTimeout(() => {
        if (!tryEnhance()) {
            let count = 0;
            const timer = setInterval(() => {
                if (tryEnhance() || ++count > 20) clearInterval(timer);
            }, 600);
        }
    }, 600);

    const observer = new MutationObserver((mutations) => {
        let needCheck = false;
        for (const m of mutations) {
            if (m.type === 'attributes' && m.attributeName === 'class') {
                needCheck = true;
                break;
            }
            if (m.type === 'childList') {
                needCheck = true;
                break;
            }
        }
        if (needCheck) {
            setTimeout(tryEnhance, 80);
        }
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
    });
})();
