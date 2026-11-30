import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { adminSignIn } from '@/api/admin';
import { ApiError } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { useAdmin } from '@/state/admin';

/** Admin sign-in (Supabase Auth email + password, then is_admin()). Opened by `?admin=1`. */
export function AdminLoginSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const open = useAdmin((s) => s.loginOpen);
  const close = useAdmin((s) => s.closeLogin);
  const setAdmin = useAdmin((s) => s.setAdmin);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const clean = email.trim().toLowerCase();
      await adminSignIn(clean, password);
      setAdmin(clean);
      setPassword('');
      close();
      void queryClient.invalidateQueries();
      toast(t('admin.login.welcome'));
      void navigate('/admin');
    } catch (e) {
      const notAdmin = e instanceof ApiError && e.message === 'not-admin';
      setError(notAdmin ? t('admin.login.notAdmin') : t('admin.login.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={t('admin.login.title')}
      description={t('admin.login.subtitle')}
    >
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
    </Sheet>
  );
}
