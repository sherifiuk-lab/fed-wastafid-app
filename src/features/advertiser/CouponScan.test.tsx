import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/api/engagement';
import { useSession } from '@/state/session';
import { CouponScanPanel } from './CouponScan';

vi.mock('@/api/engagement', () => ({
  confirmCouponCode: vi.fn(),
  peekCouponCode: vi.fn(),
}));

const me = '01011112222';

function setup() {
  useSession.setState({
    account: {
      token: 'f'.repeat(64),
      name: 'مساعد',
      phone: me,
      points: 0,
      invitedBy: null,
      avatar: '',
      governorate: '',
      registeredAt: null,
    },
  });
  const onDelivered = vi.fn();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CouponScanPanel onDelivered={onDelivered} />
    </QueryClientProvider>,
  );
  return { user, onDelivered };
}

describe('CouponScanPanel', () => {
  beforeEach(() => {
    vi.mocked(api.confirmCouponCode).mockReset().mockResolvedValue({
      title: 'خصم 20%',
      member: 'منى',
      name: 'منى علي',
      phone: '01012345678',
      code: 'FW-AAAA-BBBB',
    });
    vi.mocked(api.peekCouponCode).mockReset().mockResolvedValue({
      code: 'FW-AAAA-BBBB',
      title: 'خصم 20%',
      name: 'منى علي',
      phone: '01012345678',
      used_at: null,
      delivered_by_name: null,
    });
  });

  it('by default shows the buyer first, and hands over on «تم التسليم»', async () => {
    const { user, onDelivered } = setup();
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    await user.type(screen.getByLabelText('أكّد كود زبون'), 'fw-aaaa-bbbb');
    await user.click(screen.getByRole('button', { name: 'أكّد الكود' }));
    expect(await screen.findByText('منى علي')).toBeInTheDocument();
    expect(screen.getByText('01012345678')).toBeInTheDocument();
    expect(api.peekCouponCode).toHaveBeenCalledWith(me, 'FW-AAAA-BBBB');
    expect(api.confirmCouponCode).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'تم التسليم' }));
    expect(await screen.findByText('اتسجّل التسليم ✓')).toBeInTheDocument();
    expect(api.confirmCouponCode).toHaveBeenCalledWith(me, 'FW-AAAA-BBBB');
    expect(onDelivered).toHaveBeenCalledOnce();
  });

  it('with «سلّم تلقائي» on, a code is handed over at once and the choice is remembered', async () => {
    const { user, onDelivered } = setup();
    await user.click(screen.getByRole('switch'));
    expect(localStorage.getItem(`fw.coupon-auto-deliver.${me}`)).toBe('1');
    await user.type(screen.getByLabelText('أكّد كود زبون'), 'FW-AAAA-BBBB');
    await user.click(screen.getByRole('button', { name: 'أكّد الكود' }));
    expect(await screen.findByText('اتسجّل التسليم ✓')).toBeInTheDocument();
    expect(screen.getByText('منى علي')).toBeInTheDocument();
    expect(api.peekCouponCode).not.toHaveBeenCalled();
    expect(onDelivered).toHaveBeenCalledOnce();
  });

  it('says when a code was already handed over', async () => {
    vi.mocked(api.peekCouponCode).mockResolvedValue({
      code: 'FW-AAAA-BBBB',
      title: 'خصم 20%',
      name: 'منى علي',
      phone: '01012345678',
      used_at: '2026-12-01T10:00:00Z',
      delivered_by_name: 'أحمد',
    });
    const { user } = setup();
    await user.type(screen.getByLabelText('أكّد كود زبون'), 'FW-AAAA-BBBB');
    await user.click(screen.getByRole('button', { name: 'أكّد الكود' }));
    expect(await screen.findByText(/اتسلّم قبل كده/)).toHaveTextContent('سلّمه أحمد');
    expect(screen.queryByRole('button', { name: 'تم التسليم' })).toBeNull();
  });
});
