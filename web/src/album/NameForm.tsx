import { useState } from 'react';
import { DISPLAY_NAME_MAX, type Chooser } from '@proofing/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { albumKey, publicApi } from '../api/public';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';

interface NameFormProps {
  token: string;
  mode: 'join' | 'rename';
  initialName?: string;
  submitLabel: string;
  onDone: (chooser: Chooser) => void;
  secondary?: React.ReactNode;
}

/** Khai tên (lần đầu) hoặc đổi tên. Tên hiện cho cả nhà thấy ai chọn ảnh nào. */
export function NameForm({ token, mode, initialName = '', submitLabel, onDone, secondary }: NameFormProps) {
  const qc = useQueryClient();
  const [name, setName] = useState(initialName);
  const mutation = useMutation({
    mutationFn: (displayName: string) =>
      mode === 'join' ? publicApi.join(token, displayName) : publicApi.rename(token, displayName),
    onSuccess: async (chooser) => {
      await qc.invalidateQueries({ queryKey: albumKey(token) });
      onDone(chooser);
    },
  });
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed) mutation.mutate(trimmed);
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
        Tên của bạn
        <input
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={DISPLAY_NAME_MAX}
          placeholder="Ví dụ: Cô dâu, Mẹ, Chị Hai…"
          autoComplete="nickname"
          required
        />
      </label>
      {mutation.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(mutation.error)}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {secondary}
        <button type="submit" className={btn.primary} disabled={!trimmed || mutation.isPending}>
          {mutation.isPending ? 'Đang lưu…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
