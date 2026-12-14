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
import { listScriptsV2 } from '@client/src/api/script-v2';

interface PickerScript {
  id: string;
  code: string;
  title: string;
  market: string;
  category: string;
}

interface ScriptSelectProps {
  /** 选中的脚本编号（v2 以 scriptId 作为 code / id） */
  value: string;
  /** 选中回调，返回对应的 scriptId */
  onChange: (value: string, script?: PickerScript) => void;
  /** v2 统一以 scriptId 为值，保留旧入参位以兼容既有调用 */
  valueKey?: 'code' | 'id';
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}

export function ScriptSelect({
  value,
  onChange,
  placeholder = '选择脚本',
  disabled = false,
  invalid = false,
}: ScriptSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');

  const { data, isFetching } = useQuery({
    queryKey: ['scripts-v2', 'select', { keyword: search }],
    queryFn: () =>
      listScriptsV2({
        page: 1,
        pageSize: 50,
        keyword: search.trim() || undefined,
      }),
    staleTime: 60_000,
  });

  const scripts: PickerScript[] = (data?.items ?? []).map((s) => ({
    id: s.scriptId,
    code: s.scriptId,
    title: s.title,
    market: s.countryCode,
    category: s.categoryCode,
  }));

  const selectedScript = React.useMemo(() => {
    if (!value) return undefined;
    return scripts.find((s) => s.code === value);
  }, [value, scripts]);

  const displayValue = selectedScript
    ? `${selectedScript.title}（${selectedScript.code}）`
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
                {scripts.map((s) => {
                  const itemValue = s.code;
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
