/**
 * 《脚本生成模板 v3.0》唯一内容源（Single Source of Truth）。
 *
 * 页面渲染、复制提示词、下载 docx 全部从这里取，改口径只改这一处：
 *   - GET /api/v2/scripts/template       → 结构化 JSON（前端四段式页面）
 *   - GET /api/v2/scripts/template.docx  → 同一份内容生成的 docx
 *
 * v1 只读：不建表、不支持在线编辑。
 */

export interface TemplateItem {
  /** 中文名 */
  label: string;
  /** 落库字段名（无则留空） */
  field?: string;
  /** 写什么 / 取值要求 */
  rule: string;
  /** 好示例 */
  good?: string;
  /** 坏示例 / 禁止写法 */
  bad?: string;
}

export interface TemplateSection {
  key: string;
  title: string;
  /** 一句话说明 */
  intro: string;
  /** 有表格头才渲染成表（固定参数 / AI 输出用） */
  columns?: string[];
  items: TemplateItem[];
  /** 纯文本清单（硬规则 / 输入素材用） */
  bullets?: string[];
}

export const SCRIPT_TEMPLATE_VERSION = 'v3.0';

export const SCRIPT_TEMPLATE: {
  version: string;
  title: string;
  subtitle: string;
  sections: TemplateSection[];
  /** 用模板新建时预填的固定参数 */
  defaults: Record<string, string | number>;
} = {
  version: SCRIPT_TEMPLATE_VERSION,
  title: '脚本生成模板 v3.0',
  subtitle: 'AI 模型提示词骨架：第一段填固定参数，第二段按 15 个分镜字段输出，第三段为硬规则，第四段为输入素材。',
  defaults: {
    countryCode: 'vn',
    langCode: 'vi',
    speed: '1.0',
    shotCount: 4,
  },
  sections: [
    {
      key: 'fixed',
      title: '一、固定参数（生成前要定死的）',
      intro: '每次生成前先定死这 13 项，生成过程中不允许漂移；SKU 留空表示类目通用脚本。',
      columns: ['参数', '字段名', '取值要求'],
      items: [
        { label: '类目', field: 'category_code', rule: '取类目表编码，必须存在' },
        { label: 'SKU', field: 'sku', rule: '可空；空＝类目通用脚本' },
        { label: '国家', field: 'country_code', rule: '本条脚本服务的唯一国家' },
        { label: '语言', field: 'lang_code', rule: '该国目标语言；本地语言口播必须用该语言' },
        { label: '人物', field: 'char_id / char_desc', rule: '人物编号或人物描述，二者至少填一个；写库只存 char_id' },
        { label: '音色', field: 'voice_code', rule: '与人物默认音色不一致时以本字段为准' },
        { label: '语速', field: 'speed', rule: '0.9 / 1.0 / 1.1，默认 1.0' },
        { label: '重音词', field: 'stress_words', rule: '多个重音词用顿号分隔' },
        { label: '造型', field: 'styling', rule: '人物穿搭与造型描述' },
        { label: 'BGM', field: 'bgm_id', rule: '必须存在于 BGM 库（未软删）' },
        {
          label: '钩子类型',
          field: 'hook_type',
          rule: '短枚举：效果展示 / 痛点 / 对比 / 提问 / 场景代入 / 价格 / 反常识 / 数字 / 悬念 / 真人出镜 / 超现实奇幻 / 定格奇观 等，不带「开场」后缀',
        },
        { label: '目标镜数', field: '—（决定分镜行数）', rule: '目标 4 起，实际以分镜表为准；shot_count 由系统按分镜自动回写' },
        { label: '总时长', field: 'plan_duration', rule: '＝各镜 duration 之和，系统自动回写；目标 15–25 秒' },
      ],
    },
    {
      key: 'ai',
      title: '二、AI 输出（模型只回这 15 个字段）',
      intro: '15 个 AI 字段 = shot_no + 14 个内容字段；char_count 由系统按本地语言字符数自动计算，不在 AI 输出内。主表只回质量分说明。',
      columns: ['字段', '写什么', '好示例', '坏示例'],
      items: [
        { label: 'shot_no', rule: '镜号：从 1 起连续编号，不重复', good: '1、2、3、4', bad: '1、1、3；或 0、1、2' },
        { label: 'scene_name', rule: '场景名：简短地点名', good: '卧室梳妆台', bad: '一个女生在卧室对着梳妆台换衣服的长句' },
        { label: 'scene_desc', rule: '场景描述：一段话写清光线 / 时段 / 背景', good: '傍晚卧室，台灯暖光，背景为浅色窗帘与床沿', bad: '好看的房间，氛围温馨（缺光线、时段）' },
        { label: 'duration', rule: '单镜秒数：>0 且 ≤5', good: '4.0', bad: '6.0' },
        { label: 'shot_size', rule: '景别：特写 / 近景 / 中景 / 全景等', good: '近景', bad: '拍得清楚一点' },
        { label: 'camera', rule: '运镜：推 / 拉 / 摇 / 移 / 跟 / 固定等', good: '缓慢推近腰腹', bad: '随便动一下' },
        { label: 'transition', rule: '转场：硬切 / 叠化 / 匹配转场等', good: '硬切', bad: '转场好看点' },
        { label: 'visual_desc', rule: '画面描述：画面出现什么、产品结构与穿着状态', good: '肤色腰封正面三排钩扣与双拉合带，双手拉合束带', bad: '把产品拍漂亮（结构含糊）' },
        { label: 'action', rule: '动作：人物动作与台词动作', good: '侧身对镜，双手收紧束带后转身展示腰线', bad: '站着' },
        { label: 'voice_text_cn', rule: '中文口播母版，必填', good: '久坐腰侧一圈肉？这条腰封先帮你收住', bad: '留空；或只给本地语言' },
        { label: 'voice_text_local', rule: '本地语言口播，与中文母版同语义', good: '对应越南语译文', bad: '写成中文；或写成另一国语言' },
        { label: 'sticker_text', rule: '贴纸文字：单个关键词，不带价格，≤20 字，不含空格 / 逗号 / 顿号 / 斜杠', good: '收腰', bad: '仅 99 元，收腰、平腹' },
        { label: 'ref_need', rule: '参考图需求：需要的参考图 / 素材指向', good: '腰封三排钩扣特写参考图', bad: '无具体指向' },
        { label: 'sfx', rule: '音效：镜头音效', good: '布料摩擦声', bad: '好听的音乐（那是 BGM，不是 sfx）' },
        { label: 'post_intent', rule: '后期意图：后期处理意图', good: '腰线区域轻微提亮', bad: '随便调一下' },
      ],
    },
    {
      key: 'rules',
      title: '三、硬规则',
      intro: '以下 7 条为硬约束，违反任何一条即判定不合格，需重生成。',
      items: [],
      bullets: [
        '一脚本只服务一个国家：国家与本地语言绑定，不产出多语言版本、不留译文表。',
        '单镜 duration > 0 且 ≤ 5 秒，超 5 秒直接拦截。',
        '正式生成镜数 ≥ 4；分镜整表保存时非空才校验下限，清空允许。',
        'voice_text_cn 与 voice_text_local 必须同时给出，逐镜一一对应、语义一致；本地语言必须是 lang_code 对应的目标语言。',
        'sticker_text 为空或单个关键词：不含空格 / 逗号 / 顿号 / 斜杠，≤20 字，不带价格。',
        '不出现字幕、品牌、价格、Logo、水印或其他文字标识。',
        '产品结构按实拍资料还原，不得改款改色；不得出现孕肚，不得宣称医疗减肥或矫正。',
        '素材缺失时对应字段留空并在备注标明缺失项，不编造；总时长＝各镜 duration 之和。',
      ],
    },
    {
      key: 'inputs',
      title: '四、输入素材',
      intro: '生成前把这几类素材备齐，缺哪项就在备注里标出来。',
      items: [],
      bullets: [
        '产品五档卖点：卖点①核心 / ②功能 / ③对比 / ④细节 / ⑤场景，加目标人群与核心痛点。',
        '产品图片：实拍白底主图、三视图、细节特写图（对应 ref_need 指回具体图）。',
        '类目与国家语言：类目编码、目标国家、目标语言（三者决定口播与卖点口径）。',
        '人物三视图：char_id 对应三视图，或 char_desc 人物描述（微胖、非孕肚、年龄段写清）。',
        'BGM 候选：从 BGM 库挑 1 条（调性、时长、版权来源可用）。',
        '术语表 glossary：固定译法，命中即强制使用。',
        '参考视频：对标 / 复刻视频链接（可空）。',
      ],
    },
  ],
};

/** 把四段拼成可直接粘进模型的 prompt */
export function buildTemplatePrompt(): string {
  const lines: string[] = [];
  lines.push(`# ${SCRIPT_TEMPLATE.title}`);
  lines.push(SCRIPT_TEMPLATE.subtitle);
  lines.push('');
  for (const sec of SCRIPT_TEMPLATE.sections) {
    lines.push(`## ${sec.title}`);
    lines.push(sec.intro);
    if (sec.items.length > 0) {
      if (sec.columns && sec.columns.length >= 3) {
        for (const it of sec.items) {
          const parts = [it.label];
          if (it.field) parts.push(`(${it.field})`);
          parts.push(`：${it.rule}`);
          if (it.good) parts.push(`｜好示例：${it.good}`);
          if (it.bad) parts.push(`｜坏示例：${it.bad}`);
          lines.push(`- ${parts.join(' ')}`);
        }
      } else {
        for (const it of sec.items) lines.push(`- ${it.label}：${it.rule}`);
      }
    }
    if (sec.bullets && sec.bullets.length > 0) {
      for (const b of sec.bullets) lines.push(`- ${b}`);
    }
    lines.push('');
  }
  lines.push('## 输出格式');
  lines.push('严格按 JSON 输出，不要额外解释：');
  lines.push('{ "script": { "country_code": "", "lang_code": "", "char_id": "", "char_desc": "", "voice_code": "", "speed": "1.0", "stress_words": "", "styling": "", "bgm_id": "", "hook_type": "", "category_code": "", "sku": "", "quality_score": 5 }, "shots": [ { "shot_no": 1, "scene_name": "", "scene_desc": "", "duration": 0.0, "shot_size": "", "camera": "", "transition": "", "visual_desc": "", "action": "", "voice_text_cn": "", "voice_text_local": "", "sticker_text": "", "ref_need": "", "sfx": "", "post_intent": "" } ] }');
  return lines.join('\n');
}
