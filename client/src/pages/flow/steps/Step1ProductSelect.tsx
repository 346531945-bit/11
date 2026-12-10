import React from 'react';
import { Search, Package, Loader2 } from 'lucide-react';
import type { Product } from '@shared/api.interface';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import Tag from '@client/src/components/ui/Tag';
import Image from '@client/src/components/ui/image';
import { getProductThumbnails } from '../flow-utils';

interface Step1ProductSelectProps {
  products: Product[];
  loading: boolean;
  error: string | null;
  searchKeyword: string;
  onSearchChange: (val: string) => void;
  onLoadMore: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  selectedProduct: Product | null;
  onSelectProduct: (product: Product) => void;
  total: number;
}

const Step1ProductSelect: React.FC<Step1ProductSelectProps> = ({
  products,
  loading,
  error,
  searchKeyword,
  onSearchChange,
  onLoadMore,
  hasMore,
  loadingMore,
  selectedProduct,
  onSelectProduct,
  total,
}) => {
  const showEmpty = !loading && !error && products.length === 0;

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted-foreground">
        共 <span className="font-medium text-foreground">{total}</span> 个产品
      </div>

      <div className="relative max-w-xl">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          type="text"
          placeholder="搜索产品编号、名称、类目、目标人群、核心卖点..."
          value={searchKeyword}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onSearchChange(e.target.value)
          }
          className="pl-10"
        />
        {loading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span>{searchKeyword ? '搜索中...' : '加载产品中...'}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-center py-16 text-destructive">
          {error}
        </div>
      )}

      {showEmpty && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-1">
            <Package className="w-8 h-8" />
          </div>
          <p className="text-base font-medium text-foreground">{searchKeyword ? '未找到匹配的产品' : '暂无产品'}</p>
          <div className="text-sm text-center space-y-1">
            {searchKeyword ? (
              <p>换个关键词试试</p>
            ) : (
              <p>去产品库添加产品后再开始制作</p>
            )}
          </div>
        </div>
      )}

      {!loading && !error && products.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {products.map((product: Product) => {
              const isSelected = selectedProduct?.id === product.id;
              const thumbnails = getProductThumbnails(product.refImages);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className={`relative text-left bg-card border rounded-lg overflow-hidden transition-all hover:shadow-md flex flex-col sm:flex-row ${
                    isSelected
                      ? 'border-primary ring-2 ring-primary/30'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  {isSelected && (
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary" />
                  )}
                  <div className="w-20 h-20 sm:w-24 sm:h-24 flex-shrink-0 bg-muted flex items-center justify-center p-2 sm:p-2.5">
                    {thumbnails.length > 0 ? (
                      <div className="w-full h-full rounded-md overflow-hidden bg-secondary">
                        <Image
                          src={thumbnails[0]}
                          alt={product.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-full h-full rounded-md bg-secondary flex items-center justify-center text-muted-foreground">
                        <Package className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 p-3 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-xs text-muted-foreground flex-shrink-0">
                        {product.code}
                      </span>
                      {isSelected && (
                        <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold flex-shrink-0">
                          ✓
                        </div>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-foreground truncate mb-1.5">
                      {product.name}
                    </h4>
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <Tag color="blue" className="!text-[11px] !px-2 !py-0.5">
                        {product.category}
                      </Tag>
                    </div>
                    <div className="text-xs text-muted-foreground truncate mb-1.5">
                      {product.targetAudience || '—'}
                    </div>
                    {product.sellingPoints &&
                      product.sellingPoints.length > 0 && (
                        <div className="space-y-0.5">
                          {product.sellingPoints
                            .slice(0, 2)
                            .map((point: string, i: number) => (
                              <div
                                key={i}
                                className="text-xs text-muted-foreground line-clamp-1"
                              >
                                • {point}
                              </div>
                            ))}
                        </div>
                      )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 加载更多 */}
          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="gap-2 min-w-[200px]"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    加载中...
                  </>
                ) : (
                  <>加载更多（{products.length}/{total}）</>
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Step1ProductSelect;
