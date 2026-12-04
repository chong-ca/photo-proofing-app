import { useEffect, useState } from 'react';

/** Thời điểm hiện tại, cập nhật mỗi `intervalMs` để đồng hồ đếm ngược tự chạy. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
