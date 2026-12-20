# scp-free 文档前端展示与混淆 PAT 上传计划

> **For Hermes:** 按本计划逐 Task 实施；每个 Task 完成即提交。

**Goal:** 让 scp-free 主站前端从 `Chimney-Pot-Studio/C.P.S.-scp-free-articles` 仓库拉取文档并在 SCP 列表和故事列表中显示。前端保存/提交新文档时，用编译期混淆的 PAT 直连 GitHub Contents API 写入 `/Main-Document` 或 `/Story-like-Document` 目录。

**Architecture:**
- 仓库 `C.P.S.-scp-free-articles` 仅含两棵目录树：
  - `/Main-Document/*.md` — 主文档（编号 + 空格 + 作者命名）
  - `/Story-like-Document/*.md` — 叙事性文档（编号-作者名称-sl 命名）
- 前端 fetch 远程文件列表与内容（可走 `raw.githubusercontent.com` 或 GitHub Trees API），渲染到 SCP 列表与故事列表。
- 前端提交时，编译期混淆 PAT 的 WASM/JS 自定义模块解密，然后用 Contents API 写入目标仓库。
- PAT 是 fine-grained，仅授予该仓库 `Contents: Write`。

**Tech Stack:** 原生 HTML/CSS/JS，编译期异或混淆 + WebAssembly/JS 统一降级。

---

## 文件现状与改动范围

| 文件 | 动作 | 说明 |
|------|------|------|
| `scp-free/index.html` | Modify |  SCP 列表与故事列表改为动态渲染，占位放 `<ul id="scp-document-list">` / `<ul id="story-document-list">` |
| `scp-free/js/app.js` | Modify |  新增 `loadDocumentList()` 异步拉取并填充列表 |
| `scp-free/js/document-upload.js` | Create |  PAT 混淆解密 + GitHub Contents API 写入逻辑 |
| `scp-free/js/obfuscated-pat.js` | Create |  混淆 PAT 的字符串 + 解密函数（JS 降级用） |
| `scp-free/pages/Main-Document/` | N/A |  仓库目录，前端只读 |
| `scp-free/pages/Story-like-Document/` | N/A |  仓库目录，前端只读 |

---

## Task 1: 写 plan 与 git 备份

**步骤：**
1. 写本 plan 文件（已完成）
2. `git add .hermes/plans/2026-12-20_scp-free-documents-frontend.md && git commit -m "docs: scp-free 文档前端计划"`
3. `git push origin master`

**Commit:** `docs: scp-free 文档前端计划`

---

## Task 2: 前端拉取文档列表并渲染

**Objective:** SCP 列表与故事列表从远程仓库动态加载。

**Files:**
- Modify: `scp-free/js/app.js`
- Modify: `scp-free/index.html`

**步骤：**
1. 在 `index.html` 中将两个列表占位改为空 `<ul>`：
   - SCP 列表：`<ul id="scp-document-list"></ul>`
   - 故事列表：`<ul id="story-document-list"></ul>`
2. 在 `app.js` 新增函数：
   ```js
   async function loadDocumentList() {
       const repo = 'Chimney-Pot-Studio/C.P.S.-scp-free-articles';
       // 拉取目录内容（优先用 GitHub Trees API，非必要才 raw）
       const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/main?recursive=1`);
       const data = await res.json();
       const mainDocs = data.tree.filter(f => f.path.startsWith('Main-Document/') && f.name.endsWith('.md'));
       const storyDocs = data.tree.filter(f => f.path.startsWith('Story-like-Document/') && f.name.endsWith('.md'));
       // 渲染到两个列表
       renderDocumentList('scp-document-list', mainDocs, 'scp');
       renderDocumentList('story-document-list', storyDocs, 'story');
   }
   ```
3. 每个文档项显示：文件名（去掉 `.md`）、点击可跳转到 GitHub 或本地预览。
4. 错误处理：网络失败时显示"加载失败"。

**验证：** 打开页面，开发者工具 Network 看到 API 请求；列表正确显示 `/Main-Document/*.md` 和 `/Story-like-Document/*.md`。

**Commit:** `feat(scp-free): load remote SCP/story document lists`

---

## Task 3: 混淆 PAT 与前端提交逻辑

**Objective:** 前端提交新文档时，用混淆 PAT 直连 GitHub API 写入。

**Files:**
- Create: `scp-free/js/obfuscated-pat.js`
- Create: `scp-free/js/document-upload.js`
- Modify: `scp-free/js/app.js`（或新增提交按钮绑定）
- Announce: 需用户提供 PAT 并确认 fine-grained 权限仅写该仓库 `Contents: Write`

**步骤：**
1. 生成 PAT（你做），fine-grained，仅 `C.P.S.-scp-free-articles` 仓库，`Contents: Write`。
2. 编写 `obfuscated-pat.js`：
   ```js
   (function () {
       // 编译期/构建期混淆：PAT 拆成字节数组，异或一个固定密钥
       var KEY = 0xA5;
       var chunks = [
           [0x4a, 0x5b, ...],   // PAT 第一段异或后的字节
           [0x??, 0x??, ...],   // PAT 第二段
       ];
       function reassemble() {
           var s = '';
           chunks.forEach(chunk => {
               chunk.forEach(b => { s += String.fromCharCode(b ^ KEY); });
           });
           return s;
       }
       window.__PAT__ = reassemble();
   })();
   ```
   （注意：实际密钥由你提供，注入前必须用 `rg` 确认混淆后的文本不含明文 PAT。）
3. 编写 `document-upload.js`：
   - 收集文件名（`scp-free-编号 空格 名称` 或 `scp-free-编号-名称-sl`）
   - 收集内容（MD 格式）
   - 把内容 `btoa(unescape(encodeURIComponent(content)))` 编码
   - POST/PUT GitHub Contents API：`PUT /repos/{owner}/{repo}/contents/{path}`
   - 返回状态供前端显示
4. 前端新增"上传文档"按钮和简单表单（文件名、类型选择、内容 textarea）。

**验证：** 创建 `/Main-Document/test-01.md`，内容为 `# Test\n`，刷新看远程仓库确实有文件。

**Commit:** `feat(scp-free): obfuscated PAT document upload via GitHub Contents API`

---

## Task 4: Git 备份与提交

**步骤：**
1. `git add . && git commit -m "feat(scp-free): document lists + obfuscated PAT upload"`
2. `git push origin master`

---

## 设计权衡与风险

### 1. PAT 在前端（已接受）
混淆后仍可被逆向，前端公开即信息公开；但最坏结果是篡改一个 HTML 文档仓库，恢复成本低。

### 2. 目录结构约束
- `/Main-Document/` 与 `/Story-like-Document/` 必须在仓库 `main` 分支根目录存在。
- 文件命名由前端构造，不允许路径穿越。

### 3. 跨域/CORS
GitHub REST API 支持 CORS，前端直接 fetch 可行。

### 4. rate limit
fine-grained PAT 5000 次/小时，足够。

---

## 验证总览

1. `node --check` 两个 JS 文件通过
2. 打开页面，两个列表正确显示远程文档
3. 上传一个测试文档，刷新页面或浏览器直接访问 raw 文件，确认文件存在
4. 查看远程仓库 Actions 无错误
