/**
 * 从 AI 模型返回的原始文本中提取 JSON 对象
 *
 * 解析策略（按优先级）：
 * 1. 直接 JSON.parse
 * 2. 提取 ```json ... ``` 代码块包裹的内容
 * 3. 提取第一个 { 到最后一个 } 之间的内容
 *
 * 全部失败时返回 null，不抛异常。
 */
export function extractJsonFromText(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    // 继续往下尝试
  }

  // 尝试提取 ```json ... ``` 包裹的内容
  const jsonBlock = trimmed.match(/```(?:json|javascript)?\s*([\s\S]*?)```/i);
  if (jsonBlock) {
    try {
      return JSON.parse(jsonBlock[1].trim()) as Record<string, unknown>;
    } catch {
      // 继续往下尝试
    }
  }

  // 尝试提取第一个 { 到最后一个 }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  return null;
}
