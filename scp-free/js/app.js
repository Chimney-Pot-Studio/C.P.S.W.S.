/* ============================================================
   scpws - 标签页逻辑（SPA 风格，无页面跳转）
   ============================================================ */

(function () {
    // 所有可切换的标签页 ID 列表（对应 data-tab 值）
    const tabs = [
        'home',
        'site-rules',
        'scp-database',
        'tales',
        'about',
        'random-scp',
        'scp-free'
    ];

    // DOM 元素缓存
    let navLinks = [];
    let panels = [];

    function init() {
        // 收集所有导航链接和标签页面板
        navLinks = Array.from(document.querySelectorAll('.tab-link'));
        panels = Array.from(document.querySelectorAll('.tab-panel'));

        // 绑定导航链接点击事件
        navLinks.forEach(link => {
            link.addEventListener('click', function (e) {
                e.preventDefault();
                const tab = this.getAttribute('data-tab');
                if (tab) {
                    switchTab(tab);
                    // 更新 URL hash，不刷新页面
                    history.pushState(null, null, '#' + tab);
                }
            });
        });

        // 监听浏览器前进/后退
        window.addEventListener('popstate', function () {
            const hash = window.location.hash.replace('#', '');
            if (hash && tabs.includes(hash)) {
                switchTab(hash);
            }
        });

        // 初始化：根据当前 hash 显示对应标签页，默认首页
        const initialHash = window.location.hash.replace('#', '');
        const startTab = tabs.includes(initialHash) ? initialHash : 'home';
        switchTab(startTab);

        // 向下滚动时收起顶栏
        initTopBarCollapse();

        // 异步加载远程文档列表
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

    /* ================== 远程文档列表（从 C.P.S.-scp-free-articles 拉取）
       - Main-Document/       → SCP 列表（scp-document-list）
       - Story-like-Document/ → 故事列表（story-document-list）
       - 每项显示文件名（去掉 .md 后缀），点击跳转 GitHub 查看
       - 加载失败时显示错误提示，不阻塞其他页
    ====================== */
    const SCP_REPO = 'Chimney-Pot-Studio/C.P.S.-scp-free-articles';

    async function loadDocumentList() {
        try {
            const res = await fetch('https://api.github.com/repos/' + SCP_REPO + '/git/trees/main?recursive=1', {
                headers: { 'Accept': 'application/vnd.github+json' }
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            const files = (data.tree || []).filter(f => f.type === 'blob' && f.name.endsWith('.md'));

            const mainDocs = files.filter(f => f.path.startsWith('Main-Document/'));
            const storyDocs = files.filter(f => f.path.startsWith('Story-like-Document/'));

            renderDocumentList('scp-document-list', mainDocs, 'scp');
            renderDocumentList('story-document-list', storyDocs, 'story');
        } catch (err) {
            console.warn('[scp-free] 文档列表加载失败:', err);
            var scpEl = document.getElementById('scp-document-list');
            var storyEl = document.getElementById('story-document-list');
            if (scpEl) scpEl.innerHTML = '<li class="article-item"><span class="placeholder">加载失败</span></li>';
            if (storyEl) storyEl.innerHTML = '<li class="article-item"><span class="placeholder">加载失败</span></li>';
        }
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
            html += '<li class="article-item doc-item" data-doc-path="' + escapeHtml(f.path) + '">' +
                        '<a href="#" class="doc-link" data-doc-path="' + escapeHtml(f.path) + '">' + escapeHtml(name) + '</a>' +
                        '<span class="author">' + (type === 'story' ? '叙事' : '主文档') + '</span>' +
                    '</li>';
        });
        list.innerHTML = html;

        // 绑定点击 → 弹窗渲染
        list.querySelectorAll('.doc-link').forEach(function (link) {
            link.addEventListener('click', function (e) {
                e.preventDefault();
                openDocModal(link.getAttribute('data-doc-path'));
            });
        });
    }

    /* ================== 文档弹窗
       点击列表项 → 从 GitHub raw 拉取 Markdown → 简单转 HTML → 显示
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

        var url = 'https://raw.githubusercontent.com/' + SCP_REPO + '/main/' + encodeURIComponent(path);
        fetch(url, { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.text();
            })
            .then(function (text) {
                // 若 raw 相对路径无效则回退到绝对路径
                body.innerHTML = renderMarkdown(text);
            })
            .catch(function (err) {
                // raw 域名可能被 DNS 污染，尝试 GitHub Contents API 兜底
                fetch('https://api.github.com/repos/' + SCP_REPO + '/contents/' + path + '?ref=main', {
                    headers: { 'Accept': 'application/vnd.github+json' }
                })
                    .then(function (r) { return r.json(); })
                    .then(function (data) {
                        var rawText;
                        try { rawText = atob(data.content.replace(/\s/g, '')); } catch (e) { rawText = ''; }
                        body.innerHTML = renderMarkdown(decodeURIComponent(escape(rawText)));
                    })
                    .catch(function (err2) {
                        body.innerHTML = '<div class="doc-modal-error">加载失败：' + escapeHtml(String(err2 || err)) + '</div>';
                    });
            });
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
        // 简单 Markdown 渲染（不依赖外部库）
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

    /* 顶栏滚动收起
       关键：只用滚动阈值做一次性的类切换（大栏 / 小栏两种状态），
       缩放完全交给 CSS transition 播放（0.28s），
       不根据 scrollTop 连续计算尺寸 —— 否则中间帧高度不确定会闪烁。 */
    function initTopBarCollapse() {
        const bar = document.getElementById('top-bar');
        if (!bar) return;

        const scroller = document.getElementById('main-content');
        const COLLAPSE_AT = 60;      // 主区域向下滚过 60px 触发收起
        const EXPAND_AT = 20;        // 回到 20px 以内展开（迟滞，避免边界抖动）
        let collapsed = false;
        let settleTimer = null;
        let ticking = false;
        let lastY = -1;

        function update() {
            // ★ 页面改为内部区域滚动，读主内容区的 scrollTop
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
        // 隐藏所有面板
        panels.forEach(panel => {
            panel.classList.remove('active');
        });

        // 移除所有导航链接的 active 状态
        navLinks.forEach(link => {
            link.classList.remove('active');
        });

        // 显示目标面板
        const targetPanel = document.getElementById('panel-' + tabId);
        if (targetPanel) {
            targetPanel.classList.add('active');
        }

        // 高亮对应导航链接
        const targetLink = document.querySelector('.tab-link[data-tab="' + tabId + '"]');
        if (targetLink) {
            targetLink.classList.add('active');
        }

        // 更新页面标题
        const panelTitle = targetPanel ? targetPanel.querySelector('h1, h2') : null;
        const pageTitleEl = document.getElementById('page-title');
        if (panelTitle && pageTitleEl) {
            pageTitleEl.textContent = panelTitle.textContent;
        } else if (pageTitleEl) {
            // 根据 tabId 生成默认标题
            const titles = {
                'home': '欢迎来到 SCPWS',
                'site-rules': '站点规则',
                'scp-database': 'SCP 数据库',
                'tales': '故事库',
                'about': '关于 SCPWS',
                'random-scp': '随机 SCP'
            };
            pageTitleEl.textContent = titles[tabId] || tabId;
        }

        // 滚动到顶部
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
