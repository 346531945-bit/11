import React from 'react';
import { Globe } from 'lucide-react';
import { Card, CardContent } from '@client/src/components/ui/card';
import { MARKET_LABELS } from '@shared/api.interface';
import type { Market } from '@shared/api.interface';

const STEP2_MARKETS: Market[] = ['cn', 'vn', 'th', 'id', 'en'];

interface Step2MarketSelectProps {
  currentMarket: string;
  onSelect: (market: string) => void;
}

const Step2MarketSelect: React.FC<Step2MarketSelectProps> = ({
  currentMarket,
  onSelect,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-foreground mb-2">
          选择目标市场
        </h3>
        <p className="text-sm text-muted-foreground">
          不同市场对应不同的语言、音色、字幕风格
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {STEP2_MARKETS.map((market: Market) => {
          const isSelected = currentMarket === market;
          return (
            <button
              key={market}
              type="button"
              onClick={() => onSelect(market)}
              className="text-left focus:outline-none"
            >
              <Card
                className={`h-full transition-all cursor-pointer hover:shadow-md ${
                  isSelected
                    ? 'ring-2 ring-primary border-primary'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <CardContent className="p-5 flex flex-col items-center text-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center ${
                      isSelected
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-medium text-foreground">
                      {MARKET_LABELS[market]}
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5 uppercase">
                      {market}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-2 pt-2">
        <span className="text-sm text-muted-foreground">当前选择：</span>
        <span className="text-sm font-medium text-foreground">
          {MARKET_LABELS[currentMarket as Market] || currentMarket}
        </span>
      </div>
    </div>
  );
};

export default Step2MarketSelect;
