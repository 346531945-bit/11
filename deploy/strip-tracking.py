#!/usr/bin/env python3
"""构建后清理：删除妙搭/字节埋点脚本（slardar、Tea、performance.iife）。
自托管部署没有 vefaas 埋点后端，这些脚本只会拖慢首屏、在国内网络下常超时。
只删外链与含埋点关键字的 inline，保留 polyfill / __platform__ / appId 占位。
"""
import re
import sys
from pathlib import Path

TRACK_HOSTS = ("ibytedapm.com", "feishucdn.com", "bytescm.com", "zijieapi.com", "volces.com")
TRACK_MARKERS = ("slardar", "LogAnalyticsObject", "__slardarErrBuf", "KSlardarWeb", "tea.js")

SCRIPT_RE = re.compile(r"<script\b[^>]*>.*?</script>", re.S | re.I)
SRC_RE = re.compile(r'src="([^"]+)"', re.I)


def should_drop(tag: str) -> bool:
    m = SRC_RE.search(tag)
    if m:
        src = m.group(1)
        return any(h in src for h in TRACK_HOSTS)
    body = tag.lower()
    return any(marker.lower() in body for marker in TRACK_MARKERS)


def clean(path: Path) -> int:
    html = path.read_text(encoding="utf-8")
    kept, dropped = [], 0
    for tag in SCRIPT_RE.findall(html):
        if should_drop(tag):
            dropped += 1
        else:
            kept.append(tag)
    if dropped:
        for tag in SCRIPT_RE.findall(html):
            if should_drop(tag):
                html = html.replace(tag, "")
        path.write_text(html, encoding="utf-8")
    return dropped


def main() -> int:
    roots = [Path(p) for p in sys.argv[1:]] or [Path("dist")]
    total = 0
    for root in roots:
        for path in root.rglob("*.html"):
            n = clean(path)
            if n:
                print(f"  🧹 {path}: 移除 {n} 个埋点脚本")
            total += n
    print(f"埋点脚本清理完成，共移除 {total} 个")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
