import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { routes } from './routes';
import { createQueryClient } from './query-client';
import { ToastProvider } from './ui/toast';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Thiếu #root trong index.html');

const router = createBrowserRouter(routes);
const queryClient = createQueryClient();

const app = (
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>
);

if (root.hasAttribute('data-prerendered') && !router.state.initialized) {
  // Giữ nội dung dựng sẵn tới khi tải xong trang, thay vì đổi sang "Đang tải…" rồi mới hiện lại.
  const stop = router.subscribe((state) => {
    if (!state.initialized) return;
    stop();
    createRoot(root).render(app);
  });
} else {
  createRoot(root).render(app);
}
