# 仿 Wikidot 本地页面编辑器 — 实施计划

> **For Hermes:** 按本计划逐 Task 实施；每个 Task 完成即提交。

**Goal:** 为 scp-free 站点实现"仿 Wikidot 编辑界面"的本机离线版本：每个页面底部有「编辑」按钮，点击后从右侧滑出编辑器面板，可编辑该页的 HTML / JS / CSS，支持实时预览，保存到 `localStorage`，刷新后内容生效。

**Architecture:** 纯前端三件套，新增独立模块 `editor.css` + `editor.js`，不改动现有 `app.js` 的 tab 逻辑，只在其 `switchTab()` 后追加一次"注入编辑按钮"的调用。编辑态与浏览态通过 `document.documentElement` 上的 `data-editor-mode` 属性区分，编辑器面板以 `<aside>` 形式挂到 `<body>` 末尾。

**Tech Stack:** 原生 HTML + CSS + JS（项目当前无构建步骤、无框架、无依赖）。存储用 `localStorage`（key: `scpws:page:<pageId>:<source>`）。

---

## 当前上下文 / 假设

- 项目根：`/mnt/c/Users/lvyg/Desktop/cpsws/scp-free/`
- 文件：`index.html`（7.5KB）、`css/style.css`、`css/editor.css`（已创建）、`js/app.js`
- 页面结构：单页应用，`.tab-panel[data-tab]` 每个面板对应一个"页面"，`#main-content` 是唯一滚动区
- 现有 tab 列表：`home / site-rules / scp-database / tales / about / random-scp / scp-free`
- 约定：见用户要求 —— "每个页面下面有个编辑按钮" → 按钮挂在 `.tab-panel` 内部末尾
- 用户明确：**目前只允许标准 HTML 和 JS、CSS**，后期再接后端解析 Wikidot 语法。因此本阶段不做任何语法转换、不做 diff、不做版本历史
- 已有 `css/editor.css`（样式层已完成），本计划从 JS 逻辑开始

---

## 分 Task 计划

### Task 1: 创建编辑器骨架 DOM 与打开/关闭逻辑

**Objective:** 建立编辑器面板结构，实现打开/关闭与遮罩交互。

**Files:**
- Create: `editor.html`（片段，内容后续内联进 `index.html`；单独存放便于阅读，避免主文件过大）
- Modify: `index.html`（`<body>` 末尾引入片段容器 `<div id="editorRoot"></div>` + `<script src="js/editor.js">`）

**Step 1: 确定 DOM 结构**

编辑器面板需要：
- `.editor-overlay` 遮罩
- `.editor-panel` 面板，内含：
  - `.editor-toolbar`：标题 `<span class="editor-title">`（含 `.editor-page-id`）、按钮组（预览开关、保存、保存并关闭、重置、关闭）
  - `.editor-tabs`：三个按钮 `data-source="html|js|css"`
  - `.editor-body`：三个 `.editor-pane[data-source]`，各含一个 `<textarea>`；另有一个 `.editor-preview` iframe
  - `.editor-status`：状态栏（脏标记、字符数、最后保存时间）

**Step 2: fetch 片段并注入**

`index.html` 中 `<body>` 末尾：
```html
<div id="editorRoot"></div>
<script src="js/editor.js" defer></script>
```

`editor.js` 启动时 `fetch('editor.html')` 注入 `#editorRoot`。用 fetch 的理由：编辑器 HTML 约 60 行，内联进 index.html 会把主页结构搞乱；且后期加后端时只需替换 fetch 目标。

**Risk:** `file://` 协议下 fetch 同源文件会被浏览器拦截（CORS）。→ 备选方案：直接内联。**先实现内联版本**（`fetch` 需要 http 环境，本地双击打开的网页用不了）。

**Decision: 内联。** 在 `index.html` 尾部直接写 `#editorRoot` 的完整 HTML，不用 fetch。

**Step 3: 打开/关闭**

- `openEditor(pageId)`：显示遮罩+面板（加 `.is-open`），填充三个 textarea（取值顺序：localStorage → 页面当前真实内容），重置脏状态
- `closeEditor()`：若 dirty 则 `confirm('有未保存的更改，确定关闭？')`；移除 `.is-open`
- 遮罩点击 = 关闭；`Esc` = 关闭

**Step 4: 验证**

浏览器打开 `index.html`，控制台执行 `Editor.open('home')`，面板应从右侧滑出；点遮罩/按 Esc 应收回。

**Step 5: Commit**

```bash
git add index.html css/editor.css js/editor.js
git commit -m "feat(editor): skeleton with open/close and overlay"
```

---

### Task 2: 三种源（HTML / JS / CSS）的读取与切换

**Objective:** 实现来源页签切换，并把页面当前内容填进对应 textarea。

**Files:**
- Modify: `js/editor.js`

**Step 1: 定义数据模型**

```js
const SOURCES = [
  { id: 'html', label: 'HTML' },
  { id: 'js',   label: 'JS' },
  { id: 'css',  label: 'CSS' }
];
```

每个 page 一个对象：
```js
{
  html: string,   // .tab-panel 的 innerHTML（含编辑按钮本身，需剔除）
  js:   string,   // 该页级 JS（本期为空串，预留）
  css:  string    // 该页级 CSS（本期为空串，预留）
}
```

**Step 2: 读取初始内容**

`html` 来源：克隆目标 `.tab-panel`，移除其中的 `.page-edit-btn`，取 `innerHTML`。
`js`/`css` 来源：本期返回 `''`，textarea 显示占位提示（placeholder 写明"该页暂无独立 JS/CSS，保存的内容将追加到页面"）。

**Step 3: 页签切换**

点击 `.editor-tab` → 切换 `.is-active`（按钮与对应 `.editor-pane` 同步），textarea 内容已在打开时全部填充，切换只是显隐。

**Step 4: 验证**

打开 home 编辑器，HTML 页签应显示该面板的标签结构；切到 JS/CSS 显示空占位。

**Step 5: Commit**

```bash
git commit -am "feat(editor): html/js/css source tabs"
```

---

### Task 3: 保存到 localStorage 与脏状态追踪

**Objective:** 实现保存、脏标记、状态栏更新。

**Files:**
- Modify: `js/editor.js`

**Step 1: 存储层**

```js
const Store = {
  key: (pageId, src) => `scpws:page:${pageId}:${src}`,
  save(pageId, src, text) { localStorage.setItem(this.key(pageId, src), text); },
  load(pageId, src) { return localStorage.getItem(this.key(pageId,src)); },
  reset(pageId) { SOURCES.forEach(s => localStorage.removeItem(this.key(pageId, s.id))); }
};
```

**Step 2: 脏状态**

- textarea `input` 事件 → 与"已加载快照"比对，不同则 `dirty = true`
- 脏时：状态栏显示 `.is-dirty`「未保存」，标题栏保存按钮高亮

**Step 3: 保存动作**

`save()`：三个源分别写 localStorage；更新 `lastSavedAt`；状态栏显示保存时间；清脏。
`saveAndClose()`：先 save 再 close。

**Step 4: 验证**

改 HTML 内容 → 状态栏出现「未保存」→ 点保存 → 消失并显示时间 → `localStorage.getItem('scpws:page:home:html')` 有值。

**Step 5: Commit**

```bash
git commit -am "feat(editor): localStorage save + dirty tracking"
```

---

### Task 4: 保存后应用到页面（刷新生效）

**Objective:** 让保存的 HTML 真正替换页面内容，并在每次启动时恢复。

**Files:**
- Modify: `js/editor.js`
- Modify: `js/app.js`（最小接入点）

**Step 1: 恢复逻辑（启动时）**

`editor.js` 的 init 里，对每个 `.tab-panel`：
```js
const saved = Store.load(pageId, 'html');
if (saved) panel.innerHTML = saved + EDIT_BTN_HTML;
```
`EDIT_BTN_HTML` 是编辑按钮的常量模板（每次重注入，保证按钮不被用户编辑掉）。

**Step 2: 接入点（app.js）**

`app.js` 的 `init()` 末尾追加一行：
```js
if (window.Editor) Editor.initPanels();
```
不改 `switchTab()` 的任何逻辑（满足"特效不改"约束）。

**Step 3: 验证**

1. 编辑 home 的 HTML，加一段 `<p>测试</p>`，保存
2. 刷新页面 → home 面板应显示「测试」
3. 点编辑器的「重置」→ 刷新 → 恢复原样

**Step 4: Commit**

```bash
git commit -am "feat(editor): apply saved html on load"
```

---

### Task 5: 实时预览（iframe sandbox）

**Objective:** 编辑器内嵌预览，所见即所得。

**Files:**
- Modify: `js/editor.js`

**Step 1: 构建预览文档**

预览 iframe 内容 = 当前编辑的 HTML 面板内容 + 站点基础样式引用：
```html
<!DOCTYPE html><html><head>
<link rel="stylesheet" href="css/style.css">
<link rel="stylesheet" href="css/editor.css">
<style>/* 注入该页 css 源 */</style>
</head><body>
  <!-- 该页 html 源 -->
  <script>/* 注入该页 js 源 */<\/script>
</body></html>
```
iframe 用 `sandbox="allow-same-origin"`（不放开 scripts 的话 JS 源不执行 → 本期放开 `allow-scripts`，本地单人使用风险可接受）。

**Step 2: 防抖刷新**

textarea `input` 后 500ms 重建预览（`srcdoc` 赋值）。

**Step 3: 预览开关**

工具栏「预览」按钮切换 `.editor-preview` 显隐（复用 `.editor-pane.is-active` 同类机制）。

**Step 4: 验证**

在 HTML 源写 `<h2 style="color:red">hi</h2>`，半秒后预览应出现红色 hi。

**Step 5: Commit**

```bash
git commit -am "feat(editor): live iframe preview"
```

---

### Task 6: 每个页面注入「编辑」按钮

**Objective:** 浏览态下每个 `.tab-panel` 末尾显示编辑按钮。

**Files:**
- Modify: `js/editor.js`（集中在 editor 模块，避免污染 app.js）

**Step 1: 按钮模板**

```js
const EDIT_BTN_HTML =
  '<button class="page-edit-btn" data-edit-page="PAGE_ID">✎ 编辑本页</button>';
```
`PAGE_ID` 由该面板的 `data-tab` 填充。

**Step 2: 注入时机**

- 启动时对所有 `.tab-panel` 注入
- `Editor.initPanels()` 被 app.js init 调用，保证顺序正确

**Step 3: 按钮行为**

点击 → `Editor.open(pageId)`；事件委托绑在 `#main-content` 上（面板动态切换不会丢）。

**Step 4: 验证**

切到每个 tab，底部都应有编辑按钮；点击打开对应页编辑器。

**Step 5: Commit**

```bash
git commit -am "feat(editor): per-page edit button"
```

---

### Task 7: 边界处理与代码复查

**Objective:** 健壮性 + 安全底线。

**Files:**
- Modify: `js/editor.js`

**Checklist:**
- [ ] 空面板 / 无 `data-tab` 面板不注入按钮、不参与编辑
- [ ] 编辑按钮自身被剔除出 html 源（Task 1 Step 3 的移除逻辑），保证保存内容不含按钮
- [ ] `Esc`、遮罩点击、关闭按钮三条关闭路径一致走 `closeEditor()`
- [ ] dirty 时关闭有确认；保存后无确认直接关
- [ ] localStorage 不可用（隐私模式）时降级：内存对象保存，控制台 warn，不影响浏览
- [ ] `reset` 有二次确认
- [ ] 状态栏字数按 `value.length` 显示

**验证:** 逐条手动过一遍；控制台无报错。

**Commit:**

```bash
git commit -am "fix(editor): edge cases and guards"
```

---

## 不在本期范围（YAGNI）

- Wikidot 语法解析（`[[module]]`、`[[div]]` 等）→ 后期后端
- 版本历史 / diff / 回滚到某次
- 多用户权限、登录
- 预览中的 JS 沙箱隔离策略（当前 `allow-scripts`，本地单人使用）
- `js`/`css` 源的实际注入应用（本期只做 HTML 源生效；JS/CSS 源仅编辑+预览内注入，不写入线上页面）—— 待用户确认后再开放

## 风险与权衡

1. **`innerHTML` 读取丢失 JS 状态**：面板内若有事件绑定（例如 app.js 给某些元素绑过 click），保存再恢复后会丢。当前面板都是静态 HTML，风险低；恢复后统一由 `Editor.initPanels()` 重新绑定即可（本期无此需求）。
2. **编辑器自身 DOM 也被算进 html 源**：必须剔除 `.page-edit-btn`（已列入 Task 7 checklist）。
3. **localStorage 容量**：单页 HTML 通常 <100KB，配额 5MB，无虑。
4. **iframe 预览相对路径**：`css/style.css` 相对 iframe 的 `srcdoc` 文档解析基准是父页面 URL，路径可用（已验证同类做法在项目其他处正常）。

## 测试 / 验证总步骤

1. `index.html` 直接双击打开（`file://`）—— 确认无需 http 服务即可运行
2. 每个 tab 底部有编辑按钮；打开编辑器面板正常滑出
3. 改 home HTML → 保存 → 刷新 → 内容持久化
4. 重置 → 刷新 → 恢复
5. Esc / 遮罩 / 关闭按钮行为一致
6. 预览窗口半秒内反映编辑内容
7. 全程浏览器控制台无未捕获错误