import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { adminSignIn, adminVerifyCode, isAdmin, type AdminMfaStep } from '@/api/admin';
import { ApiError } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { useAdmin } from '@/state/admin';

/**
 * Admin sign-in, in two steps: Supabase Auth email + password, then the 6-digit code of an
 * authenticator app (added by QR code the first time). is_admin() is checked at the end.
 * Opened by `?admin=1`.
 */
export function AdminLoginSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const open = useAdmin((s) => s.loginOpen);
  const close = useAdmin((s) => s.closeLogin);
  const setAdmin = useAdmin((s) => s.setAdmin);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<AdminMfaStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = () => {
    setAdmin(email.trim().toLowerCase());
    setPassword('');
    setCode('');
    setStep(null);
    close();
    void queryClient.invalidateQueries();
    toast(t('admin.login.welcome'));
    void navigate('/admin');
  };

  const fail = (e: unknown, fallback: string) => {
    const reason = e instanceof ApiError ? e.message : '';
    if (reason === 'not-admin') {
      setStep(null);
      setError(t('admin.login.notAdmin'));
    } else if (reason === 'bad-code') {
      setError(t('admin.login.mfaBadCode'));
    } else {
      setError(fallback);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await adminSignIn(email.trim().toLowerCase(), password);
      if (next.kind === 'done') {
        // Only with a session that already passed the code; the role is still checked.
        if (!(await isAdmin())) throw new ApiError('not-admin');
        finish();
        return;
      }
      setStep(next);
      setCode('');
    } catch (e) {
      fail(e, t('admin.login.failed'));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!step || step.kind === 'done') return;
    setBusy(true);
    setError(null);
    try {
      await adminVerifyCode(step.factorId, code.trim());
      finish();
    } catch (e) {
      setCode('');
      fail(e, t('admin.login.mfaBadCode'));
    } finally {
      setBusy(false);
    }
  };

  const onOpenChange = (o: boolean) => {
    if (o) return;
    setStep(null);
    setCode('');
    setError(null);
    close();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('admin.login.title')}
      description={step ? t('admin.login.mfaSubtitle') : t('admin.login.subtitle')}
    >
      {step && step.kind !== 'done' ? (
        <form
          noValidate
          className="flex flex-col gap-4 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          {error ? (
            <p
              role="alert"
              className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
            >
              {error}
            </p>
          ) : null}
          {step.kind === 'enroll' ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm text-sub">{t('admin.login.mfaEnrollHint')}</p>
              <img
                src={step.qr}
                alt={t('admin.login.mfaQrAlt')}
                width={180}
                height={180}
                className="rounded-chip bg-white p-2"
              />
              <p className="text-xs text-sub">{t('admin.login.mfaSecretHint')}</p>
              <code dir="ltr" className="break-all rounded-chip bg-surface px-2 py-1 text-xs">
                {step.secret}
              </code>
            </div>
          ) : (
            <p className="text-sm text-sub">{t('admin.login.mfaVerifyHint')}</p>
          )}
          <TextField
            label={t('admin.login.mfaCode')}
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
            }}
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            disabled={busy || code.length !== 6}
          >
            {busy ? t('common.loading') : t('admin.login.mfaSubmit')}
          </Button>
        </form>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {error ? (
            <p
              role="alert"
              className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
            >
              {error}
            </p>
          ) : null}
          <TextField
            label={t('admin.login.email')}
            type="email"
            dir="ltr"
            autoComplete="username"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
          />
          <TextField
            label={t('admin.login.password')}
            type="password"
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
            }}
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            disabled={busy || !email || !password}
          >
            {busy ? t('common.loading') : t('admin.login.submit')}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
