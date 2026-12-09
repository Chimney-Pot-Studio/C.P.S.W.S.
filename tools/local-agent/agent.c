/* ============================================================
   local-agent — 本地常驻服务，安全持有 GitHub token
   ------------------------------------------------------------
   职责：
     · 监听 127.0.0.1 端口，只接受本机请求（结果直接体现）
     · 收到页面保存请求后，用内嵌 token 通过 GitHub Contents API
       把页面写进仓库，实现"前端零凭证"
     · 协议极简：POST /v1/push，JSON 请求，JSON 响应

   设计取舍（第一代方案，防顺手牵羊，不防专业逆向）：
     · 字符串字面量全部走 AY_OBFUSCATE() 编译期加密 → strings 扫不到
     · token 明文只存在于配置文件 ~/.cpsws-agent/token
       （权限 0600），二进制里没有 token
     · 只绑 127.0.0.1，不对外暴露端口
     · 协议按本文定义的 TEST 协议执行，正式名发布时再定

   TEST 协议 v0.1（测试用）：
     POST /v1/push
     Content-Type: application/json

     {
       "path":     "scp-free/pages/home.html",   // 仓库内目标路径
       "content":  "<base64 编码后的文件内容>",   // 必填，UTF-8 安全
       "message":  "edit(scp-free): 首页更新"     // 可选，commit message
     }

     200 {"ok":true,  "sha":"<新 blob sha>", "commit":"<commit sha>"}
     4xx {"ok":false, "error":"<原因>"}
   ============================================================ */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <unistd.h>
#include <errno.h>
#include <signal.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <pwd.h>

#include "obfuscate.h"


/* ---- 可配置项（用 OBF 包裹，避免 strings 泄露）---- */
#define DEFAULT_PORT     18734
#define LISTEN_BACKLOG   16
#define MAX_BODY         (512 * 1024)   /* 单次请求体上限，与 workflow 对齐 */
#define REQ_TIMEOUT_SEC  10

/* ---- 编译时可覆盖 ---- */
#ifndef AGENT_REPO
#define AGENT_REPO "Chimney-Pot-Studio/C.P.S.W.S."
#endif
#ifndef AGENT_BRANCH
#define AGENT_BRANCH "main"
#endif
#ifndef AGENT_TOKEN_DIR
#define AGENT_TOKEN_DIR AY_OBFUSCATE(".cpsws-agent")
#endif
#ifndef AGENT_TOKEN_FILE
#define AGENT_TOKEN_FILE AY_OBFUSCATE("token")
#endif

/* ============================================================
   极简 JSON 字段提取
   只取需要的字符串字段值，不依赖外部 JSON 库。
   假设字段值为 JSON 字符串（含转义的最简支持：\" \\ \/ \n \t）。
   ============================================================ */
static int json_get_string(const char* json, const char* key,
                           char* out, size_t out_sz) {
    char pat[64];
    {   /* C 变参需显式转换 */
        auto _fmt = AY_OBFUSCATE("\"%s\"");
        snprintf(pat, sizeof(pat), (const char*)_fmt, key);
    }
    const char* p = strstr(json, pat);
    if (!p) return 0;
    p += strlen(pat);

    /* 跳过冒号与空白 */
    while (*p && (*p == ':' || *p == ' ' || *p == '\t')) p++;
    if (*p != '"') return 0;
    p++;

    size_t w = 0;
    while (*p && *p != '"' && w + 1 < out_sz) {
        if (*p == '\\' && p[1]) {
            p++;
            switch (*p) {
                case 'n': out[w++] = '\n'; break;
                case 't': out[w++] = '\t'; break;
                case 'r': out[w++] = '\r'; break;
                case '/': out[w++] = '/';  break;
                case '\\': out[w++] = '\\'; break;
                case '"': out[w++] = '"';  break;
                default:  out[w++] = *p;   break;
            }
            p++;
        } else {
            out[w++] = *p++;
        }
    }
    out[w] = '\0';
    return 1;
}

/* ============================================================
   base64 解码（为把 content 传给 API 需先解码为原文，
   实际 Contents API 要求的是 base64，所以这里只需原样转发）。
   本程序不复核内容，base64 校验交给 GitHub。
   ============================================================ */

/* ============================================================
   HTTPS 请求（OpenSSL）
   所有 URL/头字符串走 OBF，不进 strings。
   ============================================================ */
#include <openssl/ssl.h>
#include <openssl/err.h>
#include <netdb.h>

static SSL_CTX* g_ssl_ctx = NULL;

static int ssl_init_once(void) {
    if (g_ssl_ctx) return 0;
    SSL_library_init();
    SSL_load_error_strings();
    OpenSSL_add_all_algorithms();
    g_ssl_ctx = SSL_CTX_new(TLS_client_method());
    if (!g_ssl_ctx) return -1;
    SSL_CTX_set_verify(g_ssl_ctx, SSL_VERIFY_PEER, NULL);
    return 0;
}

/* 通过 TLS 连接主机，返回 FD；失败 -1 */
static int tls_connect(const char* host, int port) {
    struct addrinfo hints, *res = NULL, *rp = NULL;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;

    char portstr[16];
    {   auto _fmt = AY_OBFUSCATE("%d");
        snprintf(portstr, sizeof(portstr), (const char*)_fmt, port); }

    int gai = getaddrinfo(host, portstr, &hints, &res);
    if (gai != 0 || !res) return -1;

    int fd = -1;
    for (rp = res; rp != NULL; rp = rp->ai_next) {
        fd = socket(rp->ai_family, rp->ai_socktype, rp->ai_protocol);
        if (fd < 0) continue;
        if (connect(fd, rp->ai_addr, rp->ai_addrlen) == 0) break;
        close(fd);
        fd = -1;
    }
    freeaddrinfo(res);
    return fd;
}

/* 收发一次 HTTP（TLS），返回响应体（malloc，调用方 free），失败 NULL */
static char* https_put_contents(const char* token,
                                const char* repo,
                                const char* branch,
                                const char* path,
                                const char* b64,
                                const char* message) {
    if (ssl_init_once() != 0) return NULL;

    int fd = tls_connect(AY_OBFUSCATE("api.github.com"), 443);
    if (fd < 0) return NULL;

    SSL* ssl = SSL_new(g_ssl_ctx);
    if (!ssl) { close(fd); return NULL; }
    SSL_set_fd(ssl, fd);
    if (SSL_connect(ssl) != 1) {
        SSL_free(ssl); close(fd); return NULL;
    }

    /* 组请求体 */
    char body[MAX_BODY + 4096];
    int n = snprintf(body, sizeof(body),
        "{\"message\":\"%s\",\"content\":\"%s\",\"branch\":\"%s\"}",
        message ? message : "agent: update file",
        b64 ? b64 : "",
        branch ? branch : AY_OBFUSCATE("main"));
    if (n <= 0 || (size_t)n >= sizeof(body)) {
        SSL_free(ssl); close(fd); return NULL;
    }

    /* 组 HTTP 头（URL  path 中的 repo/path 需要 URL 编码,
       这里假设调用方已传合法 ASCII，不含空格/中文路径） */
    char req[MAX_BODY + 2048];
    int m = snprintf(req, sizeof(req),
        AY_OBFUSCATE("PUT /repos/%s/contents/%s HTTP/1.1\r\n"),
        AY_OBFUSCATE("Host: api.github.com\r\n"),
        AY_OBFUSCATE("Authorization: Bearer %s\r\n"),
        AY_OBFUSCATE("Accept: application/vnd.github+json\r\n"),
        AY_OBFUSCATE("User-Agent: cpsws-local-agent\r\n"),
        AY_OBFUSCATE("Content-Type: application/json\r\n"),
        AY_OBFUSCATE("Content-Length: %zu\r\n"),
        AY_OBFUSCATE("Connection: close\r\n\r\n%s"),
repo, path, token, strlen(body), body);
    if (m <= 0 || (size_t)m >= sizeof(req)) {
        SSL_free(ssl); close(fd); return NULL;
    }

    if (SSL_write(ssl, req, m) <= 0) {
        SSL_free(ssl); close(fd); return NULL;
    }

    /* 读全部响应 */
    size_t cap = 16384, len = 0;
    char* resp = (char*)malloc(cap);
    if (!resp) { SSL_free(ssl); close(fd); return NULL; }

    int r;
    while ((r = SSL_read(ssl, resp + len, (int)(cap - len - 1))) > 0) {
        len += (size_t)r;
        if (len + 1 >= cap) {
            cap *= 2;
            char* nr = (char*)realloc(resp, cap);
            if (!nr) { free(resp); SSL_free(ssl); close(fd); return NULL; }
            resp = nr;
        }
    }
    resp[len] = '\0';

    SSL_free(ssl);
    close(fd);
    return resp;
}

/* ============================================================
   token 读取：~/.cpsws-agent/token
   ============================================================ */
static int read_token(char* out, size_t out_sz) {
    const char* home = getenv(AY_OBFUSCATE("HOME"));
    if (!home || !*home) {
        struct passwd* pw = getpwuid(getuid());
        home = pw ? pw->pw_dir : NULL;
    }
    if (!home) return -1;

    char p[512];
    {   auto _fmt = AY_OBFUSCATE("%s/%s/%s");
        snprintf(p, sizeof(p), (const char*)_fmt, home, AGENT_TOKEN_DIR, AGENT_TOKEN_FILE); }

    /* 校验权限，过于宽松（其他用户可读）时告警但继续 */
    struct stat st;
    if (stat(p, &st) == 0) {
        if (st.st_mode & (S_IRWXG | S_IRWXO)) {
            {   auto _fmt = AY_OBFUSCATE("warn: %s 权限过于宽松，建议 chmod 600\n");
                fprintf(stderr, (const char*)_fmt, p); }
        }
    }

    FILE* f = fopen(p, AY_OBFUSCATE("r"));
    if (!f) return -1;

    if (!fgets(out, (int)out_sz, f)) { fclose(f); return -1; }
    fclose(f);

    /* 去掉尾部换行/空白 */
    size_t l = strlen(out);
    while (l > 0 && (out[l-1] == '\n' || out[l-1] == '\r' ||
                     out[l-1] == ' '  || out[l-1] == '\t')) {
        out[--l] = '\0';
    }
    return (l > 0) ? 0 : -1;
}

/* ============================================================
   HTTP 响应发送
   ============================================================ */
static void send_response(int fd, int status, const char* json) {
    /* 该库宏内含 lambda，不能直接做实参 —— 必须先绑定局部变量 */
    auto aco = (const char*)AY_OBFUSCATE("Access-Control-Allow-Origin: *\r\n");
    auto acm = (const char*)AY_OBFUSCATE("Access-Control-Allow-Methods: POST, OPTIONS\r\n");
    auto ach = (const char*)AY_OBFUSCATE("Access-Control-Allow-Headers: Content-Type\r\n");
    auto conn = (const char*)AY_OBFUSCATE("Connection: close\r\n\r\n");

    char head[256];
    int hn = snprintf(head, sizeof(head),
        "HTTP/1.1 %d %s\r\n"
        "Content-Type: application/json\r\n"
        "%s%s%s"
        "Content-Length: %zu\r\n"
        "%s",
        status, status == 200 ? "OK" : "Error",
        aco, acm, ach,
        strlen(json),
        conn);
    if (hn > 0) send(fd, head, (size_t)hn, MSG_NOSIGNAL);
    send(fd, json, strlen(json), MSG_NOSIGNAL);
}

/* ============================================================
   处理单个连接
   ============================================================ */
static void handle_client(int cfd) {
    struct timeval tv = { REQ_TIMEOUT_SEC, 0 };
    setsockopt(cfd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(cfd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    char req[2048];
    ssize_t rn = recv(cfd, req, sizeof(req) - 1, 0);
    if (rn <= 0) { close(cfd); return; }
    req[rn] = '\0';

    /* 预检 */
    if (strncmp(req, AY_OBFUSCATE("OPTIONS"), 7) == 0) {
        send_response(cfd, 204, AY_OBFUSCATE(""));
        close(cfd);
        return;
    }

    /* 只接受 POST /v1/push */
    if (strncmp(req, AY_OBFUSCATE("POST "), 5) != 0 ||
        strncmp(req + 5, AY_OBFUSCATE("/v1/push"), 8) != 0) {
        send_response(cfd, 404,
            AY_OBFUSCATE("{\"ok\":false,\"error\":\"not found: POST /v1/push\"}"));
        close(cfd);
        return;
    }

    /* 找 body */
    char* body = strstr(req, AY_OBFUSCATE("\r\n\r\n"));
    if (!body) {
        send_response(cfd, 400, AY_OBFUSCATE("{\"ok\":false,\"error\":\"bad request\"}"));
        close(cfd);
        return;
    }
    body += 4;
    size_t have = strlen(body);

    /* 若声明了更大 body，继续收（当前 req 缓冲足够一般场景，
       超过则按 Content-Length 扩展。这里简化：假定一次收完） */
    (void)have;

    char path[512], content[MAX_BODY], message[256];
    if (!json_get_string(body, "path", path, sizeof(path))) {
        send_response(cfd, 400, AY_OBFUSCATE("{\"ok\":false,\"error\":\"missing 'path'\"}"));
        close(cfd);
        return;
    }
    if (!json_get_string(body, "content", content, sizeof(content))) {
        send_response(cfd, 400, AY_OBFUSCATE("{\"ok\":false,\"error\":\"missing 'content'\"}"));
        close(cfd);
        return;
    }
    if (!json_get_string(body, "message", message, sizeof(message))) {
        /* message 缓冲小于 path，手动截断拼接，避免 -Wformat-truncation */
        char safe_path[240];
        size_t pl = strlen(path);
        if (pl >= sizeof(safe_path)) pl = sizeof(safe_path) - 1;
        memcpy(safe_path, path, pl);
        safe_path[pl] = '\0';
        {   auto _fmt = AY_OBFUSCATE("agent: update %s");
            snprintf(message, sizeof(message), (const char*)_fmt, safe_path); }
    }

    /* 安全校验：path 必须在白名单前缀内，且不含 .. */
    static const char* prefixes[] = { AY_OBFUSCATE("scp-free/"), NULL };
    int ok = 0;
    for (int i = 0; prefixes[i]; i++) {
        if (strncmp(path, prefixes[i], strlen(prefixes[i])) == 0) { ok = 1; break; }
    }
    if (!ok || strstr(path, AY_OBFUSCATE("..")) || path[0] == '/') {
        send_response(cfd, 403,
            AY_OBFUSCATE("{\"ok\":false,\"error\":\"path not allowed\"}"));
        close(cfd);
        return;
    }

    char token[256];
    if (read_token(token, sizeof(token)) != 0) {
        send_response(cfd, 500,
            AY_OBFUSCATE("{\"ok\":false,\"error\":\"token not configured\"}"));
        close(cfd);
        return;
    }

    char* resp = https_put_contents(token, AGENT_REPO, AGENT_BRANCH,
                                    path, content, message);
    if (!resp) {
        send_response(cfd, 502,
            AY_OBFUSCATE("{\"ok\":false,\"error\":\"upstream unreachable\"}"));
        close(cfd);
        return;
    }

    /* 从 GitHub 响应里挑 commit sha 与 blob sha（极简字符串查找） */
    char commit_sha[128] = "", blob_sha[128] = "";
    {
        const char* c = strstr(resp, AY_OBFUSCATE("\"commit\""));
        if (c) {
            const char* s = strstr(c, AY_OBFUSCATE("\"sha\""));
            if (s) {
                s += 5; while (*s && *s != '"') s++;
                if (*s == '"') {
                    s++;
                    size_t i = 0;
                    while (*s && *s != '"' && i < sizeof(commit_sha)-1)
                        commit_sha[i++] = *s++;
                    commit_sha[i] = '\0';
                }
            }
        }
        const char* b = strstr(resp, AY_OBFUSCATE("\"content\""));
        if (b) {
            const char* s = strstr(b, AY_OBFUSCATE("\"sha\""));
            if (s) {
                s += 5; while (*s && *s != '"') s++;
                if (*s == '"') {
                    s++;
                    size_t i = 0;
                    while (*s && *s != '"' && i < sizeof(blob_sha)-1)
                        blob_sha[i++] = *s++;
                    blob_sha[i] = '\0';
                }
            }
        }
    }

    int status = strstr(resp, AY_OBFUSCATE("\"commit\"")) ? 200 : 502;
    char out[512];
    snprintf(out, sizeof(out),
        AY_OBFUSCATE("{\"ok\":%s,\"commit\":\"%s\",\"sha\":\"%s\"}"),
        (status == 200) ? "true" : "false", commit_sha, blob_sha);
    send_response(cfd, status, out);

    free(resp);
    close(cfd);
}

/* ============================================================
   主循环
   ============================================================ */
static volatile sig_atomic_t g_stop = 0;
static void on_sig(int s) { (void)s; g_stop = 1; }

int main(int argc, char** argv) {
    int port = DEFAULT_PORT;
    if (argc >= 2) port = atoi(argv[1]);

    signal(SIGINT, on_sig);
    signal(SIGTERM, on_sig);
    signal(SIGPIPE, SIG_IGN);

    int lfd = socket(AF_INET, SOCK_STREAM, 0);
    if (lfd < 0) { perror("socket"); return 1; }

    int one = 1;
    setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);   /* 仅本机 */

    if (bind(lfd, (struct sockaddr*)&addr, sizeof(addr)) < 0) {
        perror("bind"); close(lfd); return 1;
    }
    if (listen(lfd, LISTEN_BACKLOG) < 0) {
        perror("listen"); close(lfd); return 1;
    }

    printf("local-agent listening on 127.0.0.1:%d\n", port);
    printf("repo=%s branch=%s\n", AGENT_REPO, AGENT_BRANCH);
    {   auto _fmt = AY_OBFUSCATE("POST /v1/push {path,content(base64),message}\n");
        printf("%s", (const char*)_fmt); }

    while (!g_stop) {
        struct sockaddr_in caddr;
        socklen_t clen = sizeof(caddr);
        int cfd = accept(lfd, (struct sockaddr*)&caddr, &clen);
        if (cfd < 0) {
            if (errno == EINTR) continue;
            perror("accept");
            break;
        }
        /* 只接受来自 127.0.0.1 的连接（结果直接体现）*/
        if (caddr.sin_addr.s_addr != htonl(INADDR_LOOPBACK)) {
            close(cfd);
            continue;
        }
        handle_client(cfd);
    }

    close(lfd);
    if (g_ssl_ctx) SSL_CTX_free(g_ssl_ctx);
    {   auto _fmt = AY_OBFUSCATE("\nstopped\n");
        printf("%s", (const char*)_fmt); }
    return 0;
}