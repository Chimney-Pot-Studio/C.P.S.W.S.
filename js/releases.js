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

    /* ==========================================================
       下载：直连探测 + GitHub 加速站回退
       ========================================================== */

    // 加速站前缀（2026-12 实测可用，按优先顺序尝试）
    var ACCEL_PREFIXES = [
        'https://gh-proxy.com/',
        'https://edgeone.gh-proxy.org/',
        'https://hk.gh-proxy.org/',
        'https://ghproxy.net/'
    ];

    // 探测超时（毫秒）：超过就当直连不通
    var PROBE_TIMEOUT = 2000;

    /**
     * 探测某个地址是否连通。
     * 用 fetch + AbortController，只发一个 Range 请求，成功拿到响应头即可。
     * 不下载整个文件（Range: bytes=0-0）。
     */
    function probeUrl(url, timeout) {
        return new Promise(function (resolve) {
            if (!url) { resolve(false); return; }
            var ctrl = null;
            var timer = null;
            try {
                ctrl = new AbortController();
            } catch (err) {
                ctrl = null;
            }
            var opts = {
                method: 'GET',
                mode: 'cors',
                cache: 'no-store',
                headers: { 'Range': 'bytes=0-0' }
            };
            if (ctrl) opts.signal = ctrl.signal;

            function done(ok) {
                if (timer) { clearTimeout(timer); timer = null; }
                resolve(ok);
            }

            timer = setTimeout(function () {
                if (ctrl) { try { ctrl.abort(); } catch (e) {} }
                done(false);
            }, timeout || PROBE_TIMEOUT);

            fetch(url, opts).then(function (res) {
                done(res && (res.ok || res.status === 206 || res.status === 200));
            }).catch(function () {
                done(false);
            });
        });
    }

    /**
     * 按优先级找到第一个可用的下载地址：
     * 先试直连；直连不通再依次试加速站。
     * 全部失败时返回直连地址（让浏览器自己弹错误）。
     */
    function resolveDownloadUrl(originalUrl) {
        return probeUrl(originalUrl).then(function (ok) {
            if (ok) return { url: originalUrl, via: 'direct' };

            // 串行试加速站，找到第一个通的就停
            var i = 0;
            function next() {
                if (i >= ACCEL_PREFIXES.length) {
                    return { url: originalUrl, via: 'failed' };
                }
                var candidate = ACCEL_PREFIXES[i] + originalUrl;
                i += 1;
                return probeUrl(candidate).then(function (good) {
                    if (good) return { url: candidate, via: ACCEL_PREFIXES[i - 1] };
                    return next();
                });
            }
            return next();
        });
    }

    /**
     * 点击下载链接：先探测，再决定用直连还是加速站。
     * 探测期间在按钮上显示「检测中…」，避免用户以为没反应。
     */
    function bindDownloads() {
        if (!downloadList) return;
        downloadList.addEventListener('click', function (e) {
            var a = e.target.closest('.nav-drawer-release-download');
            if (!a) return;
            e.preventDefault();

            var original = a.getAttribute('href');
            if (!original) return;
            if (a.dataset.busy === '1') return;   // 防止重复点击

            a.dataset.busy = '1';
            var originalText = a.textContent;
            a.textContent = '检测中…';
            a.classList.add('is-probing');

            resolveDownloadUrl(original).then(function (result) {
                a.dataset.busy = '0';
                a.classList.remove('is-probing');
                a.textContent = originalText;

                if (result.via === 'failed') {
                    // 全部不通：仍然给出直连地址，浏览器会报错
                    a.title = '直连和加速站都连不上，请检查网络';
                } else if (result.via !== 'direct') {
                    a.title = '直连不通，已走加速站：' + result.via;
                }

                // 新窗口打开下载地址
                window.open(result.url, '_blank', 'noopener');
            });
        });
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
            // 纯文本，不带任何链接：不暴露源码仓库地址
            html += '<li class="nav-dropdown-product-item">' +
                        '<span class="nav-dropdown-product-name">' +
                        escapeHtml(item.product) +
                        '</span>' +
                    '</li>';
        });
        productList.innerHTML = html;
    }

    /* ---------- 下载面板：产品横向并列 + 下方展开版本 ---------- */
    function renderDownloads(items) {
        if (!downloadList) return;
        if (!items || items.length === 0) {
            downloadList.innerHTML =
                '<li class="nav-drawer-release-item nav-drawer-release-empty">暂无发布</li>';
            return;
        }

        // 按产品分组
        var products = {};
        var order = [];
        items.forEach(function (item) {
            var key = item.group || item.product;
            if (!products[key]) {
                products[key] = { name: item.product, releases: [] };
                order.push(key);
            }
            products[key].releases.push(item);
        });

        var html = '';

        // 顶部：产品名横向并列
        html += '<li class="nav-drawer-release-tabs" role="tablist">';
        order.forEach(function (key, idx) {
            html += '<button type="button" class="nav-drawer-release-tab" ' +
                        'role="tab" data-product="' + escapeHtml(key) + '" ' +
                        'aria-expanded="false">' +
                        escapeHtml(products[key].name) +
                    '</button>';
        });
        html += '</li>';

        // 下方：展开区（每个产品一个面板）
        order.forEach(function (key) {
            var prod = products[key];
            html += '<li class="nav-drawer-release-item nav-drawer-release-panel" ' +
                        'data-product="' + escapeHtml(key) + '">';

            prod.releases.forEach(function (item) {
                // 版本块
                html += '<div class="nav-drawer-release-version-block">' +
                            '<button type="button" class="nav-drawer-release-head nav-drawer-release-version-head" ' +
                            'aria-expanded="false">' +
                                '<span class="nav-drawer-release-version">v' +
                                    escapeHtml(item.version || item.tag || '') +
                                '</span>' +
                                '<span class="nav-drawer-release-caret" aria-hidden="true">▾</span>' +
                            '</button>' +
                            '<ul class="nav-drawer-release-assets">';

                // 具体文件 + 单独下载按钮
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

                html += '</ul></div>';
            });

            html += '</li>';
        });

        downloadList.innerHTML = html;
    }

    /* ---------- 折叠交互：产品标签切换 + 版本块展开 ---------- */
    function bindCollapse() {
        if (!downloadList) return;
        downloadList.addEventListener('click', function (e) {
            // 下载按钮不触发折叠
            if (e.target.closest('.nav-drawer-release-download')) return;

            // 1) 产品标签：点击展开/收起对应面板（互斥）
            var tab = e.target.closest('.nav-drawer-release-tab');
            if (tab) {
                var key = tab.getAttribute('data-product');
                var wasOpen = tab.classList.contains('is-open');

                // 先收起所有
                downloadList.querySelectorAll('.nav-drawer-release-tab').forEach(function (t) {
                    t.classList.remove('is-open');
                    t.setAttribute('aria-expanded', 'false');
                });
                downloadList.querySelectorAll('.nav-drawer-release-panel').forEach(function (p) {
                    p.classList.remove('is-open');
                });

                if (!wasOpen) {
                    tab.classList.add('is-open');
                    tab.setAttribute('aria-expanded', 'true');
                    var panel = downloadList.querySelector(
                        '.nav-drawer-release-panel[data-product="' + key + '"]');
                    if (panel) panel.classList.add('is-open');
                }
                return;
            }

            // 2) 版本块：展开/收起文件列表
            var head = e.target.closest('.nav-drawer-release-version-head');
            if (head) {
                var block = head.parentNode;
                var open = block.classList.toggle('is-open');
                head.setAttribute('aria-expanded', open ? 'true' : 'false');
            }
        });
    }

    function load() {
        var data = window.RELEASES_DATA || [];
        renderProducts(data);
        renderDownloads(data);
        bindCollapse();
        bindDownloads();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', load);
    } else {
        load();
    }
})();
