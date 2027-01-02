import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, NavLink, useNavigate, useParams } from 'react-router';
import { adminSignOut } from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { formatCount } from '@/lib/format';
import { useAdmin } from '@/state/admin';
import { usePrizesToReview } from './adminPrizes';
import { AdsSection } from './AdsSection';
import { AdvertisersSection } from './AdvertisersSection';
import { BirthdaySection } from './BirthdaySection';
import { CouponsSection } from './CouponsSection';
import { DevicesSection } from './DevicesSection';
import { FraudSection } from './FraudSection';
import { KhawaterSection } from './KhawaterSection';
import { LevelsSection } from './LevelsSection';
import { MonetizeSection } from './MonetizeSection';
import { NumbersSection } from './NumbersSection';
import { NotificationsSection, SettingsSection } from './OtherSections';
import { OnlineSection } from './OnlineSection';
import { OverviewSection } from './OverviewSection';
import { PrizesSection } from './PrizesSection';
import { PointsSourcesSection } from './PointsSourcesSection';
import { RegisteredSection } from './RegisteredSection';
import { ReturnSection } from './ReturnSection';
import { RewardsSection } from './RewardsSection';
import { useTwoDevices } from './useTwoDevices';

const SECTIONS = {
  overview: OverviewSection,
  online: OnlineSection,
  back: ReturnSection,
  devices: DevicesSection,
  registered: RegisteredSection,
  numbers: NumbersSection,
  ads: AdsSection,
  advertisers: AdvertisersSection,
  rewards: RewardsSection,
  prizes: PrizesSection,
  coupons: CouponsSection,
  birthday: BirthdaySection,
  khawater: KhawaterSection,
  levels: LevelsSection,
  monetize: MonetizeSection,
  pointsSources: PointsSourcesSection,
  fraud: FraudSection,
  notifications: NotificationsSection,
  settings: SettingsSection,
} satisfies Record<string, () => ReactElement>;
type SectionKey = keyof typeof SECTIONS;

const isSection = (s: string | undefined): s is SectionKey => Boolean(s && s in SECTIONS);

/** «الإدارة» (HANDOFF §5 phase): only for Supabase Auth users listed in `admins`. */
export function AdminPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { section } = useParams();
  const status = useAdmin((s) => s.status);
  const email = useAdmin((s) => s.email);
  const openLogin = useAdmin((s) => s.openLogin);
  const setAdmin = useAdmin((s) => s.setAdmin);
  const stopped = (useTwoDevices().data ?? []).filter((m) => m.stopped).length;
  const held = usePrizesToReview(status === 'admin');
  const activeChip = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeChip.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [section]);

  if (status === 'unknown')
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (status !== 'admin') {
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-xl font-bold">{t('admin.login.title')}</h2>
        <Button variant="primary" onClick={openLogin}>
          {t('admin.login.submit')}
        </Button>
      </section>
    );
  }
  if (section && !isSection(section)) return <Navigate to="/admin" replace />;
  const current: SectionKey = isSection(section) ? section : 'overview';
  const Section = SECTIONS[current];

  const logout = async () => {
    await adminSignOut().catch(() => undefined);
    setAdmin(null);
    queryClient.removeQueries({ queryKey: ['admin'] });
    toast(t('admin.loggedOut'));
    void navigate('/');
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-line ps-4 pe-4 py-2">
        <p className="min-w-0 truncate text-xs text-sub">{t('admin.signedInAs', { email })}</p>
        <Button onClick={() => void logout()}>{t('admin.logout')}</Button>
      </div>
      <nav
        aria-label={t('admin.navLabel')}
        className="flex gap-2 overflow-x-auto border-b border-line ps-4 pe-4 py-2 [scrollbar-width:none]"
      >
        {(Object.keys(SECTIONS) as SectionKey[]).map((key) => (
          <NavLink
            key={key}
            ref={key === current ? activeChip : undefined}
            to={key === 'overview' ? '/admin' : `/admin/${key}`}
            end
            aria-current={key === current ? 'page' : undefined}
            className={
              key === current
                ? 'relative inline-flex h-9 shrink-0 items-center rounded-chip bg-primary px-3 text-sm font-semibold whitespace-nowrap text-on-primary'
                : 'relative inline-flex h-9 shrink-0 items-center rounded-chip bg-chip px-3 text-sm font-semibold whitespace-nowrap hover:bg-chip-hover'
            }
          >
            {t(`admin.pages.${key}`)}
            {key === 'levels' && stopped > 0 ? (
              <span className="ms-1.5 rounded-pill bg-[#cc0000] px-1.5 text-xs font-bold text-white tabular-nums">
                {formatCount(stopped)}
                <span className="sr-only"> {t('admin.twoDevices.badge')}</span>
              </span>
            ) : null}
            {key === 'prizes' && held > 0 ? (
              <span className="ms-1.5 rounded-pill bg-[#cc0000] px-1.5 text-xs font-bold text-white tabular-nums">
                {formatCount(held)}
                <span className="sr-only"> {t('admin.prizes.badge')}</span>
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      <h2 className="sr-only">{t(`admin.pages.${current}`)}</h2>
      <Section />
    </div>
  );
}
