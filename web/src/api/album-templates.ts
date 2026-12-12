import { albumTemplateSchema, type AlbumTemplateInput } from '@trap-anh/shared';
import { queryOptions } from '@tanstack/react-query';
import { api } from './http';

const path = '/api/studio/album-templates';
const listSchema = albumTemplateSchema.array();
export const albumTemplatesKey = ['studio-album-templates'] as const;

export const albumTemplatesApi = {
  list: (signal?: AbortSignal) => api(path, { schema: listSchema, signal }),
  create: (body: AlbumTemplateInput) => api(path, { method: 'POST', body, schema: albumTemplateSchema }),
  update: (id: string, body: AlbumTemplateInput) => api(`${path}/${id}`, { method: 'PUT', body, schema: albumTemplateSchema }),
  remove: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
};

export const albumTemplatesQuery = queryOptions({
  queryKey: albumTemplatesKey,
  queryFn: ({ signal }) => albumTemplatesApi.list(signal),
});
