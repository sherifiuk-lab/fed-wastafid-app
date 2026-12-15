import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CouponBuyers } from './CouponBuyers';

describe('CouponBuyers', () => {
  it('shows when each coupon was handed over and by whom', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CouponBuyers
          queryKey={['t']}
          load={() =>
            Promise.resolve([
              {
                id: '1',
                name: 'منى علي',
                phone: '•••5678',
                code: 'FW-AAAA-BBBB',
                created_at: '2026-12-01T08:00:00Z',
                used_at: '2026-12-01T10:00:00Z',
                delivered_by_name: 'أحمد',
              },
              {
                id: '2',
                name: 'سارة',
                phone: '•••1111',
                code: 'FW-CCCC-DDDD',
                created_at: '2026-12-01T09:00:00Z',
                used_at: null,
              },
            ])
          }
          deliver={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/سلّمه أحمد/)).toHaveTextContent(/^اتسلّم .+ • سلّمه أحمد$/);
    expect(screen.getAllByText(/سلّمه/)).toHaveLength(1);
  });
});
