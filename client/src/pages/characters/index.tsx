import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Upload, Trash2, RefreshCw, Search, X, AlertCircle, Loader2 } from 'lucide-react';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import PageHeader from '@client/src/components/ui/PageHeader';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  getCharacters,
  createCharacter,
  updateCharacter,
  deleteCharacter,
} from '@client/src/api/characters';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import type { Character, CharacterUploadedImages, CharacterUploadedImage } from '@shared/api.interface';
import { COUNTRIES, COUNTRY_LABELS } from '@shared/api.interface';
import { Image } from '@client/src/components/ui/image';
import { Input } from '@client/src/components/ui/input';
import Tag from '@client/src/components/ui/Tag';

function isValidImageUrl(url: string): boolean {
  if (!url || !url.trim()) return false;
  return /^(https?:\/\/|data:image\/|\/)\S+$/i.test(url.trim());
}

const inputClass =
  'w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none transition-colors';
const labelClass = 'block text-sm font-medium text-foreground mb-1.5';

interface CharacterFormData {
  code: string;
  modelInfo: string;
  country: string;
  threeViewImage: CharacterUploadedImage | null;
}

const EMPTY_FORM: CharacterFormData = {
  code: '',
  modelInfo: '',
  country: 'vn',
  threeViewImage: null,
};

function CharactersPage() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [listError, setListError] = useState<unknown>(null);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<CharacterFormData>({ ...EMPTY_FORM });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  // 搜索关键词
  const [keyword, setKeyword] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');

  // 关键词防抖 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword);
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  // 国家筛选
  const [countryFilter, setCountryFilter] = useState<string>('');

  // 图片上传状态
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // 客户端关键词过滤（后端暂不支持 keyword 参数）
  const filteredCharacters = useMemo(() => {
    const kw = debouncedKeyword.trim().toLowerCase();
    return characters.filter((c: Character) => {
      if (countryFilter && c.country !== countryFilter) return false;
      if (!kw) return true;
      return (
        (c.code ?? '').toLowerCase().includes(kw) ||
        (c.modelInfo ?? '').toLowerCase().includes(kw)
      );
    });
  }, [characters, debouncedKeyword, countryFilter]);

  const fetchCharacters = async () => {
    try {
      setLoading(true);
      const res = await getCharacters();
      setCharacters(res.items);
      setListError(null);
    } catch (err) {
      logger.error('获取人物形象列表失败', err);
      setListError(err);
      toast.error(getApiErrorMessage(err, '获取人物形象列表失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCharacters();
  }, []);

  const openCreateModal = () => {
    setEditingId(null);
    setFormData({ ...EMPTY_FORM });
    setModalOpen(true);
  };

  /**
   * 编辑时回填 modelInfo：将 description + characterProfile 描述性文字拼接。
   * 老数据 model_info 可能由 description 回填，但这里统一用 modelInfo 字段优先。
   */
  const buildModelInfoFromCharacter = (character: Character): string => {
    if (character.modelInfo && character.modelInfo.trim()) {
      return character.modelInfo;
    }
    const parts: string[] = [];
    if (character.description) parts.push(character.description);
    const profile = character.characterProfile;
    if (profile && typeof profile === 'object') {
      const profileParts: string[] = [];
      if (profile.age) profileParts.push(`年龄：${profile.age}`);
      if (profile.gender) profileParts.push(`性别：${profile.gender}`);
      if (profile.ethnicity) profileParts.push(`种族：${profile.ethnicity}`);
      if (profile.bodyType) profileParts.push(`体型：${profile.bodyType}`);
      if (profile.height) profileParts.push(`身高：${profile.height}`);
      if (profile.hairStyle) profileParts.push(`发型：${profile.hairStyle}`);
      if (profile.hairColor) profileParts.push(`发色：${profile.hairColor}`);
      if (profile.outfit) profileParts.push(`穿着：${profile.outfit}`);
      if (profile.vibe) profileParts.push(`气质：${profile.vibe}`);
      if (profile.features && Array.isArray(profile.features) && profile.features.length > 0) {
        profileParts.push(`特征：${profile.features.join('、')}`);
      }
      if (profile.occupation) profileParts.push(`职业：${profile.occupation}`);
      if (profileParts.length > 0) parts.push(profileParts.join('；'));
    }
    return parts.join('\n');
  };

  const openEditModal = (character: Character) => {
    setEditingId(character.id);
    const uploaded = character.uploadedImages;
    const threeViewImg: CharacterUploadedImage | null =
      uploaded?.three_view ??
      (character.threeViewImageUrl ? { url: character.threeViewImageUrl } : null);
    setFormData({
      code: character.code || '',
      modelInfo: buildModelInfoFromCharacter(character),
      country: character.country || 'vn',
      threeViewImage: threeViewImg,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setUploadingImage(false);
  };

  const handleUploadImage = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('请上传图片文件');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('图片不能超过 10MB');
      return;
    }
    setUploadingImage(true);
    try {
      const dataloom = await getDataloom();
      const bucketId = await getDefaultBucketId();
      const result = await dataloom.storage.from(bucketId).uploadFile(file);
      if (result.error) throw result.error;
      const filePath = result.data?.file_path || '';
      const downloadUrl = result.data?.download_url || '';
      setFormData((prev) => ({
        ...prev,
        threeViewImage: { url: downloadUrl, filePath, bucketId },
      }));
      toast.success('上传成功');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '上传失败';
      toast.error(msg);
      logger.error('人物图片上传失败', err);
    } finally {
      setUploadingImage(false);
    }
  };

  const triggerUpload = () => {
    uploadInputRef.current?.click();
  };

  const handleImageInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleUploadImage(files[0]);
    }
    e.target.value = '';
  };

  const removeUploadedImage = () => {
    setFormData((prev) => ({ ...prev, threeViewImage: null }));
  };

  const handleSubmit = async () => {
    if (!formData.threeViewImage) {
      toast.error('请上传三视图');
      return;
    }
    try {
      setSubmitting(true);
      const uploadedImages: CharacterUploadedImages = {
        three_view: formData.threeViewImage,
      };
      const mainUrl = formData.threeViewImage.url || '';
      const codeVal = formData.code.trim();
      const modelInfoVal = formData.modelInfo.trim();
      if (editingId) {
        await updateCharacter(editingId, {
          code: codeVal || undefined,
          modelInfo: modelInfoVal,
          country: formData.country,
          avatar: mainUrl,
          uploadedImages,
          threeViewImageUrl: mainUrl,
          frontImageUrl: mainUrl,
        });
        toast.success('保存成功');
      } else {
        await createCharacter({
          name: codeVal || '未命名人物',
          code: codeVal || undefined,
          modelInfo: modelInfoVal,
          country: formData.country,
          avatar: mainUrl,
          source: 'manual',
          uploadSource: 'user_upload',
          uploadedImages,
          market: formData.country,
          frontImageUrl: mainUrl,
          threeViewImageUrl: mainUrl,
        });
        toast.success('创建成功');
      }
      closeModal();
      fetchCharacters();
    } catch (err: unknown) {
      const action = editingId ? '更新' : '创建';
      logger.error(`${action}人物形象失败`, err);
      toast.error(getApiErrorMessage(err, `${action}人物形象失败`));
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteConfirm = (id: string) => {
    setDeletingId(id);
    setConfirmOpen(true);
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      setDeleting(true);
      await deleteCharacter(deletingId);
      setConfirmOpen(false);
      setDeletingId(null);
      fetchCharacters();
    } catch (err) {
      logger.error('删除人物形象失败', err);
      toast.error(getApiErrorMessage(err, '删除人物形象失败'));
    } finally {
      setDeleting(false);
    }
  };

  const isFormValid = !!formData.threeViewImage;

  return (
    <div className="pb-8">
      <PageHeader
        title="人物形象库"
        description="管理带货视频中的人物形象与设定"
        action={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            上传人物形象
          </button>
        }
      />

      {/* 搜索框 */}
      <div className="mb-5 flex flex-col sm:flex-row gap-3 max-w-lg">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="搜索人物编号 / 模特信息"
            value={keyword}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setKeyword(e.target.value)
            }
            className="pl-10"
          />
        </div>
        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className={`${inputClass} sm:w-36`}
        >
          <option value="">全部国家</option>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>{COUNTRY_LABELS[c]}</option>
          ))}
        </select>
      </div>

      {/* 错误状态：有旧数据时顶部提示 */}
      {listError && characters.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <button
              onClick={() => { fetchCharacters(); }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-destructive text-destructive hover:bg-destructive/10 transition-colors shrink-0"
            >
              <RefreshCw className="size-3.5" />
              点击重试
            </button>
          </AlertDescription>
        </Alert>
      )}

      {/* 错误状态：无旧数据时展示完整错误态 */}
      {listError && characters.length === 0 && !loading && (
        <QueryErrorState
          error={listError}
          onRetry={() => { fetchCharacters(); }}
          title="加载失败"
        />
      )}

      {(!listError || characters.length > 0) && (
        <>
          {/* 卡片网格 */}
          {loading && characters.length === 0 ? (
            <div className="grid w-full grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="min-w-0 bg-card border border-border rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="aspect-[4/5] bg-muted animate-pulse" />
                  <div className="p-4 space-y-2">
                    <div className="h-3 w-20 bg-muted rounded animate-pulse" />
                    <div className="h-4 w-full bg-muted rounded animate-pulse" />
                    <div className="h-4 w-3/4 bg-muted rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCharacters.length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-12 text-center text-muted-foreground shadow-sm">
              暂无人物形象，点击右上角添加
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredCharacters.map((character: Character) => (
                <div
                  key={character.id}
                  onClick={() => openEditModal(character)}
                  className="min-w-0 bg-card border border-border rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-primary/30 transition-all cursor-pointer group relative"
                >
                  {/* 删除按钮 */}
                  <button
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation();
                      openDeleteConfirm(character.id);
                    }}
                    className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/70"
                    aria-label="删除人物"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {/* 1. 三视图（主图） */}
                  <div className="aspect-[4/5] bg-muted overflow-hidden">
                    {isValidImageUrl(character.threeViewImageUrl) ? (
                      <Image
                        src={character.threeViewImageUrl}
                        alt={character.code || '人物三视图'}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground">
                        <Upload className="w-8 h-8 mb-1 opacity-30" />
                        <span className="text-xs opacity-50">暂无三视图</span>
                      </div>
                    )}
                  </div>
                  {/* 卡片信息区 */}
                  <div className="p-4 space-y-2">
                    {/* 2. 人物编号 */}
                    <div className="font-mono text-xs text-muted-foreground">
                      {character.code || '—'}
                    </div>
                    {/* 3. 模特信息（两行截断） */}
                    <p className="text-sm text-foreground line-clamp-2 leading-snug min-h-[2.5rem]">
                      {character.modelInfo || '暂无模特信息'}
                    </p>
                    {/* 4. 国家 */}
                    <div>
                      <Tag color="gray">
                        {COUNTRY_LABELS[character.country as keyof typeof COUNTRY_LABELS] || character.country || '—'}
                      </Tag>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* 上传/编辑弹窗 */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={closeModal}
          />
          <div className="relative z-10 w-full max-w-2xl bg-card border border-border rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-semibold text-foreground">
                {editingId ? '编辑人物形象' : '上传人物形象'}
              </h3>
              <button
                onClick={closeModal}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>人物编号</label>
                  <input
                    type="text"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    placeholder="不填则自动生成 CHR-xxx"
                    className={inputClass}
                  />
                  <p className="text-xs text-muted-foreground mt-1">可选，留空自动生成 CHR-001 格式编号</p>
                </div>
                <div>
                  <label className={labelClass}>国家</label>
                  <select
                    value={formData.country}
                    onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                    className={inputClass}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>{COUNTRY_LABELS[c]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClass}>模特信息</label>
                <textarea
                  value={formData.modelInfo}
                  onChange={(e) => setFormData({ ...formData, modelInfo: e.target.value })}
                  placeholder="描述人物的外貌、体型、穿着、气质等信息（选填）"
                  rows={5}
                  className={`${inputClass} resize-y`}
                />
              </div>

              <div>
                <label className={labelClass}>
                  三视图 <span className="text-red-400">*</span>
                  <span className="text-xs text-muted-foreground ml-2 font-normal">
                    上传一张人物三视图
                  </span>
                </label>
                <div className="w-full max-w-xs">
                  <div className="relative w-full aspect-[4/5] rounded-lg border-2 border-dashed border-border bg-muted/30 overflow-hidden">
                    {formData.threeViewImage ? (
                      <>
                        <Image
                          src={formData.threeViewImage.url}
                          alt="人物图"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={removeUploadedImage}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
                          aria-label="删除人物图"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={triggerUpload}
                        disabled={uploadingImage}
                        className="w-full h-full flex flex-col items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label="上传人物图"
                      >
                        {uploadingImage ? (
                          <Loader2 className="w-6 h-6 animate-spin" />
                        ) : (
                          <>
                            <Upload className="w-6 h-6 mb-2" />
                            <span className="text-xs">点击上传</span>
                          </>
                        )}
                      </button>
                    )}
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageInput}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || !isFormValid || uploadingImage}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? '提交中...' : editingId ? '保存' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 删除确认 */}
      <ConfirmDialog
        open={confirmOpen}
        title="确认删除人物形象"
        message="仅删除当前人物记录，已生成的脚本、视频、成片保留，相关引用将置空，无法恢复。"
        confirmText="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => {
          setConfirmOpen(false);
          setDeletingId(null);
        }}
      />
    </div>
  );
}

export default CharactersPage;
