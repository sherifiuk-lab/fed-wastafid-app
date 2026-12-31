import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  claimPin,
  loginAccount,
  registerAccount,
  updateMyProfile,
  type Account,
} from '@/api/account';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { usePublicSettings } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { GOVERNORATES } from '@/lib/governorates';
import { normalizeEgyptianPhone } from '@/lib/phone';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { useOnboarding } from '@/features/follows/onboarding';
import { useSession, type AuthMode, type AuthPrompt } from '@/state/session';
import {
  loginSchema,
  secureSchema,
  signupSchema,
  type LoginInput,
  type LoginValues,
  type SecureInput,
  type SecureValues,
  type SignupInput,
  type SignupValues,
} from './schemas';

// A plain signature: the full typed `t` is too deep for TypeScript once the strings grow.
type Translate = (key: 'auth.validation.name') => string;
const fieldError = (t: Translate, message: string | undefined): string | undefined =>
  message ? t(message as 'auth.validation.name') : undefined;

/** Server messages that mean "use the other form" (kept identical to the old app). */
function modeForServerError(message: string): AuthMode | null {
  if (/مسجل بالفعل|محمي بكود سري/.test(message)) return 'login';
  if (/غير مسجل/.test(message)) return 'signup';
  return null;
}

interface FormProps {
  phone: string;
  onError: (message: string, switchTo: AuthMode | null, phone: string) => void;
  onDone: (account: Account, mode: AuthMode) => void;
}

const numeric = { inputMode: 'numeric', dir: 'ltr', autoComplete: 'off' } as const;

function SignupForm({ phone, onError, onDone }: FormProps) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const referral = useSession((s) => s.referral);
  const form = useForm<SignupInput, unknown, SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', phone, governorate: '', pin: '', confirm: '' },
  });
  const { errors, isSubmitting } = form.formState;
  // The button shows what the admin set as welcome points (until loaded: the default 100).
  const welcomePoints = usePublicSettings().data?.welcomePoints ?? 100;

  const submit = form.handleSubmit(async (v) => {
    try {
      const account = await registerAccount({
        name: v.name,
        phone: v.phone,
        pin: v.pin,
        invitedBy: referral?.invitedBy ?? null,
        refPhone: referral?.refPhone ?? null,
      });
      onDone(account, 'signup');
      // The governorate is saved right after (same as the current app).
      await updateMyProfile(account.phone, account.name, v.governorate).catch(() => undefined);
      useSession.getState().update({ governorate: v.governorate });
    } catch (e) {
      const text = errorText(e);
      onError(text, modeForServerError(text), v.phone);
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {referral ? (
        <p className="text-sm text-sub">{t('auth.invitedBy', { name: referral.invitedBy })}</p>
      ) : null}
      <TextField
        label={t('auth.name')}
        autoComplete="name"
        error={fieldError(t, errors.name?.message)}
        {...form.register('name')}
      />
      <TextField
        label={t('auth.phone')}
        type="tel"
        autoComplete="tel"
        dir="ltr"
        maxLength={16}
        hint={t('auth.phoneHint')}
        error={fieldError(t, errors.phone?.message)}
        {...form.register('phone')}
      />
      <SelectField
        label={t('auth.governorate')}
        placeholder={t('auth.chooseGovernorate')}
        options={GOVERNORATES}
        error={fieldError(t, errors.governorate?.message)}
        {...form.register('governorate')}
      />
      <TextField
        label={t('auth.newPin')}
        type="password"
        maxLength={4}
        {...numeric}
        error={fieldError(t, errors.pin?.message)}
        {...form.register('pin')}
      />
      <TextField
        label={t('auth.confirmPin')}
        type="password"
        maxLength={4}
        {...numeric}
        error={fieldError(t, errors.confirm?.message)}
        {...form.register('confirm')}
      />
      <p className="text-xs text-sub">{t('auth.pinHint')}</p>
      <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
        {isSubmitting ? t('common.loading') : t('auth.signup.submit', { points: welcomePoints })}
      </Button>
    </form>
  );
}

function LoginForm({ phone, onError, onDone }: FormProps) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const settings = usePublicSettings();
  // Old links could carry the admin's WhatsApp number (`?a=`); it wins over the setting.
  const adminPhone = useSession((s) => s.launch.adminPhone) ?? settings.data?.adminPhone;
  const form = useForm<LoginInput, unknown, LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { phone, pin: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (v) => {
    try {
      onDone(await loginAccount(v.phone, v.pin), 'login');
    } catch (e) {
      const text = errorText(e);
      form.setValue('pin', '');
      onError(text, modeForServerError(text), v.phone);
    }
  });

  const forgot = () => {
    if (!adminPhone) return;
    const typed = normalizeEgyptianPhone(form.getValues('phone')) ?? '';
    openExternal(whatsAppChatUrl(adminPhone, t('auth.forgotMessage', { phone: typed })));
    toast(t('auth.forgotToast'));
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <TextField
        label={t('auth.phone')}
        type="tel"
        autoComplete="tel"
        dir="ltr"
        maxLength={16}
        error={fieldError(t, errors.phone?.message)}
        {...form.register('phone')}
      />
      <TextField
        label={t('auth.pin')}
        type="password"
        maxLength={6}
        {...numeric}
        autoComplete="current-password"
        error={fieldError(t, errors.pin?.message)}
        {...form.register('pin')}
      />
      <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
        {isSubmitting ? t('common.loading') : t('auth.login.submit')}
      </Button>
      {adminPhone ? (
        <Button variant="ghost" onClick={forgot} className="self-center">
          {t('auth.forgot')}
        </Button>
      ) : null}
    </form>
  );
}

function SecureForm({ phone, onError, onDone }: FormProps) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const form = useForm<SecureInput, unknown, SecureValues>({
    resolver: zodResolver(secureSchema),
    defaultValues: { phone, pin: '', confirm: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (v) => {
    try {
      onDone(await claimPin(v.phone, v.pin), 'secure');
    } catch (e) {
      const text = errorText(e);
      onError(text, modeForServerError(text), v.phone);
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <TextField
        label={t('auth.phone')}
        type="tel"
        dir="ltr"
        readOnly
        {...form.register('phone')}
      />
      <TextField
        label={t('auth.newPin')}
        type="password"
        maxLength={4}
        {...numeric}
        error={fieldError(t, errors.pin?.message)}
        {...form.register('pin')}
      />
      <TextField
        label={t('auth.confirmPin')}
        type="password"
        maxLength={4}
        {...numeric}
        error={fieldError(t, errors.confirm?.message)}
        {...form.register('confirm')}
      />
      <p className="text-xs text-sub">{t('auth.pinHint')}</p>
      <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
        {isSubmitting ? t('common.loading') : t('auth.secure.submit')}
      </Button>
    </form>
  );
}

/** Sign up / sign in / secure-legacy-account sheet (HANDOFF §3.1). */
export function AuthSheet() {
  const prompt = useSession((s) => s.auth);
  const closeAuth = useSession((s) => s.closeAuth);
  if (!prompt) return null;
  return <AuthDialog key={prompt.seq} prompt={prompt} onClose={closeAuth} />;
}

function AuthDialog({ prompt, onClose }: { prompt: AuthPrompt; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const legacyPhone = useSession((s) => s.legacyPhone);
  const signIn = useSession((s) => s.signIn);

  const [mode, setMode] = useState<AuthMode>(prompt.mode);
  const [phone, setPhone] = useState(prompt.phone ?? legacyPhone ?? '');
  const [error, setError] = useState<string | null>(prompt.notice ?? null);
  // Remount forms when switching so default values apply.
  const [formKey, setFormKey] = useState(0);

  const switchTo = (next: AuthMode, nextPhone = phone) => {
    setMode(next);
    setPhone(nextPhone);
    setFormKey((k) => k + 1);
  };

  const onError = (message: string, next: AuthMode | null, typedPhone: string) => {
    setError(message);
    if (next && next !== mode) switchTo(next, typedPhone);
  };

  const onDone = (account: Account, how: AuthMode) => {
    // Read before signIn(): signing in clears the referral.
    const invitedBy = useSession.getState().referral?.invitedBy ?? '';
    queryClient.clear();
    signIn(account);
    if (how === 'signup') {
      toast(t('auth.welcomeNew'));
      // «تابع ناس تعرفهم» right after joining; the inviter is already a friend (server side).
      const inviter = invitedBy.replace(/\s*\(0\d+\)\s*$/, '');
      useOnboarding.getState().show(inviter && !/^0\d+$/.test(inviter) ? inviter : null);
    } else if (how === 'secure') toast(t('auth.secured'));
    else toast(t('auth.welcomeBack', { name: account.name }));
  };

  const copy = {
    signup: { title: t('auth.signup.title'), subtitle: t('auth.signup.subtitle') },
    login: { title: t('auth.login.title'), subtitle: t('auth.login.subtitle') },
    secure: { title: t('auth.secure.title'), subtitle: t('auth.secure.subtitle') },
  }[mode];

  const formProps = { phone, onError, onDone };

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={copy.title}
      description={copy.subtitle}
    >
      {mode !== 'secure' ? (
        <div role="tablist" aria-label={t('auth.tabsLabel')} className="mb-4 flex gap-2">
          {(['signup', 'login'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setError(null);
                switchTo(m);
              }}
              className="relative h-9 rounded-chip bg-chip px-3 text-sm font-semibold text-ink after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:bg-chip-hover aria-selected:bg-primary aria-selected:text-on-primary"
            >
              {m === 'signup' ? t('auth.signupTab') : t('auth.loginTab')}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mb-4 rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
        >
          {error}
        </p>
      ) : null}
      <div className="pb-2">
        {mode === 'signup' ? <SignupForm key={formKey} {...formProps} /> : null}
        {mode === 'login' ? <LoginForm key={formKey} {...formProps} /> : null}
        {mode === 'secure' ? <SecureForm key={formKey} {...formProps} /> : null}
      </div>
    </Sheet>
  );
}
