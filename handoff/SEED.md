# 种子数据说明

本文档说明数据库初始化时需要预置的种子数据，以及如何初始化。

---

## 一、种子数据列表

### 1. categories（类目表）
**数量**：6~10 条，其中 3 条内置

| name | is_builtin | 说明 |
|---|---|---|
| 切割工具 | true | 内置，不可删除 |
| 水管配件 | true | 内置，不可删除 |
| 其他 | true | 内置，不可删除 |
| 塑身衣 | false | 自建示例 |
| 塑腰 | false | 自建示例 |
| 美妆 | false | 可根据需要增减 |
| 家居用品 | false | 可根据需要增减 |

### 2. skills（技能库表）
**数量**：12 条，按阶段分组

| seq_no | name | stage | description | selected_model | model_options | status |
|---|---|---|---|---|---|---|
| 1 | 产品图像分析 | 入库/选产品 | 上传产品图自动提取产品信息 | 豆包视觉理解 Pro | ["豆包视觉理解 Pro", "qwen3-vl-plus"] | connected |
| 2 | 脚本生成引擎 | 匹配脚本/生成脚本 | 根据产品信息自动生成多语言脚本 | 豆包 Pro 1.5 | ["豆包 Pro 1.5", "gpt-4.1"] | connected |
| 3 | 爆款视频拆解 | 脚本库扩充 | 输入竞品视频分析脚本结构 | 豆包视频理解 | ["豆包视频理解"] | pending |
| 4 | 人物定妆生成 | 第3步 人物定妆 | 根据产品+市场自动生成人物形象 | Seedream 4.0 | ["Seedream 4.0", "gpt-image-2.5-flare"] | connected |
| 5 | 分镜图生成 | 第4步 分镜图 | 逐镜生成可视化分镜图 | Seedream 5.0 | ["Seedream 5.0", "gpt-image-2.5-flare"] | connected |
| 6 | 分镜自校验 | 第4步 分镜图 | 自动检查分镜图产品/人物一致性 | 豆包视觉理解 Pro | ["豆包视觉理解 Pro"] | connected |
| 7 | 分镜视频生成 | 第6步 分镜视频 | 根据分镜图生成单镜头视频 | Seedance 2.5 | ["Seedance 2.5", "SD-特价"] | connected |
| 8 | 视频一致性校验 | 第7步 自动校验 | 检查相邻镜头人物/场景一致性 | 豆包视觉理解 Pro | ["豆包视觉理解 Pro"] | connected |
| 9 | 自动剪辑合成 | 第8步 剪辑合成 | 多段视频拼接+字幕+配音+BGM | FFmpeg 本地 | ["FFmpeg 本地"] | pending |
| 10 | 错误记忆写入 | 第7步 自动校验 | 发现生产错误自动写入错误记忆库 | 规则引擎内置 | ["规则引擎内置"] | builtin |
| 11 | 多语言配音 | 第8步 剪辑合成 | 根据旁白文案生成多语言配音 | 豆包 TTS | ["豆包 TTS"] | connected |
| 12 | 字幕安全区检测 | 第7步 自动校验 | 检测字幕是否超出安全区域 | 豆包视觉理解 | ["豆包视觉理解"] | connected |

### 3. errors（错误记忆库表）
**数量**：4~10 条示例数据

| code | type | description | related_product | occurrence_count | scope |
|---|---|---|---|---|---|
| ERR-001 | product_structure | 切割刃口方向画反，应朝左 | TOOL-001 | 5 | global |
| ERR-002 | product_structure | 工具手柄防滑纹理画得太光滑 | TOOL-001 | 3 | global |
| ERR-003 | character_deformity | 戴手套的手指数目不对，多指 | TOOL-001 | 2 | global |
| ERR-005 | character_deformity | 人物面部左右不对称 | 全部工具类 | 2 | global |
| ERR-007 | scene_mismatch | 工作台太干净，不符合越南工地真实感 | 全部工具类 | 1 | 仅越南市场 |
| ERR-011 | action_unreasonable | 切割动作方向反了，应该从右往左切 | TOOL-001 | 3 | global |

### 4. api_configs（API 服务商配置表）
**数量**：2 条启用 + 2 条停用/待绑定

> 注意：`api_key` 字段请从环境变量注入，不要在种子数据里写明文密钥

| platform | provider_type | capability_types | base_url | auth_type | model_source | is_enabled | is_builtin |
|---|---|---|---|---|---|---|---|
| 智颖AI | provider_a | {video_generation, video_editing} | https://zhiyingai.xyz/v1 | bearer | auto | true | false |
| 智增增 | provider_b | {text, vision, image_generation, video_understanding} | https://api.zhizengzeng.com/v1 | bearer | auto | true | false |
| Creatok | provider_b | {image_generation} | ... | bearer | custom | false | false |
| h3 | provider_b | {video_generation} | ... | bearer | custom | false | false |

### 5. task_bindings（任务绑定表）
**数量**：6 条（6 种任务类型）

| task_type | primary_model | fallback 数量 | is_enabled |
|---|---|---|---|
| script_generation | doubao-seed-2-1-pro-260915 | 2 | true |
| product_extract | qwen3-vl-plus | 1 | true |
| image_generation | gpt-image-2.5-flare | 4 | true |
| video_understanding | hunyuan-turbos-vision-video-20250728 | 0 | true |
| video_generation | SD-特价 | 2 | true |
| video_editing | SD-特价 | 2 | true |

> 注意：`primary_provider_id` 和 `fallback_providers[].providerId` 需要根据实际 api_configs 记录的 uuid 填写。

### 6. products（产品表）
**数量**：至少 1 条示例数据

建议预置 1~2 个产品用于演示和测试。
产品的 ref_images 使用占位图 URL 或示例图 URL。

### 7. scripts（脚本表）
**数量**：5 条示例脚本

建议预置不同类目、不同市场的脚本样本：
- 工具类 - 泰语
- 工具类 - 英语
- 塑身衣 - 泰语
- 美妆类 - 英语
- 水管配件 - 越南语

---

## 二、初始化方式

### 方式 A：手动 SQL 执行
1. 确保数据库已创建且连接正常
2. 执行 DDL 建表（使用 drizzle-kit push 或手动 SQL）
3. 依次执行种子数据 SQL：
   ```
   psql $DATABASE_URL -f handoff/seed/01_categories.sql
   psql $DATABASE_URL -f handoff/seed/02_skills.sql
   psql $DATABASE_URL -f handoff/seed/03_errors.sql
   psql $DATABASE_URL -f handoff/seed/04_api_configs.sql
   psql $DATABASE_URL -f handoff/seed/05_task_bindings.sql
   psql $DATABASE_URL -f handoff/seed/06_products.sql
   psql $DATABASE_URL -f handoff/seed/07_scripts.sql
   ```

### 方式 B：NestJS 启动时自动 seed
1. 启动时检测 `SEED_ENABLED=true`
2. 在 `onApplicationBootstrap` 钩子中检查目标表是否为空
3. 空表则插入默认数据
4. 适合开发环境快速上手

### 方式 C：使用 CLI 命令
```bash
npm run seed            # 播种全部种子数据
npm run seed:products   # 仅播种产品
npm run seed:reset      # 清空并重新播种
```

---

## 三、注意事项

1. **API Key 安全**：种子数据中的 api_key 字段使用占位符或环境变量替换，不要提交真实密钥
2. **UUID 关联**：task_bindings 的 primary_provider_id 和 fallback_providers[].providerId 依赖 api_configs 的真实 uuid，播种顺序要先种 api_configs 再种 task_bindings
3. **幂等性**：种子脚本应支持幂等执行（ON CONFLICT DO NOTHING），避免重复执行报错
4. **用户字段**：`_created_by` / `operator` 等 user_profile 类型字段，在本地简化为 varchar 后可填固定 admin 字符串
5. **时间字段**：`_created_at` / `_updated_at` 使用 DEFAULT CURRENT_TIMESTAMP，种子数据可不填
