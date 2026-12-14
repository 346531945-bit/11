#!/usr/bin/env bash
# 自托管构建脚本（不依赖 @lark-apaas/fullstack-cli，不做依赖裁剪）
# 产物：dist/server（服务端）、dist/client（静态资源+assets）、dist/dist/client（index.html 模板）
set -euo pipefail

ROOT_DIR="$(pwd)"
DIST_DIR="$ROOT_DIR/dist"

echo "[1/5] 更新 openapi 代码（无平台时为空操作）"
npm run gen:openapi

echo "[2/5] 清理 dist"
rm -rf "$DIST_DIR"

echo "[3/5] 生成路由定义"
if [ -x "$ROOT_DIR/node_modules/.bin/generate-api-routes" ]; then
  "$ROOT_DIR/node_modules/.bin/generate-api-routes" --server-dir ./server --out-dir ./dist \
    || echo "   ⚠️ API 路由生成失败（不影响构建）"
else
  echo "   ⏭️ 跳过 API 路由生成"
fi
if [ -x "$ROOT_DIR/node_modules/.bin/generate-page-routes" ]; then
  "$ROOT_DIR/node_modules/.bin/generate-page-routes" --app-path ./client/src/app.tsx --out-dir ./dist \
    || echo "   ⚠️ 页面路由生成失败（不影响构建）"
else
  echo "   ⏭️ 跳过页面路由生成"
fi

echo "[4/5] 构建 server + client"
NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=3072}" npm run build:server &
SERVER_PID=$!
NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=3072}" npm run build:client &
CLIENT_PID=$!
SERVER_EXIT=0
CLIENT_EXIT=0
wait $SERVER_PID || SERVER_EXIT=$?
wait $CLIENT_PID || CLIENT_EXIT=$?
if [ $SERVER_EXIT -ne 0 ] || [ $CLIENT_EXIT -ne 0 ]; then
  echo "❌ 构建失败 server=$SERVER_EXIT client=$CLIENT_EXIT"
  exit 1
fi
echo "   ✅ server / client 构建完成"

echo "[5/5] 整理产物"
if [ -d "$DIST_DIR/client" ]; then
  mkdir -p "$DIST_DIR/dist/client"
  if [ -d "$ROOT_DIR/client/public" ]; then
    cp -R "$ROOT_DIR/client/public/." "$DIST_DIR/dist/client/"
  fi
  # vite 产物可能在 dist/client/client/ 下，递归找所有 html
  find "$DIST_DIR/client" -name "*.html" -exec mv {} "$DIST_DIR/dist/client/" \;
  rmdir "$DIST_DIR/client/client" 2>/dev/null || true
fi
rm -rf "$DIST_DIR/scripts" "$DIST_DIR/tsconfig.node.tsbuildinfo"
python3 "$ROOT_DIR/deploy/strip-tracking.py" "$DIST_DIR" || echo "   ⚠️ 埋点清理失败（不影响运行）"

echo "构建完成：$(du -sh "$DIST_DIR" | cut -f1)"
ls "$DIST_DIR"
ls "$DIST_DIR/dist/client"