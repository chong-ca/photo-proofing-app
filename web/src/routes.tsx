import type { RouteObject } from 'react-router';
import { App } from './App';
import { AlbumPage } from './album/AlbumPage';
import { AlbumEmailPage } from './album/AlbumEmailPage';
import { NotFoundPage } from './NotFoundPage';
import { StudioLayout } from './studio/StudioLayout';
import { LoginPage, RegisterPage } from './studio/AuthPages';
import { PipelinePage } from './studio/PipelinePage';
import { NewAlbumDialog } from './studio/AlbumForm';
import { AlbumDetailPage } from './studio/AlbumDetailPage';
import { SettingsPage } from './studio/SettingsPage';
import { BillingPage } from './studio/BillingPage';
import { AdminLayout } from './admin/AdminLayout';
import { AdminLoginPage } from './admin/AdminLoginPage';
import { OverviewPage } from './admin/OverviewPage';
import { StudiosPage } from './admin/StudiosPage';
import { PlansPage } from './admin/PlansPage';
import { PaymentsPage } from './admin/PaymentsPage';
import { LandingPage } from './landing/LandingPage';
import { ThemeLayout } from './ui/Theme';

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage lang="vi" /> },
  { path: '/en', element: <LandingPage lang="en" /> },
  { path: '/health', element: <App /> },
  { element: <ThemeLayout key="album" scope="album" />, children: [{ path: '/a/:token', element: <AlbumPage /> }] },
  { path: '/thong-bao-email', element: <AlbumEmailPage /> },
  {
    path: '/studio',
    element: <ThemeLayout key="studio" scope="studio" />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      {
        element: <StudioLayout />,
        children: [
          { path: '', element: <PipelinePage />, children: [{ path: 'albums/new', element: <NewAlbumDialog /> }] },
          { path: 'albums/:albumId', element: <AlbumDetailPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'billing', element: <BillingPage /> },
        ],
      },
    ],
  },
  { path: '/admin/login', element: <AdminLoginPage /> },
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'studios', element: <StudiosPage /> },
      { path: 'plans', element: <PlansPage /> },
      { path: 'payments', element: <PaymentsPage /> },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
