import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

describe('Dialog trên mobile', () => {
  it('bám visual viewport khi bàn phím mở, trả về khi zoom trang hoặc đóng dialog', () => {
    const viewport = Object.assign(new EventTarget(), { height: 740, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const onClose = vi.fn();
    const component = (open: boolean) => <Dialog open={open} title="Nhập tên" onClose={onClose}><input aria-label="Tên" /></Dialog>;
    const app = render(component(true));
    const panel = screen.getByRole('dialog');
    const overlay = panel.parentElement!;
    expect(screen.getByLabelText('Tên')).toHaveFocus();
    expect(overlay.style.getPropertyValue('--dialog-height')).toBe('740px');
    Object.assign(viewport, { height: 300, offsetTop: 100 });
    viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.getPropertyValue('--dialog-height')).toBe('300px');
    expect(overlay.style.getPropertyValue('--dialog-top')).toBe('100px');
    expect(panel).toHaveAttribute('data-scrollable-dialog');
    Object.assign(viewport, { scale: 2 });
    viewport.dispatchEvent(new Event('scroll'));
    expect(overlay.style.getPropertyValue('--dialog-height')).toBe('');
    Object.assign(viewport, { scale: 1, height: 740, offsetTop: 0 });
    viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.getPropertyValue('--dialog-height')).toBe('740px');
    app.rerender(component(false));
    expect(overlay.style.getPropertyValue('--dialog-height')).toBe('');
  });
});
