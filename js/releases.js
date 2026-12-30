/**
 * 产品发布列表 — 渲染到顶部「产品」下拉与「下载」下拉。
 *
 * 数据来源：js/releases-data.js（由 C.P.S.W.S. 仓库的
 * .github/workflows/sync-releases.yml 自动生成并提交）。
 * 前端不持有任何 GitHub token，也不在页面里调用 GitHub API。
 *
 * 渲染形态：
 *   - 产品下拉：只列大产品名（可点击跳转）
 *   - 下载下拉：每个产品一个折叠块，块头是「产品名 + 版本号」，
 *              默认全部折叠，展开后列出每个文件名和单独的下载按钮
 */
(function () {
    var productList = document.getElementById('navProductReleases');
    var downloadList = document.getElementById('navDownloadReleases');
    if (!productList && !downloadList) return;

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

    function fmtSize(bytes) {
        if (!bytes || bytes <= 0) return '';
        if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
        if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return bytes + ' B';
    }

    /* ---------- 产品下拉：只列大产品名 ---------- */
    function renderProducts(items) {
        if (!productList) return;
        var seen = {};
        var html = '';
        items.forEach(function (item) {
            var key = item.group || item.product;
            if (seen[key]) return;
            seen[key] = true;
            html += '<li class="nav-dropdown-product-item">' +
                        '<a class="nav-dropdown-link nav-dropdown-product-link" ' +
                        'href="' + encodeURI(item.release_url || '#') + '" ' +
                        'target="_blank" rel="noopener">' +
                        escapeHtml(item.product) +
                        '</a>' +
                    '</li>';
        });
        productList.innerHTML = html;
    }

    /* ---------- 下载下拉：产品折叠块 ---------- */
    function renderDownloads(items) {
        if (!downloadList) return;
        if (!items || items.length === 0) {
            downloadList.innerHTML =
                '<li class="nav-drawer-release-item nav-drawer-release-empty">暂无发布</li>';
            return;
        }

        var html = '';
        items.forEach(function (item) {
            // 产品名与版本号分开显示，不拼在一起
            html += '<li class="nav-drawer-release-item nav-drawer-release-release">' +
                        '<button type="button" class="nav-drawer-release-head" ' +
                        'aria-expanded="false">' +
                            '<span class="nav-drawer-release-name">' +
                                escapeHtml(item.product) +
                            '</span>' +
                            (item.version
                                ? '<span class="nav-drawer-release-version">v' +
                                  escapeHtml(item.version) + '</span>'
                                : '') +
                            '<span class="nav-drawer-release-caret" aria-hidden="true">▾</span>' +
                        '</button>' +
                        '<ul class="nav-drawer-release-assets">';
            (item.assets || []).forEach(function (a) {
                var size = fmtSize(a.size);
                html += '<li class="nav-drawer-release-asset">' +
                            '<span class="nav-drawer-release-asset-name">' +
                                escapeHtml(a.name) +
                            '</span>' +
                            (size
                                ? '<span class="nav-drawer-release-asset-size">' +
                                  escapeHtml(size) + '</span>'
                                : '') +
                            '<a class="nav-drawer-release-download" ' +
                            'href="' + encodeURI(a.url || '') + '" ' +
                            'target="_blank" rel="noopener" download>下载</a>' +
                        '</li>';
            });
            html += '</ul></li>';
        });

        downloadList.innerHTML = html;
    }

    /* ---------- 折叠块展开/收起 ---------- */
    function bindCollapse() {
        if (!downloadList) return;
        downloadList.addEventListener('click', function (e) {
            var head = e.target.closest('.nav-drawer-release-head');
            if (!head) return;                       // 下载按钮不触发折叠
            var block = head.parentNode;
            var open = block.classList.toggle('is-open');
            head.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    }

    function load() {
        var data = window.RELEASES_DATA || [];
        renderProducts(data);
        renderDownloads(data);
        bindCollapse();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', load);
    } else {
        load();
    }
})();
