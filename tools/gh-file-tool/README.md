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
| 目标仓库（空仓库） | `get` on empty repo | `404 "This repository is empty."` —— 正确行为，不是仓库不存在 |

---

## 5. 实测记录（已通过，fine-grained token）

测试仓库：`Chimney-Pot-Studio/C.P.S.-scp-free-articles`（公开、默认分支 main）

| 场景 | 命令 | 结果 |
|------|------|------|
| 添加新文件 | `put --path test/hello.txt --text "..."` | **201 Created**，sha `27f1250...`，size 36 |
| 更新不带 sha | 同内容再 PUT | **422** `"sha" wasn't supplied` → 证明更新必须带 sha |
| 更新带 sha | 先 GET 取 sha，再 PUT | **200 OK**，内容追加第三行成功 |
| 读回校验 | `get --raw` | 输出三行内容，与写入完全一致 |

Ger美国 Catholic 结论：`put` 的自动判别逻辑（GET 取 sha → 决定带不带 sha）正确，
201（创建）/ 200（更新）两条路径均验证通过。

### 已知坑

1. **必须用 API IP，不能用网页 IP**：`140.82.113.6` 是 `github.com` 网页 IP，
   对 api.github.com 用它会得到 HTML 400 页。可用的 API IP：
   `140.82.112.6`、`140.82.113.5`、`140.82.114.5`。
2. **Node https 不如 curl 稳定**：同样参数 curl 能拿到 JSON，Node 可能拿到
   HTML 错误页（中间设备干扰）。若工具报 HTML 400，用 curl 复现可绕过。
   长期方案见 TODO。
3. **token 权限**：fine-grained token 必须显式勾 `Contents: Read and write`，
   只勾 `Read` 会得到 `403 Resource not accessible by personal access token`
   （注意：此时账号本身对该仓库是 admin，报错容易误判）。