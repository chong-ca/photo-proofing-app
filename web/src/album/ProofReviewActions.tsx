import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PROOF_REVIEW_NOTE_MAX, type ProofReviewDecision, type PublicPhoto } from '@trap-anh/shared';
import { ApiError, errorMessage } from '../api/http';
import { proofReviewApi } from '../api/proof-review';
import { albumKey } from '../api/public';
import { btn, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { useToast } from '../ui/toast';

export function ProofReviewActions({ token, proof, onNeedName }: {
  token: string;
  proof: NonNullable<PublicPhoto['proofReview']>;
  onNeedName: () => void;
}) {
  const [requesting, setRequesting] = useState(false);
  const [note, setNote] = useState('');
  const qc = useQueryClient();
  const toast = useToast();
  const refresh = () => qc.invalidateQueries({ queryKey: albumKey(token) });
  const decide = useMutation({
    mutationFn: (body: ProofReviewDecision) => proofReviewApi.decide(token, proof.editedPhotoId, body),
    onSuccess: async () => {
      setRequesting(false);
      setNote('');
      await refresh();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.body.needsName) {
        setRequesting(false);
        onNeedName();
        return;
      }
      toast(errorMessage(err), 'error');
      void refresh();
    },
  });

  if (proof.state !== 'PENDING') {
    return (
      <p role="status" className="mx-auto rounded-button bg-white/15 px-4 py-2 text-sm">
        {proof.state === 'APPROVED' ? 'Đã duyệt' : 'Đã gửi yêu cầu chỉnh thêm'}
      </p>
    );
  }

  return (
    <div className="mx-auto flex flex-wrap justify-center gap-2">
      <button type="button" className={btn.primary} disabled={decide.isPending} onClick={() => decide.mutate({ state: 'APPROVED' })}>
        Duyệt
      </button>
      <button type="button" className={btn.secondary} disabled={decide.isPending} onClick={() => setRequesting(true)}>
        Cần chỉnh thêm
      </button>
      <Dialog open={requesting} title="Yêu cầu chỉnh thêm" onClose={() => setRequesting(false)} locked={decide.isPending}>
        <form
          className="text-neutral-900"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim() && !decide.isPending) decide.mutate({ state: 'CHANGES_REQUESTED', note: note.trim() });
          }}
        >
          <label className="mb-2 block text-sm font-medium" htmlFor="proof-review-note">Chi tiết cần chỉnh</label>
          <textarea
            id="proof-review-note"
            className={input}
            rows={3}
            required
            maxLength={PROOF_REVIEW_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" className={btn.primary} disabled={!note.trim() || decide.isPending}>
              {decide.isPending ? 'Đang gửi…' : 'Gửi yêu cầu chỉnh thêm'}
            </button>
            <button type="button" className={btn.secondary} disabled={decide.isPending} onClick={() => setRequesting(false)}>Huỷ</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
