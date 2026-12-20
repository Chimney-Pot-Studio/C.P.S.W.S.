/**
 * 产品发布列表 — 渲染到侧栏「产品发布」与顶部「产品」下拉。
 *
 * 数据来源：js/releases-data.js（由 C.P.S.W.S. 仓库的
 * .github/workflows/sync-releases.yml 自动生成并提交），
 * 该数据文件由 C.P.S.FPR 发新 release 时通过 repository_dispatch 触发同步，
 * 另有每 20 分钟的 schedule 巡逻兜底。
 *
 * 前端不再持有任何 GitHub token，也不在页面里调用 GitHub API。
 */
(function () {
    var containers = [
        document.getElementById('navDrawerReleases'),
        document.getElementById('navDropdownReleases')
    ].filter(Boolean);
    if (containers.length === 0) return;

    function escapeHtml(text) {
        return String(text).replace(/[&<>"']/g, function (c) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[c];
        });
    }

    function render(items) {
        if (!items || items.length === 0) {
            applyToAll('<li class="nav-drawer-release-item nav-drawer-release-empty">暂无发布</li>');
            return;
        }

        // 数据已按产品名排序且组内时间倒序；这里只负责展示分组
        var html = '';
        var currentProduct = null;
        items.forEach(function (item) {
            if (item.product !== currentProduct) {
                currentProduct = item.product;
                html += '<li class="nav-drawer-release-group-title">' + escapeHtml(currentProduct) + '</li>';
            }
            html +=
                '<li class="nav-drawer-release-item">' +
                    '<span class="nav-drawer-release-name">' + escapeHtml(item.product) +
                    (item.version ? ' <span class="nav-drawer-release-version">' + escapeHtml(item.version) + '</span>' : '') +
                    '</span>' +
                    '<a class="nav-drawer-release-download" href="' + encodeURI(item.url || '') + '" target="_blank" rel="noopener">下载</a>' +
                '</li>';
        });

        applyToAll(html);
    }

    function applyToAll(html) {
        containers.forEach(function (el) { el.innerHTML = html; });
    }

    function load() {
        if (!window.RELEASES_DATA) {
            applyToAll('<li class="nav-drawer-release-item nav-drawer-release-empty">加载失败</li>');
            return;
        }
        render(window.RELEASES_DATA);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', load);
    } else {
        load();
    }
})();
