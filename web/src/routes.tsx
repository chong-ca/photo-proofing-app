import { Outlet, type RouteObject } from 'react-router';
import { App } from './App';
import { FullScreenMessage, NotFoundPage } from './NotFoundPage';
import { LoginPage, RegisterPage } from './studio/AuthPages';
import { ThemeLayout } from './ui/Theme';

// Các màn hình nặng (landing/album/studio/admin) chỉ tải chunk khi người dùng đi vào.
// Fallback có sẵn trong bundle nhỏ để deep link không hiện màn hình trống.
const LoadingRoute = () => <FullScreenMessage title="Đang tải…" />;
const landing = (lang: 'vi' | 'en') => async () => {
  const { LandingPage } = await import('./landing/LandingPage');
  return { Component: () => <LandingPage lang={lang} /> };
};

export const routes: RouteObject[] = [{ Component: Outlet, HydrateFallback: LoadingRoute, children: [
  { path: '/', lazy: landing('vi') },
  { path: '/en', lazy: landing('en') },
  { path: '/health', element: <App /> },
  { element: <ThemeLayout key="album" scope="album" />, children: [
    { path: '/a/:token', lazy: async () => ({ Component: (await import('./album/AlbumPage')).AlbumPage }) },
  ] },
  { path: '/thong-bao-email', lazy: async () => ({ Component: (await import('./album/AlbumEmailPage')).AlbumEmailPage }) },
  {
    path: '/studio',
    element: <ThemeLayout key="studio" scope="studio" />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'demo', lazy: async () => ({ Component: (await import('./studio/DemoLoginPage')).DemoLoginPage }) },
      { path: 'forgot-password', lazy: async () => ({ Component: (await import('./studio/PasswordRecoveryPages')).ForgotPasswordPage }) },
      { path: 'reset-password', lazy: async () => ({ Component: (await import('./studio/PasswordRecoveryPages')).ResetPasswordPage }) },
      {
        lazy: async () => ({ Component: (await import('./studio/StudioLayout')).StudioLayout }),
        children: [
          { path: '', lazy: async () => ({ Component: (await import('./studio/PipelinePage')).PipelinePage }), children: [
            { path: 'albums/new', lazy: async () => ({ Component: (await import('./studio/AlbumForm')).NewAlbumDialog }) },
          ] },
          { path: 'albums/:albumId', lazy: async () => ({ Component: (await import('./studio/AlbumDetailPage')).AlbumDetailPage }) },
          { path: 'settings', lazy: async () => ({ Component: (await import('./studio/SettingsPage')).SettingsPage }) },
          { path: 'billing', lazy: async () => ({ Component: (await import('./studio/BillingPage')).BillingPage }) },
        ],
      },
    ],
  },
  { path: '/admin/login', lazy: async () => ({ Component: (await import('./admin/AdminLoginPage')).AdminLoginPage }) },
  {
    path: '/admin', lazy: async () => ({ Component: (await import('./admin/AdminLayout')).AdminLayout }),
    children: [
      { index: true, lazy: async () => ({ Component: (await import('./admin/OverviewPage')).OverviewPage }) },
      { path: 'studios', lazy: async () => ({ Component: (await import('./admin/StudiosPage')).StudiosPage }) },
      { path: 'plans', lazy: async () => ({ Component: (await import('./admin/PlansPage')).PlansPage }) },
      { path: 'payments', lazy: async () => ({ Component: (await import('./admin/PaymentsPage')).PaymentsPage }) },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
] }];
