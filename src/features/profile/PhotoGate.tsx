import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { setMyArea } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { AvatarEditor } from '@/features/profile/AvatarEditor';
import { useSession } from '@/state/session';

const LOCK_SECONDS = 120;
// Skipped once the time is up: not shown again to that member until the app is reopened.
let skippedPhone: string | null = null;

/**
 * Any signed-in member without a profile photo lands on «شجرتي» with this sheet. The other tabs stay
 * locked (modal sheet) until a photo is added or LOCK_SECONDS pass. Area/city stays optional.
 */
export function PhotoGate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const account = useSession((s) => s.account);
  const authOpen = useSession((s) => Boolean(s.auth));
  const [skippedFor, setSkippedFor] = useState(skippedPhone);
  const hidden = account !== null && skippedFor === account.phone;

  const open = Boolean(account && account.governorate && !account.avatar && !authOpen && !hidden);

  useEffect(() => {
    if (open) void navigate('/tree', { replace: true });
  }, [open, navigate]);

  const skip = () => {
    if (!account) return;
    skippedPhone = account.phone;
    setSkippedFor(account.phone);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={() => undefined}
      dismissible={false}
      title={t('photoGate.title')}
      description={t('photoGate.body')}
    >
      {open ? <GateBody onSkip={skip} /> : null}
    </Sheet>
  );
}

/** Mounted only while the sheet is open, so the 120 s countdown restarts every time. */
function GateBody({ onSkip }: { onSkip: () => void }) {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const [area, setArea] = useState('');
  const [left, setLeft] = useState(LOCK_SECONDS);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, []);

  const done = () => {
    if (account && area.trim()) void setMyArea(account.phone, area.trim()).catch(() => undefined);
  };

  return (
    <>
      <div className="flex flex-col gap-4 pb-2 text-center">
        <AvatarEditor />
        <TextField
          label={t('rewards.photoGate.area')}
          value={area}
          maxLength={80}
          onChange={(e) => {
            setArea(e.target.value);
          }}
        />
        <p className="text-sm text-sub" role="timer" aria-live="off">
          {left > 0 ? t('photoGate.wait', { count: left }) : t('photoGate.timeUp')}
        </p>
        <Button
          variant="primary"
          size="lg"
          block
          disabled={left > 0}
          onClick={() => {
            done();
            onSkip();
          }}
        >
          {t('photoGate.later')}
        </Button>
      </div>
      <PhotoWatcher onPhoto={done} />
    </>
  );
}

/** Saves the optional area as soon as the photo lands (the sheet closes by itself then). */
function PhotoWatcher({ onPhoto }: { onPhoto: () => void }) {
  const has = useSession((s) => Boolean(s.account?.avatar));
  useEffect(() => {
    if (has) onPhoto();
  }, [has, onPhoto]);
  return null;
}
