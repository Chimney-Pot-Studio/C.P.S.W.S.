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
    }

    /* 顶栏滚动收起：向下滚动加 .is-collapsed，回到顶部移除
       并同步把实际顶栏高度写入 --bar-sticky-top，让 sticky 侧栏不被遮住 */
    function initTopBarCollapse() {
        const bar = document.getElementById('top-bar');
        if (!bar) return;

        let ticking = false;
        function update() {
            if (window.scrollY > 40) {
                bar.classList.add('is-collapsed');
            } else {
                bar.classList.remove('is-collapsed');
            }
            // 顶栏高度可能正处在过渡中，延迟一帧读取真实高度
            window.requestAnimationFrame(function () {
                var h = bar.getBoundingClientRect().height;
                document.documentElement.style.setProperty(
                    '--bar-sticky-top', h + 'px');
            });
            ticking = false;
        }

        window.addEventListener('scroll', function () {
            if (!ticking) {
                window.requestAnimationFrame(update);
                ticking = true;
            }
        }, { passive: true });

        // 窗口尺寸变化时也要重新测量
        window.addEventListener('resize', function () {
            var h = bar.getBoundingClientRect().height;
            document.documentElement.style.setProperty(
                '--bar-sticky-top', h + 'px');
        });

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
