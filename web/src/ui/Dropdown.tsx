import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useEscapeLayer } from './escape-stack';
import { CheckIcon, ChevronDownIcon } from './icons';

interface DropdownProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  placeholder?: string;
  showLabel?: boolean;
  compact?: boolean;
  bordered?: boolean;
  leadingIcon?: ReactNode;
  className?: string;
}

export function Dropdown<T extends string | number>({
  label, value, options, onChange, placeholder = 'Chọn một mục', showLabel = false, compact = false, bordered = true, leadingIcon, className = '',
}: DropdownProps<T>) {
  const id = useId();
  const listId = `${id}-list`;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const expanded = open && options.length > 0;
  const currentIndex = Math.min(activeIndex, options.length - 1);

  useEscapeLayer(expanded, () => {
    setOpen(false);
    trigger.current?.focus();
  });

  useEffect(() => {
    if (!expanded) return;
    const onOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onOutsidePress);
    return () => document.removeEventListener('pointerdown', onOutsidePress);
  }, [expanded]);

  useEffect(() => {
    if (expanded) activeOption.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [expanded, currentIndex]);

  function show(index: number) {
    setActiveIndex(index);
    setOpen(true);
    trigger.current?.focus();
  }

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    trigger.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const last = options.length - 1;
        const down = event.key === 'ArrowDown';
        if (!expanded) show(selectedIndex >= 0 ? selectedIndex : down ? 0 : last);
        else setActiveIndex(Math.max(0, Math.min(last, currentIndex + (down ? 1 : -1))));
        break;
      }
      case 'Home':
      case 'End':
        event.preventDefault();
        show(event.key === 'Home' ? 0 : options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (expanded) choose(currentIndex);
        else show(Math.max(0, selectedIndex));
        break;
    }
  }

  return (
    <div ref={root} className={`flex min-w-0 flex-col gap-1 text-sm ${className}`}>
      {showLabel && <label htmlFor={id} className="font-medium text-neutral-700">{label}</label>}
      <div className="relative">
        <button
          ref={trigger}
          id={id}
          type="button"
          role="combobox"
          aria-label={showLabel ? undefined : label}
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded ? `${listId}-${currentIndex}` : undefined}
          disabled={options.length === 0}
          onKeyDown={handleKeyDown}
          onBlur={() => setOpen(false)}
          onClick={() => {
            if (expanded) setOpen(false);
            else show(Math.max(0, selectedIndex));
          }}
          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-field text-left text-sm font-medium text-neutral-900 outline-none transition disabled:cursor-not-allowed disabled:text-neutral-400 ${bordered ? 'border border-neutral-200 bg-neutral-50 enabled:hover:border-neutral-300 focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary/10' : 'border-0 bg-neutral-100 enabled:hover:bg-neutral-200 focus-visible:bg-neutral-200'} ${compact ? 'min-h-9 px-2 py-1.5' : 'min-h-10 px-3.5 py-2'}`}
        >
          {leadingIcon}
          <span className="flex-1 truncate">{options[selectedIndex]?.label ?? placeholder}</span>
          <ChevronDownIcon width={16} height={16} className={`shrink-0 text-neutral-500 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>

        {expanded && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className={`absolute inset-x-0 top-full z-40 mt-1.5 max-h-60 overflow-y-auto overscroll-contain rounded-field bg-surface p-1 shadow-lg ${bordered ? 'ring-1 ring-neutral-900/10' : ''}`}
          >
            {options.map((option, index) => {
              const selected = option.value === value;
              const active = index === currentIndex;
              return (
                <li
                  key={option.value}
                  ref={active ? activeOption : undefined}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  className={`flex min-h-9 cursor-pointer items-center justify-between gap-1 rounded-button px-2 py-1.5 text-sm ${active ? 'bg-neutral-100' : ''} ${selected ? 'font-semibold text-primary' : 'text-neutral-800'}`}
                  onPointerMove={(event) => {
                    if (event.pointerType === 'mouse') setActiveIndex(index);
                  }}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(index)}
                >
                  <span className="min-w-0 break-words">{option.label}</span>
                  {selected && <CheckIcon width={14} height={14} className="shrink-0" />}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
