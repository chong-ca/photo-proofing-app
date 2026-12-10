import { albumEmailConfirmationSchema } from '@trap-anh/shared';
import { api } from './http';

export const albumEmailApi = {
  signup: (albumToken: string, email: string) =>
    api(`/api/public/a/${albumToken}/email-subscription`, { method: 'POST', body: { email } }),
  confirm: (token: string) =>
    api('/api/album-email/confirm', { method: 'POST', body: { token }, schema: albumEmailConfirmationSchema }),
  unsubscribe: (token: string) =>
    api('/api/album-email/unsubscribe', { method: 'POST', body: { token } }),
};
