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
        'scp-series-1',
        'scp-series-2',
        'scp-series-3',
        'scp-series-4',
        'scp-series-5',
        'scp-series-6',
        'scp-series-7',
        'scp-series-8',
        'scp-series-9',
        'scp-series-10'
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
