import { HeartIcon } from './icons';

interface Particle {
  /** Hướng bắn (độ). */
  angle: number;
  /** Quãng bay, tính theo `size`. */
  distance: number;
  /** Kích thước hạt, tính theo `size`. */
  scale: number;
  delay: number;
  color: string;
  heart: boolean;
}

// Hai vòng hạt so le (xa/gần, to/nhỏ, trễ khác nhau) để vụ nổ trông tự nhiên như Facebook / Instagram thay vì đều tăm tắp.
const PARTICLES: Particle[] = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle, i) => ({
  angle: angle + (i % 2 === 0 ? 0 : 8),
  distance: i % 2 === 0 ? 1.15 : 0.85,
  scale: i % 3 === 0 ? 0.32 : i % 3 === 1 ? 0.24 : 0.18,
  delay: (i % 4) * 30,
  color: ['text-rose-500', 'text-pink-400', 'text-orange-400', 'text-fuchsia-400', 'text-amber-400', 'text-red-500'][i % 6] ?? 'text-rose-500',
  heart: i % 3 !== 2,
}));

/**
 * Hiệu ứng thả tim: hai vòng sóng màu loang ra và 12 tim nhỏ / chấm bắn quanh.
 * Kích thước theo `size` (px) để dùng chung cho nút tim nhỏ ở lưới và tim lớn khi chạm đúp.
 * Đổi `key` mỗi lần thả tim để animation chạy lại.
 */
export function HeartBurst({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ fontSize: size }}
    >
      <span className="absolute h-[1em] w-[1em] animate-heart-ring rounded-full border-rose-400" />
      <span
        className="absolute h-[0.8em] w-[0.8em] animate-heart-ring rounded-full border-orange-300"
        style={{ animationDelay: '90ms' }}
      />
      {PARTICLES.map((p) => (
        <span key={p.angle} className="absolute h-0 w-0" style={{ transform: `rotate(${p.angle}deg)` }}>
          <span
            className={`absolute flex animate-heart-particle ${p.color}`}
            style={{
              fontSize: `${p.distance}em`,
              left: `-${p.scale / p.distance / 2}em`,
              top: `-${p.scale / p.distance / 2}em`,
              animationDelay: `${p.delay}ms`,
            }}
          >
            {p.heart ? (
              <HeartIcon filled width={`${p.scale / p.distance}em`} height={`${p.scale / p.distance}em`} strokeWidth={0} />
            ) : (
              <span
                className="rounded-full bg-current"
                style={{ width: `${(p.scale * 0.6) / p.distance}em`, height: `${(p.scale * 0.6) / p.distance}em` }}
              />
            )}
          </span>
        </span>
      ))}
    </span>
  );
}
