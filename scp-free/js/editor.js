/* ============================================================
   editor.js - 本地页面编辑器（仿 Wikidot 编辑界面）
   ------------------------------------------------------------
   本机离线编辑：保存到 localStorage，刷新后生效。

   当前支持：
     - HTML 源：真实应用到页面（保存后刷新可见）
     - JS / CSS 源：仅在编辑器预览内注入，暂不应用到线上页面

   存储 key： scpws:page:<pageId>:<html|js|css>

   后期接后端时，只需替换 Store.save / Store.load / Store.reset
   三个方法为 API 调用即可，其余逻辑不变。
   ============================================================ */

(function () {
    'use strict';

    /* ==========================================================
       配置
       ========================================================== */
    var SOURCES = [
        { id: 'html', label: 'HTML' },
        { id: 'js',   label: 'JS' },
        { id: 'css',  label: 'CSS' }
    ];

    var STORAGE_PREFIX = 'scpws:page:';
    var PREVIEW_DEBOUNCE = 500;     // 预览重建防抖（ms）

    /* ==========================================================
       远端持久化（GitHub Actions repository_dispatch）
       - remote:  目标仓库 owner/name（当前站点所在仓库）
       - fileFor: pageId → 仓库内文件路径（受 workflow 白名单约束）
       - gate:    repository secret EDIT_GATE_SECRET 的值
                  ★ 注意：前端代码是公开的，这个值等同于公开，
                    只能防误触/防扫，不能防恶意。要真正安全需后端。
       - enabled: 设为 false 则完全退回 localStorage 模式
       ========================================================== */
    var REMOTE = {
        enabled: true,
        repo: 'Chimney-Pot-Studio/C.P.S.W.S.',
        branch: 'main',
        gate: 'CHANGE_ME_BEFORE_DEPLOY',
        fileFor: function (pageId) {
            return 'scp-free/pages/' + pageId + '.html';
        },
        /* 仓库中的页面文件在该站点上的可访问路径（相对本站根目录） */
        rawPathFor: function (pageId) {
            return 'pages/' + pageId + '.html';
        },
        /* 公开仓库取原始文件：无需 token，走 raw.githubusercontent.com */
        rawBase: function () {
            return 'https://raw.githubusercontent.com/' +
                   this.repo + '/' + this.branch + '/scp-free/';
        }
    };

    /* ==========================================================
       DOM 引用
       ========================================================== */
    var overlay   = document.getElementById('editorOverlay');
    var panel     = document.getElementById('editorPanel');
    var pageIdEl  = document.getElementById('editorPageId');
    var tabsWrap  = document.getElementById('editorTabs');
    var statusDirty  = document.getElementById('editorStatusDirty');
    var statusCount  = document.getElementById('editorStatusCount');
    var statusSaved  = document.getElementById('editorStatusSaved');

    var textareas = {};
    var panes     = {};
    var tabs      = {};

    function collectDom() {
        SOURCES.forEach(function (s) {
            var key = s.id.charAt(0).toUpperCase() + s.id.slice(1);
            textareas[s.id] = document.getElementById('editorSource' + key);
            panes[s.id]     = panel.querySelector('.editor-pane[data-source="' + s.id + '"]');
            tabs[s.id]      = tabsWrap.querySelector('.editor-tab[data-source="' + s.id + '"]');
        });
    }

    /* ==========================================================
       存储层
       ========================================================== */
    var Store = {
        key: function (pageId, src) { return STORAGE_PREFIX + pageId + ':' + src; },

        save: function (pageId, src, text) {
            try { localStorage.setItem(this.key(pageId, src), text); return true; }
            catch (e) {
                console.warn('[editor] localStorage 不可用，仅在内存中保存：', e);
                return false;
            }
        },

        load: function (pageId, src) {
            try { return localStorage.getItem(this.key(pageId, src)); }
            catch (e) { return null; }
        },

        reset: function (pageId) {
            try {
                SOURCES.forEach(function (s) {
                    localStorage.removeItem(this.key(pageId, s.id));
                }, this);
                return true;
            } catch (e) { return false; }
        }
    };

    /* ==========================================================
       编辑按钮模板（读取 html 源时需剔除，保存时需重新注入）
       ========================================================== */
    function editBtnHtml(pageId) {
        return '<button class="page-edit-btn" type="button" data-edit-page="' + pageId + '">' +
               '<span aria-hidden="true">✎</span> 编辑本页</button>';
    }

    /* ==========================================================
       读取页面当前内容（html 源）
       ========================================================== */
    function readPanelHtml(pageId) {
        var panelEl = document.querySelector('.tab-panel[data-tab="' + pageId + '"]');
        if (!panelEl) return '';
        var clone = panelEl.cloneNode(true);
        // 剔除编辑按钮自身，避免被保存进内容
        var btn = clone.querySelector('.page-edit-btn');
        if (btn) btn.parentNode.removeChild(btn);
        // 去掉首尾空白，内容更干净
        return clone.innerHTML.replace(/^\s+|\s+$/g, '');
    }

    /* ==========================================================
       编辑器状态
       ========================================================== */
    var state = {
        pageId: null,
        dirty: false,
        lastSavedAt: null,
        snapshot: {}      // 打开/保存时的内容快照，用于脏比对
    };

    /* ==========================================================
       打开 / 关闭
       ========================================================== */
    function openEditor(pageId) {
        if (!pageId) return;
        state.pageId = pageId;
        state.dirty = false;

        // 填充各源内容（优先 localStorage，其次页面当前内容）
        SOURCES.forEach(function (s) {
            var ta = textareas[s.id];
            if (!ta) return;
            var saved = Store.load(pageId, s.id);
            if (saved !== null) {
                ta.value = saved;
            } else if (s.id === 'html') {
                ta.value = readPanelHtml(pageId);
            } else {
                ta.value = '';
            }
            state.snapshot[s.id] = ta.value;
        });

        // 标题 / 页签 / 状态
        pageIdEl.textContent = '#' + pageId;
        showSource('html');
        updateStatus();
        schedulePreview();

        // 显示
        overlay.classList.add('is-open');
        panel.classList.add('is-open');
        panel.setAttribute('aria-hidden', 'false');

        textareas.html.focus();
    }

    function closeEditor() {
        if (state.dirty && !confirm('有未保存的更改，确定关闭编辑器？')) return;
        overlay.classList.remove('is-open');
        panel.classList.remove('is-open');
        panel.setAttribute('aria-hidden', 'true');
        state.pageId = null;
        state.dirty = false;
    }

    /* ==========================================================
       源页签切换
       ========================================================== */
    function showSource(srcId) {
        SOURCES.forEach(function (s) {
            var active = (s.id === srcId);
            if (panes[s.id]) panes[s.id].classList.toggle('is-active', active);
            if (tabs[s.id])  tabs[s.id].classList.toggle('is-active', active);
        });
    }

    /* ==========================================================
       保存
       ========================================================== */
    function saveEditor() {
        if (!state.pageId) return false;
        SOURCES.forEach(function (s) {
            var ta = textareas[s.id];
            if (!ta) return;
            Store.save(state.pageId, s.id, ta.value);
            state.snapshot[s.id] = ta.value;
        });
        state.dirty = false;
        state.lastSavedAt = new Date();
        updateStatus();

        // 远端持久化：本地先落盘（离线可用），再异步触发 Actions 写回仓库
        if (REMOTE.enabled) pushToRemote();

        return true;
    }

    /* ==========================================================
       远端持久化：repository_dispatch → GitHub Actions 写文件
       异步进行，失败只提示不阻塞本地保存
       ========================================================== */
    function pushToRemote() {
        var pageId = state.pageId;
        var html = textareas.html ? textareas.html.value : '';

        var payload = {
            event_type: 'page-edit',
            client_payload: {
                path:    REMOTE.fileFor(pageId),
                content: base64Utf8(html),
                message: 'edit(' + pageId + '): ' + shortMsg(html),
                branch:  REMOTE.branch,
                gate:    REMOTE.gate
            }
        };

        var url = 'https://api.github.com/repos/' + REMOTE.repo + '/dispatches';

        fetch(url, {
            method: 'POST',
            headers: {
                'Accept': 'application/vnd.github+json',
                'Content-Type': 'application/json'
                // 注意：repository_dispatch 的 client_payload 不需要 token，
                //       但公开仓库意味着任何人都能触发；gate 只是最小防护。
            },
            body: JSON.stringify(payload)
        }).then(function (res) {
            if (res.status === 204) {
                setRemoteNote('已提交仓库同步');
            } else if (res.status === 404) {
                setRemoteNote('同步失败：仓库或路径不存在');
            } else {
                setRemoteNote('同步失败：HTTP ' + res.status);
            }
        }).catch(function (err) {
            // 网络不通（离线/localStorage 模式）不算错误
            setRemoteNote('同步待发送：' + (err && err.message ? err.message : '网络错误'));
        });
    }

    /* base64 编码（UTF-8 安全，中文不会乱码） */
    function base64Utf8(str) {
        var bytes = new TextEncoder().encode(str);
        var bin = '';
        bytes.forEach(function (b) { bin += String.fromCharCode(b); });
        return btoa(bin);
    }

    /* commit message 摘要：取第一段有效文本，限长 */
    function shortMsg(html) {
        var m = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        return m ? m.slice(0, 40) : 'update';
    }

    function setRemoteNote(text) {
        if (statusSaved) statusSaved.textContent = text;
    }

    /* ==========================================================
       重置（清除 localStorage 并回到页面当前内容）
       ========================================================== */
    function resetEditor() {
        if (!state.pageId) return;
        if (!confirm('重置将清除本页已保存的所有修改，恢复到初始内容。确定？')) return;
        Store.reset(state.pageId);
        SOURCES.forEach(function (s) {
            var ta = textareas[s.id];
            if (!ta) return;
            ta.value = (s.id === 'html') ? readPanelHtml(state.pageId) : '';
            state.snapshot[s.id] = ta.value;
        });
        state.dirty = false;
        updateStatus();
        schedulePreview();
    }

    /* ==========================================================
       脏状态与状态栏
       ========================================================== */
    function checkDirty() {
        if (!state.pageId) return;
        var dirty = SOURCES.some(function (s) {
            var ta = textareas[s.id];
            return ta && ta.value !== state.snapshot[s.id];
        });
        state.dirty = dirty;
        updateStatus();
        schedulePreview();
    }

    function updateStatus() {
        if (!statusDirty) return;
        if (state.dirty) {
            statusDirty.textContent = '未保存';
            statusDirty.className = 'is-dirty';
        } else {
            statusDirty.textContent = '已保存';
            statusDirty.className = '';
        }

        // 当前活动源的字符数
        var activeSrc = 'html';
        SOURCES.forEach(function (s) {
            if (panes[s.id] && panes[s.id].classList.contains('is-active')) activeSrc = s.id;
        });
        var ta = textareas[activeSrc];
        if (ta && statusCount) statusCount.textContent = ta.value.length + ' 字符';

        if (statusSaved) {
            statusSaved.textContent = state.lastSavedAt
                ? ('保存于 ' + state.lastSavedAt.toLocaleTimeString())
                : '';
        }
    }

    /* ==========================================================
       预览（iframe srcdoc，防抖重建）
       ========================================================== */
    var previewTimer = null;
    var previewVisible = true;

    function schedulePreview() {
        if (!previewVisible) return;
        clearTimeout(previewTimer);
        previewTimer = setTimeout(buildPreview, PREVIEW_DEBOUNCE);
    }

    function buildPreview() {
        var frame = document.getElementById('editorPreview');
        if (!frame || !state.pageId) return;

        var html = textareas.html ? textareas.html.value : '';
        var css  = textareas.css  ? textareas.css.value  : '';
        var js   = textareas.js   ? textareas.js.value   : '';

        // 站点基础样式按相对路径引用（iframe srcdoc 以父页面 URL 为基准）
        var doc =
            '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
            '<title>预览 #' + state.pageId + '</title>' +
            '<link rel="stylesheet" href="style.css">' +
            '<style>' + css + '</style>' +
            '</head><body>' +
            '<main id="main-content" style="display:block;">' + html + '</main>' +
            '<script>' + js + '<\/script>' +
            '</body></html>';

        frame.srcdoc = doc;
    }

    function togglePreview() {
        previewVisible = !previewVisible;
        var frame = document.getElementById('editorPreview');
        if (frame) frame.style.display = previewVisible ? '' : 'none';
        if (previewVisible) schedulePreview();
    }

    /* ==========================================================
       启动：恢复已保存内容 + 注入编辑按钮
       ========================================================== */
    /* 从远端（仓库原始文件）加载页面内容，失败则退回 localStorage */
    function loadFromRemote(pageId) {
        if (!REMOTE.enabled) return Promise.resolve(null);
        // 加时间戳防止 CDN 缓存旧内容
        var url = REMOTE.rawBase() + REMOTE.rawPathFor(pageId) + '?t=' + Date.now();
        return fetch(url, { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) return null;
                return res.text();
            })
            .catch(function () { return null; });   // 离线/网络失败 → null
    }

    /* 远端页面文件路径（相对站点根目录，非仓库路径） */
    function initPanels() {
        var panelsEls = document.querySelectorAll('.tab-panel');
        var tasks = [];

        panelsEls.forEach(function (p) {
            var pageId = p.getAttribute('data-tab');
            if (!pageId) return;

            // 1) 先用 localStorage 立即渲染（保证立即可见、并可编辑）
            var saved = Store.load(pageId, 'html');
            if (saved !== null && saved !== '') {
                p.innerHTML = saved + editBtnHtml(pageId);
            } else if (!p.querySelector('.page-edit-btn')) {
                p.insertAdjacentHTML('beforeend', editBtnHtml(pageId));
            }

            // 2) 异步尝试远端版本，成功则以仓库内容为准（并刷新本地缓存）
            tasks.push(
                loadFromRemote(pageId).then(function (remoteHtml) {
                    if (!remoteHtml) return;
                    if (remoteHtml === saved) return;      // 无差异

                    // 远端内容剔除编辑按钮后写入 localStorage
                    var tmp = document.createElement('div');
                    tmp.innerHTML = remoteHtml;
                    var b = tmp.querySelector('.page-edit-btn');
                    if (b) b.parentNode.removeChild(b);
                    Store.save(pageId, 'html', tmp.innerHTML);
                    p.innerHTML = tmp.innerHTML + editBtnHtml(pageId);
                })
            );
        });

        return Promise.all(tasks);
    }

    function bindEvents() {
        // 工具条按钮
        document.getElementById('editorSaveBtn').addEventListener('click', function () {
            if (saveEditor()) updateStatus();
        });
        document.getElementById('editorCloseBtn').addEventListener('click', closeEditor);
        document.getElementById('editorResetBtn').addEventListener('click', resetEditor);
        document.getElementById('editorPreviewToggle').addEventListener('click', togglePreview);

        // 源页签
        SOURCES.forEach(function (s) {
            if (tabs[s.id]) {
                tabs[s.id].addEventListener('click', function () {
                    showSource(s.id);
                    updateStatus();
                });
            }
            var ta = textareas[s.id];
            if (ta) {
                ta.addEventListener('input', checkDirty);
                // Tab 键插入空格而非跳焦
                ta.addEventListener('keydown', function (e) {
                    if (e.key === 'Tab') {
                        e.preventDefault();
                        var start = this.selectionStart, end = this.selectionEnd;
                        this.value = this.value.slice(0, start) + '    ' + this.value.slice(end);
                        this.selectionStart = this.selectionEnd = start + 4;
                    }
                });
            }
        });

        // 遮罩点击关闭
        overlay.addEventListener('click', closeEditor);

        // 面板内点击不冒泡到遮罩
        panel.addEventListener('click', function (e) { e.stopPropagation(); });

        // Esc 关闭
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && panel.classList.contains('is-open')) closeEditor();
        });

        // 编辑按钮（事件委托，面板切换不丢）
        document.getElementById('main-content').addEventListener('click', function (e) {
            var btn = e.target.closest('[data-edit-page]');
            if (!btn) return;
            e.preventDefault();
            openEditor(btn.getAttribute('data-edit-page'));
        });
    }

    /* ==========================================================
       导出 + 启动
       ========================================================== */
    window.Editor = {
        open: openEditor,
        close: closeEditor,
        save: saveEditor,
        reset: resetEditor,
        initPanels: initPanels,
        version: '1.0.0'
    };

    collectDom();
    bindEvents();
    initPanels();
})();