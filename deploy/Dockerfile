# 淮安齐美 AI 电商生产线工作台 —— 自托管镜像
# 构建：docker compose -f deploy/docker-compose.yml build
FROM node:22-bookworm AS builder

WORKDIR /app

ENV NPM_CONFIG_REGISTRY=https://registry.npmmirror.com \
    npm_config_registry=https://registry.npmmirror.com \
    NODE_OPTIONS=--max-old-space-size=3072

# 依赖层单独缓存（package-lock 里有过期内网地址，必须 replace-registry-host）
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --replace-registry-host=always

COPY . .

# 路由生成器（原平台 preset 间接依赖，公共 registry 可安装）
RUN npm i --no-save --ignore-scripts --no-audit --no-fund --replace-registry-host=always \
      @lark-apaas/devtool-kits || echo "devtool-kits 安装失败，继续（路由定义将为空）"

# 全量构建：server + client + 产物整理 + 依赖裁剪
RUN only_frontend_change=false bash scripts/build_local.sh

FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=3000 \
    TZ=Asia/Shanghai

WORKDIR /app
COPY --from=builder /app/dist /app/dist

WORKDIR /app/dist
EXPOSE 3000
CMD ["node", "server/main.js"]