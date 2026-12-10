import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useLiveUpdate } from '@/lib/liveUpdate';
import { LiveUpdateBanner } from './LiveUpdateBanner';

describe('LiveUpdateBanner', () => {
  it('shows nothing until an update is downloaded', () => {
    useLiveUpdate.setState({ ready: null, apply: null });
    const { container } = render(<LiveUpdateBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('«حدّث» switches to the downloaded version; «بعدين» hides it', async () => {
    const apply = vi.fn();
    useLiveUpdate.setState({ ready: 'abc1234', apply });
    render(<LiveUpdateBanner />);
    expect(screen.getByRole('status')).toHaveTextContent('نسخة جديدة من التطبيق جاهزة');
    await userEvent.click(screen.getByRole('button', { name: 'حدّث' }));
    expect(apply).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'بعدين' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
