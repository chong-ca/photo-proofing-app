import { Navigate, type RouteObject } from 'react-router';
import { App } from './App';
import { AlbumPage } from './album/AlbumPage';
import { NotFoundPage } from './NotFoundPage';
import { StudioLayout } from './studio/StudioLayout';
import { LoginPage, RegisterPage } from './studio/AuthPages';
import { PipelinePage } from './studio/PipelinePage';
import { NewAlbumPage } from './studio/AlbumForm';
import { AlbumDetailPage } from './studio/AlbumDetailPage';
import { SettingsPage } from './studio/SettingsPage';

export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/studio" replace /> },
  { path: '/health', element: <App /> },
  { path: '/a/:token', element: <AlbumPage /> },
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
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];
