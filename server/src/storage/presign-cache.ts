/**
 * Nhớ URL đã ký trong một khung ký. Trong cùng khung, cùng key luôn ra cùng URL,
 * nên ký lại mỗi lần xem album chỉ tốn CPU (album 1000 ảnh là vài nghìn lần HMAC cho mỗi lượt khách tải trang).
 */
export class PresignCache {
  private window = -1;
  private readonly urls = new Map<string, string>();

  constructor(private readonly maxEntries: number) {}

  get size(): number {
    return this.urls.size;
  }

  get(window: number, key: string): string | undefined {
    this.enter(window);
    return this.urls.get(key);
  }

  set(window: number, key: string, url: string): void {
    this.enter(window);
    if (this.maxEntries <= 0) return;
    if (!this.urls.has(key) && this.urls.size >= this.maxEntries) {
      // Map giữ thứ tự chèn: phần tử đầu là URL được nhớ lâu nhất.
      const oldest = this.urls.keys().next();
      if (!oldest.done) this.urls.delete(oldest.value);
    }
    this.urls.set(key, url);
  }

  // URL của khung cũ ký theo mốc thời gian cũ: sang khung mới phải ký lại hết.
  private enter(window: number): void {
    if (window === this.window) return;
    this.window = window;
    this.urls.clear();
  }
}
