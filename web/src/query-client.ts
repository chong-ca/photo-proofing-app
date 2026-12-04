import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/http';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Lỗi 4xx (sai PIN, hết hạn, không tồn tại) thử lại cũng vậy; chỉ thử lại lỗi mạng/5xx.
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
        staleTime: 5_000,
      },
    },
  });
}
