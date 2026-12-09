# local-agent

本机常驻服务，安全持有 GitHub token，供前端调用写入仓库。

## 威胁定位

前端不持有任何凭证。token 只存在于本机 `~/.cpsws-agent/token`（权限 0600）。
二进制中不含明文 token，也不含任何可被 strings 命中的敏感字符串。

防范范围：顺手牵羊（爬虫扫 token、访客按 F12、日志外泄）。
不防范：有耐心的逆向者（IDA 加提取密钥后可还原明文）。这是门槛，不是密码学。

## TEST 协议 v0.1（测试用，正式名发布时再定）

```
POST /v1/push
Content-Type: application/json

{
  "path":    "scp-free/pages/home.html",   // 仓库内路径，必须在白名单前缀内
  "content": "<base64 后的文件内容>",       // UTF-8 安全
  "message": "edit(scp-free): 首页更新"      // 可选，commit message
}

200 {"ok":true,"commit":"<sha>","sha":"<blob sha>"}
4xx {"ok":false,"error":"<原因>"}
```

## 构建

```bash
g++ -std=c++14 -O2 -Wall -Wextra -s -o agent agent.c -lssl -lcrypto
```

依赖：`libssl-dev`

## 运行

```bash
# 1. 配置 token（一次性）
mkdir -p ~/.cpsws-agent
chmod 700 ~/.cpsws-agent
echo "github_pat_XXXXXXXX" > ~/.cpsws-agent/token
chmod 600 ~/.cpsws-agent/token

# 2. 启动（默认端口 18999，只监听 127.0.0.1）
./agent
./agent 19000        # 自定义端口
```

## 已实现的防护

| 项 | 状态 |
|----|------|
| 只绑 127.0.0.1（非环回连接直接断开） | 已实现 |
| 路径白名单（仅 scp-free/ 前缀） | 已实现 |
| 路径穿越拦截（.. 与绝对路径） | 已实现 |
| token 权限宽松时告警 | 已实现 |
| 请求体大小上限 512KB | 常量已定义 |
| 字符串字面量编译期加密 | 已实现 |

## 已知限制

1. **body 接收**：`handle_client` 当前按固定缓冲读一次，未按
   `Content-Length` 循环接收。写页面 HTML 通常够用，超大 body 可能被截断。
2. **URL 编码**：`path` 直接拼进 URL，含空格或中文会失败。前端应使用
   ASCII 路径或预先编码。
3. **无鉴权**：任何本机进程均可调用，靠 127.0.0.1 绑定兜底，
   与 Ollama / ComfyUI 属同一级做法。
4. **编译期加密的局限**：见威胁定位一节。密钥在二进制中，可被提取。

## 前端接入示例

```js
fetch('http://127.0.0.1:18999/v1/push', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    path: 'scp-free/pages/home.html',
    content: btoa(unescape(encodeURIComponent(html))),  // UTF-8 安全 base64
    message: 'edit(scp-free): ' + Date.now()
  })
}).then(r => r.json()).then(d => {
  console.log(d.ok ? 'committed: ' + d.commit : 'failed: ' + d.error);
});
```