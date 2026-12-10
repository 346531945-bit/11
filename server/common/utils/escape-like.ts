export function escapeLikePattern(keyword: string): string {
  return keyword.replace(/%/g, '\\%').replace(/_/g, '\\_');
}

export function buildIlikePattern(keyword: string): string {
  return `%${escapeLikePattern(keyword)}%`;
}
