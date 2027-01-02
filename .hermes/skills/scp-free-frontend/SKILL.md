# SCP-Free 前端开发指南

## 触发条件
当在 `/scp-free` 项目中进行 HTML/CSS/JS 前端开发，或需要了解 scp-free 的 UI 设计规范、样式结构、交互行为时使用。

## 项目概览

scp-free 是一个仿 Wikidot SCP 基金会站点的文档浏览系统，采用：
- 顶栏 + 侧栏 + 主内容区三栏布局
- 米黄色纸张质感背景
- 黑色/深灰文字（`#2b2418` 为主要文本颜色）
- 浅色按钮与链接

## 核心组件

### 文档列表 (`#main-doc-list`, `#story-doc-list`)
- 展示文档编号 + 名称 + 类型标签
- 每个条目右侧有编辑铅笔按钮 `.doc-edit-btn`
- 条目高度为 `.article-item`，包含 `.doc-link`、`.doc-number`、`.doc-type` 元素

### 文档阅读面板 (`#panel-doc-view`)
- 右侧主内容区显示，**保留左侧栏不遮挡**
- 标题 `.doc-view-title` 由 `parseContent` 的 `meta.title` 填充
- 返回按钮 `.doc-view-back` 切回对应分类面板
- 编辑按钮 `.doc-view-edit` 打开编辑弹窗
- 文档渲染包裹在 `<div class="doc-view-content">` 中，文字颜色 `#2b2418`

### 添加/编辑弹窗 (`#docCreateOverlay` + `#docCreatePanel`)
- 背景 `doc-create-panel` 使用浅白色 `#fff`
- 文本颜色 `var(--text-color)` = `#2b2418`
- 必须保留 `.doc-create-overlay` 遮罩层
- 表单字段：类型、编号、名称、语法、正文
- 提交后自动刷新文档列表

## 样式变量

```css
--text-color: #2b2418;       /* 主文本颜色（黑色） */
--link-color: #8a5a2b;       /* 链接颜色 */
--side-bg: #e8e3d5;          /* 侧栏/按钮背景 */
--border-color: #b8a98e;      /* 边框颜色 */
--divider-color: rgba(184, 169, 142, 0.5); /* 分隔线 */
```

## 关键注意事项

1. **文档正文文字必须为黑色**：渲染器输出包裹在 `.doc-view-content` 中，这一容器必须设 `color: #2b2418`，否则在浅色弹窗背景上会显示不清晰。

2. **编辑弹窗不可删除**：删除旧弹窗样式时，务必保留 `doc-create-panel` 系列样式，否则添加/编辑功能将失效。

3. **列表与详情分离**：点击文档列表项应触发 `openDocView()`，而不是弹窗；左侧导航栏始终保留不遮挡。

4. **front matter 必需**：文档内容必须以 YAML front matter 开头，包含 `title`、`number`、`format`、`type` 字段，列表显示和渲染均依赖这些元数据。
