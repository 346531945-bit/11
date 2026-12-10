const SHOT_TYPE_ZH_MAP: Record<string, string> = {
  'Trung cảnh': '中景',
  'Cận cảnh': '特写',
  'Đặc tả': '极特写',
  'Toàn cảnh': '全景',
  'Cận cảnh trên': '上半身特写',
  'Cận cảnh dưới': '下半身特写',
  'Gần': '近景',
  'Xa': '远景',
  'Cận cảnh mặt': '面部特写',
  'Cận cảnh sản phẩm': '产品特写',
  'Góc nghiêng': '斜角',
  'Góc nhìn từ trên xuống': '俯视',
  'Góc nhìn từ dưới lên': '仰视',
  'Quay quanh': '环绕',
  'Đi bộ': '行走镜头',
  'Chuyển cảnh': '转场',
};

export function translateShotType(shotType: string): string {
  if (!shotType) return '';
  for (const [vi, zh] of Object.entries(SHOT_TYPE_ZH_MAP)) {
    if (shotType.toLowerCase().startsWith(vi.toLowerCase())) {
      const rest = shotType.slice(vi.length);
      return rest ? `${vi} (${zh})${rest}` : `${vi} (${zh})`;
    }
  }
  return shotType;
}
