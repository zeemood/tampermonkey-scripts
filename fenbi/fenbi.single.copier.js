// ==UserScript==
// @name         粉笔网 - 练习结束后复制题目
// @namespace    http://tampermonkey.net/
// @version      2026-12-05.2
// @description  在粉笔练习结束后添加复制题目按钮，复制题干+选项
// @author       You
// @match        https://spa.fenbi.com/ti/exam/solution/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=fenbi.com
// @grant        none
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
        li.setAttribute('_ngcontent-ng-c2527607399', '');
        li.setAttribute('apptooltip', '复制题目');
        li.setAttribute('tooltipposition', 'bottom');
        li.className = 'tool copy-question-btn';
        li.style.cursor = 'pointer';

        // 使用你提供的复制图标 + 官方外框
        li.innerHTML = `
            <svg _ngcontent-ng-c2527607399="" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="28.3633" height="28.3635" viewBox="0 0 28.3633 28.3635" class="tool-icon">
                <path _ngcontent-ng-c2527607399="" d="M5.909 1.182a4.727 4.727 0 0 0-4.727 4.727v16.545a4.727 4.727 0 0 0 4.727 4.728h16.545a4.727 4.727 0 0 0 4.728-4.728V5.91a4.727 4.727 0 0 0-4.728-4.727z" fill-rule="nonzero" class="fill-1"></path>
                <path _ngcontent-ng-c2527607399="" d="M0 5.909a5.91 5.91 0 0 1 5.909-5.91h16.545a5.91 5.91 0 0 1 5.91 5.91v16.545a5.91 5.91 0 0 1-5.91 5.91H5.91A5.91 5.91 0 0 1 0 22.454zm5.909-4.727a4.727 4.727 0 0 0-4.727 4.727v16.545a4.727 4.727 0 0 0 4.727 4.728h16.545a4.727 4.727 0 0 0 4.728-4.728V5.91a4.727 4.727 0 0 0-4.728-4.727z" fill-rule="nonzero" class="fill-2"></path>
                
                <!-- 你提供的复制图标（已缩放适配） -->
                <g transform="translate(5.5, 5.5) scale(0.017)">
                    <path _ngcontent-ng-c2527607399="" d="M682.666667 341.333333h128v469.333334H341.333333v-128H213.333333V213.333333h469.333334v128z m0 85.333334v256h-256v42.666666h298.666666v-298.666666h-42.666666zM298.666667 298.666667v298.666666h298.666666V298.666667H298.666667z" class="fill-3"></path>
                </g>
            </svg>
        `;

        li.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();

            // 关键找到当前按钮所在的 ti-container
            const container = li.closest('div.ti-container');
            copyCurrentQuestion(container);
        });

        return li;
    }

    // 提取指定容器内的题目内容
    function extractQuestionText(container) {
        if (!container) return null;

        // 在当前 ti-container 内查找题目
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

        // 2. 选项（判断题 / 单选题 / 多选题）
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

            // 选项内容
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

        // 3. 解析（只在当前容器内找）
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

            // 优先找 title-right
            let titleRight = container.querySelector('ul.title-right');
            if (!titleRight) {
                titleRight = container.querySelector('.title-right, .tools, .tool-list, ul[class*="title"]');
            }

            if (titleRight) {
                const btn = createCopyButton();
                titleRight.appendChild(btn);
            } else {
                // 兜底：直接在 ti-container 右上角放一个浮动按钮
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

    // 监听 DOM 变化（Angular 动态加载）
    const observer = new MutationObserver(() => {
        tryInsertButton();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // 初始执行几次
    tryInsertButton();
    setTimeout(tryInsertButton, 800);
    setTimeout(tryInsertButton, 2000);
    setTimeout(tryInsertButton, 4000);

})();
