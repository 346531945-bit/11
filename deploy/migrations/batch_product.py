#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""产品信息全量刷新 + 图片标签回填（并发 2，逐条落库，失败不阻塞）。

用法：python3 batch_product.py [--limit N] [--only-refresh] [--only-tags]
产出：product_refresh_report.csv + 终端汇总。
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
CSV_PATH = "/opt/qemay/deploy/migrations/product_refresh_report.csv"
DB = ["docker", "exec", "qemay-db", "psql", "-U", "qemay", "-d", "qemay", "-Atc"]


def db(sql):
    r = subprocess.run(DB + [sql], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[:300])
    return r.stdout.strip()


def make_opener():
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    req = urllib.request.Request(BASE + "/api/auth/login",
                                 data=json.dumps({"email": "admin@qemay.top",
                                                  "password": "Qemay@2026#Shop"}).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with op.open(req, timeout=60) as r:
        r.read()
    return op


def post(op, path, body, timeout=420):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers=HEAD, method="POST")
    try:
        with op.open(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8", "ignore"))
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read().decode("utf-8", "ignore")[:200]}
    except Exception as e:  # noqa: BLE001
        return -1, {"error": repr(e)[:200]}


def run_one(sku, do_refresh=True, do_tags=True):
    op = make_opener()
    row = {"sku": sku, "refresh_ok": "", "model": "", "filled": "", "skipped": "",
           "images_used": "", "confidence": "", "tag_total": "", "tag_tagged": "",
           "took_s": "", "error": ""}
    t0 = time.time()
    if do_refresh:
        st, res = post(op, "/api/v2/products/admin/refresh", {"sku": sku, "dryRun": False})
        if st not in (200, 201) or res.get("error"):
            row["refresh_ok"] = False
            row["error"] = f"refresh:{st}:{res.get('error', res.get('message', ''))}"[:200]
        else:
            row["refresh_ok"] = True
            row["model"] = res.get("model", "")
            row["filled"] = ",".join(res.get("filled", []))
            row["skipped"] = ",".join(res.get("skipped", []))
            row["images_used"] = str(len(res.get("imagesUsed", [])))
            prop = res.get("proposed") or {}
            row["confidence"] = prop.get("aiConfidence", "")
    if do_tags and not row["error"]:
        st2, res2 = post(op, "/api/v2/products/admin/tag-images", {"sku": sku, "limit": 40})
        if st2 in (200, 201) and not res2.get("error"):
            row["tag_total"] = res2.get("total", "")
            row["tag_tagged"] = res2.get("tagged", "")
        else:
            row["error"] = (row["error"] + "; " if row["error"] else "") + f"tags:{st2}:{res2.get('error', '')}"[:160]
    row["took_s"] = round(time.time() - t0, 1)
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--only-refresh", action="store_true")
    ap.add_argument("--only-tags", action="store_true")
    ap.add_argument("--workers", type=int, default=2)
    args = ap.parse_args()

    skus = [s for s in db("SELECT sku FROM app.product WHERE is_deleted=false ORDER BY sku").splitlines() if s]
    if args.limit:
        skus = skus[: args.limit]
    print(f"待处理 {len(skus)} 个 SKU，并发 {args.workers}", flush=True)

    rows, done, t_all = [], 0, time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(run_one, s, not args.only_tags, not args.only_refresh) for s in skus]
        for f in futs:
            row = f.result()
            rows.append(row)
            done += 1
            flag = "OK " if row["refresh_ok"] is True and not row["error"] else "FAIL"
            print(f"[{done}/{len(skus)}] {flag} {row['sku']} filled={row['filled']} "
                  f"tags={row['tag_tagged']}/{row['tag_total']} {row['took_s']}s {row['error']}", flush=True)

    fields = ["sku", "refresh_ok", "model", "filled", "skipped", "images_used", "confidence",
              "tag_total", "tag_tagged", "took_s", "error"]
    with open(CSV_PATH, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})

    ok = [r for r in rows if r["refresh_ok"] is True and not r["error"]]
    print(json.dumps({
        "total": len(rows), "ok": len(ok), "fail": len(rows) - len(ok),
        "tagged_total": sum(int(r["tag_tagged"] or 0) for r in rows),
        "images_total": sum(int(r["tag_total"] or 0) for r in rows),
        "elapsed_min": round((time.time() - t_all) / 60, 1),
        "csv": CSV_PATH,
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
