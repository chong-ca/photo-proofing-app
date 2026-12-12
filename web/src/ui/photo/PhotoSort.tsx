import { Dropdown } from '../Dropdown';
import { SortIcon } from '../icons';
import type { SortOrder } from './sort-photos';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'name-asc', label: 'Tên A–Z' },
  { value: 'name-desc', label: 'Tên Z–A' },
] as const;

export function PhotoSort({ value, onChange }: { value: SortOrder; onChange: (value: SortOrder) => void }) {
  return (
    <Dropdown<SortOrder>
      label="Sắp xếp"
      compact
      bordered={false}
      className="w-36 max-w-full shrink-0 sm:w-40"
      leadingIcon={<SortIcon width={15} height={15} className="shrink-0 text-neutral-500" />}
      value={value}
      options={SORT_OPTIONS}
      onChange={onChange}
    />
  );
}
