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
            } else if (hash && hash.startsWith('doc=')) {
                // 恢复文档视图
                const path = decodeURIComponent(hash.slice(4));
                openDocView(path);
            }
        });

        const initialHash = window.location.hash.replace('#', '');
        if (initialHash.startsWith('doc=')) {
            // 直接打开文档
            const path = decodeURIComponent(initialHash.slice(4));
            openDocView(path);
        } else {
            const startTab = tabs.includes(initialHash) ? initialHash : 'home';
            switchTab(startTab);
        }

        initTopBarCollapse();
        loadDocumentList();
        bindDocModalEvents();
        bindAddDocButtons();
    }

    function bindAddDocButtons() {
        var mainBtn = document.getElementById('addMainDocBtn');
        var storyBtn = document.getElementById('addStoryDocBtn');
        if (mainBtn) {
            mainBtn.addEventListener('click', function () {
                if (window.DocCreate) window.DocCreate.open('main');
            });
        }
        if (storyBtn) {
            storyBtn.addEventListener('click', function () {
                if (window.DocCreate) window.DocCreate.open('story');
            });
        }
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
        // 先显示加载中
        var mainList = document.getElementById('main-document-list');
        var storyList = document.getElementById('story-document-list');
        if (mainList) mainList.innerHTML = '<li class="article-item"><span class="placeholder">正在加载……</span></li>';
        if (storyList) storyList.innerHTML = '<li class="article-item"><span class="placeholder">正在加载……</span></li>';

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

        var files = data
            .filter(function (f) { return f.type === 'file' && /\.md$/i.test(f.name); })
            .map(function (f) { return { name: f.name, path: f.path }; });

        // 读取每个文件的 front matter，拿到 title / number / format
        await Promise.all(files.map(async function (f) {
            try {
                var text = await window.DocumentUpload.getText(f.path);
                var parsed = window.DocumentUpload.parseContent(text);
                f.title = parsed.meta.title || '';
                f.number = parsed.meta.number || window.DocumentUpload.numberFromName(f.name);
                f.format = parsed.meta.format || 'md';
            } catch (e) {
                f.title = '';
                f.number = window.DocumentUpload.numberFromName(f.name);
                f.format = 'md';
            }
        }));

        // 按编号排序
        files.sort(function (a, b) {
            var na = parseInt(a.number || '99999', 10);
            var nb = parseInt(b.number || '99999', 10);
            if (na !== nb) return na - nb;
            return String(a.name).localeCompare(String(b.name));
        });

        return files;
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
            // 显示「编号 + 标题」，标题来自 front matter，不依赖文件名
            var num = f.number || window.DocumentUpload.numberFromName(f.name);
            var title = f.title || f.name.replace(/\.md$/, '');
            html += '<li class="article-item doc-item">' +
                        '<a href="#" class="doc-link" data-doc-path="' + escapeHtml(f.path) + '" ' +
                        'data-doc-format="' + escapeHtml(f.format || 'md') + '" ' +
                        'data-doc-title="' + escapeHtml(title) + '">' +
                        (num ? '<span class="doc-number">' + escapeHtml(num) + '</span> ' : '') +
                        escapeHtml(title) +
                        '</a>' +
                        '<span class="author">' + (type === 'story' ? '叙事' : '主文档') + '</span>' +
                        '<button class="doc-edit-btn" type="button" title="编辑此文档" ' +
                        'data-doc-path="' + escapeHtml(f.path) + '" ' +
                        'data-doc-format="' + escapeHtml(f.format || 'md') + '">✎</button>' +
                    '</li>';
        });
        list.innerHTML = html;

        list.querySelectorAll('.doc-link').forEach(function (link) {
            link.addEventListener('click', function (e) {
                e.preventDefault();
                openDocView(link.getAttribute('data-doc-path'), link.getAttribute('data-doc-title'));
            });
        });

        list.querySelectorAll('.doc-edit-btn').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openDocEdit(btn.getAttribute('data-doc-path'), btn.getAttribute('data-doc-format'));
            });
        });
    }

    /* ================== 文档阅读（右侧主内容区，保留左侧栏）
       点击列表项 → 拉取 Markdown → 按 front matter 的 format 渲染 → 填入 #panel-doc-view
    ====================== */
    function openDocView(path, fallbackTitle) {
        var body = document.getElementById('docViewBody');
        var titleEl = document.getElementById('docViewTitle');
        var backBtn = document.getElementById('docViewBackBtn');
        var editBtn = document.getElementById('docViewEditBtn');
        if (!body) return;

        body.innerHTML = '<div class="doc-modal-loading">加载中……</div>';
        if (titleEl) titleEl.textContent = fallbackTitle || path.split('/').pop().replace(/\.md$/, '');

        // 切到阅读面板
        switchTab('doc-view');
        
        // 更新 URL hash，支持刷新后恢复
        history.pushState(null, null, '#doc=' + encodeURIComponent(path));

        if (backBtn) {
            backBtn.onclick = function () {
                var prev = (path.indexOf('Story-like-Document') === 0) ? 'story-docs' : 'main-docs';
                // 返回时清理 doc hash
                history.pushState(null, null, '#' + prev);
                switchTab(prev);
            };
        }
        if (editBtn) {
            editBtn.onclick = function () { openDocEdit(path); };
        }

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
                    var parsed = window.DocumentUpload.parseContent(rawText);
                    if (parsed.meta.title && titleEl) titleEl.textContent = parsed.meta.title;
                    body.innerHTML = renderByFormat(parsed.meta.format, parsed.body, parsed.meta.title);

                    // === 调试代码：只在文档视图面板运行 ===
                    console.log('[DEBUG] docViewBody innerHTML:', body.innerHTML);
                    var debugId = 0;
                    function addDebugId(el, prefix) {
                        if (el.nodeType === 1) {
                            el.setAttribute('data-debug-id', prefix + '_' + (++debugId));
                        }
                    }
                    // 只给 docViewBody 及其子元素加 debug-id
                    addDebugId(body, 'body');
                    body.querySelectorAll('*').forEach(function(el) { addDebugId(el, 'el'); });
                    console.log('[DEBUG] Elements with debug-id:', Array.from(body.querySelectorAll('[data-debug-id]')).map(function(e) { return e.getAttribute('data-debug-id') + ':' + e.tagName + (e.id ? '#'+e.id : '') + (e.className ? '.'+e.className : '') + ' text=' + (e.textContent.trim().slice(0,30) || '(empty)'); }));

                    // 宽松匹配清理：只移除匹配标题的标题
                    if (parsed.meta.title) {
                        var titleText = parsed.meta.title.trim();
                        var normTitle = titleText.replace(/[\s\p{P}]/gu, '').toLowerCase();
                        body.querySelectorAll('h1, h2, h3').forEach(function(h) {
                            var t = h.textContent.trim();
                            var normT = t.replace(/[\s\p{P}]/gu, '').toLowerCase();
                            if (normT === normTitle || normT.indexOf(normTitle) === 0) {
                                console.log('[DEBUG] Removing heading:', h.getAttribute('data-debug-id'), 'text=', t);
                                h.remove();
                            }
                        });
                        body.querySelectorAll('.doc-view-title, #docViewTitle, [class*="doc-view-title"]').forEach(function(el) { 
                            console.log('[DEBUG] Removing stray:', el.getAttribute('data-debug-id'));
                            el.remove(); 
                        });
                    }
                    // 暴力清零顶部间距
                    body.style.cssText = 'padding-top:0 !important; margin-top:0 !important; border-top:none !important;';
                    var fc = body.firstElementChild;
                    if (fc) {
                        fc.style.cssText = 'margin-top:0 !important; padding-top:0 !important; border-top:none !important;';
                    }
                    var children = Array.from(body.children).slice(0, 3);
                    children.forEach(function(el) {
                        el.style.marginTop = '0';
                        el.style.paddingTop = '0';
                        el.style.borderTop = 'none';
                    });
                    // === 调试代码结束 ===
                })
                .catch(function (err) {
                    body.innerHTML = '<div class="doc-modal-error">加载失败：' +
                        escapeHtml(String(err && err.message ? err.message : err)) + '</div>';
                });
        } catch (err) {
            body.innerHTML = '<div class="doc-modal-error">加载失败：' +
                escapeHtml(String(err && err.message ? err.message : err)) + '</div>';
        }
    }

    /* ================== 文档编辑
       复用添加条目面板：加载原内容 → 改名/改正文 → 上传覆盖
    ====================== */
    function openDocEdit(path, format) {
        var type = (path.indexOf('Story-like-Document') === 0) ? 'story' : 'main';
        if (!window.DocCreate) return;

        window.DocCreate.open(type);
        window.DocCreate.loadExisting(path, type, format);
    }

    function openDocModal(path) {
        // 兼容旧调用：改为在右侧面板显示
        openDocView(path);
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

    /* ================== Wikidot 渲染
       支持：[[div class="x"]]...[[/div]]、[[/div]]、**粗体**、//斜体//、## 标题、
       [[image url]]、[[[链接]]]、* 列表、# 列表
    ====================== */
    function renderWikidot(text) {
        // 先把 div 标签从转义中取出，避免引号被转成 &quot;
        var tokens = [];
        function stash(html) {
            return html.replace(/\[\[div([^\]]*)\]\]/gi, function (m, attrs) {
                var cls = attrs.replace(/class\s*=\s*"([^"]*)"/i, '$1')
                               .replace(/class\s*=\s*'([^']*)'/i, '$1')
                               .replace(/[^a-zA-Z0-9 _-]/g, '')
                               .trim();
                tokens.push('<div class="' + (cls || 'wikidot-div') + '">');
                return '\u0000DIV' + (tokens.length - 1) + '\u0000';
            });
        }

        var html = stash(text);
        html = escapeHtml(html);

        // [[/div]]
        html = html.replace(/\[\[\/div\]\]/gi, '</div>');

        // 还原 div 占位符
        html = html.replace(/\u0000DIV(\d+)\u0000/g, function (m, i) {
            return tokens[parseInt(i, 10)] || '<div>';
        });

        // [[image url]]
        html = html.replace(/\[\[image\s+([^\]]+)\]\]/gi, '<img src="$1" alt="">');

        // [[[链接]]] 或 [[[链接|文字]]]
        html = html.replace(/\[\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\]/g, function (m, url, label) {
            return '<a href="' + url + '" target="_blank" rel="noopener">' + (label || url) + '</a>';
        });

        // 标题：## / ### / #
        html = html.replace(/^### (.*$)/gm, '<h3>$1</h3>');
        html = html.replace(/^## (.*$)/gm, '<h2>$1</h2>');
        html = html.replace(/^# (.*$)/gm, '<h1>$1</h1>');

        // 粗体 / 斜体（Wikidot 用 ** 与 //）
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\/\/([^/]+)\/\//g, '<em>$1</em>');

        // 无序列表：* 开头
        html = html.replace(/(^\* .*(\n\* .*)*)/gm, function (block) {
            var items = block.split('\n').map(function (line) {
                return '<li>' + line.replace(/^\* /, '') + '</li>';
            }).join('');
            return '<ul>' + items + '</ul>';
        });

        // 有序列表：# 开头
        html = html.replace(/(^# .*(\n# .*)*)/gm, function (block) {
            var items = block.split('\n').map(function (line) {
                return '<li>' + line.replace(/^# /, '') + '</li>';
            }).join('');
            return '<ol>' + items + '</ol>';
        });

        // 段落
        html = html.split(/\n\n+/).map(function (p) {
            var t = p.trim();
            if (!t) return '';
            if (/^<(h[1-3]|div|pre|blockquote|ul|ol|img|\/div)/.test(t)) return t;
            if (/<\/div>/.test(t) && /^<p>/.test(t)) return t;
            return '<p>' + t.replace(/\n/g, '<br>') + '</p>';
        }).join('\n');

        // 去掉被段落包裹的 </div>
        html = html.replace(/<p><\/div><\/p>/g, '</div>');
        html = html.replace(/<p>([\s\S]*?)<\/div><\/p>/g, function (m, inner) {
            return inner + '</div>';
        });

        return html;
    }

    /* ================== HTML 渲染（基础清洗）
       去掉 script / iframe / on* 属性 / javascript: 链接
    ====================== */
    function renderHtml(raw) {
        var doc = new DOMParser().parseFromString(String(raw || ''), 'text/html');
        doc.querySelectorAll('script, iframe, object, embed, link').forEach(function (n) {
            n.remove();
        });
        doc.querySelectorAll('*').forEach(function (el) {
            Array.from(el.attributes).forEach(function (attr) {
                var n = attr.name.toLowerCase();
                if (n.indexOf('on') === 0) el.removeAttribute(attr.name);
                if ((n === 'href' || n === 'src') && /^\s*javascript:/i.test(attr.value)) {
                    el.removeAttribute(attr.name);
                }
            });
        });
        return doc.body ? doc.body.innerHTML : '';
    }

    function renderByFormat(format, text, title) {
        var fmt = String(format || 'md').toLowerCase();
        var html;
        if (fmt === 'html') html = renderHtml(text);
        else if (fmt === 'wikidot') html = renderWikidot(text);
        else html = renderMarkdown(text);
        
        // 如果正文第一个标题与 front matter title 一致，直接移除它（标题已在头部栏显示）
        if (title) {
            var wrapper = document.createElement('div');
            wrapper.innerHTML = html;
            // 移除所有匹配的标题（h1/h2/h3），不只第一个
            var headings = wrapper.querySelectorAll('h1, h2, h3');
            headings.forEach(function(h) {
                var t = h.textContent.trim();
                var titleTrim = title.trim();
                if (t === titleTrim || t.startsWith(titleTrim + ' ') || t.endsWith(' ' + titleTrim)) {
                    h.remove();
                }
            });
            // 兜底：移除任何可能混入的 doc-view-title 元素
            var stray = wrapper.querySelectorAll('.doc-view-title, #docViewTitle');
            stray.forEach(function(el) { el.remove(); });
            html = wrapper.innerHTML;
        }
        
        // 包装层，确保深色背景下的黑色文字
        return '<div class="doc-view-content">' + html + '</div>';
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

        const pageTitleEl = document.getElementById('page-title');
        if (tabId === 'doc-view') {
            // 阅读面板的标题由 openDocView 设置
        } else {
            const panelTitle = targetPanel ? targetPanel.querySelector('h1, h2') : null;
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
        }

        const mainContent = document.getElementById('main-content');
        if (mainContent) {
            mainContent.scrollTop = 0;
        }
    }

    // 启动
    // 供其他模块（如添加条目面板）上传后刷新列表
    window.reloadDocumentLists = function () {
        return loadDocumentList();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
