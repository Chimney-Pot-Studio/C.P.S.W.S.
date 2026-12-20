/**
 * scp-free 文档上传模块
 * - 使用混淆 PAT 直连 GitHub Contents API 写入
 * - 支持 /Main-Document 和 /Story-like-Document 两种类型
 * - 文件名规则：
 *     Main-Document:     scp-free-<编号> <作者自定义名称>.md
 *     Story-like-Document: scp-free-<编号>-<作者自定义名称>-sl.md
 */
(function () {
    'use strict';

    var REPO = 'Chimney-Pot-Studio/C.P.S.-scp-free-articles';
    var BRANCH = 'main';

    function getPat() {
        // 从混淆模块取 PAT（运行时解密）
        if (typeof window.PAT === 'string' && window.PAT.length > 0) return window.PAT;
        throw new Error('PAT 未初始化，请先加载 js/obfuscated-pat.js');
    }

    function encodeBase64(str) {
        return btoa(unescape(encodeURIComponent(str)));
    }

    function buildFileName(type, number, authorName) {
        var safe = authorName.trim().replace(/[\\/:*?"<>|#]/g, '_');
        if (type === 'story') {
            return 'scp-free-' + number + '-' + safe + '-sl.md';
        }
        return 'scp-free-' + number + ' ' + safe + '.md';
    }

    function getPath(type, filename) {
        if (type === 'story') return 'Story-like-Document/' + filename;
        return 'Main-Document/' + filename;
    }

    async function upload(options) {
        // options: { type: 'main'|'story', number: string, authorName: string, content: string, message?: string }
        const pat = getPat();
        const type = options.type || 'main';
        const filename = buildFileName(type, options.number, options.authorName);
        const path = getPath(type, filename);

        const url = 'https://api.github.com/repos/' + REPO + '/contents/' + path;

        // 1) 检查文件是否已存在，若存在则拿 SHA 更新，否则新建
        let sha = null;
        try {
            const check = await fetch(url, {
                headers: { 'Authorization': 'Bearer ' + pat, 'Accept': 'application/vnd.github+json' }
            });
            if (check.ok) {
                const data = await check.json();
                sha = data.sha || null;
            }
        } catch (e) {
            // 404 或网络错误：视为新文件
        }

        // 2) PUT 写入
        const body = {
            message: options.message || ('upload: ' + filename),
            content: encodeBase64(options.content),
            branch: BRANCH
        };
        if (sha) body.sha = sha;

        const res = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': 'Bearer ' + pat,
                'Accept': 'application/vnd.github+json',
                'Content-Type': 'application/json',
                'X-GitHub-Api-Version': '2026-03-10'
            },
            body: JSON.stringify(body)
        });

        if (!res.ok) {
            const text = await res.text().catch(() => '');
            throw new Error('PUT failed (HTTP ' + res.status + '): ' + text.slice(0, 200));
        }

        const data = await res.json();
        return {
            ok: true,
            path: path,
            commit: data.commit ? data.commit.sha : null,
            htmlUrl: 'https://github.com/' + REPO + '/blob/' + BRANCH + '/' + path
        };
    }

    window.DocumentUpload = {
        upload: upload,
        buildFileName: buildFileName,
        getPath: getPath,
        REPO: REPO,
        BRANCH: BRANCH
    };
})();
