import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  editMyReward,
  getMyRewardRequests,
  saveMyAd,
  submitMyReward,
  uploadMemberAdFile,
  type MyAd,
  type MyRewardRequest,
} from '@/api/advertisers';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { fromLocalInput, normalizeAdUrl, toLocalInput, weeksFromNow } from '@/features/admin/lib';
import {
  prepareAdUpload,
  RISKY_VIDEO_EXT,
  uploadPoster,
  UploadProblem,
  checkVideo,
  isPortrait,
  probeVideo,
} from '@/features/admin/media';
import { formatDateTime } from '@/features/rewards/format';
import { isPlayableLink } from '@/lib/ads';
import { resolveAdLink } from '@/api/media';
import { digitsOnly } from '@/lib/phone';
import { useSession } from '@/state/session';
import { getMyRewardResults } from '@/api/engagement';
import { WhatsAppIcon } from '@/components/icons';
import { prizeCodes } from '@/lib/prizeCodes';
import { whatsAppChatUrl } from '@/lib/whatsapp';
import { AdPreviewSheet, type AdPreview } from './AdPreviewSheet';
import { AdShapeGuide } from './AdShapeGuide';
import { AboutCreating, LearnMore } from './create';
import { CouponForm, MyCouponOffers } from './couponSheets';
import { DeliverSheetBody, HelpersSheetBody } from './delegateSheets';
import { useRoles } from './roles';
import { useAdvertiserSheets } from './sheetsStore';
import { categoryForSave, NO_CATEGORY } from './category';
import { MyAdLinkPicker } from './AdLinkPicker';
import { JoinWherePicker, LiveOnlyChip } from '@/features/rewards/JoinWhere';
import { MyAdsList } from './MyAdsList';
import { CategoryPicker, GovernoratePicker } from './pickers';
import { AdvertiserRequestForm } from './requestSheet';
import { CompressCanceled } from '@/features/admin/compressVideo';
import { useVideoShrink } from '@/features/admin/useVideoShrink';
import { VideoShrinkProgress } from '@/features/admin/VideoShrink';

const myAdsKey = (phone: string) => ['my-ads', phone] as const;
const myRewardsKey = (phone: string) => ['my-rewards', phone] as const;

const statusChip: Record<string, string> = {
  pending: 'bg-gold-soft text-gold-ink',
  published: 'bg-chip text-ok',
  approved: 'bg-chip text-ok',
  rejected: 'bg-chip text-danger',
};

// ---------------------------------------------------------------------------
// Publish / edit an ad
// ---------------------------------------------------------------------------

function AdForm({ editing, onDone }: { editing: MyAd | null; onDone: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const roles = useRoles();
  const fileInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState(
    editing
      ? { id: editing.category_id ?? null, newName: '' }
      : { ...NO_CATEGORY, id: roles.categoryId },
  );
  const [governorate, setGovernorate] = useState(editing?.governorate ?? '');
  const [source, setSource] = useState<'file' | 'youtube'>(
    editing && isPlayableLink(editing.url) ? 'youtube' : 'file',
  );
  const [file, setFile] = useState<File | null>(null);
  const [youtube, setYoutube] = useState(editing && isPlayableLink(editing.url) ? editing.url : '');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [link, setLink] = useState(editing?.link ?? '');
  const [expires, setExpires] = useState(toLocalInput(editing?.expires_at ?? weeksFromNow(1)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'upload' | 'save' | null>(null);
  const shrink = useVideoShrink();
  const [preview, setPreview] = useState<AdPreview | null>(null);
  const objectUrl = useRef<string | null>(null);
  const dropObjectUrl = () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  };
  useEffect(() => dropObjectUrl, []);

  const openPreview = () => {
    dropObjectUrl();
    let url = editing?.url ?? '';
    let mediaType = editing?.media_type ?? '';
    if (source === 'youtube') {
      url = normalizeAdUrl(youtube);
      mediaType = '';
    } else if (file) {
      url = URL.createObjectURL(file);
      objectUrl.current = url;
      mediaType = file.type.startsWith('video/') ? 'video' : 'image';
    }
    if (!url) {
      setError(t('admin.ads.errors.noMedia'));
      return;
    }
    setPreview({
      url,
      mediaType,
      title: title.trim(),
      description: description.trim(),
      link: link.trim(),
    });
  };

  const pick = async (f: File | null) => {
    setFile(f);
    setError(null);
    if (!f || !f.type.startsWith('video/')) return;
    const probe = await probeVideo(f);
    if (probe.ok && isPortrait(probe.width, probe.height)) {
      setFile(null);
      setError(t('admin.ads.errors.portraitVideo'));
    }
  };

  const save = async () => {
    setError(null);
    if (!title.trim()) {
      setError(t('advertiser.errors.noTitle'));
      return;
    }
    const expiresAt = fromLocalInput(expires);
    if (!expiresAt || Date.parse(expiresAt) <= Date.now()) {
      setError(t('advertiser.errors.noExpiry'));
      return;
    }
    const target = link.trim();
    if (target && !/^https?:\/\//i.test(target)) {
      setError(t('admin.ads.errors.badLink'));
      return;
    }
    try {
      let url = editing?.url ?? '';
      let mediaType: '' | 'image' | 'video' = (editing?.media_type ?? '') as '' | 'image' | 'video';
      // Editing without a new file keeps the current poster.
      let posterUrl = editing?.poster_url ?? '';
      let risky = false;
      if (source === 'youtube') {
        const typed = normalizeAdUrl(youtube);
        if (!isPlayableLink(typed)) {
          setError(t('advertiser.errors.badYoutube'));
          return;
        }
        setBusy('save');
        url = await resolveAdLink(typed);
        mediaType = '';
        posterUrl = '';
      } else if (file) {
        setBusy('upload');
        let prepared;
        try {
          prepared = await prepareAdUpload(file, shrink.begin());
        } finally {
          shrink.end();
        }
        if (prepared.mediaType === 'video') {
          await checkVideo(prepared.blob);
          risky = RISKY_VIDEO_EXT.has(prepared.extension);
        }
        url = await uploadMemberAdFile(phone, prepared.blob, prepared.extension);
        mediaType = prepared.mediaType;
        posterUrl =
          prepared.mediaType === 'video'
            ? await uploadPoster(prepared.blob, (pic, ext) => uploadMemberAdFile(phone, pic, ext))
            : '';
      } else if (!editing) {
        setError(t('admin.ads.errors.noMedia'));
        return;
      }
      setBusy('save');
      const r = await saveMyAd(phone, editing?.id ?? null, {
        url,
        mediaType,
        posterUrl,
        title: title.trim(),
        description: description.trim(),
        link: target,
        expiresAt,
        category: categoryForSave(category),
        governorate,
      });
      void queryClient.invalidateQueries({ queryKey: myAdsKey(phone) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ads });
      if (risky) toastError(t('admin.ads.riskyVideo'));
      else
        toast(r.status === 'pending' ? t('advertiser.sentForReview') : t('advertiser.published'));
      onDone();
    } catch (e) {
      if (e instanceof CompressCanceled) return;
      setError(e instanceof UploadProblem ? t(`admin.ads.errors.${e.kind}`) : errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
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
      <div role="group" aria-label={t('admin.ads.source')} className="flex gap-2">
        {(['file', 'youtube'] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={source === s}
            onClick={() => {
              setSource(s);
              setError(null);
            }}
            className="relative h-9 rounded-chip bg-chip px-3 text-sm font-semibold after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {t(`advertiser.source.${s}`)}
          </button>
        ))}
      </div>
      {source === 'file' ? (
        <>
          <AdShapeGuide />
          <Button onClick={() => fileInput.current?.click()} className="self-start">
            {file
              ? t('admin.ads.fileChosen', { name: file.name })
              : editing
                ? t('advertiser.replaceFile')
                : t('admin.ads.pickFile')}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*"
            aria-label={t('admin.ads.pickFile')}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              void pick(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
        </>
      ) : (
        <TextField
          label={t('advertiser.youtubeLabel')}
          dir="ltr"
          type="url"
          value={youtube}
          onChange={(e) => setYoutube(e.target.value)}
        />
      )}
      <TextField
        label={t('admin.ads.title')}
        maxLength={120}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-sub">{t('admin.ads.description')}</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-chip border border-line bg-surface p-3 fs-16 outline-none focus:border-ink"
        />
      </label>
      <TextField
        label={t('admin.ads.link')}
        dir="ltr"
        type="url"
        value={link}
        onChange={(e) => setLink(e.target.value)}
      />
      <CategoryPicker value={category} onChange={setCategory} />
      <GovernoratePicker value={governorate} onChange={setGovernorate} />
      <TextField
        label={t('admin.ads.expires')}
        type="datetime-local"
        value={expires}
        onChange={(e) => setExpires(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {[1, 2, 4].map((w) => (
          <Button key={w} onClick={() => setExpires(toLocalInput(weeksFromNow(w)))}>
            {t('admin.ads.weeks', { count: w })}
          </Button>
        ))}
      </div>
      <Button onClick={openPreview} block>
        {t('advertiser.preview.button')}
      </Button>
      <AdPreviewSheet
        preview={preview}
        onClose={() => {
          setPreview(null);
          dropObjectUrl();
        }}
      />
      <VideoShrinkProgress progress={shrink.progress} onCancel={shrink.cancel} />
      <Button type="submit" variant="primary" size="lg" block disabled={busy !== null}>
        {busy === 'upload'
          ? t('admin.ads.uploading')
          : busy === 'save'
            ? t('common.saving')
            : editing
              ? t('advertiser.saveEdit')
              : t('advertiser.submitAd')}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Create a reward / my rewards
// ---------------------------------------------------------------------------

const toInt = (v: string, fallback: number) => {
  const n = Number.parseInt(digitsOnly(v), 10);
  return Number.isNaN(n) ? fallback : n;
};

function RewardForm({ editing, onDone }: { editing: MyRewardRequest | null; onDone: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const roles = useRoles();
  const locked = editing?.locked ?? false;
  const [d, setD] = useState(() => ({
    title: editing?.title ?? '',
    description: editing?.description ?? '',
    points: String(editing?.points ?? Math.max(10, roles.minRewardPoints)),
    min: String(editing?.min ?? 10),
    winners: String(editing?.winners ?? 1),
    hours: String(Math.floor((editing?.countdown ?? 59) / 60)),
    minutes: String((editing?.countdown ?? 59) % 60),
    codes: editing?.codes ?? prizeCodes(1),
    link: editing?.link ?? '',
    email: editing?.email ?? '',
    adId: editing?.ad_id ?? '',
    liveOnly: editing?.live_only ?? false,
  }));
  // Codes follow the number of winners until the creator edits them by hand (a saved prize already
  // has its own).
  const [codesEdited, setCodesEdited] = useState(editing !== null);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof d>) => {
    setD((x) => {
      const next = { ...x, ...patch };
      if (patch.winners !== undefined && !codesEdited) {
        const n = toInt(patch.winners, 0);
        if (n >= 1 && n <= 100) next.codes = prizeCodes(n);
      }
      return next;
    });
    setError(null);
  };
  const submit = useMutation({
    mutationFn: () => {
      const h = toInt(d.hours, 0);
      const m = toInt(d.minutes, 0);
      const input = {
        title: d.title.trim(),
        description: d.description.trim(),
        points: toInt(d.points, 0),
        min: toInt(d.min, 0),
        winners: toInt(d.winners, 0),
        countdownMinutes: h * 60 + m,
        codes: d.codes.trim(),
        link: d.link.trim(),
        email: d.email.trim(),
        adId: d.adId || null,
        liveOnly: d.liveOnly,
      };
      return editing ? editMyReward(phone, editing.id, input) : submitMyReward(phone, input);
    },
    onSuccess: (status) => {
      if (editing) toast(t(`advertiser.rewardEdit.${status === 'pending' ? 'sent' : 'saved'}`));
      else toast(t(status === 'pending' ? 'advertiser.rewardSent' : 'advertiser.rewardPublished'));
      void queryClient.invalidateQueries({ queryKey: myRewardsKey(phone) });
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!d.title.trim()) {
          setError(t('advertiser.errors.noRewardTitle'));
          return;
        }
        if (toInt(d.points, 0) < roles.minRewardPoints) {
          setError(t('advertiser.errors.minPoints', { count: roles.minRewardPoints }));
          return;
        }
        const h = toInt(d.hours, 0);
        const m = toInt(d.minutes, 0);
        if (h > 23 || m > 59 || h * 60 + m < 1) {
          setError(t('admin.rewards.countdownInvalid'));
          return;
        }
        submit.mutate();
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
      {locked || editing?.reward_id ? (
        <p className="rounded-chip bg-chip px-3 py-2 text-sm">
          {locked ? `${t('advertiser.rewardEdit.locked')} ` : ''}
          {roles.needsApproval ? t('advertiser.rewardEdit.liveNote') : ''}
        </p>
      ) : null}
      <TextField
        label={t('admin.rewards.title')}
        disabled={locked}
        maxLength={120}
        value={d.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <TextField
        label={t('admin.rewards.description')}
        disabled={locked}
        value={d.description}
        onChange={(e) => set({ description: e.target.value })}
      />
      {/* Only advertisers may broadcast. */}
      {roles.advertiser || d.liveOnly ? (
        <JoinWherePicker liveOnly={d.liveOnly} onChange={(liveOnly) => set({ liveOnly })} />
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <TextField
          label={t('admin.rewards.points')}
          disabled={locked}
          inputMode="numeric"
          value={d.points}
          onChange={(e) => set({ points: e.target.value })}
        />
        <TextField
          label={t('admin.rewards.min')}
          inputMode="numeric"
          value={d.min}
          onChange={(e) => set({ min: e.target.value })}
        />
        <TextField
          label={t('admin.rewards.winners')}
          inputMode="numeric"
          value={d.winners}
          onChange={(e) => set({ winners: e.target.value })}
        />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-sub">
          {t('admin.rewards.countdown')}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <TextField
            label={t('admin.rewards.countdownHours')}
            inputMode="numeric"
            maxLength={2}
            value={d.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
          <TextField
            label={t('admin.rewards.countdownMinutes')}
            inputMode="numeric"
            maxLength={2}
            value={d.minutes}
            onChange={(e) => set({ minutes: e.target.value })}
          />
        </div>
        <p className="text-xs text-sub">{t('admin.rewards.countdownHint')}</p>
      </fieldset>
      <p className="rounded-chip bg-chip px-3 py-2 text-sm">
        {t('advertiser.deductAlways', { count: roles.minRewardPoints })}
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-sub">{t('advertiser.codesLabel')}</span>
        <textarea
          rows={3}
          dir="ltr"
          value={d.codes}
          onChange={(e) => {
            setCodesEdited(true);
            set({ codes: e.target.value });
          }}
          className="w-full rounded-chip border border-line bg-surface p-3 font-mono fs-16 outline-none focus:border-ink"
        />
        <span className="text-xs text-sub">{t('advertiser.codesHint')}</span>
      </label>
      <TextField
        label={t('admin.rewards.link')}
        dir="ltr"
        type="url"
        value={d.link}
        onChange={(e) => set({ link: e.target.value })}
      />
      <TextField
        label={t('advertiser.emailLabel')}
        dir="ltr"
        type="email"
        inputMode="email"
        hint={t('advertiser.emailHint')}
        value={d.email}
        onChange={(e) => set({ email: e.target.value })}
      />
      <MyAdLinkPicker value={d.adId} onChange={(adId) => set({ adId })} />
      <Button type="submit" variant="primary" size="lg" block disabled={submit.isPending}>
        {submit.isPending
          ? t('common.saving')
          : t(editing ? 'advertiser.saveEdit' : 'advertiser.submitReward')}
      </Button>
      {editing ? null : <LearnMore kind="reward" />}
    </form>
  );
}

function MyRewards() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const open = useAdvertiserSheets((s) => s.open);
  const q = useQuery({
    queryKey: myRewardsKey(phone),
    queryFn: () => getMyRewardRequests(phone),
    enabled: Boolean(phone),
    refetchInterval: 15_000,
  });
  const results = useQuery({
    queryKey: ['my-reward-results', phone],
    queryFn: () => getMyRewardResults(phone),
    enabled: Boolean(phone),
    refetchInterval: 15_000,
  });
  const rows = q.data ?? [];
  return (
    <div className="flex flex-col gap-3 pb-2">
      <Button variant="primary" onClick={() => open('reward')} className="self-start">
        + {t('advertiser.create.reward')}
      </Button>
      {(results.data ?? []).length ? (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">{t('advertiser.results.title')}</h3>
          <ul className="flex flex-col gap-3">
            {(results.data ?? []).map((r) => (
              <li key={r.reward_id} className="rounded-chip bg-chip p-3">
                <p className="font-bold">{r.title}</p>
                <p className="text-xs text-sub">
                  {r.round_status === 'counting'
                    ? t('advertiser.results.counting')
                    : t('advertiser.results.joined', { count: r.joined, min: r.min ?? 0 })}
                </p>
                {r.winners.length ? (
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {r.winners.map((w) => (
                      <li key={w.rank} className="flex items-center gap-2 text-sm">
                        <span className="font-bold tabular-nums">#{w.rank}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {w.name}{' '}
                          <bdi dir="ltr" className="text-sub tabular-nums">
                            {w.phone}
                          </bdi>
                        </span>
                        <span className={w.claimed ? 'text-xs text-ok' : 'text-xs text-sub'}>
                          {w.claimed
                            ? t('advertiser.results.claimed')
                            : t('advertiser.results.notYet')}
                        </span>
                        <a
                          href={whatsAppChatUrl(w.phone, '')}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('advertiser.results.whatsapp', { name: w.name })}
                          data-brand-green=""
                          className="relative grid size-9 shrink-0 place-items-center rounded-full bg-wa text-on-wa after:absolute after:-inset-1 after:content-['']"
                        >
                          <WhatsAppIcon />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : r.last_drawn_at === null ? null : (
                  <p className="mt-1 text-xs text-sub">{t('advertiser.results.noWinners')}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {q.isPending ? (
        <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-sub">{t('advertiser.noRewards')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 py-3">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 truncate font-bold">{r.title}</p>
                <span
                  className={`shrink-0 rounded-chip px-2 py-0.5 text-xs font-semibold ${statusChip[r.status] ?? ''}`}
                >
                  {r.reward_id && r.status === 'pending'
                    ? t('advertiser.rewardEdit.pending')
                    : t(`advertiser.status.${r.status}`)}
                </span>
              </div>
              <p className="text-xs text-sub">
                {t('rewards.points', { count: r.points })} • {formatDateTime(r.created_at)}{' '}
                {r.live_only ? <LiveOnlyChip /> : null}
              </p>
              {r.status === 'rejected' && r.reward_id ? (
                <p className="text-sm text-danger">{t('advertiser.rewardEdit.rejected')}</p>
              ) : null}
              {r.status === 'rejected' && r.review_note ? (
                <p className="text-sm text-danger">
                  {t('advertiser.reason', { note: r.review_note })}
                </p>
              ) : null}
              <Button className="self-start" onClick={() => open('reward', { reward: r })}>
                {t('advertiser.edit')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** All advertiser / reward-creator sheets; mounted once in the app shell. */
export function AdvertiserSheets() {
  const { t } = useTranslation();
  const sheet = useAdvertiserSheets((s) => s.sheet);
  const editing = useAdvertiserSheets((s) => s.editing);
  const open = useAdvertiserSheets((s) => s.open);
  const close = useAdvertiserSheets((s) => s.close);
  const about = useAdvertiserSheets((s) => s.about);
  const roles = useRoles();
  const signedIn = useSession((s) => Boolean(s.account));
  if (!signedIn) return null;
  const onOpenChange = (o: boolean) => {
    if (!o) close();
  };
  return (
    <>
      <Sheet
        open={sheet === 'ad' && roles.advertiser}
        onOpenChange={onOpenChange}
        title={t(editing.ad ? 'advertiser.editAd' : 'advertiser.create.ad')}
        description={roles.needsApproval ? t('advertiser.reviewNote') : undefined}
      >
        <AdForm key={editing.ad?.id ?? 'new'} editing={editing.ad} onDone={() => open('myAds')} />
        {editing.ad ? null : <LearnMore kind="ad" />}
      </Sheet>
      <Sheet
        open={sheet === 'myAds' && roles.advertiser}
        onOpenChange={onOpenChange}
        title={t('advertiser.myAds')}
      >
        <MyAdsList />
      </Sheet>
      <Sheet
        open={sheet === 'reward' && roles.rewards}
        onOpenChange={onOpenChange}
        title={t(editing.reward ? 'advertiser.editReward' : 'advertiser.create.reward')}
        description={roles.needsApproval ? t('advertiser.reviewNote') : undefined}
      >
        <RewardForm
          key={editing.reward?.id ?? 'new'}
          editing={editing.reward}
          onDone={() => open('myRewards')}
        />
      </Sheet>
      <Sheet
        open={sheet === 'myRewards' && roles.rewards}
        onOpenChange={onOpenChange}
        title={t('advertiser.myRewards')}
      >
        <MyRewards />
      </Sheet>
      <Sheet
        open={sheet === 'request' && !roles.advertiser}
        onOpenChange={onOpenChange}
        title={t('advertiser.request.title')}
        description={t('advertiser.request.description')}
      >
        <AdvertiserRequestForm />
      </Sheet>
      <Sheet
        open={sheet === 'about'}
        onOpenChange={onOpenChange}
        title={t(`advertiser.create.${about}`)}
      >
        <AboutCreating kind={about} />
      </Sheet>
      <Sheet
        open={sheet === 'coupon' && roles.coupons}
        onOpenChange={onOpenChange}
        title={t(editing.coupon ? 'advertiser.coupon.editTitle' : 'advertiser.create.coupon')}
        description={
          roles.needsApproval && !editing.coupon ? t('advertiser.reviewNote') : undefined
        }
      >
        <CouponForm key={editing.coupon?.id ?? 'new'} editing={editing.coupon} />
      </Sheet>
      <Sheet
        open={sheet === 'myOffers' && roles.advertiser}
        onOpenChange={onOpenChange}
        title={t('advertiser.coupon.mine')}
      >
        <MyCouponOffers />
      </Sheet>
      <Sheet
        open={sheet === 'helpers' && roles.advertiser}
        onOpenChange={onOpenChange}
        title={t('advertiser.helpers.title')}
      >
        <HelpersSheetBody />
      </Sheet>
      <Sheet
        open={sheet === 'deliver' && roles.delegate}
        onOpenChange={onOpenChange}
        title={t('advertiser.helpers.deliverTitle')}
      >
        <DeliverSheetBody />
      </Sheet>
    </>
  );
}
