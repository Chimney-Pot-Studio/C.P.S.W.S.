/* ============================================================
   scp-free - 标签页逻辑 + 文档列表/弹窗渲染
   ============================================================ */

(function () {
    // 所有可切换的标签页 ID 列表
    const tabs = ['home', 'site-rules', 'main-docs', 'story-docs'];

    const SCP_REPO = 'Chimney-Pot-Studio/C.P.S.-scp-free-articles';
    const MAIN_DIR = 'Main-Document';
    const STORY_DIR = 'Story-like-Document';

    // DOM 元素缓存
    let navLinks = [];
    let panels = [];

    function getPat() {
        // 从混淆模块取 PAT（运行时解密）
        if (typeof window.PAT === 'string' && window.PAT.length > 0) return window.PAT;
        throw new Error('PAT 未初始化，请先加载 js/obfuscated-pat.js');
    }

    function init() {
        navLinks = Array.from(document.querySelectorAll('.tab-link'));
        panels = Array.from(document.querySelectorAll('.tab-panel'));

        navLinks.forEach(link => {
            link.addEventListener('click', function (e) {
                e.preventDefault();
                const tab = this.getAttribute('data-tab');
                if (tab) {
                    switchTab(tab);
                    history.pushState(null, null, '#' + tab);
                }
            });
        });

        window.addEventListener('popstate', function () {
            const hash = window.location.hash.replace('#', '');
            if (hash && tabs.includes(hash)) {
                switchTab(hash);
            }
        });

        const initialHash = window.location.hash.replace('#', '');
        const startTab = tabs.includes(initialHash) ? initialHash : 'home';
        switchTab(startTab);

        initTopBarCollapse();
        loadDocumentList();
        bindDocModalEvents();
    }

    function bindDocModalEvents() {
        var overlay = document.getElementById('docModalOverlay');
        var closeBtn = document.getElementById('docModalClose');
        if (overlay) overlay.addEventListener('click', closeDocModal);
        if (closeBtn) closeBtn.addEventListener('click', closeDocModal);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeDocModal();
        });
    }

    /* ================== 远程文档列表
       - Main-Document/       → main-document-list（SCP-Free 主文档）
       - Story-like-Document/ → story-document-list（SCP-Free 叙事性文档）
       - 每项显示文件名（去掉 .md 后缀），点击弹窗渲染
       - 加载失败时显示错误提示，不阻塞其他页
    ====================== */
    async function loadDocumentList() {
        try {
            var pat = getPat();
            var headers = {
                'Authorization': 'Bearer ' + pat,
                'Accept': 'application/vnd.github+json'
            };
            var mainFiles = await listFiles(MAIN_DIR, headers);
            var storyFiles = await listFiles(STORY_DIR, headers);

            renderDocumentList('main-document-list', mainFiles, 'main');
            renderDocumentList('story-document-list', storyFiles, 'story');
        } catch (err) {
            console.warn('[scp-free] 文档列表加载失败:', err);
            setError('main-document-list');
            setError('story-document-list');
        }
    }

    function setError(listId) {
        var el = document.getElementById(listId);
        if (el) el.innerHTML = '<li class="article-item"><span class="placeholder">加载失败</span></li>';
    }

    async function listFiles(dir, headers) {
        var res = await fetch('https://api.github.com/repos/' + SCP_REPO + '/contents/' + dir + '?ref=main', {
            headers: headers
        });
        if (res.status === 404) return [];  // 目录不存在时视为空
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        if (!Array.isArray(data)) throw new Error('目录响应非法: ' + JSON.stringify(data).slice(0, 200));
        return data
            .filter(function (f) { return f.type === 'file' && f.name.endsWith('.md'); })
            .map(function (f) { return { name: f.name, path: f.path }; });
    }

    function renderDocumentList(listId, docs, type) {
        var list = document.getElementById(listId);
        if (!list) return;
        if (docs.length === 0) {
            list.innerHTML = '<li class="article-item"><span class="placeholder">暂无文档</span></li>';
            return;
        }
        var html = '';
        docs.forEach(function (f) {
            var name = f.name.replace(/\.md$/, '');
            html += '<li class="article-item doc-item">' +
                        '<a href="#" class="doc-link" data-doc-path="' + escapeHtml(f.path) + '">' + escapeHtml(name) + '</a>' +
                        '<span class="author">' + (type === 'story' ? '叙事' : '主文档') + '</span>' +
                    '</li>';
        });
        list.innerHTML = html;

        list.querySelectorAll('.doc-link').forEach(function (link) {
            link.addEventListener('click', function (e) {
                e.preventDefault();
                openDocModal(link.getAttribute('data-doc-path'));
            });
        });
    }

    /* ================== 文档弹窗
       点击列表项 → 从 GitHub Contents API 拉取 Markdown → 简单转 HTML → 显示
       支持 # 标题 / ## 标题 / ### 标题 / 段落 / 无序列表 / 有序列表 / 代码块 / 行内代码 / 粗体 / 斜体 / 链接
    ====================== */
    function openDocModal(path) {
        var overlay = document.getElementById('docModalOverlay');
        var modal = document.getElementById('docModal');
        var title = document.getElementById('docModalTitle');
        var body = document.getElementById('docModalBody');
        if (!overlay || !modal || !body) return;

        var name = path.split('/').pop().replace(/\.md$/, '');
        title.textContent = name;
        body.innerHTML = '<div class="doc-modal-loading">加载中……</div>';
        overlay.classList.add('is-open');
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');

        try {
            var pat = getPat();
            fetch('https://api.github.com/repos/' + SCP_REPO + '/contents/' + path + '?ref=main', {
                headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
            })
                .then(function (res) {
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    return res.json();
                })
                .then(function (data) {
                    var rawText;
                    try {
                        var raw = data.content.replace(/\s/g, '');
                        rawText = decodeURIComponent(escape(atob(raw)));
                    } catch (e) {
                        rawText = '';
                    }
                    body.innerHTML = renderMarkdown(rawText);
                })
                .catch(function (err) {
                    body.innerHTML = '<div class="doc-modal-error">加载失败：' + escapeHtml(String(err && err.message ? err.message : err)) + '</div>';
                });
        } catch (err) {
            body.innerHTML = '<div class="doc-modal-error">加载失败：' + escapeHtml(String(err && err.message ? err.message : err)) + '</div>';
        }
    }

    function closeDocModal() {
        var overlay = document.getElementById('docModalOverlay');
        var modal = document.getElementById('docModal');
        if (overlay) overlay.classList.remove('is-open');
        if (modal) {
            modal.classList.remove('is-open');
            modal.setAttribute('aria-hidden', 'true');
        }
    }

    function renderMarkdown(text) {
        var html = escapeHtml(text);
        // 代码块
        html = html.replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>');
        // 标题
        html = html.replace(/^### (.*$)/gm, '<h3>$1</h3>');
        html = html.replace(/^## (.*$)/gm, '<h2>$1</h2>');
        html = html.replace(/^# (.*$)/gm, '<h1>$1</h1>');
        // 行内代码
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
        // 粗体 / 斜体
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
        // 链接 [text](url)
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
        // 引用块
        html = html.replace(/^&gt; (.*$)/gm, '<blockquote>$1</blockquote>');
        // 无序列表：连续的 - 行合并为一个 <ul>
        html = html.replace(/(^- .*(\n- .*)*)/gm, function (block) {
            var items = block.split('\n').map(function (line) {
                var t = line.replace(/^- /, '');
                return '<li>' + t + '</li>';
            }).join('');
            return '<ul>' + items + '</ul>';
        });
        // 有序列表
        html = html.replace(/(^\d+\. .*(\n\d+\. .*)*)/gm, function (block) {
            var items = block.split('\n').map(function (line) {
                var t = line.replace(/^\d+\. /, '');
                return '<li>' + t + '</li>';
            }).join('');
            return '<ol>' + items + '</ol>';
        });
        // 段落：连续非空行之间加 <br>
        html = html.split(/\n\n+/).map(function (p) {
            if (/^<(h[1-3]|pre|blockquote|ul|ol)/.test(p.trim())) return p;
            return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
        }).join('\n');
        return html;
    }

    function escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* 顶栏滚动收起 */
    function initTopBarCollapse() {
        const bar = document.getElementById('top-bar');
        if (!bar) return;

        const scroller = document.getElementById('main-content');
        const COLLAPSE_AT = 60;
        const EXPAND_AT = 20;
        let collapsed = false;
        let ticking = false;
        let lastY = -1;

        function update() {
            var y = scroller ? scroller.scrollTop : window.scrollY;
            if (y === lastY) { ticking = false; return; }
            lastY = y;
            if (!collapsed && y > COLLAPSE_AT) setCollapsed(true);
            else if (collapsed && y < EXPAND_AT) setCollapsed(false);
            ticking = false;
        }

        function setCollapsed(next) {
            if (next === collapsed) return;
            collapsed = next;
            bar.classList.toggle('is-collapsed', collapsed);
        }

        if (scroller) {
            scroller.addEventListener('scroll', function () {
                if (!ticking) {
                    window.requestAnimationFrame(update);
                    ticking = true;
                }
            }, { passive: true });
        }

        update();
    }

    function switchTab(tabId) {
        panels.forEach(panel => {
            panel.classList.remove('active');
        });

        navLinks.forEach(link => {
            link.classList.remove('active');
        });

        const targetPanel = document.getElementById('panel-' + tabId);
        if (targetPanel) {
            targetPanel.classList.add('active');
        }

        const targetLink = document.querySelector('.tab-link[data-tab="' + tabId + '"]');
        if (targetLink) {
            targetLink.classList.add('active');
        }

        const panelTitle = targetPanel ? targetPanel.querySelector('h1, h2') : null;
        const pageTitleEl = document.getElementById('page-title');
        if (panelTitle && pageTitleEl) {
            pageTitleEl.textContent = panelTitle.textContent;
        } else if (pageTitleEl) {
            const titles = {
                'home': '欢迎来到 SCPWS',
                'site-rules': '站点规则',
                'main-docs': 'SCP-Free 主文档',
                'story-docs': 'SCP-Free 叙事性文档'
            };
            pageTitleEl.textContent = titles[tabId] || tabId;
        }

        const mainContent = document.getElementById('main-content');
        if (mainContent) {
            mainContent.scrollTop = 0;
        }
    }

    // 启动
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
