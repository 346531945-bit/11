# 全系统能力清单（AI 视频生产线）

> **版本**：v1.0
> **生成时间**：2026-11-25
> **App ID**：app_17gxvesq613
> **说明**：本文件从源码静态分析生成，标注"未实测"的接口未经过实际调用验证，仅供 Agent 工具契约编写参考。
> **零付费**：盘点过程未触发任何 AI 计费任务。

---

## 0. 总览统计表

| 模块 | 路由数 | 写操作数 | AI 调用点 | 批处理接口数 | 删除高危数 |
|---|---:|---:|---:|---:|---:|
| overview | 5 | 0 | 0 | 0 | 0 |
| products | 14 | 10 | 1 | 7 | 2 |
| categories | 7 | 4 | 1 | 0 | 1 |
| characters | 9 | 7 | 2 | 0 | 1 |
| scripts | 30 | 22 | 10 | 9 | 1 |
| consistency-check | 5 | 2 | 1 | 0 | 1 |
| flow-runs | 5 | 3 | 1 | 0 | 0 |
| video-tasks | 18 | 12 | 1 | 6 | 2 |
| final-videos | 14 | 10 | 2 | 0 | 1 |
| hook-tests | 16 | 11 | 2 | 1 | 2 |
| viral-recreation | 7 | 5 | 3 | 0 | 1 |
| creative-tracking | 18 | 13 | 2 | 4 | 2 |
| product-image-sets | 14 | 7 | 3 | 0 | 1 |
| prompt-templates | 8 | 4 | 0 | 0 | 1 |
| skills | 7 | 3 | 0 | 0 | 1 |
| api-configs | 12 | 7 | 2 | 0 | 1 |
| task-bindings | 4 | 1 | 1 | 0 | 0 |
| video-model-test | 5 | 2 | 1 | 0 | 0 |
| agent-console | **0（模块不完整）** | - | - | - | - |
| ai-service | 3 | 0 | 1 | 0 | 0 |
| errors | 8 | 4 | 0 | 0 | 1 |
| operation-logs | 1 | 1 | 0 | 0 | 0 |
| cost-stats | 9 | 1 | 0 | 0 | 0 |
| system-settings | 2 | 1 | 0 | 0 | 0 |
| permissions | 3 | 1 | 0 | 1 | 0 |
| role-manager | 9 | 6 | 0 | 1 | 2 |
| health | 1 | 0 | 0 | 0 | 0 |
| tts | 1 | 0 | 0 | 0 | 0 |
| view (SPA 兜底) | 1 | 0 | 0 | 0 | 0 |
| **合计** | **~233** | **~137** | **~34** | **~29** | **~22** |

> **注**：agent-console 模块仅有 service 文件，缺少 module.ts 和 controller，app.module.ts 中已注册但实际不可用；路由数为精确计数的 controller 路由（不含 view 的通配路由）。

---

## 1. 全部后端路由（按模块分组）

### 1.1 overview 总览

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/overview/stats | getStats | 首页统计概览 | read | 否 | 否 | - | OverviewStats（脚本数/视频数/成本等） | 登录 | 未实测 |
| GET | /api/overview/recent-tasks | getRecentTasks | 最近任务列表 | read | 否 | 否 | limit 等 | 任务列表 | 登录 | 未实测 |
| GET | /api/overview/providers | getProviders | 服务商状态列表 | read | 否 | 否 | - | items[] | 登录 | 未实测 |
| GET | /api/overview/summary | getSummary | 汇总统计 | read | 否 | 否 | 参数 | 汇总 | 登录 | 未实测 |
| GET | /api/overview/trends | getTrends | 趋势数据 | read | 否 | 否 | days | 序列数据 | 登录 | 未实测 |

**Service 动作**：全为只读聚合，幂等，无并发限制。

---

### 1.2 products 产品库

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/products | findAll | 产品列表（分页+筛选） | read | 否 | 否 | category, keyword, market, styleTags, page, pageSize | ListResponse | 登录 + read:Product | 未实测 |
| GET | /api/products/code/:code | findByCode | 按货号查产品 | read | 否 | 否 | - | 产品详情 | 登录 | 未实测 |
| GET | /api/products/:id | findOne | 产品详情 | read | 否 | 否 | - | 产品详情+refImages | 登录 | 未实测 |
| POST | /api/products | create | 新建产品 | write | 否 | 否 | CreateProductDto | 产品对象 | 登录 + create:Product | 未实测 |
| PATCH | /api/products/:id | update | 更新产品 | write | 否 | 否 | UpdateProductDto | 产品对象 | 登录 + update:Product | 未实测 |
| DELETE | /api/products/:id | remove | **[高风险] 删除产品** | delete | 否 | 是 | - | success | 登录 + delete:Product | 未实测 |
| POST | /api/products/ai-extract | aiExtract | AI 提炼产品信息（视觉） | write | 是 | 否 | refImages[] | 提炼结果 | 登录 | 未实测 |
| POST | /api/products/batch | batchCreate | **批量创建产品** | write | 否 | 是 | products[] | 统计（成功/失败数） | 登录 | 未实测 |
| POST | /api/products/import-from-url | importFromUrl | **ZIP 链接导入（含图片转存）** | write | 否 | 是 | zipUrl, brand, market, autoExtract | 导入统计 | 登录 | 未实测 |
| POST | /api/products/import-batch-with-transfer | importBatchWithTransfer | **批量导入+转存+可选 AI 提炼** | write | 是（autoExtract） | 是 | products[], autoExtract | 统计 | 登录 | 未实测 |
| POST | /api/products/batch-delete | batchRemove | **[高风险] 批量删除产品** | delete | 否 | 是 | ids[] | 删除数 | 登录 + delete:Product | 未实测 |
| POST | /api/products/batch-update-category | batchUpdateCategory | **批量改分类** | write | 否 | 否 | ids[], category | 更新数 | 登录 | 未实测 |
| POST | /api/products/batch-re-extract | batchReExtract | **批量重新提炼** | write | 是 | 是 | ids[] | 统计 | 登录 | 未实测 |
| POST | /api/products/batch-re-extract-async | batchReExtractAsync | **异步批量提炼** | write | 是 | 是 | ids[] | 任务对象 | 登录 | 未实测 |

**涉及表**：products、product_images（关联）

**Service 关键动作**：
| 动作 | 用途 | 幂等 | 并发限制 |
|---|---|---|---|
| findAll / findOne / findByCode | 查询 | 是 | 无 |
| create / update / remove | CRUD | 否 | 无 |
| batchCreate / batchRemove / batchUpdateCategory | 批量操作 | 否 | 无 |
| aiExtract / batchReExtract / triggerExtractAsync | AI 提炼 | 否 | 无 |
| importFromZipUrl / importBatchWithTransfer | 导入+转存 | 否 | 无 |

---

### 1.3 categories 产品类目

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/categories | findAll | 类目列表 | read | 否 | 否 | - | 列表 | 登录 | 未实测 |
| GET | /api/categories/all | findAllWithDetails | 全量类目（含详情） | read | 否 | 否 | - | 列表 | 登录 | 未实测 |
| GET | /api/categories/:id | findOne | 类目详情 | read | 否 | 否 | - | 类目 | 登录 | 未实测 |
| POST | /api/categories | create | 新建类目 | write | 否 | 否 | name, parentId, ... | 类目 | 登录 | 未实测 |
| PATCH | /api/categories/:id | update | 更新类目 | write | 否 | 否 | - | 类目 | 登录 | 未实测 |
| DELETE | /api/categories/:id | remove | **[高风险] 删除类目** | delete | 否 | 是 | - | success | 登录 | 未实测 |
| POST | /api/categories/recommend | recommend | AI 推荐类目 | write | 是 | 否 | productCode, description | 推荐结果 | 登录 | 未实测 |

---

### 1.4 characters 人物形象库

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/characters | findAll | 人物列表 | read | 否 | 否 | page, pageSize, keyword | 列表 | 登录 | 未实测 |
| GET | /api/characters/recommended | getRecommended | 推荐人物 | read | 否 | 否 | - | 列表 | 登录 | 未实测 |
| GET | /api/characters/:id | findOne | 人物详情 | read | 否 | 否 | - | 人物+三视图 | 登录 | 未实测 |
| POST | /api/characters | create | 新建人物 | write | 否 | 否 | CreateCharacterDto | 人物 | 登录 | 未实测 |
| PATCH | /api/characters/:id | update | 更新人物 | write | 否 | 否 | UpdateCharacterDto | 人物 | 登录 | 未实测 |
| DELETE | /api/characters/:id | remove | **[高风险] 删除人物** | delete | 否 | 是 | - | success | 登录 | 未实测 |
| POST | /api/characters/generate | generateCharacter | AI 生成人物（画像+图） | write | 是 | 是 | description, market | 人物 | 登录 | 未实测 |
| POST | /api/characters/:id/regenerate | regenerateViews | 重生成三视图 | write | 是 | 是 | - | 人物 | 登录 | 未实测 |
| PATCH | /api/characters/:id/recommend | toggleRecommend | 设为/取消推荐 | write | 否 | 否 | isRecommended | 人物 | 登录 | 未实测 |

**涉及表**：characters（含三视图 JSON 字段）

---

### 1.5 scripts 脚本库（最大模块）

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/scripts | findAll | 脚本列表 | read | 否 | 否 | category, market, quality, source, keyword, page, pageSize | ListResponse | 登录 + read:Script | 未实测 |
| GET | /api/scripts/categories | getCategories | 分类枚举 | read | 否 | 否 | - | items[] | 登录 | 未实测 |
| GET | /api/scripts/:id | findOne | 脚本详情 | read | 否 | 否 | - | 脚本+分镜+本地化 | 登录 + read:Script | 未实测 |
| POST | /api/scripts | create | 新建脚本 | write | 否 | 否 | CreateScriptDto | 脚本 | 登录 + create:Script | 未实测 |
| PATCH | /api/scripts/:id | update | 更新脚本 | write | 否 | 否 | UpdateScriptDto | 脚本 | 登录 + update:Script | 未实测 |
| DELETE | /api/scripts/:id | remove | **[高风险] 删除脚本** | delete | 否 | 是 | - | success | 登录 + delete:Script | 未实测 |
| POST | /api/scripts/match | matchScript | 语义匹配脚本 | read | 是 | 否 | productCode, market, characterId | 脚本+匹配理由 | 登录 | 未实测 |
| POST | /api/scripts/generate | generateScript | AI 生成脚本（含自动建档人物） | write | 是 | 是 | productId, additionalRequirements, characterId, market | 脚本 | 登录 + create:Script | 未实测 |
| POST | /api/scripts/batch-generate | batchGenerateScript | **按 productIds 批量生成** | write | 是 | 是 | productIds[], referenceVideoUrl, analysisStructure | 统计 | 登录 | 未实测 |
| POST | /api/scripts/batch-generate-scripts | batchGenerateScripts | **批量生成（指定人物/市场）** | write | 是 | 是 | productIds[], additionalRequirements, characterId, market | 统计 | 登录 | 未实测 |
| POST | /api/scripts/upload-video | uploadVideo | **上传参考视频文件** | write | 否 | 否 | file(mp4) | URL | 登录 | 未实测 |
| POST | /api/scripts/analyze-video | analyzeVideo | 视频结构分析（ASR+视觉） | read | 是 | 是 | videoUrl, videoFilePath | analysisStructure | 登录 | 未实测 |
| POST | /api/scripts/batch-from-video | batchFromVideo | **视频结构→批量脚本** | write | 是 | 是 | productIds[], analysisStructure, referenceVideoUrl | 统计 | 登录 | 未实测 |
| POST | /api/scripts/fill-chinese-translation | fillChineseTranslation | 补中文翻译（批量） | write | 是 | 否 | scriptIds[] | taskId | 登录 | 未实测 |
| GET | /api/scripts/fill-chinese-status/:taskId | getFillChineseStatus | 中文补全进度 | read | 否 | 否 | - | 进度 | 登录 | 未实测 |
| POST | /api/scripts/viral-recreation/start | startViralRecreation | 爆款复刻启动 | write | 是 | 是 | videoUrl, videoFilePath | 任务 | 登录 | 未实测 |
| GET | /api/scripts/viral-recreation/:id | getViralRecreation | 复刻任务详情 | read | 否 | 否 | - | 任务 | 登录 | 未实测 |
| POST | /api/scripts/batch-localize-vietnamese | batchLocalizeVietnamese | **批量越南语本地化** | write | 是 | 是 | scriptIds[], market | taskId | 登录 | 未实测 |
| GET | /api/scripts/batch-localize-status/:taskId | getBatchLocalizeStatus | 本地化进度 | read | 否 | 否 | - | 进度 | 登录 | 未实测 |
| POST | /api/scripts/batch-enrich | batchEnrich | **批量补充脚本字段** | write | 是 | 是 | scriptIds[] | taskId | 登录 | 未实测 |
| GET | /api/scripts/batch-enrich-status/:taskId | getBatchEnrichStatus | 补全进度 | read | 否 | 否 | - | 进度 | 登录 | 未实测 |
| POST | /api/scripts/batch-analyze-category | batchAnalyzeCategory | **批量分类分析** | write | 是 | 是 | scriptIds[] | taskId | 登录 | 未实测 |
| GET | /api/scripts/batch-analyze-category-status/:taskId | getBatchAnalyzeCategoryStatus | 分类进度 | read | 否 | 否 | - | 进度 | 登录 | 未实测 |
| POST | /api/scripts/fission | fission | 脚本裂变（变体生成） | write | 是 | 是 | scriptIds[], targetCategory, variantsPerScript, market, targetProductCode, variantDimensions[], dryRun | 裂变结果 | 登录 | 未实测 |
| POST | /api/scripts/publish-copy | generatePublishCopy | 生成发布文案 | read | 是 | 否 | scriptIds[], market | 文案列表 | 登录 | 未实测 |
| POST | /api/scripts/fit-list | fitList | 品类适配列表 | read | 是 | 否 | category, mainCategory, sellingPoints[], market, limit | 适配列表 | 登录 | 未实测 |
| POST | /api/scripts/:id/storyboard-image | generateStoryboardImage | 单镜分镜图生成 | write | 是 | 是 | shotIndex, productId, characterId, model, size | 图 URL | 登录 | 未实测 |
| POST | /api/scripts/:id/storyboard-batch | startStoryboardBatch | **批量分镜图生成** | write | 是 | 是 | shotNos[], productCode, characterId, model, size | taskId | 登录 | 未实测 |
| GET | /api/scripts/:id/storyboard-status | getStoryboardStatus | 分镜图进度 | read | 否 | 否 | - | 进度+URLs | 登录 | 未实测 |
| POST | /api/scripts/:id/tts | generateTts | 单镜配音生成 | write | 是 | 是 | scriptId, shotIndex, language, voice, model | 音频 URL | 登录 | 未实测 |
| POST | /api/scripts/:id/tts/batch | batchGenerateTts | **批量配音生成** | write | 是 | 是 | shotNos[], language, voice | 结果列表 | 登录 | 未实测 |

**Service 关键动作**：
| 动作 | 用途 | 幂等 | 并发限制 |
|---|---|---|---|
| findAll / findOne / getCategories / matchScript / fitList / generatePublishCopy | 查询/匹配/文案 | 是 | 无 |
| create / update / remove | CRUD | 否 | 无 |
| generateScript / autoCreateCharacter | 生成脚本+人物 | 否 | 无 |
| batchGenerateScriptsByProducts / batchGenerateScript | 批量生成脚本 | 否 | 无显式闸门 |
| uploadVideo / analyzeVideo / batchAdaptFromVideo | 视频上传/分析/改编 | 否 | 无 |
| startStoryboardGeneration / generateStoryboardImagesAsync | 批量分镜图 | 否 | 有（任务 map + 超时清理） |
| generateTtsAudio / batchGenerateTts | TTS 配音 | 否 | 无 |
| fillChineseTranslation / batchLocalizeToVietnamese / batchEnrich / batchAnalyzeCategory | 批量加工任务 | 是（覆盖同字段） | 有（任务 map + TTL 清理） |
| ScriptsFissionService.fission | 脚本裂变 | 否 | 无 |
| ProductMatcherService.matchProductsFromAnalysis | 产品匹配 | 是 | 无 |

---

### 1.6 consistency-check 一致性检查

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| POST | /api/consistency-check/run | runCheck | 触发一致性检查（多模态） | write | 是 | 是 | scriptCode, productCode, characterId, checkType (image/video) | 检查任务 | 登录 | 未实测 |
| GET | /api/consistency-check | list | 检查记录列表 | read | 否 | 否 | page, pageSize | 列表 | 登录 | 未实测 |
| GET | /api/consistency-check/latest/by-script/:scriptCode | getLatestByScript | 按脚本查最新检查 | read | 否 | 否 | - | 检查记录 | 登录 | 未实测 |
| GET | /api/consistency-check/:id | getById | 检查详情 | read | 否 | 否 | - | 四维评分+详情 | 登录 | 未实测 |
| DELETE | /api/consistency-check/:id | remove | **[高风险] 删除检查记录** | delete | 否 | 是 | - | success | 登录 | 未实测 |

---

### 1.7 flow-runs 制作流程（一键编排）

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/flow/runs | list | 运行列表 | read | 否 | 否 | page, pageSize, scriptId, status | 列表 | 登录 | 未实测 |
| GET | /api/flow/runs/:id | getDetail | 运行详情 | read | 否 | 否 | - | run + shots 详情 | 登录 | 未实测 |
| POST | /api/flow/runs | create | 一键编排（分镜视频+合成成片） | write | 是 | 是 | CreateFlowRunDto（脚本/产品/人物/市场/分辨率/剪辑参数等 30+ 字段） | run 对象 | 登录 | 未实测 |
| POST | /api/flow/runs/:id/cancel | cancel | 取消运行 | write | 否 | 是 | - | run 对象 | 登录 | 未实测 |
| POST | /api/flow/runs/:id/shots/:shotNo/retry | retryShot | 单镜重试 | write | 是 | 是 | - | shot 对象 | 登录 | 未实测 |

**Service 关键动作**：
| 动作 | 用途 | 幂等 | 并发限制 |
|---|---|---|---|
| create | 一键编排（含 paramsHash 去重） | 弱幂等（findExistingRun） | 有（分镜级并发控制） |
| list / getDetail | 查询 | 是 | 无 |
| retryShot | 单镜重试 | 否 | 无 |
| cancel | 取消 | 是 | 无 |

---

### 1.8 video-tasks 视频任务（核心模块）

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/video-tasks | list | 任务列表 | read | 否 | 否 | status, source, productCode, scriptCode, keyword, page, pageSize | ListResponse | 登录 + read:VideoTask | 未实测 |
| GET | /api/video-tasks/stats | stats | 统计数据 | read | 否 | 否 | - | VideoTaskStats | 登录 | 未实测 |
| GET | /api/video-tasks/models | getModels | 视频模型列表 | read | 否 | 否 | - | VideoModelsResponse | 登录 | 未实测 |
| GET | /api/video-tasks/models/:modelId/duration-tiers | getModelDurationTiers | 时长档位 | read | 否 | 否 | - | 档位配置 | 登录 | 未实测 |
| GET | /api/video-tasks/models/:modelId/duration-bounds | getModelDurationBounds | 时长上下限 | read | 否 | 否 | - | {min, max} | 登录 | 未实测 |
| GET | /api/video-tasks/sse | sse | 用户级 SSE 实时推送 | read | 否 | 否 | - | text/event-stream | 登录 | 未实测 |
| GET | /api/video-tasks/batch-status | batchStatus | **批量查询任务状态** | read | 否 | 否 | taskNos (csv) | BatchVideoTaskStatusResponse | 登录 | 未实测 |
| GET | /api/video-tasks/:id | detail | 任务详情 | read | 否 | 否 | - | 任务完整信息 | 登录 | 未实测 |
| GET | /api/video-tasks/:id/sse | sseProgress | 单任务进度 SSE | read | 否 | 否 | - | event-stream | 登录 | 未实测 |
| POST | /api/video-tasks | create | 提交视频生成任务（立即返回） | write | 是 | 是（扣费） | CreateVideoTaskDto（productId, scriptId, characterId, model, duration, resolution, aspectRatio, prompt, referenceImages[]等） | 任务对象 | 登录 + create:VideoTask | 未实测 |
| POST | /api/video-tasks/batch-create | batchCreate | **批量提交视频任务** | write | 是 | 是 | scriptIds[], productId, characterId, model, duration, resolution | 任务列表 | 登录 | 未实测 |
| POST | /api/video-tasks/estimate | estimate | 费用预估 | read | 否 | 否 | model, duration, resolution, aspectRatio | 预估积分 | 登录 | 未实测 |
| POST | /api/video-tasks/:id/refresh | refresh | 主动刷新状态（带锁） | write | 否 | 否 | - | 任务对象 | 登录 | 未实测 |
| POST | /api/video-tasks/:id/cancel | cancel | 取消任务 | write | 否 | 是 | - | 任务对象 | 登录 | 未实测 |
| POST | /api/video-tasks/:id/retry | retry | 重试（新建记录） | write | 是 | 是 | - | 新任务对象 | 登录 | 未实测 |
| POST | /api/video-tasks/batch-cancel | batchCancel | **批量取消** | write | 否 | 是 | ids[] | 统计 | 登录 | 未实测 |
| POST | /api/video-tasks/batch-retry | batchRetry | **批量重试** | write | 是 | 是 | ids[] | 新任务列表 | 登录 | 未实测 |
| POST | /api/video-tasks/batch-delete | batchRemove | **[高风险] 批量删除** | delete | 否 | 是 | ids[] | 删除数 | 登录 | 未实测 |
| DELETE | /api/video-tasks/:id | remove | **[高风险] 删除任务** | delete | 否 | 是 | - | 结果 | 登录 + delete:VideoTask | 未实测 |
| POST | /api/video-tasks/repair-presigned-urls | repairPresignedUrls | **批量修复签名 URL** | write | 否 | 否 | - | 统计 | 登录 | 未实测 |
| POST | /api/video-tasks/repair-external-media | repairExternalMedia | **批量转存外部媒体** | write | 否 | 是 | - | 统计 | 登录 | 未实测 |

**Service 关键动作**：
| 动作 | 用途 | 幂等 | 并发限制 |
|---|---|---|---|
| list / detail / stats / getModels / getVideoDurationTiers / estimate / batchStatusByTaskNos | 查询/预估 | 是 | 无 |
| create / batchCreateVideoTasks | 提交任务 | 否 | 无（独立轮询） |
| refresh / refreshTaskInternal | 拉取服务商状态 | 是 | 有（单 ID refreshLocks 防重） |
| persistVideoAssets / repairPresignedUrls / repairExternalMedia | 资产转存/修复 | 是 | 无 |
| cancel / batchCancel | 取消 | 是 | 无 |
| retry / batchRetry | 重试（插入新记录） | 否 | 无 |
| batchRemove / remove | 删除 | 否 | 无 |
| pollPendingTasks | 轮询 queued/processing | 是 | 无（依赖调度器） |
| tryFallbackOnFailure | 失败回退备选 | 不确定 | 无 |

---

### 1.9 final-videos 成片管理

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/final-videos | list | 成片列表 | read | 否 | 否 | status[], productCode, scriptCode, keyword, page, pageSize | 列表 | 登录 | 未实测 |
| GET | /api/final-videos/by-script/:scriptCode | getByScriptCode | 按脚本查成片 | read | 否 | 否 | - | 成片对象 | 登录 | 未实测 |
| GET | /api/final-videos/render-queue-status | getRenderQueueStatus | 渲染队列状态 | read | 否 | 否 | - | 队列信息 | 登录 | 未实测 |
| GET | /api/final-videos/:id | detail | 详情（预检+素材） | read | 否 | 否 | - | 成片+shotMaterials | 登录 | 未实测 |
| POST | /api/final-videos | create | 创建渲染任务（Remotion） | write | 是 | 是 | CreateFinalVideoDto（30+ 字段：scriptCode, resolution, bgm, 字幕, 转场, 调色, Ken Burns 等） | 成片对象 | 登录 | 未实测 |
| PATCH | /api/final-videos/:id/draft-config | updateDraftConfig | 改草稿配置 | write | 否 | 否 | UpdateFinalVideoDraftConfigDto | 成片对象 | 登录 | 未实测 |
| POST | /api/final-videos/:id/retry | retry | 重试渲染 | write | 是 | 是 | - | 成片对象 | 登录 | 未实测 |
| POST | /api/final-videos/:id/cancel | cancel | 取消渲染 | write | 否 | 是 | - | 成片对象 | 登录 | 未实测 |
| DELETE | /api/final-videos/:id | remove | **[高风险] 删除成片** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |
| GET | /api/final-videos/:id/cover | getCover | 封面图 | read | 否 | 否 | - | URL | 登录 | 未实测 |
| GET | /api/final-videos/:id/cover-frames | getCoverFrames | 候选封面帧 | read | 否 | 否 | - | 帧列表 | 登录 | 未实测 |
| POST | /api/final-videos/:id/generate-cover | generateCover | AI 生成封面 | write | 是 | 是 | - | 封面 URL | 登录 | 未实测 |
| POST | /api/final-videos/:id/upload-cover | uploadCover | **上传封面** | write | 否 | 否 | coverUrl | 封面信息 | 登录 | 未实测 |
| POST | /api/final-videos/:id/extract-cover-frames | extractCoverFrames | 抽封面帧 | write | 否 | 否 | - | 帧列表 | 登录 | 未实测 |
| POST | /api/final-videos/:id/select-cover-frame | selectCoverFrame | 选封面帧 | write | 否 | 否 | frameId | 封面 | 登录 | 未实测 |

**Service 关键动作**：
| 动作 | 用途 | 幂等 | 并发限制 |
|---|---|---|---|
| list / detail / getByScriptCode | 查询 | 是 | 无 |
| create / retry / cancel | 任务生命周期 | 否 | 有（渲染队列 enterRenderQueue） |
| remove | **[高风险] 删除** | 否 | 无 |
| tryAcquireTask / updateStatus / updateProgress / failTask / succeedTask | 状态机推进 | 是（CAS 抢占） | 有（单任务抢占+进度节流） |
| RendererService.processTask / cancelRender / precheck | Remotion 渲染主流程 | 否 | 有（队列+取消回调） |
| CoverService.generateCover / uploadCover | 封面生成/上传 | 否 | 无 |
| FrameExtractor.extractCoverFrames / selectCoverFrame | 抽帧/选帧 | 是（先删后插） | 无 |

---

### 1.10 hook-tests 开头脚本测试

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/hook-tests | list | 测试任务列表 | read | 否 | 否 | page, pageSize, status, productCode | 列表 | 登录 | 未实测 |
| GET | /api/hook-tests/:id | detail | 详情（步骤链+变体） | read | 否 | 否 | - | 详情+步骤+变体 | 登录 | 未实测 |
| POST | /api/hook-tests | create | 创建开头测试（Agent 6 阶段） | write | 是 | 是（扣费） | productCode, market, hookType, variantsCount, clipDuration, autoGenerateImage, autoGenerateVideo | 任务对象 | 登录 | 未实测 |
| POST | /api/hook-tests/:id/confirm-video | confirmVideo | 确认后提交视频生成 | write | 是 | 是 | variantIds[] | 任务对象 | 登录 | 未实测 |
| POST | /api/hook-tests/:id/retry | retryStep | 重试某阶段 | write | 是 | 是 | stepId | 任务对象 | 登录 | 未实测 |
| POST | /api/hook-tests/:id/save-script | saveScript | 存为正式脚本 | write | 否 | 否 | variantId, scriptCode, scriptName | 脚本对象 | 登录 | 未实测 |
| DELETE | /api/hook-tests/:id | remove | **[高风险] 删除测试** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |
| GET | /api/hook-tests/:id/reference-images | listReferenceImages | 参考图列表 | read | 否 | 否 | - | items[] | 登录 | 未实测 |
| POST | /api/hook-tests/:id/reference-images | addReferenceImage | 新增参考图 | write | 否 | 否 | AddRefImageDto | 图片项 | 登录 | 未实测 |
| POST | /api/hook-tests/:id/reference-images/batch | addReferenceImagesBatch | **批量新增参考图** | write | 否 | 否 | items[] | 图片列表 | 登录 | 未实测 |
| PATCH | /api/hook-tests/:id/reference-images/:imageId | updateReferenceImage | 更新参考图 | write | 否 | 否 | category, label, note, displayOrder | 图片项 | 登录 | 未实测 |
| POST | /api/hook-tests/:id/reference-images/reorder | reorderReferenceImages | 参考图排序 | write | 否 | 否 | orderedIds[] | 列表 | 登录 | 未实测 |
| DELETE | /api/hook-tests/:id/reference-images/:imageId | removeReferenceImage | **[高风险] 删除参考图** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |

---

### 1.11 viral-recreation 爆款复刻

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/viral-recreation | list | 复刻任务列表 | read | 否 | 否 | page, pageSize, status | 列表 | 登录 | 未实测 |
| GET | /api/viral-recreation/:id | findOne | 任务详情 | read | 否 | 否 | - | 任务+分析结构+匹配产品+脚本 | 登录 | 未实测 |
| POST | /api/viral-recreation | create | 创建复刻任务 | write | 否 | 是 | videoUrl, videoFilePath, duration, market | 任务对象 | 登录 | 未实测 |
| POST | /api/viral-recreation/:id/analyze | analyze | ASR + 结构分析 + 产品匹配 + 脚本（串行） | write | 是 | 是 | modelOverrides{asr, videoUnderstanding, scriptGeneration} | 任务对象 | 登录 | 未实测 |
| POST | /api/viral-recreation/:id/generate-script | generateScript | 生成脚本 | write | 是 | 是 | productId, market | 脚本 | 登录 | 未实测 |
| POST | /api/viral-recreation/:id/create-video | createVideoTask | 从脚本创建视频任务 | write | 是 | 是 | productId, resolution | 视频任务 | 登录 | 未实测 |
| DELETE | /api/viral-recreation/:id | remove | **[高风险] 删除任务** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |

---

### 1.12 creative-tracking 创意采集

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/creative-tracking/creators | listCreators | 博主列表 | read | 否 | 否 | page, pageSize, platform, isEnabled, keyword | 列表 | 登录 | 未实测 |
| GET | /api/creative-tracking/creators/:id | getCreator | 博主详情 | read | 否 | 否 | - | 博主 | 登录 | 未实测 |
| POST | /api/creative-tracking/creators | createCreator | 新建博主 | write | 否 | 否 | name, platform, profileUrl, accountType, contentFocus, priority, isEnabled, remark | 博主 | 登录 | 未实测 |
| PATCH | /api/creative-tracking/creators/:id | updateCreator | 更新博主 | write | 否 | 否 | UpdateCreatorBodyDto | 博主 | 登录 | 未实测 |
| PATCH | /api/creative-tracking/creators/:id/toggle | toggleCreator | 启停博主 | write | 否 | 否 | isEnabled | 博主 | 登录 | 未实测 |
| DELETE | /api/creative-tracking/creators/:id | deleteCreator | **[高风险] 删除博主** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |
| POST | /api/creative-tracking/creators/batch-upsert | batchUpsertCreators | **批量导入博主** | write | 否 | 是 | items[] | 统计 | 登录 | 未实测 |
| GET | /api/creative-tracking/videos | listVideos | 采集视频列表 | read | 否 | 否 | page, pageSize, creatorId, analysisStatus, scriptStatus, batchDate, keyword | 列表 | 登录 | 未实测 |
| GET | /api/creative-tracking/videos/:id | getVideo | 视频详情 | read | 否 | 否 | - | 视频+分析结构+匹配产品 | 登录 | 未实测 |
| POST | /api/creative-tracking/videos/import-urls | importVideosByUrl | **按 URL 批量导入视频** | write | 否 | 是 | urls[], creatorId, platform | 导入结果 | 登录 | 未实测 |
| POST | /api/creative-tracking/videos/upload | uploadVideo | **上传视频文件** | write | 否 | 是 | file, creatorId, duration | 视频记录 | 登录 | 未实测 |
| POST | /api/creative-tracking/upload-local | uploadLocalVideo | **本地路径登记** | write | 否 | 是 | 路径, duration | 视频记录 | 登录 | 未实测 |
| POST | /api/creative-tracking/videos/:id/analyze | analyzeVideo | 触发分析（ASR+结构+脚本） | write | 是 | 是 | modelOverrides | 任务状态 | 登录 | 未实测 |
| POST | /api/creative-tracking/videos/batch-analyze | batchAnalyze | **批量分析** | write | 是 | 是 | ids[], modelOverrides | 统计 | 登录 | 未实测 |
| POST | /api/creative-tracking/videos/:id/retry | retryVideo | 重试分析 | write | 是 | 是 | - | 状态 | 登录 | 未实测 |
| DELETE | /api/creative-tracking/videos/:id | deleteVideo | **[高风险] 删除视频** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |
| GET | /api/creative-tracking/runs | listRuns | 批次列表 | read | 否 | 否 | page, pageSize | 批次 | 登录 | 未实测 |
| GET | /api/creative-tracking/runs/:id | getRun | 批次详情 | read | 否 | 否 | - | 批次+结果 | 登录 | 未实测 |
| POST | /api/creative-tracking/runs/run-daily | runDaily | **触发每日采集批次** | write | 是 | 是 | - | 批次 | 登录 | 未实测 |

---

### 1.13 product-image-sets 产品套图

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/product-image-sets | findAll | 套图列表 | read | 否 | 否 | page, pageSize, status, productCode, market | 列表 | 登录 | 未实测 |
| GET | /api/product-image-sets/:id | findOne | 套图详情 | read | 否 | 否 | - | 套图+5张图 | 登录 | 未实测 |
| GET | /api/product-image-sets/templates/by-product/:productCode | getTemplatesByProduct | 产品适用模板 | read | 否 | 否 | - | 模板列表 | 登录 | 未实测 |
| GET | /api/product-image-sets/templates/by-category | getTemplatesByCategory | 按品类模板 | read | 否 | 否 | category, market | 模板列表 | 登录 | 未实测 |
| GET | /api/product-image-sets/templates/admin | getAdminTemplates | 后台模板管理 | read | 否 | 否 | - | 模板列表 | 登录 | 未实测 |
| GET | /api/product-image-sets/templates/:id/preview-prompt | previewPrompt | 预览 prompt | read | 否 | 否 | - | prompt 文本 | 登录 | 未实测 |
| POST | /api/product-image-sets/templates/preview | previewTemplate | prompt 渲染预览 | read | 是 | 否 | productCode, templateId, market, characterId | 预览图 URL | 登录 | 未实测 |
| PATCH | /api/product-image-sets/templates/:id | updateTemplate | 改模板 | write | 否 | 否 | UpdateTemplateDefDto | 模板 | 登录 | 未实测 |
| POST | /api/product-image-sets/templates/:id/reset | resetTemplate | 重置内置模板 | write | 否 | 是 | - | 模板 | 登录 | 未实测 |
| POST | /api/product-image-sets | create | 生成套图任务 | write | 是 | 是（扣费） | productCode, market, characterId, modelOverrides | 套图对象 | 登录 | 未实测 |
| POST | /api/product-image-sets/:id/items/:itemId/regenerate | regenerateItem | 单张重生成 | write | 是 | 是 | - | item 对象 | 登录 | 未实测 |
| POST | /api/product-image-sets/:id/regenerate | regenerateSet | 整组重生成（≤5次） | write | 是 | 是 | - | 套图对象 | 登录 | 未实测 |
| GET | /api/product-image-sets/:id/items/:itemId/download | downloadItem | **单张下载** | read | 否 | 否 | - | 文件/URL | 登录 | 未实测 |
| GET | /api/product-image-sets/:id/download-urls | getDownloadUrls | **整组下载 URL 列表** | read | 否 | 否 | - | URLs[] | 登录 | 未实测 |
| DELETE | /api/product-image-sets/:id | remove | **[高风险] 删除套图** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |

---

### 1.14 prompt-templates Prompt 模板

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/prompt-templates | list | 模板列表 | read | 否 | 否 | scene, market, category, productCode, isEnabled, page, pageSize, group | 列表 | 登录 | 未实测 |
| GET | /api/prompt-templates/:id | getById | 模板详情 | read | 否 | 否 | - | 模板 | 登录 | 未实测 |
| POST | /api/prompt-templates | create | 新建模板 | write | 否 | 否 | code, scene, templateKey, name, promptTemplate, negativePrompt, category, market, isEnabled | 模板 | 登录 | 未实测 |
| PATCH | /api/prompt-templates/:id | update | 更新模板 | write | 否 | 否 | UpdatePromptTemplateDto | 模板 | 登录 | 未实测 |
| DELETE | /api/prompt-templates/:id | remove | **[高风险] 删除模板** | delete | 否 | 是 | - | 结果 | 登录 | 未实测 |
| POST | /api/prompt-templates/:id/reset | reset | 重置为内置 | write | 否 | 是 | - | 模板 | 登录 | 未实测 |
| POST | /api/prompt-templates/preview | preview | 插值预览 | read | 否 | 否 | promptTemplate + 产品/人物/市场字段 | 渲染结果 | 登录 | 未实测 |

---

### 1.15 skills 技能库

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/skills | findAll | 技能列表 | read | 否 | 否 | page, pageSize, stage | 列表 | 登录 | 未实测 |
| GET | /api/skills/models | getModels | 按任务类型取模型 | read | 否 | 否 | taskType | ModelRegistryItem[] | 登录 | 未实测 |
| GET | /api/skills/model-catalog | getModelCatalog | 模型目录分组 | read | 否 | 否 | - | ModelGroupInfo[] | 登录 | 未实测 |
| GET | /api/skills/task-bindings | getTaskBindings | 任务绑定代理 | read | 否 | 否 | - | TaskBinding[] | 登录 | 未实测 |
| GET | /api/skills/:id | findOne | 技能详情 | read | 否 | 否 | - | 技能 | 登录 | 未实测 |
| POST | /api/skills | create | 新建技能 | write | 否 | 否 | seqNo, name, stage, description, selectedModel, modelOptions[], status | 技能 | 登录 | 未实测 |
| PATCH | /api/skills/:id | update | 更新技能 | write | 否 | 否 | UpdateSkillDto | 技能 | 登录 | 未实测 |
| DELETE | /api/skills/:id | remove | **[高风险] 删除技能** | delete | 否 | 是 | - | success | 登录 | 未实测 |

---

### 1.16 api-configs API 授权/服务商配置

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/api-configs | list | 服务商配置列表 | read | 否 | 否 | page, pageSize, isEnabled, capabilityType | 列表 | 登录 + read:ApiConfig | 未实测 |
| GET | /api/api-configs/:id | get | 服务商详情（密钥打码） | read | 否 | 否 | - | 配置（maskedKey） | 登录 + read:ApiConfig | 未实测 |
| GET | /api/api-configs/delete-check/:id | deleteCheck | 删除前引用检查 | read | 否 | 否 | - | 引用统计 | 登录 | 未实测 |
| GET | /api/api-configs/models | getModels | 获取模型列表 | read | 否 | 否 | providerConfigId, capability | 模型列表 | 登录 | 未实测 |
| GET | /api/api-configs/balance | getBalance | 余额查询 | read | 否 | 否 | providerConfigId | 余额 | 登录 | 未实测 |
| GET | /api/api-configs/video-status/:taskId | getVideoStatus | 视频任务状态探测 | read | 否 | 否 | providerConfigId, taskId | 状态 | 登录 | 未实测 |
| POST | /api/api-configs | create | 新建服务商配置 | write | 否 | 是 | name, providerType, baseUrl, apiKey, capabilityTypes[], authType, ... | 配置 | 登录 + create:ApiConfig | 未实测 |
| POST | /api/api-configs/test-connection | testConnection | 测试连接（真实调用） | write | 是 | 否 | providerConfigId, model | 测试结果 | 登录 | 未实测 |
| POST | /api/api-configs/test-tts | testTts | 测试 TTS（真实调用） | write | 是 | 否 | providerConfigId, voice, text | 音频 URL | 登录 | 未实测 |
| POST | /api/api-configs/refresh-models | refreshModels | 刷新模型列表 | write | 否 | 否 | providerConfigId, capability | 模型列表 | 登录 | 未实测 |
| POST | /api/api-configs/probe-video | probeVideo | 探测视频生成（计费） | write | 是 | 是 | providerConfigId, model, prompt, ratio | 视频任务 ID | 登录 | 未实测 |
| PATCH | /api/api-configs/:id | update | 更新配置 | write | 否 | 是 | UpdateApiConfigDto | 配置 | 登录 + update:ApiConfig | 未实测 |
| PATCH | /api/api-configs/:id/display-name | updateDisplayName | 更新显示名 | write | 否 | 否 | displayName | 配置 | 登录 | 未实测 |
| DELETE | /api/api-configs/:id | remove | **[高风险] 删除服务商** | delete | 否 | 是 | - | success | 登录 + delete:ApiConfig | 未实测 |

---

### 1.17 task-bindings 任务绑定

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/task-bindings | findAll | 全部任务绑定 | read | 否 | 否 | - | TaskBinding[] | 登录 | 未实测 |
| GET | /api/task-bindings/health/check | getHealthCheck | 绑定健康检查（探测主/备） | read | 是 | 否 | - | HealthCheck 结果 | 登录 | 未实测 |
| GET | /api/task-bindings/:taskType | findOne | 单任务绑定详情 | read | 否 | 否 | - | TaskBinding | 登录 | 未实测 |
| PATCH | /api/task-bindings/:taskType | update | 更新主/备模型配置 | write | 否 | 是 | primaryProviderId, primaryModel, fallbackProviders[], isEnabled | TaskBinding | 登录 | 未实测 |

---

### 1.18 video-model-test 视频模型测试

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/video-model-test | listBatches | 测试批次列表 | read | 否 | 否 | page, pageSize | 列表 | 登录 | 未实测 |
| GET | /api/video-model-test/:id | getBatch | 批次详情 | read | 否 | 否 | - | 批次+统计 | 登录 | 未实测 |
| GET | /api/video-model-test/:id/items | getBatchItems | 批次明细 | read | 否 | 否 | page, pageSize | items 列表 | 登录 | 未实测 |
| POST | /api/video-model-test | createBatch | 创建测试批次 | write | 否 | 是 | batchName, targetProviderConfigId, targetModel, totalCount, market, duration | 批次 | 登录 | 未实测 |
| POST | /api/video-model-test/:id/start | startBatch | 启动批次（串行+轮询） | write | 是 | 是（扣费） | - | 批次 | 登录 | 未实测 |

---

### 1.19 agent-console AI 指令台

> **状态：模块不完整**。仅有 `agent-console.service.ts`、`agent-intent.service.ts`、`agent-tools.ts`、`dto/`，**缺少 `agent-console.module.ts` 和 Controller 文件**，但 `app.module.ts` 已注册。当前不可用、无法编译。

预期接口（基于 service 文件结构推断）：
| Method | Path | 预期用途 | 读写 | AI计费 |
|---|---|---|---|---|
| POST | /api/agent-console/commands | 提交指令，dryRun 解析意图 | write | 是（意图解析走文本模型） |
| GET | /api/agent-console/runs/:id | 查询运行状态与结果 | read | 否 |
| POST | /api/agent-console/runs/:id/confirm | 确认执行计划 | write | 是（执行动作可能含生成） |
| POST | /api/agent-console/runs/:id/cancel | 取消运行 | write | 否 |
| GET | /api/agent-console/runs | 历史运行列表 | read | 否 |

---

### 1.20 ai-service AI 服务（统一层）

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/ai-service/models | getModels | 按任务类型取模型（统一入口） | read | 否 | 否 | taskType | 模型列表 | 登录 | 未实测 |
| GET | /api/ai-service/task-types | getTaskTypes | 任务类型清单 | read | 否 | 否 | - | taskType[] | 登录 | 未实测 |
| POST | /api/ai-service/image-params-test | testImageParams | 图片参数测试 | write | 是 | 是 | prompt, model, size | 图片 URL | **公开** | 未实测 |

---

### 1.21 errors 错误记忆库

| Method | Path | Handler | 用途 | 读写 | AI计费 | 需二次确认 | 主要入参 | 返回关键字段 | 鉴权 | 实测 |
|---|---|---|---|---|---|---|---|---|---|---|
| GET | /api/errors | findAll | 错误列表 | read | 否 | 否 | page, pageSize, type, provider, status | ListResponse | 登录 | 未实测 |
| GET | /api/errors/stats/summary | getStats | 错误统计 | read | 否 | 否 | - | 统计对象 | 登录 | 未实测 |
| GET | /api/errors/providers/list | getProviderOptions | 服务商选项 | read | 否 | 否 | - | items[] | 登录 | 未实测 |
| GET | /api/errors/unresolved | getUnresolved | 未解决错误 | read | 否 | 否 | 参数 | 列表 | 登录 | 未实测 |
| GET | /api/errors/:id | findOne | 错误详情 | read | 否 | 否 | - | ErrorRecord | 登录 | 未实测 |
| POST | /api/errors | create | 新建错误记录 | write | 否 | 否 | code, type, description, relatedProduct, ... | 记录 | 登录 | 未实测 |
| PATCH | /api/errors/:id | update | 更新错误 | write | 否 | 否 | UpdateErrorDto | 记录 | 登录 | 未实测 |
| PATCH | /api/errors/:id/resolve | resolve | 标记已解决 | write | 否 | 否 | resolvedNote | 记录 | 登录 | 未实测 |
| DELETE | /api/errors/:id | remove | **[高风险] 删除错误** | delete | 否 | 是 | - | success | 登录 | 未实测 |

---

### 1.22 其他模块（精简）

**operation-logs 操作日志**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/operation-logs | 操作日志列表（模块/动作/状态/关键词/日期范围） | read | 登录 |

**cost-stats 计费统计**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/cost-stats/overview | 成本概览 | read | 登录 |
| GET | /api/cost-stats/trend | 成本趋势 | read | 登录 |
| GET | /api/cost-stats/video-tasks | 视频任务成本明细 | read | 登录 |
| GET | /api/cost-stats/provider-detail | 服务商成本明细 | read | 登录 |
| GET | /api/cost-stats/ref-breakdown | 推荐来源拆解 | read | 登录 |
| GET | /api/cost-stats/product-breakdown | 产品成本拆解 | read | 登录 |
| GET | /api/cost-stats/budget | 预算设置 | read | 登录 |
| GET | /api/cost-stats/budget-status | 预算状态 | read | 登录 |
| POST | /api/cost-stats/budget | 更新预算 | write | 登录 |

**system-settings 系统设置**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/system-settings | 全部系统设置 | read | 登录 |
| PUT | /api/system-settings/:key | 更新单键设置（upsert，幂等） | write | 登录 |

**permissions 权限点**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/permissions | 权限点列表 | read | 登录 |
| GET | /api/permissions/role-mappings | 角色-权限映射 | read | 登录 |
| POST | /api/permissions/role-mappings/batch | 批量改角色权限（事务） | write | 登录 + manage:Permission |

**role-manager 角色管理**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/role_manager/roles | 角色列表 | read | 登录 |
| GET | /api/role_manager/roles/:bizID | 角色详情 | read | 登录 |
| POST | /api/role_manager/roles | 新建角色 | write | 登录 |
| PUT | /api/role_manager/roles/:bizID | 更新角色 | write | 登录 |
| DELETE | /api/role_manager/roles/:bizID | **[高风险] 删除角色** | delete | 登录 |
| GET | /api/role_manager/roles/:bizID/members | 成员列表 | read | 登录 |
| POST | /api/role_manager/roles/:bizID/members | 添加成员 | write | 登录 |
| POST | /api/role_manager/roles/:bizID/members/batch_remove | 批量移除成员 | write | 登录 |
| DELETE | /api/role_manager/roles/:bizID/members | **[高风险] 清空成员** | delete | 登录 |
| POST | /api/role_manager/search | 搜索成员 | read | 登录 |

**health 健康检查**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/health | 健康检查（含 DB 探测） | read | **公开** |

**tts 音色**
| Method | Path | 用途 | 读写 | 鉴权 |
|---|---|---|---|---|
| GET | /api/tts/voices | TTS 音色列表（按市场） | read | 登录 |

---

## 2. 全部 Service 公共动作

### 2.1 任务型 Service（含状态机）

| 模块 | 核心动作 | 写库 | 幂等性 | 并发限制 | 备注 |
|---|---|---|---|---|---|
| video-tasks | create | 是 | 否 | 无 | 独立任务，立即返回 |
| video-tasks | refresh / refreshTaskInternal | 是 | 是 | 有（refreshLocks 单 ID 锁） | 拉取服务商状态 |
| video-tasks | cancel / batchCancel | 是 | 是 | 无 | 取消任务 |
| video-tasks | retry / batchRetry | 是 | 否 | 无 | 新建记录重试 |
| video-tasks | batchRemove / remove | 是 | 否 | 无 | **高风险** |
| final-videos | create / retry | 是 | 否 | 有（渲染队列） | Remotion 渲染 |
| final-videos | cancel | 是 | 是 | 有 | 取消渲染 |
| final-videos | tryAcquireTask / updateStatus / succeedTask / failTask | 是 | 是（CAS 抢占） | 有（单任务抢占） | 状态机推进 |
| flow-runs | create | 是 | 弱（paramsHash 去重） | 有（分镜并发控制） | 一键编排 |
| flow-runs | cancel | 是 | 是 | 无 | 取消运行 |
| hook-tests | create | 是 | 否 | 无 | Agent 6 阶段开头测试 |
| hook-tests | confirmVideo | 是 | 由状态位控制 | 无 | 确认后提交视频 |
| viral-recreation | analyze | 是 | 否 | 无 | ASR+结构+匹配+脚本串行 |
| creative-tracking | analyzeVideo / batchAnalyze | 是 | 否 | 无 | fire-and-forget |
| creative-tracking | runDaily | 是 | 是（按 run_date 唯一） | 无 | 每日采集批次 |
| product-image-sets | create / regenerateItem / regenerateSet | 是 | 否 | 无 | 整组限 5 次重试 |
| scripts | generateScript | 是 | 否 | 无 | 单脚本生成 |
| scripts | startStoryboardGeneration | 是 | 否 | 有（任务 map + 超时清理） | 批量分镜图 |
| scripts | fillChineseTranslation / batchLocalize / batchEnrich / batchAnalyzeCategory | 是 | 是（覆盖同字段） | 有（任务 map + TTL） | 批量加工任务 |
| scripts | fission | 是 | 否 | 无 | 脚本裂变 |
| video-model-test | startBatch | 是 | 否 | 有（串行提交） | 视频模型对比测试 |

### 2.2 CRUD 型 Service（标准增删改查）

| 模块 | 动作文档 | 幂等关键点 | 删除风险 |
|---|---|---|---|
| products | create / update / remove / batchCreate / batchRemove / batchUpdateCategory | remove 前 checkProductReferences 引用检查 | **P0**（批量删除） |
| categories | create / update / remove | - | P1 |
| characters | create / update / remove / toggleRecommend | - | P1 |
| scripts | create / update / remove | - | **P0** |
| skills | create / update / remove | - | P1 |
| prompt-templates | create / update / remove / resetToBuiltin | seedBuiltinIfEmpty 幂等种子 | P1 |
| errors | create / update / resolve / remove | recordError 累加 occurrence | P2 |
| api-configs | create / update / remove | 密钥加密存储，返回 masked_key | **P0**（影响全链路） |
| system-settings | updateSetting | upsert 幂等 | P2 |
| operation-logs | create | 非幂等（流水记录） | 无删除接口 |

### 2.3 纯查询 / 计算型 Service

| 模块 | 动作 | 说明 |
|---|---|---|
| overview | getStats / getRecentTasks / getProviders / getTrends / getSummary | 聚合统计，幂等只读 |
| scripts | matchScript / fitList / generatePublishCopy / extractSellingKeywords | AI 读操作，计算密集 |
| scripts | ProductMatcherService.matchProductsFromAnalysis | 产品匹配打分，幂等 |
| cost-stats | 全部 get* 方法 | 成本聚合查询 |
| skills | findAll / findOne / getModels / getModelCatalog / getTaskBindings | 模型信息读取 |
| task-bindings | findAll / findByTaskType / getHealthCheck | 绑定配置读取 |

---

## 3. 全部 AI 调用点

### 3.1 AI 调用全量表（按 taskType 分组）

> AI 调用全部收敛于 **UnifiedAiService** 的 6 个统一方法：
> `callChat`（文本）、`callImageGeneration`（图片）、`callVideoUnderstanding`（视觉/视频理解）、`callAsr`（语音识别）、`callTts`（语音合成）、`callVideoGeneration`（视频生成）
> 模型全部动态绑定自 `task_bindings` 表，主模型失败自动回退备选。

| taskType | 能力类型 | 入口链路（一级→二级→环节） | 主模型来源 | 计费 | 典型耗时 | 所在文件 | 实测 |
|---|---|---|---|---|---|---|---|
| **script_generation** | text | 脚本库→生成脚本 / 爆款复刻→脚本生成 / 创意采集→脚本生成 / 开头测试→brainwriting | task_bindings 动态绑定 | 是 | 10-30s | scripts.service.ts / viral-recreation.service.ts / hook-tests.service.ts | 未实测 |
| **text** | text | 开头测试→scoring 评分 / 错误记忆→shouldSkipModel / 脚本→fitList 品类适配 | task_bindings 动态绑定 | 是 | 5-15s | hook-tests.service.ts / errors.service.ts / scripts-category-fit.service.ts | 未实测 |
| **product_extract** | vision | 产品库→AI 提炼产品信息 / 批量导入→autoExtract | task_bindings 动态绑定 | 是 | 10-30s | products.service.ts | 未实测 |
| **image_generation** | image_generation | 分镜图生成 / 套图生成 / 人物形象生成 / 开头测试 image_generation / 一致性检查 用不到 / 封面生成 | task_bindings 动态绑定 | 是 | 30-120s | scripts.service.ts / product-image-sets.service.ts / characters.service.ts / hook-tests.service.ts / final-videos-cover.service.ts | 未实测 |
| **video_understanding** | video_understanding | 一致性检查（视频级）/ 爆款复刻→结构分析 / 创意采集→视觉分析 / video-analysis 模块 | task_bindings 动态绑定 | 是 | 30-120s | consistency-check.service.ts / viral-recreation.service.ts / video-structure-analyzer.service.ts | 未实测 |
| **image_understanding** | vision | 一致性检查（图片级） / 开头测试 image_review | task_bindings 动态绑定 | 是 | 10-30s | consistency-check.service.ts / hook-tests.service.ts | 未实测 |
| **video_generation** | video_generation | 视频任务提交 / 批量视频任务 / 爆款复刻出片 / flow-runs 分镜视频 / 开头测试 confirm-video / video-model-test | task_bindings 动态绑定 | 是（最贵） | 10-30 分钟 | video-tasks.service.ts / viral-recreation.service.ts / flow-runs.service.ts / hook-tests.service.ts / video-model-test.service.ts | 未实测 |
| **tts** | tts | 分镜配音 / 批量配音 / final-videos 渲染（走 Remotion 内联） | task_bindings 动态绑定 | 是 | 5-20s/条 | scripts.service.ts | 未实测 |
| **asr** | asr | 爆款复刻 ASR / 创意采集 ASR / video-analysis ASR | task_bindings 动态绑定 | 是 | 视频时长×1.5 | viral-recreation.service.ts / creative-tracking.service.ts / video-structure-analyzer.service.ts | 未实测 |
| **character_generation** | text + image | 人物形象自动建档（文本描述→图片） | script_generation + image_generation | 是 | 60-120s | characters.service.ts / scripts.service.ts（autoCreateCharacter） | 未实测 |
| **storyboard** | image | 分镜图批量生成（scripts 模块内） | 走 image_generation 能力 | 是 | 30-120s/镜 | scripts.service.ts（generateStoryboardImagesAsync） | 未实测 |
| **localization** | text | 越南语本地化 / 中文翻译补全 | 走 text 能力 | 是 | 10-30s/条 | scripts.service.ts（batchLocalizeToVietnamese / fillChineseTranslation） | 未实测 |
| **script_fission** | text | 脚本裂变变体生成 | 走 text 能力 | 是 | 30-60s/变体 | scripts-fission.service.ts | 未实测 |
| **text_agent_intent** | text | AI 指令台→意图解析 | task_bindings（新增行，默认 gpt-6.1-sol） | 是 | 3-10s | agent-intent.service.ts | 未实测 |

### 3.2 详细调用点清单（37 个实际调用点）

| # | 调用位置 | taskType | 能力 | 方法 | 触发场景 |
|---:|---|---|---|---|---|
| 1 | scripts.service.ts → generateScript | script_generation | text | callChat | 按产品生成脚本 |
| 2 | scripts.service.ts → matchScript | script_generation | text | callChat | 语义匹配脚本 |
| 3 | scripts.service.ts → generateStoryboardImage | image_generation | image | callImageGeneration | 单镜分镜图 |
| 4 | scripts.service.ts → generateTtsAudio | tts | audio | callTts | 单镜配音 |
| 5 | scripts.service.ts → analyzeVideo | video_understanding + asr | multi | callVideoUnderstanding + callAsr | 视频结构分析 |
| 6 | scripts.service.ts → batchGenerateScriptsByProducts | script_generation | text | callChat | 批量生成脚本 |
| 7 | scripts.service.ts → batchAdaptFromVideo | script_generation | text | callChat | 视频改编批量脚本 |
| 8 | scripts.service.ts → fillChineseTranslation | text | text | callChat | 补中文翻译 |
| 9 | scripts.service.ts → batchLocalizeToVietnamese | text | text | callChat | 越南语本地化 |
| 10 | scripts.service.ts → startBatchEnrich | text | text | callChat | 批量补充字段 |
| 11 | scripts.service.ts → startBatchAnalyzeCategory | text | text | callChat | 批量分类分析 |
| 12 | scripts-fission.service.ts → fission | script_generation | text | callChat | 脚本裂变 |
| 13 | scripts-category-fit.service.ts → analyzeAndSave | text | text | callChat | 品类分析 |
| 14 | scripts.service.ts → generatePublishCopy | text | text | callChat | 发布文案生成 |
| 15 | scripts.service.ts → fitList | text | text | callChat | 品类适配列表 |
| 16 | products.service.ts → aiExtractProduct | product_extract | vision | callVideoUnderstanding | 产品信息提炼 |
| 17 | products.service.ts → triggerExtractAsync | product_extract | vision | callVideoUnderstanding | 批量提炼 |
| 18 | characters.service.ts → generateCharacterWithImages | character_generation | text + image | callChat + callImageGeneration | 人物形象生成 |
| 19 | characters.service.ts → regenerateThreeViews | image_generation | image | callImageGeneration | 三视图重生成 |
| 20 | video-tasks.service.ts → create / submitVideoTask | video_generation | video | callVideoGeneration | 提交视频任务 |
| 21 | video-tasks.service.ts → tryFallbackOnFailure | video_generation | video | callVideoGeneration | 失败回退备选 |
| 22 | consistency-check.service.ts → runImageCheck | image_understanding | vision | callVideoUnderstanding | 图片级一致性 |
| 23 | consistency-check.service.ts → runVideoCheck | video_understanding | vision | callVideoUnderstanding | 视频级一致性 |
| 24 | hook-tests.service.ts → understandStage | script_generation | text | callChat | 开头测试-理解 |
| 25 | hook-tests.service.ts → brainwritingStage | script_generation | text | callChat | 开头测试-构思 |
| 26 | hook-tests.service.ts → scoringStage | text | text | callChat | 开头测试-评分 |
| 27 | hook-tests.service.ts → imageGenerationStage | image_generation | image | callImageGeneration | 开头测试-生图 |
| 28 | hook-tests.service.ts → imageReviewStage | image_understanding | vision | callVideoUnderstanding | 开头测试-图审 |
| 29 | viral-recreation.service.ts → runFullAnalysis | asr + video_understanding + script_generation | multi | 多方法串联 | 爆款复刻全流程 |
| 30 | creative-tracking.service.ts → triggerAnalyze | asr + video_understanding + script_generation | multi | 多方法串联 | 创意采集分析 |
| 31 | product-image-sets.service.ts → generateAllImages | image_generation | image | callImageGeneration | 套图生成（5张） |
| 32 | product-image-sets.service.ts → regenerateItem | image_generation | image | callImageGeneration | 单张重生成 |
| 33 | final-videos-cover.service.ts → generateCover | image_generation | image | callImageGeneration | AI 生成封面 |
| 34 | video-model-test.service.ts → submitBatchSerially | video_generation | video | callVideoGeneration | 模型对比测试 |
| 35 | agent-intent.service.ts → parseIntent | text_agent_intent | text | callChat | 指令意图解析 |
| 36 | api-configs.controller → testConnection | text | text | callChat | 服务商连通性测试 |
| 37 | api-configs.controller → probeVideo | video_generation | video | callVideoGeneration | 视频能力探测 |

---

## 4. 全部前端页面与路由

### 4.1 导航结构总览

| 一级分组 | 页面名称 | 路由 path | 权限码 | 主要写操作 | 计费风险 |
|---|---|---|---|---|---|
| （无分组） | 总览 | `/overview` | read:Overview | 无 | - |
| （无分组） | 产品库 | `/products` | read:Product | 新增/编辑/删除/批量删除/批量改类目/AI提炼/上传参考图/新增类目 | 低（AI提炼） |
| （无分组） | 脚本库 | `/scripts` | read:Script | 新增/编辑/删除/AI生成/批量生成/批量越南语/上传视频/生成分镜图/生成TTS | 高 |
| （无分组） | 人物形象库 | `/characters` | read:Character | 上传/创建/编辑/AI生成人物/重生成三视图/推荐切换/删除 | 中 |
| AI视频剪辑 | 制作视频 | `/flow` | read:VideoProduction | 生成脚本/生成分镜图/提交分镜视频/一致性检查/合成成片/取消/重试 | **最高** |
| AI视频剪辑 | 成片管理 | `/final-videos` | read:FinalVideo | 合成成片/重试/取消/删除/生成封面/上传封面/选封面帧 | 高 |
| AI视频剪辑 | 一致性检查 | `/consistency` | read:VideoProduction | 开始检查/删除记录 | 中 |
| AI工具箱 | **AI 指令台** | `/agent-console` | read:VideoProduction | 提交指令/确认执行/取消运行 | **最高**（确认后） |
| AI工具箱 | 脚本测试 | `/hook-tests` | read:HookTest | 创建测试/确认生成视频/重试/保存脚本/上传删除参考图/删除任务 | 高 |
| AI工具箱 | 任务管理 | `/task-management` | read:VideoProduction | 批量取消/批量重试/批量删除/删除单任务 | 中（重试计费） |
| AI工具箱 | 爆款复刻视频 | `/viral-recreation` | read:VideoProduction | 上传视频/一键分析/生成脚本/一键出片/删除 | 高 |
| AI工具箱 | 创意采集 | `/creative-tracking` | read:VideoProduction | 新增/批量导入博主/启停/删除/导入视频URL/上传/单条&批量分析/运行每日批次 | 中高 |
| AI工具箱 | 产品主图套图 | `/product-image-sets` | read:Product | 生成套图/单张重生成/整组重生成/删除/模板编辑重置 | 中 |
| AI工具箱 | Prompt模板 | `/prompt-templates` | read:ApiConfig | 新增/编辑/删除/重置/预览 | - |
| AI工具箱 | 视频模型测试 | `/video-model-test` | read:Overview（未配置） | 创建批次/启动批次（真实扣费） | **高** |
| 系统设置 | 技能库 | `/skills` | read:Skill | 新增/编辑/删除/去配置跳转 | - |
| 系统设置 | 错误记忆库 | `/errors` | read:Error | 新增/编辑/删除/标记已解决 | - |
| 系统设置 | 账号与权限 | `/accounts` | manage:Permission | 编辑角色-权限映射 | - |
| 系统设置 | 角色管理 | `/roles` | manage:Permission | 新建/编辑/删除角色/添加/移除/清空成员 | - |
| 系统设置 | 模型配置 | `/model-config` | read:ApiConfig | 保存任务绑定/测试连接 | 低（测试连接） |
| 系统设置 | API授权 | `/api` | read:ApiConfig | 新增/编辑/删除服务商/测试连接/测试TTS/刷新模型/探测视频/保存绑定 | 中（探测视频计费） |
| 系统设置 | 操作日志 | `/logs` | read:OperationLog | 无（只读） | - |
| 系统设置 | 计费设置 | `/settings` | read:ApiConfig | 保存计费单价 | - |

### 4.2 前端 API 模块对应表

| 前端模块文件 | 对应后端 Controller | 主要方法数 |
|---|---|---:|
| overview.ts | overview | 5 |
| products.ts | products | 14 |
| categories.ts | categories | 7 |
| characters.ts | characters | 9 |
| scripts.ts | scripts | 30+ |
| consistency-check.ts | consistency-check | 5 |
| flow-runs.ts | flow-runs | 5 |
| video-tasks.ts | video-tasks | 18 |
| final-videos.ts | final-videos | 14 |
| hook-tests.ts | hook-tests | 12 |
| viral-recreation.ts | viral-recreation | 7 |
| creative-tracking.ts | creative-tracking | 18 |
| product-image-sets.ts | product-image-sets | 14 |
| prompt-templates.ts | prompt-templates | 7 |
| skills.ts | skills | 8 |
| api-configs.ts | api-configs | 13 |
| task-bindings.ts | task-bindings | 4 |
| video-model-test.ts | video-model-test | 5 |
| agent-console.ts | agent-console（缺失） | 5（预期） |
| errors.ts | errors | 9 |
| operation-logs.ts | operation-logs | 1 |
| cost-stats.ts | cost-stats | 9 |
| system-settings.ts | system-settings | 2 |
| permissions.ts | permissions | 3 |
| role-manager.ts | role-manager | 9 |
| tts.ts | tts | 1 |

---

## 5. 批处理接口全清单

> 这类接口最适合封装为 Agent 工具。按风险等级排序。

### 5.1 高风险批处理（写库 + 可能扣费 + 不可逆）

| 接口 | 模块 | 方法 | 批量粒度 | 计费 | 幂等 | 风险等级 |
|---|---|---|---|---|---|---|
| `/api/video-tasks/batch-create` | video-tasks | POST | scriptIds[] | **是** | 否 | **P0** |
| `/api/video-tasks/batch-retry` | video-tasks | POST | ids[] | **是** | 否 | **P0** |
| `/api/video-tasks/batch-delete` | video-tasks | POST | ids[] | 否 | 否 | **P0** |
| `/api/scripts/batch-generate` | scripts | POST | productIds[] | **是** | 否 | **P0** |
| `/api/scripts/batch-generate-scripts` | scripts | POST | productIds[] | **是** | 否 | **P0** |
| `/api/scripts/batch-from-video` | scripts | POST | productIds[] | **是** | 否 | **P0** |
| `/api/scripts/batch-localize-vietnamese` | scripts | POST | scriptIds[] | **是** | 是（覆盖） | P1 |
| `/api/scripts/batch-enrich` | scripts | POST | scriptIds[] | **是** | 是（覆盖） | P1 |
| `/api/scripts/batch-analyze-category` | scripts | POST | scriptIds[] | **是** | 是（覆盖） | P1 |
| `/api/scripts/:id/storyboard-batch` | scripts | POST | shotNos[] | **是** | 否 | P1 |
| `/api/scripts/:id/tts/batch` | scripts | POST | shotNos[] | **是** | 否 | P1 |
| `/api/creative-tracking/videos/batch-analyze` | creative-tracking | POST | ids[] | **是** | 否 | **P0** |
| `/api/products/batch-re-extract` | products | POST | ids[] | **是** | 否 | P1 |
| `/api/products/batch-re-extract-async` | products | POST | ids[] | **是** | 否 | P1 |

### 5.2 中风险批处理（写库，不计费）

| 接口 | 模块 | 方法 | 批量粒度 | 幂等 | 风险等级 |
|---|---|---|---|---|---|
| `/api/products/batch-create` | products | POST | products[] | 否 | P1 |
| `/api/products/batch-delete` | products | POST | ids[] | 否 | **P0** |
| `/api/products/batch-update-category` | products | POST | ids[] | 否 | P1 |
| `/api/products/import-from-url` | products | POST | ZIP+多产品 | 否 | P1 |
| `/api/products/import-batch-with-transfer` | products | POST | products[] | 否 | P1 |
| `/api/video-tasks/batch-cancel` | video-tasks | POST | ids[] | 是 | P2 |
| `/api/video-tasks/repair-presigned-urls` | video-tasks | POST | 全表 | 是 | P2 |
| `/api/video-tasks/repair-external-media` | video-tasks | POST | 全表 | 否 | P1 |
| `/api/creative-tracking/creators/batch-upsert` | creative-tracking | POST | items[] | 否 | P1 |
| `/api/creative-tracking/videos/import-urls` | creative-tracking | POST | urls[] | 否 | P1 |
| `/api/permissions/role-mappings/batch` | permissions | POST | role + add/remove ids | 否 | P1 |
| `/api/role_manager/roles/:id/members/batch_remove` | role-manager | POST | userIds[] | 否 | P1 |

### 5.3 批量查询 / 下载（只读）

| 接口 | 模块 | 方法 | 批量粒度 | 风险等级 |
|---|---|---|---|---|
| `/api/video-tasks/batch-status` | video-tasks | GET | taskNos (csv) | P2 |
| `/api/product-image-sets/:id/download-urls` | product-image-sets | GET | 整组（5张） | P2 |

---

## 6. 写库接口与表风险等级

### 6.1 删除类高危入口全清单（建议二次确认）

共约 **22 处删除入口**，按风险等级分级：

**P0 — 业务核心数据，删除后影响广泛**

| # | 接口 | 涉及表 | 级联影响 | 当前是否有确认 |
|---:|---|---|---|---|
| 1 | DELETE `/api/products/:id` | products + product_images | 脚本、视频任务、套图引用丢失 | 无（前端有对话框） |
| 2 | POST `/api/products/batch-delete` | products + product_images | 同上，批量 | 无 |
| 3 | DELETE `/api/scripts/:id` | scripts + script_shots | 视频任务、成片、分镜图引用丢失 | 无（前端有对话框） |
| 4 | DELETE `/api/video-tasks/:id` | video_tasks | 成片素材引用丢失 | 无 |
| 5 | POST `/api/video-tasks/batch-delete` | video_tasks | 同上，批量 | 无 |
| 6 | DELETE `/api/api-configs/:id` | api_configs | 所有 AI 调用链路中断 | 有（delete-check 预检） |
| 7 | DELETE `/api/characters/:id` | characters | 引用该人物的脚本/任务失效 | 无 |
| 8 | DELETE `/api/viral-recreation/:id` | viral_recreation_tasks | 关联脚本不受影响 | 无 |

**P1 — 配置或衍生数据**

| # | 接口 | 涉及表 | 级联影响 |
|---:|---|---|---|
| 9 | DELETE `/api/final-videos/:id` | final_videos | 成片记录删除（云存储文件可能残留） |
| 10 | DELETE `/api/categories/:id` | categories | 产品分类字段变空 |
| 11 | DELETE `/api/consistency-check/:id` | consistency_checks | 检查记录删除 |
| 12 | DELETE `/api/skills/:id` | skills | 技能记录删除 |
| 13 | DELETE `/api/prompt-templates/:id` | prompt_templates | 模板删除，引用处降级内置 |
| 14 | DELETE `/api/hook-tests/:id` | hook_tests + hook_test_steps + hook_variants | 开头测试删除 |
| 15 | DELETE `/api/hook-tests/:id/reference-images/:imageId` | hook_test_reference_images | 单张参考图删除 |
| 16 | DELETE `/api/creative-tracking/creators/:id` | creator_accounts | 关联视频可能悬空 |
| 17 | DELETE `/api/creative-tracking/videos/:id` | creative_videos | 采集视频删除 |
| 18 | DELETE `/api/product-image-sets/:id` | product_image_sets + items | 套图删除（云文件残留） |
| 19 | DELETE `/api/errors/:id` | error_records | 错误记忆删除 |
| 20 | DELETE `/api/role_manager/roles/:bizID` | （platform 侧） | 角色删除，成员权限失效 |
| 21 | DELETE `/api/role_manager/roles/:bizID/members` | （platform 侧） | 清空角色成员 |

**P2 — 日志/设置**

| # | 接口 | 涉及表 | 级联影响 |
|---:|---|---|---|
| 22 | DELETE `/api/prompt-templates/:id`（用户自建） | prompt_templates | 可重建 |

### 6.2 数据库表清单（约 40+ 张）

| 表名 | 模块 | 用途 | 写入口数 |
|---|---|---|---:|
| products | products | 产品主表 | 10+ |
| product_images | products | 产品图片 | 5+ |
| categories | categories | 产品类目 | 4 |
| characters | characters | 人物形象 | 7 |
| scripts | scripts | 脚本主表 | 20+ |
| script_shots | scripts | 脚本分镜 | 10+ |
| video_tasks | video-tasks | 视频生成任务 | 12+ |
| final_videos | final-videos | 成片任务 | 10+ |
| hook_tests | hook-tests | 开头测试 | 8 |
| hook_test_steps | hook-tests | 测试步骤链 | 4 |
| hook_variants | hook-tests | 变体结果 | 4 |
| viral_recreation_tasks | viral-recreation | 爆款复刻任务 | 5 |
| creator_accounts | creative-tracking | 博主账号 | 6 |
| creative_videos | creative-tracking | 采集视频 | 8 |
| creative_tracking_runs | creative-tracking | 采集批次 | 3 |
| product_image_sets | product-image-sets | 套图任务 | 7 |
| product_image_set_items | product-image-sets | 套图子项 | 5 |
| prompt_templates | prompt-templates | Prompt 模板 | 4 |
| skills | skills | 技能库 | 3 |
| api_configs | api-configs | 服务商配置 | 7 |
| task_bindings | task-bindings | 任务模型绑定 | 1 |
| consistency_checks | consistency-check | 一致性检查记录 | 2 |
| error_records | errors | 错误记忆 | 4 |
| operation_logs | operation-logs | 操作日志 | 1 |
| system_settings | system-settings | 系统设置 | 1 |
| flow_runs | flow-runs | 一键编排运行 | 3 |
| video_model_test_batches | video-model-test | 测试批次 | 2 |
| video_model_test_items | video-model-test | 测试明细 | 1 |
| permissions | permissions | 权限点 | 1 |
| role_mappings | permissions | 角色-权限映射 | 1 |
| cost_budgets | cost-stats | 预算设置 | 1 |
| agent_runs | agent-console | Agent 运行记录 | 0（模块未完成） |
| agent_run_steps | agent-console | Agent 步骤 | 0（模块未完成） |

---

## 7. 鉴权方式与公网入口

### 7.1 当前鉴权机制

| 鉴层级 | 机制 | 适用范围 |
|---|---|---|
| 平台级会话 | Cookie + CSRF Token（suda-csrf-token） | 全部 `/api/*` 浏览器请求 |
| 登录态校验 | `@NeedLogin()` 装饰器 | 除 health/view/ai-service/image-params-test 外的全部 Controller |
| 角色权限 | `@Can(action, subject)` RBAC 装饰器 + platform authz | 主要 CRUD 资源（products/scripts/video-tasks/api-configs 等） |
| 当前用户 | `req.userContext.userId` 注入 | 全部登录态接口 |
| RLS 行级安全 | Postgres RLS policy（authenticated / anon 角色） | 数据库层面的用户数据隔离 |

### 7.2 公网入口状态

| 入口类型 | 状态 | 说明 |
|---|---|---|
| 浏览器 Web 页面 | ✅ 有 | 发布后通过平台域名访问，走平台登录 |
| OpenAPI 对外开放接口 | ❌ 无 | 未发现 `/openapi/*` 路由，无对外 API Key 机制 |
| Webhook 回调 | ❌ 无 | 无 webhook 接收端点 |
| API Key 鉴权 | ❌ 无 | api_configs 表存储的是**第三方服务商密钥**（调用外部 AI 用），不是给外部调用本系统用的 |
| MCP Server | ❌ 无 | 未发现 `server/mcp/` 目录或 MCP 相关注册 |
| SSE 推送 | ✅ 有 | `/api/video-tasks/sse`（用户级，需登录） |
| 内部服务间调用 | ⚠️ 部分 | 平台侧 authz / contacts 等走内部 SDK |

### 7.3 可公开访问的接口（白名单）

| 接口 | 方法 | 用途 |
|---|---|---|
| `/api/health` | GET | 健康检查 |
| `/api/ai-service/image-params-test` | POST | 图片参数测试（公开测试端点） |
| `/*`（view 兜底） | GET | SPA 页面渲染 |

---

## 8. Agent 化缺失能力清单

> 本系统当前面向内部 Web 界面设计，若要开放给外部 Agent（如豆包 / WorkBuddy）调用，以下能力为必需但当前缺失：

### 8.1 鉴权层（P0 — 阻塞性）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **对外 API Key 机制** | P0 | 系统无 API Key 鉴权入口，外部 Agent 无法调用 | 新增 `/openapi/*` 路由 + API Key 表 + 鉴权中间件，或使用平台 openapi-guide 能力 |
| **细粒度权限控制** | P0 | 当前 RBAC 为粗粒度（read/create/update/delete + 资源），Agent 调用需要更细的点位（如"可调用视频生成但不可删除脚本"） | 在 permissions 表中新增 Agent 专属权限点 |
| **调用方身份追踪** | P0 | 当前只有 userId，无法区分是哪个 Agent / 哪个外部系统发起 | 扩展 userContext 或新增 api_key_id 审计字段 |
| **速率限制 / 配额** | P1 | 无 API 级限流，外部调用可能刷爆配额或产生巨额费用 | 加 rate-limit 中间件 + 按 API Key 配额 |

### 8.2 幂等性与可靠性（P0）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **统一幂等键** | P0 | 各模块幂等策略不统一（有的状态位、有的 paramsHash、有的完全不幂等），Agent 重试会重复扣费 | 全局 `Idempotency-Key` header 中间件 + 幂等记录表 |
| **任务回调 Webhook** | P1 | 长时任务（视频生成、渲染）完成后只能前端轮询/SSE，外部 Agent 无法被动接收结果 | 新增 webhook 配置表 + 任务完成时回调 |
| **统一任务 ID 体系** | P1 | 各模块任务 ID 独立（video_task.id / final_video.id / flow_run.id 等），Agent 不易追踪 | 统一 task_no 前缀或加 correlation_id |

### 8.3 接口结构（P1）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **标准化错误响应** | P1 | 各模块异常处理风格有差异，全局 Error Filter 结构已统一但字段完备性待核验 | 对齐 openapi-guide 的错误响应规范 |
| **统一分页格式** | P1 | 多数用 ListResponse{items,total,page,pageSize}，但部分模块格式可能不一致 | 在 shared 中定义统一分页类型 |
| **批量状态查询接口不全** | P1 | 仅 video-tasks 有 batch-status，脚本/套图/成片缺少批量查询 | 各模块补 batch-status 接口 |

### 8.4 工具层（P1）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **Agent 指令台模块** | P0 | agent-console 模块不完整（缺 module.ts、controller），无法作为 Agent 入口 | 完成 agent-console 模块开发，作为统一入口 |
| **意图槽位解析** | P0 | 自然语言→结构化参数的解析能力（agent-intent.service 已有雏形） | 完善 text_agent_intent taskType 的模型绑定与工具注册 |
| **工具注册表** | P1 | agent-tools.ts 有雏形，但所有原子动作需对齐 Service 签名 | 规范化 tool schema（name/description/input_schema/output_schema） |
| **执行引擎状态追踪** | P1 | agent_runs / agent_run_steps 表需创建并接入所有 Service 动作 | 统一执行引擎 + 步骤落库 |

### 8.5 成本与安全护栏（P0）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **单次调用成本上限** | P0 | 批量生成接口（如 batch-create 100 条视频）无数量上限，可能产生巨额费用 | 为每个 Agent 工具设置默认数量上限 + 超限拒绝 |
| **高危操作二次确认** | P0 | 删除/批量/扣费类接口在 Web 端有对话框，但 API 调用无确认机制 | needConfirm 标记 + 两步提交（create → confirm） |
| **成本预估返回** | P1 | 仅 video-tasks 有 estimate 接口，其他模块（脚本/套图/批量）无 | 各模块补 cost estimate 方法 |
| **审计日志完整性** | P1 | operation-logs 已存在，但覆盖度未知，Agent 调用需完整审计 | 确保所有写操作经过 OperationLogInterceptor |

### 8.6 多轮对话与上下文（P2）

| 缺失能力 | 重要性 | 说明 | 建议方案 |
|---|---|---|---|
| **多轮修正指令** | P2 | 当前 agent-intent 为单轮解析（一次输入→一个计划），不支持"再多加2条""把市场换成泰国"等修正 | 扩展 plan 状态为可编辑 + diff 更新 |
| **上下文记忆** | P2 | Agent 调用无会话上下文，每次请求独立 | 新增 session 机制（可选） |
| **流式响应** | P2 | 长任务执行过程 Agent 侧只能轮询，无 SSE/stream | 统一 SSE 端点输出执行进度 |

---

## 附录 A：接口速查索引（按功能场景）

### A.1 「做一张图」场景
1. 查产品：`GET /api/products/code/:code`
2. （可选）查人物：`GET /api/characters/recommended`
3. 生成套图：`POST /api/product-image-sets` → 异步任务
4. 查结果：`GET /api/product-image-sets/:id`
5. 下载：`GET /api/product-image-sets/:id/download-urls`

### A.2 「做一条视频」场景
1. 查/匹配脚本：`POST /api/scripts/match` 或 `POST /api/scripts/generate`
2. 提交视频任务：`POST /api/video-tasks`
3. 查状态：`GET /api/video-tasks/:id` 或 SSE `/api/video-tasks/:id/sse`
4. 合成成片：`POST /api/final-videos`
5. 查成片：`GET /api/final-videos/:id`

### A.3 「抓视频转脚本」场景
1. 创建复刻任务：`POST /api/viral-recreation`
2. 触发分析：`POST /api/viral-recreation/:id/analyze`
3. 查结果：`GET /api/viral-recreation/:id`（含 analysis_structure + matched_products）
4. 生成脚本：`POST /api/viral-recreation/:id/generate-script`
5. 直接出片：`POST /api/viral-recreation/:id/create-video`

### A.4 「批量操作」场景
- 批量生成脚本：`POST /api/scripts/batch-generate-scripts`
- 批量提交视频：`POST /api/video-tasks/batch-create`
- 批量导入产品：`POST /api/products/import-batch-with-transfer`
- 批量越南语本地化：`POST /api/scripts/batch-localize-vietnamese`
- 批量取消视频任务：`POST /api/video-tasks/batch-cancel`

---

**文档结束**

> 本文件由静态代码分析生成，所有接口均标注"未实测"。实际调用时请以 API 真实返回为准。
