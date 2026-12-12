import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { addMonths, endOfVnDay, vnDate, type CalendarDate } from '@trap-anh/shared';
import { compareDates, formatVnDate, monthGrid, sameDate, WEEKDAY_LABELS } from './calendar';
import { useEscapeLayer } from './escape-stack';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from './icons';
import { input } from './button';
import { Dropdown } from './Dropdown';

const YEARS_AHEAD = 5;
const VIEWPORT_GUTTER = 8;
const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Tháng ${i + 1}` }));

interface DatePickerProps {
  label: string;
  /** ISO; ngày được chọn tính tới hết ngày theo giờ VN. */
  value: string | null;
  onChange: (iso: string | null) => void;
  hint?: string | undefined;
  error?: string | undefined;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Chọn ngày bằng lịch thả xuống: chọn tháng/năm bằng dropdown, không chọn giờ.
 * Tự dựng thay vì <input type="date"> vì giao diện mỗi trình duyệt một kiểu và Safari cũ rất khó dùng.
 */
export function DatePicker({ label, value, onChange, hint, error, placeholder = 'Chọn ngày', disabled = false }: DatePickerProps) {
  const labelId = useId();
  const popoverId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const today = vnDate(new Date());
  const selected = value ? vnDate(new Date(value)) : null;
  const [view, setView] = useState<{ year: number; month: number }>(() => selected ?? today);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEscapeLayer(open, close);

  useLayoutEffect(() => {
    const anchor = root.current;
    const panel = popover.current;
    if (!anchor || !panel) return;

    const fitToViewport = () => {
      const viewportWidth = document.documentElement.clientWidth;
      const dialog = anchor.closest('[data-scrollable-dialog]')?.getBoundingClientRect();
      const leftEdge = Math.max(0, dialog?.left ?? 0) + VIEWPORT_GUTTER;
      const rightEdge = Math.min(viewportWidth, dialog?.right ?? viewportWidth) - VIEWPORT_GUTTER;
      panel.style.maxWidth = `${rightEdge - leftEdge}px`;
      const anchorLeft = anchor.getBoundingClientRect().left;
      const rightmostLeft = rightEdge - panel.getBoundingClientRect().width;
      const panelLeft = Math.max(leftEdge, Math.min(anchorLeft, rightmostLeft));
      panel.style.left = `${panelLeft - anchorLeft}px`;
    };

    fitToViewport();
    window.addEventListener('resize', fitToViewport);
    return () => window.removeEventListener('resize', fitToViewport);
  }, [open, disabled]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = () => {
    if (!open) setView(selected ?? today);
    setOpen(!open);
  };
  const pick = (d: CalendarDate) => {
    onChange(endOfVnDay(d).toISOString());
    close();
  };
  const shift = (months: number) => setView((v) => addMonths({ ...v, day: 1 }, months));

  const firstYear = Math.min(today.year, selected?.year ?? today.year, view.year);
  const lastYear = Math.max(today.year + YEARS_AHEAD, view.year);
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => ({ value: firstYear + i, label: String(firstYear + i) }));

  return (
    <div ref={root} className="relative flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
      <span id={labelId}>{label}</span>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-labelledby={labelId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-invalid={error ? true : undefined}
        aria-description={value ? `Đã chọn ${formatVnDate(value)}` : 'Chưa chọn ngày'}
        className={`${input} flex items-center justify-between gap-2 text-left`}
        onClick={toggle}
      >
        <span className={value ? 'text-neutral-900' : 'text-neutral-400'}>{value ? formatVnDate(value) : placeholder}</span>
        <CalendarIcon width={18} height={18} className="shrink-0 text-neutral-400" />
      </button>
      {hint && !error && <span className="text-xs font-normal text-neutral-500">{hint}</span>}
      {error && <span className="text-xs font-normal text-error">{error}</span>}

      {open && !disabled && (
        <div
          ref={popover}
          id={popoverId}
          role="dialog"
          aria-label={`Chọn ${label.toLowerCase()}`}
          className="@container absolute left-0 top-full z-30 mt-2 w-72 animate-fade-in rounded-panel bg-surface p-3 font-normal shadow-xl ring-1 ring-neutral-900/10"
        >
          <div className="mb-2 flex items-center gap-1">
            <button type="button" aria-label="Tháng trước" className="shrink-0 rounded-button p-1.5 text-neutral-600 hover:bg-neutral-100 @max-[15rem]:p-0.5" onClick={() => shift(-1)}>
              <ChevronLeftIcon width={18} height={18} />
            </button>
            <Dropdown
              label="Tháng"
              compact
              className="flex-1 @max-[15rem]:[&_button>svg]:hidden"
              value={view.month}
              options={MONTHS}
              onChange={(month) => setView((v) => ({ ...v, month }))}
            />
            <Dropdown
              label="Năm"
              compact
              className="@max-[15rem]:[&_button>svg]:hidden"
              value={view.year}
              options={years}
              onChange={(year) => setView((v) => ({ ...v, year }))}
            />
            <button type="button" aria-label="Tháng sau" className="shrink-0 rounded-button p-1.5 text-neutral-600 hover:bg-neutral-100 @max-[15rem]:p-0.5" onClick={() => shift(1)}>
              <ChevronRightIcon width={18} height={18} />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-xs font-medium text-neutral-400" aria-hidden="true">
            {WEEKDAY_LABELS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {monthGrid(view.year, view.month)
              .flat()
              .map((d, i) => {
                if (!d) return <span key={`x${i}`} />;
                const isSelected = sameDate(d, selected);
                // Hạn trong quá khứ vô nghĩa: không cho chọn ngày trước hôm nay.
                const past = compareDates(d, today) < 0;
                return (
                  <button
                    key={d.day}
                    type="button"
                    disabled={past}
                    aria-pressed={isSelected}
                    aria-label={`Ngày ${d.day} tháng ${d.month} năm ${d.year}`}
                    className={`h-9 rounded-button text-sm transition disabled:cursor-not-allowed disabled:text-neutral-300 ${
                      isSelected
                        ? 'bg-primary font-semibold text-on-primary'
                        : `text-neutral-800 hover:bg-neutral-100 ${sameDate(d, today) ? 'font-semibold ring-1 ring-inset ring-neutral-300' : ''}`
                    }`}
                    onClick={() => pick(d)}
                  >
                    {d.day}
                  </button>
                );
              })}
          </div>

          <div className="mt-2 flex justify-between border-t border-neutral-100 pt-2 text-sm">
            <button type="button" className="rounded-button px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-100" onClick={() => pick(today)}>
              Hôm nay
            </button>
            {value && (
              <button
                type="button"
                className="rounded-button px-2.5 py-1 font-medium text-neutral-500 hover:bg-neutral-100 hover:text-error"
                onClick={() => {
                  onChange(null);
                  close();
                }}
              >
                Bỏ hạn
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
