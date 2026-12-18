// ==UserScript==
// @name         粉笔网 - 练习结束后复制题目
// @namespace    http://tampermonkey.net/
// @version      2026-12-17.3
// @description  在粉笔练习结束后添加复制题目按钮，复制题干+选项
// @author       You
// @match        https://spa.fenbi.com/ti/exam/solution/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=fenbi.com
// @grant        none
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // 防止重复添加按钮
    function hasCopyButton(container) {
        return !!container.querySelector('li.copy-question-btn');
    }

    // 创建复制按钮
    function createCopyButton() {
        const li = document.createElement('li');
        li.setAttribute('apptooltip', '复制题目');
        li.setAttribute('tooltipposition', 'bottom');
        li.className = 'tool copy-question-btn';

        // 基础样式 + 边框圆角
        Object.assign(li.style, {
            width: '26px',
            height: '26px',
            marginLeft: '14px',
            cursor: 'pointer',
            transition: 'all .2s ease-in-out',
            border: '1px solid #d0d0d0',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box',
            background: '#fff',
            color: '#666666'          // 统一图标颜色
        });

        // 简洁复制图标
        li.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
        `;

        // 简单 hover 效果
        li.addEventListener('mouseenter', () => {
            li.style.borderColor = '#999';
            li.style.color = '#333';
        });
        li.addEventListener('mouseleave', () => {
            li.style.borderColor = '#d0d0d0';
            li.style.color = '#666666';
        });

        li.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const container = li.closest('div.ti-container');
            copyCurrentQuestion(container);
        });

        return li;
    }

    // 提取指定容器内的题目内容
    function extractQuestionText(container) {
        if (!container) return null;

        const questionContainer = container.querySelector('.question-choice-container') ||
                                  container.querySelector('.question') ||
                                  container;

        let result = [];

        // 1. 题干
        const stemEl = questionContainer.querySelector('app-format-html div p') ||
                       questionContainer.querySelector('app-format-html div') ||
                       questionContainer.querySelector('.question-stem, .stem');

        if (stemEl) {
            const stemText = stemEl.innerText.trim().replace(/\s+/g, ' ');
            if (stemText) {
                result.push(stemText);
            }
        }

        // 2. 选项
        const options = [];
        const choiceItems = questionContainer.querySelectorAll('.choice-radio, .choice-checkbox, li.choice-radio');

        choiceItems.forEach((item) => {
            let label = '';
            const radioDiv = item.querySelector('.input-radio');
            const textEl = item.querySelector('.input-text, app-format-html div, p.input-text');

            if (radioDiv) {
                const letter = radioDiv.innerText.trim();
                if (letter && letter.length <= 2) {
                    label = letter;
                }
            }

            // 判断题特殊处理
            if (!label) {
                const trueFalseText = item.querySelector('app-format-html div')?.innerText.trim();
                if (trueFalseText === '正确' || trueFalseText === '错误') {
                    label = trueFalseText;
                }
            }

            let content = '';
            if (textEl) {
                content = textEl.innerText.trim().replace(/\s+/g, ' ');
            }

            if (!content) {
                content = item.innerText.trim().replace(/\s+/g, ' ');
                content = content.replace(/^[A-D]\s*/, '');
            }

            let line = '';
            if (label && content && label !== content) {
                line = `${label}. ${content}`;
            } else if (content) {
                line = content;
            } else if (label) {
                line = label;
            }

            if (line) {
                options.push(line);
            }
        });

        if (options.length > 0) {
            result.push('');
            result.push(...options);
        }

        // 3. 解析（可选）
        const analysis = container.querySelector('.analysis, .question-analysis, .solution, .parse');
        if (analysis) {
            const analysisText = analysis.innerText.trim().replace(/\s+/g, ' ');
            if (analysisText && analysisText.length > 10) {
                result.push('');
                result.push('【解析】');
                result.push(analysisText);
            }
        }

        return result.join('\n').trim();
    }

    // 复制到剪贴板
    async function copyCurrentQuestion(container) {
        const text = extractQuestionText(container);

        if (!text) {
            alert('未找到题目内容，请确认当前在练习/解析页面');
            return;
        }

        try {
            await navigator.clipboard.writeText(text);
            showToast('题目已复制到剪贴板');
        } catch (err) {
            // 降级方案
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                document.execCommand('copy');
                showToast('题目已复制到剪贴板');
            } catch (e) {
                alert('复制失败，请手动选择复制：\n\n' + text);
            }
            document.body.removeChild(textarea);
        }
    }

    // 简单提示
    function showToast(msg) {
        const toast = document.createElement('div');
        toast.textContent = msg;
        Object.assign(toast.style, {
            position: 'fixed',
            top: '80px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.75)',
            color: '#fff',
            padding: '10px 20px',
            borderRadius: '6px',
            zIndex: '99999',
            fontSize: '14px',
            pointerEvents: 'none'
        });
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 1800);
    }

    // 尝试插入按钮
    function tryInsertButton() {
        const containers = document.querySelectorAll('div.ti-container');
        if (!containers.length) return;

        containers.forEach(container => {
            if (hasCopyButton(container)) return;

            let titleRight = container.querySelector('ul.title-right');
            if (!titleRight) {
                titleRight = container.querySelector('.title-right, .tools, .tool-list, ul[class*="title"]');
            }

            if (titleRight) {
                const btn = createCopyButton();
                titleRight.appendChild(btn);
            } else {
                // 兜底浮动按钮
                if (!container.querySelector('.copy-question-btn-fallback')) {
                    const fallback = document.createElement('div');
                    fallback.className = 'copy-question-btn-fallback';
                    fallback.textContent = '复制题目';
                    Object.assign(fallback.style, {
                        position: 'absolute',
                        top: '12px',
                        right: '16px',
                        padding: '6px 12px',
                        background: '#1a73e8',
                        color: '#fff',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '13px',
                        zIndex: '100',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
                    });
                    fallback.addEventListener('click', () => {
                        copyCurrentQuestion(container);
                    });
                    container.style.position = 'relative';
                    container.appendChild(fallback);
                }
            }
        });
    }

    // 监听 DOM 变化
    const observer = new MutationObserver(() => {
        tryInsertButton();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // 初始执行
    tryInsertButton();
    setTimeout(tryInsertButton, 800);
    setTimeout(tryInsertButton, 2000);
    setTimeout(tryInsertButton, 4000);

})();
