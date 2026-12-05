#!/usr/bin/env node
/* ============================================================
   ghfile.js — GitHub REST API 单文件添加/更改工具
   ------------------------------------------------------------
   用法：
     # 读取（自动判别文件/目录，输出 JSON 或 base64 内容）
     node ghfile.js get   --repo OWNER/REPO --path FILE [--branch B] [--raw]

     # 添加或更改（同一条命令，自动识别）
     node ghfile.js put   --repo OWNER/REPO --path FILE \
                          --message "提交信息" \
                          [--file LOCAL_FILE | --text TEXT] \
                          [--branch B] [--committer-name N --committer-email E]

     # 删除
     node ghfile.js rm    --repo OWNER/REPO --path FILE --message "提交信息" \
                          [--branch B]

   认证（任选其一，优先级从高到低）：
     1. 环境变量 GH_TOKEN
     2. 环境变量 GITHUB_TOKEN
     3. ~/.config/gh/hosts.yml 中 gh CLI 存储的 token
     4. 交互式提示输入

   说明：
     - 单文件走 Contents API：PUT /repos/{owner}/{repo}/contents/{path}
       添加时无需 sha；更改时必须带目标文件的 blob sha。
     - 本工具自动先 GET 取 sha，因此"添加"和"更改"用同一条命令。
     - 内容一律用 base64 编码上传（API 要求）。
   ============================================================ */

'use strict';

const https = require('https');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

/* ---------------- 参数解析 ---------------- */
function parseArgs(argv) {
    const args = { _: [] };
    for (let i = 2; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            const key = a.slice(2);
            const next = argv[i + 1];
            if (next === undefined || next.startsWith('--')) {
                args[key] = true;
            } else {
                args[key] = next;
                i++;
            }
        } else {
            args._.push(a);
        }
    }
    return args;
}

/* ---------------- 基础 HTTP ---------------- */
function request(method, apiPath, body, token, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
        const payload = body === null ? null : JSON.stringify(body);
        const headers = Object.assign({
            'Accept': 'application/vnd.github+json',
            'User-Agent': 'ghfile-tool/1.0',
            'X-GitHub-Api-Version': '2026-03-10'
        }, extraHeaders);
        if (token) headers['Authorization'] = 'Bearer ' + token;
        if (payload !== null) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(payload);
        }

        // DNS 劫持环境：--resolve ip=140.82.113.6 指定真实 IP 直连
        const opts = {
            host: 'api.github.com',
            method,
            path: apiPath,
            headers
        };
        if (process.env.GH_API_RESOLVE) {
            opts.host = process.env.GH_API_RESOLVE;
            opts.servername = 'api.github.com';   // SNI 必须是正确域名
        }

        const req = https.request(opts, (res) => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', c => data += c);
            res.on('end', () => {
                let parsed = null;
                if (data) {
                    try { parsed = JSON.parse(data); } catch (e) { parsed = data; }
                }
                resolve({ status: res.statusCode, body: parsed, raw: data });
            });
        });

        req.on('error', reject);
        if (payload !== null) req.write(payload);
        req.end();
    });
}

/* ---------------- Token 获取 ---------------- */
function resolveToken() {
    if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
    if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;

    // gh CLI 存储位置（Linux/macOS）
    const ghHosts = path.join(
        process.env.HOME || process.env.USERPROFILE || '',
        '.config/gh/hosts.yml'
    );
    try {
        const yml = fs.readFileSync(ghHosts, 'utf8');
        const lines = yml.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            if (/^\s*oauth_token:/.test(lines[i])) {
                const v = lines[i].split(':').slice(1).join(':').trim();
                if (v) return v;
            }
        }
    } catch (e) { /* gh 未安装或未登录 */ }

    return null;
}

async function ensureToken(required) {
    const t = resolveToken();
    if (t) return t;
    if (!required) return null;          // 读公开仓库可不带 token
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const tok = await new Promise(r => rl.question('GitHub token: ', r));
    rl.close();
    return (tok || '').trim();
}

/* ---------------- 工具函数 ---------------- */
function splitRepo(repo) {
    const parts = repo.split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error('--repo 格式应为 OWNER/REPO，收到：' + repo);
    }
    return { owner: parts[0], repo: parts[1] };
}

function contentsPath(owner, repo, filePath) {
    return '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) +
           '/contents/' + filePath.split('/').map(encodeURIComponent).join('/');
}

function toBase64(text) {
    return Buffer.from(text, 'utf8').toString('base64');
}

/* ---------------- 操作：读取 ---------------- */
async function getFile(token, args) {
    const { owner, repo } = splitRepo(args.repo);
    let p = contentsPath(owner, repo, args.path);
    const q = [];
    if (args.branch) q.push('ref=' + encodeURIComponent(args.branch));
    if (q.length) p += '?' + q.join('&');

    const r = await request('GET', p, null, token);
    if (r.status === 404) {
        console.error('404：文件不存在或无权限（私有仓库需 token 有 repo 范围）');
        process.exit(1);
    }
    if (r.status !== 200) {
        console.error('GET 失败 [' + r.status + ']', typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
        process.exit(1);
    }

    if (Array.isArray(r.body)) {
        console.log(JSON.stringify(r.body, null, 2));
        return;
    }

    if (args.raw) {
        if (r.body.encoding === 'base64') {
            process.stdout.write(Buffer.from(r.body.content, 'base64').toString('utf8'));
        } else {
            process.stdout.write(r.body.content || '');
        }
        return;
    }

    // 默认输出紧凑信息 + base64 内容（便于二次处理）
    console.log(JSON.stringify({
        path: r.body.path,
        sha: r.body.sha,
        size: r.body.size,
        encoding: r.body.encoding,
        content_base64: r.body.content
    }, null, 2));
}

/* ---------------- 操作：添加 / 更改 ---------------- */
async function putFile(token, args) {
    const { owner, repo } = splitRepo(args.repo);

    // 取内容
    let text;
    if (args.file) {
        text = fs.readFileSync(args.file, 'utf8');
    } else if (typeof args.text === 'string') {
        text = args.text;
    } else if (args.stdin) {
        text = fs.readFileSync(0, 'utf8');
    } else {
        throw new Error('put 需要 --file LOCAL_FILE、--text TEXT 或 --stdin 之一');
    }

    if (!args.message) throw new Error('put 需要 --message 提交信息');

    // 先取现有文件的 sha（存在则为更改，不存在则为添加）
    let existingSha = args.sha || null;
    if (!existingSha) {
        let p = contentsPath(owner, repo, args.path);
        if (args.branch) p += '?ref=' + encodeURIComponent(args.branch);
        const head = await request('GET', p, null, token);
        if (head.status === 200 && !Array.isArray(head.body)) existingSha = head.body.sha;
        else if (head.status !== 404) {
            console.error('预检 GET 失败 [' + head.status + ']', JSON.stringify(head.body));
            process.exit(1);
        }
    }

    const body = {
        message: args.message,
        content: toBase64(text)
    };
    if (existingSha) body.sha = existingSha;
    if (args.branch) body.branch = args.branch;
    if (args.committerName && args.committerEmail) {
        body.committer = { name: args.committerName, email: args.committerEmail };
    }

    const r = await request('PUT', contentsPath(owner, repo, args.path), body, token);
    if (r.status !== 200 && r.status !== 201) {
        console.error('PUT 失败 [' + r.status + ']', typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
        process.exit(1);
    }

    const action = r.status === 201 ? '创建' : '更新';
    const commit = r.body.commit || {};
    console.log(action + '成功：' + args.path);
    console.log('  commit: ' + commit.sha);
    console.log('  html  : ' + (commit.html_url || ''));
    console.log('  文件  : ' + (r.body.content && r.body.content.html_url || ''));
}

/* ---------------- 操作：删除 ---------------- */
async function deleteFile(token, args) {
    const { owner, repo } = splitRepo(args.repo);
    if (!args.message) throw new Error('rm 需要 --message 提交信息');

    let p = contentsPath(owner, repo, args.path);
    if (args.branch) p += '?ref=' + encodeURIComponent(args.branch);
    const head = await request('GET', p, null, token);
    if (head.status !== 200 || Array.isArray(head.body)) {
        console.error('删除失败：文件不存在或无法读取（' + head.status + '）');
        process.exit(1);
    }

    const body = {
        message: args.message,
        sha: head.body.sha
    };
    if (args.branch) body.branch = args.branch;

    const r = await request('DELETE', contentsPath(owner, repo, args.path), body, token);
    if (r.status !== 200) {
        console.error('DELETE 失败 [' + r.status + ']', JSON.stringify(r.body));
        process.exit(1);
    }
    console.log('已删除：' + args.path);
    console.log('  commit: ' + (r.body.commit && r.body.commit.sha));
}

/* ---------------- 主入口 ---------------- */
async function main() {
    const args = parseArgs(process.argv);
    const cmd = args._[0];

    if (!['get', 'put', 'rm'].includes(cmd)) {
        console.error('用法：node ghfile.js <get|put|rm> --repo OWNER/REPO --path FILE [选项]');
        process.exit(1);
    }
    if (!args.repo) { console.error('缺少 --repo'); process.exit(1); }
    if (!args.path) { console.error('缺少 --path'); process.exit(1); }

    const token = await ensureToken(cmd === 'put' || cmd === 'rm');
    if (cmd === 'get') await getFile(token, args);
    else if (cmd === 'put') await putFile(token, args);
    else await deleteFile(token, args);
}

main().catch(e => { console.error('错误：' + e.message); process.exit(1); });