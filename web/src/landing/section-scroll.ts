const SCROLL_MS = 500;

// Cuộn khi người dùng chọn một mục, tách khỏi hiệu ứng xuất hiện tự động của nội dung.
export function scrollToSection(target: HTMLElement): () => void {
  const start = window.scrollY;
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const end = Math.max(0, Math.min(maxScroll, start + target.getBoundingClientRect().top - margin));
  const listeners = new AbortController();
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    listeners.abort();
  };
  const finish = () => {
    target.focus({ preventScroll: true });
    stop();
  };

  if (Math.abs(end - start) < 1) {
    finish();
    return stop;
  }

  // Cho người dùng ngắt cuộn và tự tiếp tục điều hướng bất cứ lúc nào.
  for (const event of ['wheel', 'pointerdown', 'keydown', 'popstate']) {
    window.addEventListener(event, stop, { passive: true, signal: listeners.signal });
  }
  const startedAt = performance.now();
  const tick = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / SCROLL_MS);
    const eased = 1 - (1 - progress) ** 3;
    window.scrollTo({ top: start + (end - start) * eased, behavior: 'instant' });
    if (progress < 1) frame = requestAnimationFrame(tick);
    else finish();
  };
  frame = requestAnimationFrame(tick);
  return stop;
}
