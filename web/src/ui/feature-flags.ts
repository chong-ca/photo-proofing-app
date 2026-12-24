/** Opt-in khi cần bật lại hướng dẫn tương tác (Studio, Guest và lời nhắc tải ảnh). */
export function uiGuidesEnabled(): boolean {
  return import.meta.env.VITE_UI_GUIDES_ENABLED === 'true';
}
