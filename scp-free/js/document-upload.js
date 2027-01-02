/**
 * scp-free 文档上传模块
 * - 使用混淆 PAT 直连 GitHub Contents API 写入
 * - 支持 /Main-Document 和 /Story-like-Document 两种类型
 * - 文档内容自带 front matter（title / number / format / type），
 *   列表显示与渲染都读 front matter，不依赖 GitHub 文件名
 *
 * 文件名规则（仅作存储键）：
 *   Main-Document:        scp-free-<编号> <名称>.md
 *   Story-like-Document:  scp-free-<编号>-<名称>-sl.md
 */
(function () {
    'use strict';

    var REPO = 'Chimney-Pot-Studio/C.P.S.-scp-free-articles';
    var BRANCH = 'main';

    var FORMATS = { html: 1, wikidot: 1, md: 1 };

    function getPat() {
        if (typeof window.PAT === 'string' && window.PAT.length > 0) return window.PAT;
        throw new Error('PAT 未初始化，请先加载 js/obfuscated-pat.js');
    }

    function encodeBase64(str) {
        return btoa(unescape(encodeURIComponent(str)));
    }

    function buildFileName(type, number, authorName) {
        var safe = String(authorName || '').trim().replace(/[\\/:*?"<>|#]/g, '_');
        if (type === 'story') {
            return 'scp-free-' + number + '-' + safe + '-sl.md';
        }
        return 'scp-free-' + number + ' ' + safe + '.md';
    }

    function getPath(type, filename) {
        if (type === 'story') return 'Story-like-Document/' + filename;
        return 'Main-Document/' + filename;
    }

    /**
     * 组装 front matter + 正文
     * @param {object} meta { title, number, format, type }
     * @param {string} body 正文
     */
    function buildContent(meta, body) {
        var fmt = String(meta.format || 'md').toLowerCase();
        if (!FORMATS[fmt]) fmt = 'md';
        var lines = [
            '---',
            'title: ' + String(meta.title || '').replace(/[\r\n]+/g, ' ').trim(),
            'number: ' + String(meta.number || '').trim(),
            'format: ' + fmt,
            'type: ' + (meta.type === 'story' ? 'story' : 'main'),
            '---',
            '',
            String(body || '')
        ];
        return lines.join('\n');
    }

    /**
     * 解析 front matter
     * @returns {{meta: object, body: string}}
     */
    function parseContent(text) {
        var raw = String(text || '');
        var meta = {};
        var m = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
        if (m) {
            m[1].split(/\r?\n/).forEach(function (line) {
                var i = line.indexOf(':');
                if (i < 1) return;
                var k = line.slice(0, i).trim();
                var v = line.slice(i + 1).trim();
                if (k) meta[k] = v;
            });
            raw = raw.slice(m[0].length);
        }
        return { meta: meta, body: raw };
    }

    /**
     * 上传
     * options: { type, number, authorName, title, format, content, message? }
     * content 为「正文」（不含 front matter）；front matter 由本函数自动加。
     */
    async function upload(options) {
        var pat = getPat();
        var type = options.type === 'story' ? 'story' : 'main';
        var number = String(options.number || '').trim();
        var title = String(options.title || '').trim() || '未命名';
        var format = String(options.format || 'md').toLowerCase();
        if (!FORMATS[format]) format = 'md';

        var filename = buildFileName(type, number, title);
        var path = getPath(type, filename);
        var url = 'https://api.github.com/repos/' + REPO + '/contents/' + path;

        var full = buildContent(
            { title: title, number: number, format: format, type: type },
            options.content
        );

        // 1) 检查已存在则取 SHA
        var sha = null;
        try {
            var check = await fetch(url, {
                headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
            });
            if (check.ok) {
                var data = await check.json();
                sha = data.sha || null;
            }
        } catch (e) { /* 视为新文件 */ }

        // 2) PUT
        var payload = {
            message: options.message || ('add: ' + number + ' ' + title),
            content: encodeBase64(full),
            branch: BRANCH
        };
        if (sha) payload.sha = sha;

        var res = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': 'Bearer ' + pat,
                'Accept': 'application/vnd.github+json',
                'Content-Type': 'application/json',
                'X-GitHub-Api-Version': '2026-03-10'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            var text = await res.text().catch(function () { return ''; });
            throw new Error('上传失败 (HTTP ' + res.status + ')：' + text.slice(0, 200));
        }

        var out = await res.json();
        return {
            ok: true,
            path: path,
            filename: filename,
            commit: out.commit ? out.commit.sha : null,
            htmlUrl: 'https://github.com/' + REPO + '/blob/' + BRANCH + '/' + path
        };
    }

    /**
     * 覆盖已有文件（编辑模式）
     * options: { title, number, format, type, content }
     */
    async function updatePath(path, options) {
        var pat = getPat();
        var full = buildContent(
            {
                title: options.title,
                number: options.number,
                format: options.format,
                type: options.type
            },
            options.content
        );

        // 取现有 SHA
        var sha = null;
        var url = 'https://api.github.com/repos/' + REPO + '/contents/' + path;
        var check = await fetch(url + '?ref=' + BRANCH, {
            headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
        });
        if (check.ok) {
            var data = await check.json();
            sha = data.sha || null;
        }
        if (!sha) throw new Error('文件不存在，无法覆盖：' + path);

        var res = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': 'Bearer ' + pat,
                'Accept': 'application/vnd.github+json',
                'Content-Type': 'application/json',
                'X-GitHub-Api-Version': '2026-03-10'
            },
            body: JSON.stringify({
                message: 'edit: ' + (options.title || path),
                content: encodeBase64(full),
                branch: BRANCH,
                sha: sha
            })
        });
        if (!res.ok) {
            var text = await res.text().catch(function () { return ''; });
            throw new Error('保存失败 (HTTP ' + res.status + ')：' + text.slice(0, 200));
        }
        return { ok: true, path: path };
    }

    /**
     * 列出某个目录下的 .md 文件（返回 path/name）
     */
    async function listDir(type) {
        var pat = getPat();
        var dir = type === 'story' ? 'Story-like-Document' : 'Main-Document';
        var res = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + dir + '?ref=' + BRANCH, {
            headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
        });
        if (res.status === 404) return [];
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        if (!Array.isArray(data)) return [];
        return data
            .filter(function (f) { return f.type === 'file' && /\.md$/i.test(f.name); })
            .map(function (f) { return { name: f.name, path: f.path }; });
    }

    /**
     * 取文件原始文本（含 front matter）
     */
    async function getText(path) {
        var pat = getPat();
        var res = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + path + '?ref=' + BRANCH, {
            headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        var raw = (data.content || '').replace(/\s/g, '');
        try {
            return decodeURIComponent(escape(atob(raw)));
        } catch (e) {
            return '';
        }
    }

    /**
     * 从文件名中提取编号
     */
    function numberFromName(name) {
        var m = String(name || '').match(/^scp-free-(\d+)/i);
        return m ? m[1] : '';
    }

    window.DocumentUpload = {
        upload: upload,
        updatePath: updatePath,
        buildFileName: buildFileName,
        getPath: getPath,
        buildContent: buildContent,
        parseContent: parseContent,
        listDir: listDir,
        getText: getText,
        numberFromName: numberFromName,
        REPO: REPO,
        BRANCH: BRANCH
    };
})();
