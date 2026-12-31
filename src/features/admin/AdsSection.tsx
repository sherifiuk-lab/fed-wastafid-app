import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  categoryIdFor,
  createAd,
  deleteAd,
  getOwners,
  getShareStatsAdmin,
  listAdsAdmin,
  listCategoriesAdmin,
  reviewAd,
  updateAd,
  uploadAdFile,
  type AdRow,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { AdPreviewSheet, type AdPreview } from '@/features/advertiser/AdPreviewSheet';
import { AdShapeGuide } from '@/features/advertiser/AdShapeGuide';
import { useErrorText } from '@/features/account/useErrorText';
import { formatDateTime } from '@/features/rewards/format';
import { getAdViews } from '@/api/advertisers';
import { adKind, linkKind, youTubeThumb } from '@/lib/ads';
import { resolveAdLink } from '@/api/media';
import { formatCompact } from '@/lib/format';
import { cn } from '@/components/ui/cn';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import {
  adUrlProblem,
  fromLocalInput,
  normalizeAdUrl,
  reorder,
  reorderWithin,
  toLocalInput,
  weeksFromNow,
} from './lib';
import { checkVideo, prepareAdUpload, RISKY_VIDEO_EXT, uploadPoster, UploadProblem } from './media';
import { useAdminMutation } from './useAdminMutation';
import { CompressCanceled } from './compressVideo';
import { useVideoShrink } from './useVideoShrink';
import { VideoShrinkProgress } from './VideoShrink';
import { CategoryPicker, GovernoratePicker } from '@/features/advertiser/pickers';
import { categoryForSave, NO_CATEGORY } from '@/features/advertiser/category';
import type { CategoryChoice } from '@/api/advertisers';
import { CATEGORY_COLORS } from './categoryColors';

interface Draft {
  /** Editing: the member chose to replace the picture or video. */
  replace: boolean;
  source: 'file' | 'url';
  file: File | null;
  url: string;
  title: string;
  description: string;
  link: string;
  expires: string;
  category: CategoryChoice;
  governorate: string;
}

const emptyDraft: Draft = {
  replace: false,
  source: 'file',
  file: null,
  url: '',
  title: '',
  description: '',
  link: '',
  expires: '',
  category: NO_CATEGORY,
  governorate: '',
};

function AdForm({
  editing,
  nextSort,
  onDone,
}: {
  editing: AdRow | null;
  nextSort: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>(() =>
    editing
      ? {
          replace: false,
          source: 'file',
          file: null,
          url: '',
          title: editing.title,
          description: editing.description,
          link: editing.link,
          expires: toLocalInput(editing.expires_at),
          category: { id: editing.category_id, newName: '' },
          governorate: editing.governorate,
        }
      : emptyDraft,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'upload' | 'save' | null>(null);
  const shrink = useVideoShrink();
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(null);
  };

  const save = async () => {
    const link = draft.link.trim();
    if (link && !/^https?:\/\//i.test(link)) {
      setError(t('admin.ads.errors.badLink'));
      return;
    }
    const expiresAt = fromLocalInput(draft.expires);
    if (draft.expires && (!expiresAt || Date.parse(expiresAt) <= Date.now())) {
      setError(t('admin.ads.errors.pastExpiry'));
      return;
    }
    const meta = {
      title: draft.title.trim().slice(0, 120),
      description: draft.description.trim().slice(0, 2000),
      link,
      expires_at: expiresAt,
      category_id: null as string | null,
      governorate: draft.governorate,
    };
    // The picture or video: uploaded, or a link. Null when something is missing (error shown).
    const media = async (): Promise<{
      url: string;
      mediaType: AdRow['media_type'];
      posterUrl: string;
      risky: boolean;
    } | null> => {
      if (draft.source === 'file') {
        if (!draft.file) {
          setError(t('admin.ads.errors.noMedia'));
          return null;
        }
        setBusy('upload');
        let prepared;
        try {
          prepared = await prepareAdUpload(draft.file, shrink.begin());
        } finally {
          shrink.end();
        }
        let risky = false;
        if (prepared.mediaType === 'video') {
          await checkVideo(prepared.blob);
          risky = RISKY_VIDEO_EXT.has(prepared.extension);
        }
        const url = await uploadAdFile(prepared.blob, prepared.extension);
        const posterUrl =
          prepared.mediaType === 'video' ? await uploadPoster(prepared.blob, uploadAdFile) : '';
        return { url, mediaType: prepared.mediaType, posterUrl, risky };
      }
      let url = normalizeAdUrl(draft.url);
      if (!url) {
        setError(t('admin.ads.errors.noMedia'));
        return null;
      }
      setBusy('save');
      url = await resolveAdLink(url);
      const problem = adUrlProblem(url);
      if (problem) {
        setError(t(`admin.ads.errors.${problem}`));
        return null;
      }
      const kind = adKind({ url, mediaType: '' });
      return {
        url,
        mediaType: kind === 'video' ? 'video' : kind === 'image' ? 'image' : '',
        posterUrl: '',
        risky: false,
      };
    };
    try {
      const category = categoryForSave(draft.category);
      meta.category_id = category.newName
        ? await categoryIdFor(category.newName, CATEGORY_COLORS[6])
        : category.id;
      if (editing) {
        // Same ad (views and place in the strip kept); a new file only if asked for.
        const m = draft.replace ? await media() : null;
        if (draft.replace && !m) return;
        setBusy('save');
        await updateAd(
          editing.id,
          m ? { ...meta, url: m.url, media_type: m.mediaType, poster_url: m.posterUrl } : meta,
        );
        if (m?.risky) toastError(t('admin.ads.riskyVideo'));
        else toast(t('admin.ads.saved'));
      } else {
        const m = await media();
        if (!m) return;
        setBusy('save');
        await createAd(
          { url: m.url, media_type: m.mediaType, poster_url: m.posterUrl, ...meta },
          nextSort,
        );
        if (m.risky) toastError(t('admin.ads.riskyVideo'));
        else toast(t('admin.ads.saved'));
      }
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
      {editing && !draft.replace ? (
        <Button className="self-start" onClick={() => set({ replace: true })}>
          {t('admin.ads.replaceMedia')}
        </Button>
      ) : null}
      {!editing || draft.replace ? (
        <>
          <div role="group" aria-label={t('admin.ads.source')} className="flex gap-2">
            {(['file', 'url'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={draft.source === s}
                onClick={() => set({ source: s })}
                className="relative h-9 rounded-chip bg-chip px-3 text-sm font-semibold after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] aria-pressed:bg-primary aria-pressed:text-on-primary"
              >
                {t(`admin.ads.${s}`)}
              </button>
            ))}
          </div>
          {draft.source === 'file' ? (
            <>
              <AdShapeGuide />
              <Button onClick={() => fileInput.current?.click()} className="self-start">
                {draft.file
                  ? t('admin.ads.fileChosen', { name: draft.file.name })
                  : t('admin.ads.pickFile')}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*,video/*"
                aria-label={t('admin.ads.pickFile')}
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => set({ file: e.target.files?.[0] ?? null })}
              />
            </>
          ) : (
            <TextField
              label={t('admin.ads.urlLabel')}
              dir="ltr"
              type="url"
              value={draft.url}
              onChange={(e) => set({ url: e.target.value })}
            />
          )}
        </>
      ) : null}
      <TextField
        label={t('admin.ads.title')}
        maxLength={120}
        value={draft.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-sub">{t('admin.ads.description')}</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={draft.description}
          onChange={(e) => set({ description: e.target.value })}
          className="w-full rounded-chip border border-line bg-surface p-3 text-[16px] outline-none focus:border-ink"
        />
      </label>
      <TextField
        label={t('admin.ads.link')}
        dir="ltr"
        type="url"
        value={draft.link}
        onChange={(e) => set({ link: e.target.value })}
      />
      <CategoryPicker value={draft.category} onChange={(category) => set({ category })} />
      <GovernoratePicker
        value={draft.governorate}
        onChange={(governorate) => set({ governorate })}
      />
      <TextField
        label={t('admin.ads.expires')}
        type="datetime-local"
        value={draft.expires}
        onChange={(e) => set({ expires: e.target.value })}
      />
      <div className="flex flex-wrap gap-2">
        {[1, 2, 4].map((w) => (
          <Button key={w} onClick={() => set({ expires: toLocalInput(weeksFromNow(w)) })}>
            {t('admin.ads.weeks', { count: w })}
          </Button>
        ))}
        <Button onClick={() => set({ expires: '' })}>{t('admin.ads.noExpiry')}</Button>
      </div>
      <VideoShrinkProgress progress={shrink.progress} onCancel={shrink.cancel} />
      <Button type="submit" variant="primary" size="lg" block disabled={busy !== null}>
        {busy === 'upload'
          ? t('admin.ads.uploading')
          : busy === 'save'
            ? t('common.saving')
            : editing
              ? t('advertiser.saveEdit')
              : t('admin.ads.save')}
      </Button>
    </form>
  );
}

/** Ads: upload or link, order, expiry, stop and delete (HANDOFF §2 storage bucket `ads`). */
export function AdsSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const ads = useQuery({ queryKey: ['admin', 'ads'], queryFn: listAdsAdmin });
  const stats = useQuery({ queryKey: ['admin', 'share-stats'], queryFn: getShareStatsAdmin });
  const [form, setForm] = useState<{ editing: AdRow | null } | null>(null);
  const [deleting, setDeleting] = useState<AdRow | null>(null);
  const [stopping, setStopping] = useState<AdRow | null>(null);
  const [rejecting, setRejecting] = useState<AdRow | null>(null);
  const [previewing, setPreviewing] = useState<AdPreview | null>(null);
  const [reason, setReason] = useState('');
  const list = ads.data ?? [];
  const ownerPhones = list.flatMap((a) => (a.owner_phone ? [a.owner_phone] : []));
  const owners = useQuery({
    queryKey: ['admin', 'owners', ownerPhones],
    queryFn: () => getOwners(ownerPhones),
    enabled: ownerPhones.length > 0,
  });
  const views = useQuery({ queryKey: ['admin', 'ad-views'], queryFn: getAdViews });
  const categories = useQuery({ queryKey: ['admin', 'categories'], queryFn: listCategoriesAdmin });
  const pendingCount = list.filter((a) => a.status === 'pending').length;
  // Fixed at mount: enough to tell live from expired ads.
  const [now] = useState(() => Date.now());

  // «الكل» moves ads in the whole strip; one category moves them inside that category only.
  const [catFilter, setCatFilter] = useState('');
  const shown = catFilter ? list.filter((a) => a.category_id === catFilter) : list;
  const move = useAdminMutation(async (v: { index: number; delta: -1 | 1 }) => {
    const moves = catFilter
      ? reorderWithin(shown, v.index, v.delta)
      : reorder(list, v.index, v.delta);
    for (const r of moves) await updateAd(r.id, { sort_order: r.sort_order });
  });
  const stop = useAdminMutation(
    (id: string) => updateAd(id, { expires_at: new Date().toISOString() }),
    t('admin.ads.stopped'),
  );
  const remove = useAdminMutation((ad: AdRow) => deleteAd(ad), t('admin.ads.deleted'));
  const review = useAdminMutation(
    (v: { id: string; approve: boolean; note?: string }) => reviewAd(v.id, v.approve, v.note),
    (v) => (v.approve ? t('admin.review.approved') : t('admin.review.rejected')),
  );

  return (
    <div className="ps-4 pe-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold">{t('admin.ads.list')}</h3>
        <Button variant="primary" onClick={() => setForm({ editing: null })}>
          {t('admin.ads.new')}
        </Button>
      </div>
      {pendingCount ? (
        <p className="mb-2 rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          {t('admin.review.pendingAds', { count: pendingCount })}
        </p>
      ) : null}
      {categories.data?.length ? (
        <div
          role="group"
          aria-label={t('admin.ads.filterLabel')}
          className="mb-2 flex flex-wrap gap-1.5"
        >
          {[{ id: '', name: t('admin.ads.filterAll'), color: '' }, ...categories.data].map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={catFilter === c.id}
              onClick={() => setCatFilter(c.id)}
              style={c.color ? { backgroundColor: c.color } : undefined}
              className={`h-8 rounded-pill px-3 text-sm font-semibold ring-offset-2 ring-offset-surface ${
                c.color ? 'text-white' : 'bg-chip'
              } ${catFilter === c.id ? 'ring-2 ring-ink' : ''}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
      {catFilter ? <p className="mb-2 text-xs text-sub">{t('admin.ads.filterHint')}</p> : null}
      {shown.length ? (
        <ul className="divide-y divide-line">
          {shown.map((ad, i) => {
            const expired = Boolean(ad.expires_at && Date.parse(ad.expires_at) <= now);
            const s = stats.data?.per_ad[ad.id];
            const kind = adKind({ url: ad.url, mediaType: ad.media_type });
            return (
              <li key={ad.id} className="flex gap-3 py-3">
                <div
                  className={cn(
                    'aspect-video w-28 shrink-0 self-start overflow-hidden rounded-chip bg-black',
                    expired && 'opacity-50',
                  )}
                >
                  {kind === 'image' ? (
                    <img src={ad.url} alt="" className="size-full object-cover" />
                  ) : null}
                  {kind === 'video' ? (
                    <video
                      src={ad.url}
                      muted
                      preload="metadata"
                      className="size-full object-cover"
                    />
                  ) : null}
                  {kind === 'youtube' || kind === 'embed' || kind === 'link' ? (
                    youTubeThumb(ad.url) ? (
                      <img
                        src={youTubeThumb(ad.url) ?? ''}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="grid size-full place-items-center text-xs font-semibold text-white">
                        ▶ {t(`home.ads.link.${linkKind(ad.url)}`)}
                      </span>
                    )
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {ad.title || t('home.share.untitled')}
                  </p>
                  {ad.category_id || ad.governorate ? (
                    <p className="flex flex-wrap items-center gap-1 text-xs text-sub">
                      {categories.data?.find((c) => c.id === ad.category_id) ? (
                        <span
                          style={{
                            backgroundColor: categories.data.find((c) => c.id === ad.category_id)
                              ?.color,
                          }}
                          className="rounded-chip px-1.5 font-semibold text-white"
                        >
                          {categories.data.find((c) => c.id === ad.category_id)?.name}
                        </span>
                      ) : null}
                      {ad.governorate
                        ? t('admin.ads.onlyIn', { governorate: ad.governorate })
                        : null}
                    </p>
                  ) : null}
                  <p className="text-xs text-sub">
                    {ad.status === 'published' || expired ? (
                      <span className={expired ? 'text-danger' : 'text-ok'}>
                        {expired ? t('admin.ads.expired') : t('admin.ads.live')}
                      </span>
                    ) : null}
                    {ad.expires_at
                      ? ` • ${t('admin.ads.until', { date: formatDateTime(ad.expires_at) })}`
                      : ''}
                  </p>
                  {ad.owner_phone ? (
                    <p className="truncate text-xs text-sub">
                      {t('admin.review.by', {
                        name: owners.data?.[ad.owner_phone]?.name ?? '',
                        governorate: owners.data?.[ad.owner_phone]?.governorate || '—',
                      })}{' '}
                      <bdi dir="ltr" className="tabular-nums">
                        {ad.owner_phone}
                      </bdi>
                    </p>
                  ) : null}
                  {ad.status !== 'published' ? (
                    <p className="text-xs font-semibold">
                      <span
                        className={
                          ad.status === 'pending'
                            ? 'rounded-chip bg-gold-soft px-1.5 text-gold-ink'
                            : 'rounded-chip bg-live-soft px-1.5 text-danger'
                        }
                      >
                        {t(`advertiser.status.${ad.status === 'pending' ? 'pending' : 'rejected'}`)}
                      </span>
                      {ad.status === 'rejected' && ad.review_note
                        ? ` ${t('advertiser.reason', { note: ad.review_note })}`
                        : ''}
                    </p>
                  ) : null}
                  <p className="text-xs text-sub">
                    {t('admin.review.views', {
                      count: formatCompact(views.data?.[ad.id] ?? 0),
                    })}
                    {s ? ` • ${t('admin.ads.opens', { count: s.opens, sharers: s.sharers })}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      aria-label={`${t('advertiser.preview.button')}: ${ad.title}`}
                      onClick={() =>
                        setPreviewing({
                          url: ad.url,
                          mediaType: ad.media_type,
                          title: ad.title,
                          description: ad.description,
                          link: ad.link,
                        })
                      }
                    >
                      {t('advertiser.preview.button')}
                    </Button>
                    {ad.status !== 'published' ? (
                      <Button
                        variant="primary"
                        disabled={review.isPending}
                        onClick={() => review.mutate({ id: ad.id, approve: true })}
                      >
                        {t('admin.review.approve')}
                      </Button>
                    ) : null}
                    {ad.status === 'pending' ? (
                      <Button
                        variant="danger"
                        onClick={() => {
                          setReason('');
                          setRejecting(ad);
                        }}
                      >
                        {t('admin.review.reject')}
                      </Button>
                    ) : null}
                    <Button
                      aria-label={`${t('admin.ads.up')}: ${ad.title}`}
                      disabled={i === 0 || move.isPending}
                      onClick={() => move.mutate({ index: i, delta: -1 })}
                    >
                      ↑
                    </Button>
                    <Button
                      aria-label={`${t('admin.ads.down')}: ${ad.title}`}
                      disabled={i === shown.length - 1 || move.isPending}
                      onClick={() => move.mutate({ index: i, delta: 1 })}
                    >
                      ↓
                    </Button>
                    <Button onClick={() => setForm({ editing: ad })}>{t('admin.ads.edit')}</Button>
                    {!expired ? (
                      <Button onClick={() => setStopping(ad)}>{t('admin.ads.stop')}</Button>
                    ) : null}
                    <Button variant="danger" onClick={() => setDeleting(ad)}>
                      {t('admin.ads.delete')}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : ads.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.ads.empty')}</p>
      ) : null}

      <Sheet
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        title={form?.editing ? t('admin.ads.edit') : t('admin.ads.new')}
      >
        {form ? (
          <AdForm
            key={form.editing?.id ?? 'new'}
            editing={form.editing}
            nextSort={Math.max(0, ...list.map((a) => a.sort_order)) + 1}
            onDone={() => {
              setForm(null);
              void queryClient.invalidateQueries({ queryKey: ['admin'] });
              void queryClient.invalidateQueries({ queryKey: ['ads'] });
            }}
          />
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={rejecting !== null}
        danger
        title={t('admin.review.rejectTitle', { title: rejecting?.title ?? '' })}
        body={t('admin.review.rejectBody')}
        confirmLabel={t('admin.review.reject')}
        busy={review.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={() => {
          if (rejecting)
            review.mutate(
              { id: rejecting.id, approve: false, note: reason },
              { onSuccess: () => setRejecting(null) },
            );
        }}
      >
        <TextField
          label={t('admin.review.reason')}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmSheet>
      <ConfirmSheet
        open={stopping !== null}
        danger
        title={t('admin.ads.stopTitle', { title: stopping?.title ?? '' })}
        body={t('admin.ads.stopBody')}
        confirmLabel={t('admin.ads.stop')}
        busy={stop.isPending}
        onClose={() => setStopping(null)}
        onConfirm={() => {
          if (stopping) stop.mutate(stopping.id, { onSuccess: () => setStopping(null) });
        }}
      />
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.ads.deleteTitle')}
        body={t('admin.ads.deleteBody')}
        confirmLabel={t('admin.ads.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting, { onSuccess: () => setDeleting(null) });
        }}
      />
      <AdPreviewSheet preview={previewing} onClose={() => setPreviewing(null)} />
    </div>
  );
}
