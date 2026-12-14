#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 public.scripts（旧 V1 脚本库，74 条）的元信息播种成 app.script 草稿行。

事实前提（已勘察）：
- public.scripts 的 shots / master_structure / localization / full_narration 全部为空，
  没有任何分镜内容可迁移，因此本脚本只搬"元信息"，分镜由 B 阶段 AI 重生。
- script_id 规则：SC-LEGACY-<code>（code 形如 SCRIPT-026）。
- 幂等：按 script_id upsert（ON CONFLICT DO UPDATE），重复执行不产生重复行，
  也不覆盖已由 AI 回填的 shot_count / plan_duration / voice_code / styling / bgm_id / scored_at。

运行：在应用服务器上 `python3 seed_script_from_legacy.py [--dry-run]`
"""
import json
import re
import subprocess
import sys

DB = ["docker", "exec", "qemay-db", "psql", "-U", "qemay", "-d", "qemay", "-Atc"]

DRY = "--dry-run" in sys.argv


def q(sql: str) -> str:
    r = subprocess.run(DB + [sql], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"psql failed: {r.stderr.strip()}\nSQL: {sql[:200]}")
    return r.stdout.strip()


def qjson(sql: str):
    out = q(sql)
    return json.loads(out) if out else []


def esc(v):
    if v is None:
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


# ---------- 字典 ----------
categories = {r["category_name"]: r["category_code"] for r in
              qjson("SELECT json_agg(row_to_json(t)) FROM (SELECT category_code, category_name FROM app.category WHERE is_deleted=false) t")}
countries = {r["country_code"].lower(): r["country_code"] for r in
             qjson("SELECT json_agg(row_to_json(t)) FROM (SELECT country_code FROM app.country) t")}
langs = {r["lang_code"].lower(): r["lang_code"] for r in
         qjson("SELECT json_agg(row_to_json(t)) FROM (SELECT lang_code FROM app.lang) t")}
chars = qjson("SELECT json_agg(row_to_json(t)) FROM (SELECT char_id, display_name FROM app.char WHERE is_deleted=false) t")

MARKET_TO_COUNTRY = {"vn": "vn", "th": "th", "id": "id", "my": "my", "ph": "ph", "us": "us", "cn": "cn"}
COUNTRY_TO_LANG = {"vn": "vi", "th": "th", "id": "id", "my": "ms", "ph": "tl", "us": "en", "cn": "zh"}

QUALITY_MAP = {"普通": 6, "优质": 8, "差": 4}
HOOK_ENUM = ["效果展示开场", "痛点开场", "对比开场", "提问开场", "场景代入开场",
             "价格开场", "反常识开场", "数字开场", "悬念开场", "真人出镜开场"]
# 旧库 hook_type 里有"奇观演示开场""创意换装开场""购物场景创意开场"等非枚举值，按语义就近归并
HOOK_FALLBACK = {
    "奇观演示开场": "效果展示开场",
    "创意换装开场": "效果展示开场",
    "购物场景创意开场": "场景代入开场",
    "效果演示开场": "效果展示开场",
    "对比开场": "对比开场",
    "痛点开场": "痛点开场",
}
# 旧库 46 条是自制创意开场名（街头奇观/超现实悬浮/萌宠趣味…），枚举里没有对应项，
# 按关键词就近归并到 10 个合法值；归并明细写进报告，不静默丢弃。
HOOK_KEYWORDS = [
    (("价格", "优惠", "便宜", "折扣"), "价格开场"),
    (("提问", "疑问", "你", "吗"), "提问开场"),
    (("对比", "前后", "before"), "对比开场"),
    (("痛点", "尴尬", "小肚", "赘肉"), "痛点开场"),
    (("真人", "口播", "出镜"), "真人出镜开场"),
    (("数字", "计时", "秒", "次数"), "数字开场"),
    (("悬念", "揭秘", "未解", "神秘"), "悬念开场"),
    (("反常识", "误区", "真相"), "反常识开场"),
    (("场景", "购物", "居家", "通勤", "海滩", "衣帽间", "健身", "运动"), "场景代入开场"),
]


def map_hook(raw: str):
    if not raw:
        return None, False
    s = (raw or "").strip()
    head = re.split(r"[（(]", s)[0].strip()
    if head in HOOK_ENUM:
        return head, True
    if head in HOOK_FALLBACK:
        return HOOK_FALLBACK[head], True
    for e in HOOK_ENUM:
        if e in head or head in e:
            return e, True
    for kw, target in HOOK_KEYWORDS:
        if any(k in head for k in kw):
            return target, False
    return "效果展示开场", False


def map_char(cid, cname):
    if cid:
        for c in chars:
            if c["char_id"] == cid:
                return c["char_id"], c["display_name"]
    if cname:
        for c in chars:
            if (c["display_name"] or "") == cname:
                return c["char_id"], c["display_name"]
        for c in chars:
            if cname and cname in (c["display_name"] or ""):
                return c["char_id"], c["display_name"]
    return None, None


rows = qjson("""
SELECT json_agg(row_to_json(t)) FROM (
  SELECT code, title, source, category, market, duration, quality, hook_type,
         character_id, character_name, related_product_code, status,
         _created_at::text AS created_at
  FROM public.scripts
  ORDER BY code
) t
""")

skus = {r["sku"] for r in qjson("SELECT json_agg(row_to_json(t)) FROM (SELECT sku FROM app.product WHERE is_deleted=false) t")}

unmapped_cat, unmapped_hook, unmapped_char, no_prod, bad_dur, hook_merged = [], [], [], [], [], []
stmts = []
summary = {"total": len(rows), "seeded": 0}

for r in rows:
    code = (r.get("code") or "").strip()
    if not code:
        continue
    sid = f"SC-LEGACY-{code}"

    cat_name = (r.get("category") or "").strip()
    cat_code = categories.get(cat_name)
    if not cat_code:
        unmapped_cat.append(f"{code}/{cat_name}")
        cat_code = None  # 落草稿但 category_code 置空，B 阶段跳过

    market = (r.get("market") or "").strip().lower()
    country = countries.get(MARKET_TO_COUNTRY.get(market, market)) if market else None
    lang = langs.get(COUNTRY_TO_LANG.get(country, "")) if country else None

    shot_count = None
    m = re.search(r"(\d+)\s*镜", r.get("duration") or "")
    if m:
        shot_count = int(m.group(1))
    else:
        bad_dur.append(f"{code}/{r.get('duration')}")

    quality = QUALITY_MAP.get((r.get("quality") or "").strip(), 6)

    hook, hook_ok = map_hook(r.get("hook_type"))
    if not hook_ok:
        hook_merged.append(f"{code}: {(r.get('hook_type') or '-')[:24]} → {hook}")

    char_id, char_name = map_char((r.get("character_id") or "").strip() or None,
                                  (r.get("character_name") or "").strip() or None)
    if not char_id:
        unmapped_char.append(f"{code}/{r.get('character_name') or '-'}")
    char_desc = None if char_id else f"{cat_name or '塑身'}品线出镜模特：越南本地女性，25-32 岁，微胖身形，居家场景"

    raw_sku = (r.get("related_product_code") or "").strip()
    sku = raw_sku if raw_sku in skus else None
    if not sku:
        no_prod.append(f"{code}/{raw_sku or '-'}")

    src_raw = (r.get("source") or "").strip()
    source = "AI生成" if src_raw.lower() in ("ai", "ai生成") else ("人工" if "人工" in src_raw else (src_raw or "人工"))

    created = r.get("created_at") or None

    stmts.append(f"""
INSERT INTO app.script (script_id,title,source,status,quality_score,category_code,sku,
  country_code,lang_code,char_id,char_desc,voice_code,styling,bgm_id,stress_words,ref_video_url,
  hook_type,speed,shot_count,created_at,is_deleted)
VALUES ({esc(sid)},{esc((r.get('title') or code).strip())},{esc(source)},'草稿',{quality},{esc(cat_code)},{esc(sku)},
  {esc(country)},{esc(lang)},{esc(char_id)},{esc(char_desc)},'','','','','',
  {esc(hook)},'1.0',{shot_count if shot_count else 'NULL'},{esc(created) if created else 'now()'},false)
ON CONFLICT (script_id) DO UPDATE SET
  title = EXCLUDED.title,
  source = EXCLUDED.source,
  category_code = EXCLUDED.category_code,
  sku = coalesce(EXCLUDED.sku, app.script.sku),
  country_code = EXCLUDED.country_code,
  lang_code = EXCLUDED.lang_code,
  char_id = coalesce(EXCLUDED.char_id, app.script.char_id),
  char_desc = coalesce(app.script.char_desc, EXCLUDED.char_desc),
  shot_count = coalesce(app.script.shot_count, EXCLUDED.shot_count),
  hook_type = EXCLUDED.hook_type,
  speed = coalesce(app.script.speed, '1.0'),
  is_deleted = false
WHERE app.script.script_id LIKE 'SC-LEGACY-%';
""")
    summary["seeded"] += 1

sql = "BEGIN;\n" + "\n".join(stmts) + "\nCOMMIT;\n"

if DRY:
    print("DRY RUN — 生成语句 %d 条，未执行" % len(stmts))
else:
    path = "/tmp/seed_legacy.sql"
    with open(path, "w", encoding="utf-8") as f:
        f.write(sql)
    r = subprocess.run(["docker", "exec", "-i", "qemay-db", "psql", "-U", "qemay", "-d", "qemay", "-v", "ON_ERROR_STOP=1", "-f", "-"],
                       stdin=open(path, "r", encoding="utf-8"), capture_output=True, text=True)
    if r.returncode != 0:
        print("FAIL:\n", r.stdout[-2000:], r.stderr[-3000:])
        sys.exit(1)
    print("SQL OK:", r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "")

print(json.dumps({
    "seeded": summary["seeded"],
    "unmapped_category": unmapped_cat,
    "hook_type_merged": hook_merged,
    "unmapped_char": unmapped_char,
    "no_product_match": no_prod,
    "bad_duration": bad_dur,
}, ensure_ascii=False, indent=2))
