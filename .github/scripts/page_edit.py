#!/usr/bin/env python3
"""page-edit workflow 的写入逻辑。

安全要点：
  1. 只能写白名单前缀下的 .html 文件（防任意文件覆写）
  2. 路径必须归一化，禁止 .. 穿越和绝对路径
  3. 大小上限，防止把仓库当 CDN
"""

import base64
import os
import sys
from typing import NoReturn

MAX_BYTES = 512 * 1024          # 单文件上限 512KB
ALLOWED_SUFFIX = ".html"
ALLOWED_PREFIXES = ("scp-free/",)   # 只允许改 scp-free 目录下的页面


def fail(msg: str) -> NoReturn:
    print(f"::error::{msg}")
    sys.exit(1)


def validate_path(p):
    if not p or p.startswith("/"):
        fail(f"非法路径: {p!r}")
    # 归一化后必须相同，否则说明含 .. 或 ./ 之类的花活
    norm = os.path.normpath(p)
    if norm != p:
        fail(f"路径未归一化: {p!r} -> {norm!r}")
    if not norm.startswith(ALLOWED_PREFIXES):
        fail(f"路径不在白名单前缀内: {p}")
    if not norm.endswith(ALLOWED_SUFFIX):
        fail(f"只允许写 {ALLOWED_SUFFIX}: {p}")
    return norm


def main():
    path = os.environ.get("PAYLOAD_PATH", "")
    content_b64 = os.environ.get("PAYLOAD_CONTENT", "")
    message = os.environ.get("PAYLOAD_MESSAGE", "") or "chore: page edit"
    gate = os.environ.get("PAYLOAD_GATE", "")
    secret = os.environ.get("GATE_SECRET", "")

    if not content_b64:
        fail("client_payload.content 为空")

    # 鉴权：gate 必须匹配 repository secret
    if not secret:
        fail("未配置 repository secret: EDIT_GATE_SECRET")
    if gate != secret:
        fail("gate 校验失败（401）")

    target = validate_path(path)

    try:
        raw = base64.b64decode(content_b64, validate=True)
    except Exception as e:
        fail(f"base64 解码失败: {e}")

    if len(raw) > MAX_BYTES:
        fail(f"文件超过上限 {MAX_BYTES} 字节: {len(raw)}")

    # 只接受 UTF-8 文本
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        fail(f"内容不是合法 UTF-8: {e}")

    os.makedirs(os.path.dirname(target) or ".", exist_ok=True)
    with open(target, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)

    # commit message 里注入不可信内容有风险，只允许单行且限长
    msg = message.strip().splitlines()[0][:120] if message.strip() else "chore: page edit"
    with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as envf:
        envf.write(f"PAYLOAD_MESSAGE={msg}\n")

    print(f"written {target} ({len(raw)} bytes)")
    print(f"commit message: {msg}")


if __name__ == "__main__":
    main()