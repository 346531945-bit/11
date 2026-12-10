import * as React from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@client/src/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@client/src/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@client/src/components/ui/popover';
import { useQuery } from '@tanstack/react-query';
import { getScripts } from '@client/src/api/scripts';
import type { ScriptListItem } from '@shared/api.interface';

interface ScriptSelectProps {
  /** 选中的脚本 code 或 id，由 valueKey 决定 */
  value: string;
  /** 选中回调，返回对应的 code 或 id */
  onChange: (value: string, script?: ScriptListItem) => void;
  /** 用脚本的哪个字段作为值：code（脚本编号）或 id（脚本ID） */
  valueKey?: 'code' | 'id';
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}

export function ScriptSelect({
  value,
  onChange,
  valueKey = 'code',
  placeholder = '选择脚本',
  disabled = false,
  invalid = false,
}: ScriptSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');

  const { data, isFetching } = useQuery({
    queryKey: ['scripts', 'select', { keyword: search }],
    queryFn: () =>
      getScripts({
        page: 1,
        pageSize: 50,
        keyword: search.trim() || undefined,
      }),
    staleTime: 60_000,
  });

  const scripts: ScriptListItem[] = data?.items ?? [];

  const selectedScript = React.useMemo(() => {
    if (!value) return undefined;
    return scripts.find((s: ScriptListItem) =>
      valueKey === 'code' ? s.code === value : s.id === value,
    );
  }, [value, scripts, valueKey]);

  const displayValue = selectedScript
    ? valueKey === 'code'
      ? `${selectedScript.title}（${selectedScript.code}）`
      : `${selectedScript.title}（${selectedScript.id}）`
    : value;

  const isInvalid = invalid || (value && !selectedScript);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            'w-full justify-between font-normal text-left',
            !value && 'text-muted-foreground',
            isInvalid && 'border-destructive text-destructive',
          )}
          disabled={disabled}
        >
          <span className="truncate flex-1">
            {value ? displayValue : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder="搜索脚本名称 / 编号..."
          />
          <CommandList className="max-h-72">
            {isFetching && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                加载中...
              </div>
            )}
            {!isFetching && scripts.length === 0 && (
              <CommandEmpty>未找到匹配的脚本</CommandEmpty>
            )}
            {!isFetching && scripts.length > 0 && (
              <CommandGroup>
                {scripts.map((s: ScriptListItem) => {
                  const itemValue = valueKey === 'code' ? s.code : s.id;
                  const isSelected = value === itemValue;
                  return (
                    <CommandItem
                      key={s.id}
                      value={itemValue}
                      onSelect={() => {
                        onChange(itemValue, s);
                        setOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          'mr-2 h-4 w-4 flex-shrink-0',
                          isSelected ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-medium truncate">
                          {s.title || '（无标题）'}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono truncate">
                          {s.code}
                          {s.market ? ` · ${s.market.toUpperCase()}` : ''}
                          {s.category ? ` · ${s.category}` : ''}
                        </span>
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
