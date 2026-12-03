import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/api/account';
import { ApiError } from '@/api/errors';
import { useSession } from '@/state/session';
import { AuthSheet } from './AuthSheet';

vi.mock('@/api/account', () => ({
  registerAccount: vi.fn(),
  loginAccount: vi.fn(),
  claimPin: vi.fn(),
  updateMyProfile: vi.fn(),
  getPublicSettings: vi.fn(() =>
    Promise.resolve({ adminPhone: '447440454592', publicUrl: '', welcomePoints: 100 }),
  ),
}));

const account: api.Account = {
  token: 'f'.repeat(64),
  name: 'منى علي',
  phone: '01012345678',
  points: 1,
  invitedBy: null,
  avatar: '',
  governorate: '',
  registeredAt: null,
};

function setup(mode: 'signup' | 'login' | 'secure', phone?: string) {
  useSession.setState({ account: null, referral: null, legacyPhone: null, auth: null });
  useSession.getState().openAuth(phone ? { mode, phone } : { mode });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthSheet />
    </QueryClientProvider>,
  );
  return { user, dialog: screen.getByRole('dialog') };
}

describe('AuthSheet', () => {
  beforeEach(() => {
    vi.mocked(api.loginAccount).mockReset();
    vi.mocked(api.registerAccount).mockReset();
    vi.mocked(api.claimPin).mockReset();
    vi.mocked(api.updateMyProfile).mockReset().mockResolvedValue(undefined);
  });

  it('shows the remaining attempts and clears the PIN on a wrong PIN', async () => {
    vi.mocked(api.loginAccount).mockRejectedValue(
      new ApiError('الكود السري غير صحيح (متبقي 3 محاولات)'),
    );
    const { user, dialog } = setup('login');
    await user.type(within(dialog).getByLabelText('رقم الموبايل'), '01012345678');
    const pin = within(dialog).getByLabelText('الكود السري');
    await user.type(pin, '0000');
    await user.click(within(dialog).getByRole('button', { name: 'دخول' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('متبقي 3 محاولات');
    expect(pin).toHaveValue('');
  });

  it('shows the 15-minute lock-out after 5 wrong PINs', async () => {
    vi.mocked(api.loginAccount).mockRejectedValue(
      new ApiError('محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة'),
    );
    const { user, dialog } = setup('login', '01012345678');
    await user.type(within(dialog).getByLabelText('الكود السري'), '9999');
    await user.click(within(dialog).getByRole('button', { name: 'دخول' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('تم قفل الدخول 15 دقيقة');
    expect(useSession.getState().account).toBeNull();
  });

  it('tells a banned member until when', async () => {
    vi.mocked(api.loginAccount).mockRejectedValue(
      new ApiError('حسابك موقوف مؤقتاً لحد 2026-12-02 20:00 — سبام'),
    );
    const { user, dialog } = setup('login', '01012345678');
    await user.type(within(dialog).getByLabelText('الكود السري'), '1234');
    await user.click(within(dialog).getByRole('button', { name: 'دخول' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('حسابك موقوف مؤقتاً لحد');
  });

  it('moves a number without a PIN to sign-up, keeping the number', async () => {
    vi.mocked(api.loginAccount).mockRejectedValue(
      new ApiError('هذا الرقم غير مسجل، أنشئ حساباً جديداً'),
    );
    const { user, dialog } = setup('login');
    await user.type(within(dialog).getByLabelText('رقم الموبايل'), '01112345678');
    await user.type(within(dialog).getByLabelText('الكود السري'), '1234');
    await user.click(within(dialog).getByRole('button', { name: 'دخول' }));
    expect(await within(dialog).findByRole('tab', { name: 'حساب جديد' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(dialog).getByLabelText('رقم الموبايل')).toHaveValue('01112345678');
  });

  it('signs up with governorate and referral, then saves the governorate', async () => {
    vi.mocked(api.registerAccount).mockResolvedValue(account);
    const { user, dialog } = setup('signup');
    useSession.setState({ referral: { refPhone: '01212345678', invitedBy: 'سارة (01212345678)' } });
    await user.type(within(dialog).getByLabelText('اسمك'), 'منى علي');
    await user.type(within(dialog).getByLabelText('رقم الموبايل'), '٠١٠١٢٣٤٥٦٧٨');
    await user.type(within(dialog).getByLabelText('اختار كود سري (4 أرقام)'), '1234');
    await user.type(within(dialog).getByLabelText('اكتب الكود تاني'), '1234');
    await user.click(within(dialog).getByRole('button', { name: /اعمل الحساب/ }));
    expect(await within(dialog).findByText('اختار محافظتك')).toBeInTheDocument();
    expect(api.registerAccount).not.toHaveBeenCalled();

    await user.selectOptions(within(dialog).getByLabelText('المحافظة'), 'الجيزة');
    await user.click(within(dialog).getByRole('button', { name: /اعمل الحساب/ }));
    await vi.waitFor(() => {
      expect(api.updateMyProfile).toHaveBeenCalledWith('01012345678', 'منى علي', 'الجيزة');
    });
    expect(api.registerAccount).toHaveBeenCalledWith({
      name: 'منى علي',
      phone: '01012345678',
      pin: '1234',
      invitedBy: 'سارة (01212345678)',
      refPhone: '01212345678',
    });
    expect(useSession.getState().account).toMatchObject({
      phone: '01012345678',
      governorate: 'الجيزة',
    });
  });

  it('lets an old account without a PIN secure itself (claim_pin)', async () => {
    vi.mocked(api.claimPin).mockResolvedValue(account);
    const { user, dialog } = setup('secure', '01012345678');
    expect(within(dialog).queryByRole('tablist')).toBeNull();
    expect(within(dialog).getByLabelText('رقم الموبايل')).toHaveAttribute('readonly');
    await user.type(within(dialog).getByLabelText('اختار كود سري (4 أرقام)'), '4321');
    await user.type(within(dialog).getByLabelText('اكتب الكود تاني'), '4321');
    await user.click(within(dialog).getByRole('button', { name: 'احفظ الكود' }));
    await vi.waitFor(() => {
      expect(api.claimPin).toHaveBeenCalledWith('01012345678', '4321');
    });
    expect(useSession.getState().account?.token).toBe(account.token);
  });
});
