#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""批量重生旧脚本（SC-LEGACY-*）分镜 + AI 初评，并发 3，逐条落库。

用法（服务器上，服务已启动）：
    python3 batch_regen.py                 # 全量 74 条
    python3 batch_regen.py --limit 5       # 只跑前 5 条（试水）
    python3 batch_regen.py --ids SC-LEGACY-SCRIPT-026,SC-LEGACY-SCRIPT-027
产出：legacy_regen_report.csv + 终端汇总。
任何一条失败只记录不阻塞；脚本可重复执行（接口内部按 script_id 覆盖写）。
"""
import argparse
import csv
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
import http.cookiejar
from concurrent.futures import ThreadPoolExecutor

BASE = "http://127.0.0.1:3000"
HEAD = {"Content-Type": "application/json", "x-batch-key": "qemay-batch-2026"}
CSV_PATH = "/opt/qemay/deploy/migrations/legacy_regen_report.csv"
DB = ["docker", "exec", "qemay-db", "psql", "-U", "qemay", "-d", "qemay", "-Atc"]


def db(sql: str) -> str:
    r = subprocess.run(DB + [sql], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[:300])
    return r.stdout.strip()


def make_opener():
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    req = urllib.request.Request(
        BASE + "/api/auth/login",
        data=json.dumps({"email": "admin@qemay.top", "password": "Qemay@2026#Shop"}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with op.open(req, timeout=60) as resp:
        resp.read()
    return op


def post(op, path, body, timeout=300):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers=HEAD, method="POST")
    try:
        with op.open(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8", "ignore"))
    except urllib.error.HTTPError as e:
        return e.code, {"ok": False, "reason": f"http_{e.code}", "detail": e.read().decode("utf-8", "ignore")[:200]}
    except Exception as e:  # noqa: BLE001
        return -1, {"ok": False, "reason": "exception", "detail": repr(e)[:200]}


def run_one(sid, op=None):
    op = op or make_opener()
    t0 = time.time()
    st, res = post(op, "/api/v2/scripts/admin/regen", {"scriptId": sid, "dryRun": False})
    took = round(time.time() - t0, 1)
    row = {"script_id": sid, "stage": "regen", "ok": res.get("ok", False),
           "shots": res.get("shots", 0), "duration": res.get("duration", ""),
           "model": res.get("model", ""), "ms": res.get("ms", ""), "took_s": took,
           "http": st, "reason": res.get("reason", ""),
           "detail": json.dumps(res.get("warnings", []), ensure_ascii=False) if res.get("ok") else str(res.get("detail", ""))[:200]}
    if not res.get("ok"):
        return row
    st2, res2 = post(op, "/api/v2/scripts/admin/rescore", {"scriptId": sid})
    row["score"] = res2.get("score", "")
    row["score_reason"] = str(res2.get("reason", ""))[:120]
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--ids", default="")
    ap.add_argument("--workers", type=int, default=3)
    args = ap.parse_args()

    if args.ids:
        ids = [s.strip() for s in args.ids.split(",") if s.strip()]
    else:
        ids = [r for r in db(
            "SELECT script_id FROM app.script WHERE script_id LIKE 'SC-LEGACY-%' AND is_deleted=false ORDER BY script_id").splitlines() if r]
    if args.limit:
        ids = ids[: args.limit]
    print(f"待处理 {len(ids)} 条，并发 {args.workers}", flush=True)

    rows, done = [], 0
    t_all = time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for row in pool.map(run_one, ids):
            rows.append(row)
            done += 1
            flag = "OK " if row["ok"] else "FAIL"
            print(f"[{done}/{len(ids)}] {flag} {row['script_id']} shots={row['shots']} "
                  f"{row['took_s']}s score={row.get('score','')} {row['reason']}", flush=True)

    with open(CSV_PATH, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["script_id", "stage", "ok", "shots", "duration", "model",
                                          "ms", "took_s", "http", "reason", "detail", "score", "score_reason"])
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in w.fieldnames})

    ok = [r for r in rows if r["ok"]]
    print(json.dumps({
        "total": len(rows), "ok": len(ok), "fail": len(rows) - len(ok),
        "avg_shots": round(sum(float(r["shots"] or 0) for r in ok) / len(ok), 2) if ok else 0,
        "avg_duration": round(sum(float(r["duration"] or 0) for r in ok) / len(ok), 2) if ok else 0,
        "avg_score": round(sum(float(r.get("score") or 0) for r in ok) / len(ok), 2) if ok else 0,
        "elapsed_min": round((time.time() - t_all) / 60, 1),
        "csv": CSV_PATH,
    }, ensure_ascii=False, indent=2))
    return 0 if len(ok) == len(rows) else 1


if __name__ == "__main__":
    sys.exit(main())
