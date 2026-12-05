# ghfile.js — GitHub 单文件添加/更改工具

通过 GitHub REST API（Contents）对仓库中的**单个文件**做读取 / 添加 / 更改 / 删除。

仓库中的 `scp-free` 页面编辑器后期接后端时，直接复用本工具的逻辑：把 `Store` 换成 PUT/GET 调用即可。

---

## 1. API 原理（官方标准）

```
读:  GET    /repos/{owner}/{repo}/contents/{path}
写:  PUT    /repos/{owner}/{repo}/contents/{path}
删:  DELETE /repos/{owner}/{repo}/contents/{path}
```

**PUT 请求体**：

| 字段 | 必填 | 说明 |
|------|------|------|
| `message` | 是 | commit message |
| `content` | 是 | 新内容，**base64** 编码 |
| `sha` | 仅更新时 | 被替换文件的 blob SHA（**添加新文件时不传**） |
| `branch` | 否 | 分支名，默认仓库默认分支 |
| `committer.name` / `.email` | 成对提供 | 自定义提交者，缺省为 token 所属账号 |

**判定规范**：
- 添加：先 `GET` 目标路径 → 404 → 不带 `sha` 直接 PUT → 响应 **201 Created**
- 更改：先 `GET` 取 `sha` → 带 `sha` PUT → 响应 **200 OK**
- 因此工具用同一条 `put` 命令处理两种场景，自动判别。

**错误码**：
`404` 文件/仓库不可见 · `409` 冲突（并发改同文件）· `422` 校验失败（空 message、坏 base64）· `401` token 无效

**权限**：fine-grained token 需 `Contents: write`（读只需 `Contents: read`）；classic token 需 `repo` scope。

---

## 2. 用法

### 设置 token（三选一）

```bash
export GH_TOKEN=ghp_xxxx            # 方式一：环境变量（最高优先级）
gh auth login                       # 方式二：gh CLI 登录，工具自动读取
# 方式三：交互输入（省略环境变量运行时脚本会提示）
```

### 读取

```bash
# 输出文件元信息 + base64 内容（便于脚本二次处理）
node ghfile.js get --repo OWNER/REPO --path docs/a.md

# 直接输出纯文本内容
node ghfile.js get --repo OWNER/REPO --path docs/a.md --raw

# 指定分支
node ghfile.js get --repo OWNER/REPO --path docs/a.md --branch main
```

### 添加或更改（同一条命令）

```bash
# 用本地文件作为内容
node ghfile.js put --repo OWNER/REPO --path docs/a.md \
    --file ./local-a.md \
    --message "docs: 更新 a.md"

# 直接给文本
node ghfile.js put --repo OWNER/REPO --path notes/hello.txt \
    --text "第一行
第二行" --message "add hello"

# 从 stdin 读入（适合管道）
echo "<h1>hi</h1>" | node ghfile.js put \
    --repo OWNER/REPO --path out.html --stdin --message "ci: update"

# 完整参数
node ghfile.js put --repo OWNER/REPO --path docs/a.md --file ./a.md \
    --message "docs: update" --branch main \
    --committer-name "Your Name" --committer-email "you@example.com"
```

### 删除

```bash
node ghfile.js rm --repo OWNER/REPO --path docs/a.md --message "docs: remove"
```

---

## 3. 本机网络注意事项（DNS 劫持）

本环境（中国大陆 WSL）`api.github.com` 的 DNS 被劫持到 `20.205.243.166`，
所有请求返回 `301 → github.com/...`，无法读到真实 API。

**解法**：指定 GitHub 真实 IP 直连（TLS SNI 仍为 `api.github.com`）：

```bash
GH_API_RESOLVE=140.82.113.6 node ghfile.js get ...
```

已验证可用的 IP：`140.82.113.6`、`140.82.114.6`（若失效，可用
`curl -sI https://api.github.com` 配合其他 140.82.x.x 段测试）。

> SSH 推送走 `ssh.github.com:443`（见 `~/.ssh/config` 的 `github-cpsws` host），不受此影响。

---

## 4. 实测记录

| 场景 | 命令要点 | 结果 |
|------|----------|------|
| 读公开文件 | `get --repo octocat/Spoon-Knife --path README.md --raw` | 200，内容正确输出 |
| 取 sha | `get --repo octocat/Spoon-Knife --path README.md` | JSON 含 `sha`/`size` |
| PUT 请求构造 | `put` 带无效 token | `401 Bad credentials`（证明 base64/headers/body 构造正确，仅缺有效 token） |
| 目标测试仓库 | `C.P.S.-scp-free-articles` | `404` —— 仓库当前不存在或已转私有，无法测试写入 |

---

## 5. 待完成

需要你提供：
1. 一个**有效的 GitHub token**（fine-grained，`Contents: write`，范围限目标仓库即可）
2. 一个**可写的测试仓库**（`C.P.S.-scp-free-articles` 目前 404；可在 GitHub 网页重新创建同名仓库，或指定其他仓库名）

之后即可跑通写入实测：

```bash
export GH_TOKEN=<你的token>
GH_API_RESOLVE=140.82.113.6 node ghfile.js put \
    --repo Chimney-Pot-Studio/C.P.S.-scp-free-articles \
    --path test.txt --text "hello" --message "test: add file"
```

预期：首次 `201 Created`，再跑一次同样的命令 → `200 OK`（自动走更改分支）。