import type { RouteObject } from 'react-router';
import { App } from './App';
import { AlbumPage } from './album/AlbumPage';
import { AlbumEmailPage } from './album/AlbumEmailPage';
import { NotFoundPage } from './NotFoundPage';
import { StudioLayout } from './studio/StudioLayout';
import { LoginPage, RegisterPage } from './studio/AuthPages';
import { PipelinePage } from './studio/PipelinePage';
import { NewAlbumPage } from './studio/AlbumForm';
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

export const routes: RouteObject[] = [
  { path: '/', element: <LandingPage lang="vi" /> },
  { path: '/en', element: <LandingPage lang="en" /> },
  { path: '/health', element: <App /> },
  { path: '/a/:token', element: <AlbumPage /> },
  { path: '/thong-bao-email', element: <AlbumEmailPage /> },
  { path: '/studio/login', element: <LoginPage /> },
  { path: '/studio/register', element: <RegisterPage /> },
  {
    path: '/studio',
    element: <StudioLayout />,
    children: [
      { index: true, element: <PipelinePage /> },
      { path: 'albums/new', element: <NewAlbumPage /> },
      { path: 'albums/:albumId', element: <AlbumDetailPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'billing', element: <BillingPage /> },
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
