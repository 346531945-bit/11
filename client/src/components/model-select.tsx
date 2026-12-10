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
import { isDisplayNameCapability, type CustomModel } from '@shared/api.interface';

interface ModelSelectProps {
  models: CustomModel[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}

export function ModelSelect({
  models,
  value,
  onChange,
  placeholder = '选择模型',
  disabled = false,
  invalid = false,
}: ModelSelectProps) {
  const [open, setOpen] = React.useState(false);

  const selectedModel = models.find((m) => m.modelId === value);
  const isInvalid = invalid || (value && !selectedModel);

  const activeModels = models.filter(
    (m: CustomModel) => m.status === 'active' || !m.status,
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            'w-full justify-between font-normal',
            !value && 'text-muted-foreground',
            isInvalid && 'border-destructive text-destructive',
          )}
          disabled={disabled}
        >
          {value ? (
            <span className="truncate">
              {selectedModel && (selectedModel.capabilityTypes ?? [selectedModel.capability]).some(isDisplayNameCapability)
                ? selectedModel.displayName || value
                : value}
              {isInvalid && ' (已失效)'}
            </span>
          ) : (
            placeholder
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command>
          <CommandInput placeholder="搜索模型..." />
          <CommandList className="max-h-72">
            <CommandEmpty>未找到匹配的模型</CommandEmpty>
            <CommandGroup>
              {activeModels.map((m: CustomModel) => (
                <CommandItem
                  key={`${m.modelId}-${m.capability}`}
                  value={m.modelId}
                  onSelect={() => {
                    onChange(m.modelId);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      'mr-2 h-4 w-4',
                      value === m.modelId ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-medium text-foreground truncate">
                      {(m.capabilityTypes ?? [m.capability]).some(isDisplayNameCapability) ? m.displayName || m.modelId : m.modelId}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono truncate">
                      {m.modelId} · {m.capability}
                      {m.vendor ? ` · ${m.vendor}` : ''}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
