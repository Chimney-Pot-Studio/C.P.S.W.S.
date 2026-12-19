/**
 * 产品发布列表 — 从 GitHub Releases 拉取并渲染到侧栏「产品发布」区域。
 *
 * 说明：token 为只读 PAT，仅授权 C.P.S.FPR 一个公开仓库的 releases 读取，
 * 用于避免 GitHub API 匿名 60 次/小时限速。持有此 token 只能读取公开 release 信息。
 */
(function () {
    var OWNER = 'Chimney-Pot-Studio';
    var REPO = 'C.P.S.FPR';
    // 占位符 __CPSFPR_READ_ONLY_TOKEN__ 由部署工作流注入；留空则匿名读取（60次/小时）
    var TOKEN = '__CPSFPR_READ_ONLY_TOKEN__';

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

    function render(releases) {
        var html = '';
        if (!releases || releases.length === 0) {
            html = '<li class="nav-drawer-release-item nav-drawer-release-empty">暂无发布</li>';
            applyToAll(html);
            return;
        }

        /* 解析 tag：
           支持两种格式：
           1) "项目名 版本号"（空格分隔），如 "cpsos 3.2"
           2) "项目名-v版本号"（连字符 + v 前缀），如 "cpsos-v3.2"（GitHub 实际格式）
        */
        function parseTag(tag) {
            tag = (tag || '').trim();
            var m = tag.match(/^(.+?)\s+(.+)$/); // 空格分隔
            if (m) return { product: m[1], version: m[2] };
            m = tag.match(/^(.+?)-v?([0-9][0-9A-Za-z.\-]*)$/i); // 连字符（可带 v）
            if (m) return { product: m[1], version: m[2] };
            return { product: tag, version: '' };
        }

        var groups = {};
        releases.forEach(function (rel) {
            var parsed = parseTag(rel.tag_name);
            if (!parsed.product) return;
            if (!groups[parsed.product]) groups[parsed.product] = [];
            groups[parsed.product].push(rel);
        });

        Object.keys(groups).sort().forEach(function (product) {
            // 同组内按发布时间倒序
            var items = groups[product].slice().sort(function (a, b) {
                return String(b.published_at).localeCompare(String(a.published_at));
            });
            html += '<li class="nav-drawer-release-group-title">' + escapeHtml(product) + '</li>';
            items.forEach(function (rel) {
                var version = parseTag(rel.tag_name).version;
                var assets = rel.assets || [];
                // 优先挑选第一个"非源码"附件；没有则退回 release 页面
                var binary = null;
                for (var i = 0; i < assets.length; i++) {
                    var name = String(assets[i].name).toLowerCase();
                    if (!name.endsWith('.zip') && !name.endsWith('.tar.gz') && !name.endsWith('.tar') && name.indexOf('source') === -1) {
                        binary = assets[i];
                        break;
                    }
                }
                var url = binary ? binary.browser_download_url : rel.html_url;
                html +=
                    '<li class="nav-drawer-release-item">' +
                        '<span class="nav-drawer-release-name">' + escapeHtml(product) +
                        (version ? ' <span class="nav-drawer-release-version">' + escapeHtml(version) + '</span>' : '') +
                        '</span>' +
                        '<a class="nav-drawer-release-download" href="' + encodeURI(url) + '" target="_blank" rel="noopener">下载</a>' +
                    '</li>';
            });
        });

        applyToAll(html || '<li class="nav-drawer-release-item nav-drawer-release-empty">暂无发布</li>');
    }

    function applyToAll(html) {
        containers.forEach(function (el) { el.innerHTML = html; });
    }

    var headers = {
        'Accept': 'application/vnd.github+json'
    };
    if (TOKEN && TOKEN.indexOf('__CPSFPR') !== 0) {
        headers['Authorization'] = 'Bearer ' + TOKEN;
    }

    fetch('https://api.github.com/repos/' + OWNER + '/' + REPO + '/releases', {
        headers: headers,
        cache: 'no-cache'
    })
    .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
    })
    .then(render)
    .catch(function (err) {
        applyToAll('<li class="nav-drawer-release-item nav-drawer-release-empty">加载失败</li>');
        console.error('release list load failed:', err);
    });
})();
