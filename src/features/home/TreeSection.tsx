import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendToAdmin } from '@/api/home';
import { WhatsAppIcon } from '@/components/icons';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { useSourceOff } from '@/features/points/sources';
import type { ContactCandidate } from '@/lib/contacts/parse';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import {
  filterContacts,
  isNewContact,
  useTree,
  type TreeContact,
  type TreeFilter,
} from '@/state/tree';
import { AddContacts } from './AddContacts';
import { useAds, useShareStats } from './queries';
import { useSendState } from './sendState';
import { useChosenAd, useSendToContact } from './useWhatsAppSend';

const PAGE = 100;

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 py-3">
      <span className="text-xl font-bold tabular-nums">{formatCount(value)}</span>
      <span className="text-xs text-sub">{label}</span>
    </div>
  );
}

/** «وصلوا للشجرة / فتحوا رابطك / سجّلوا منك» (moved here from above the ads, 2026-12-11). */
function TreeStats() {
  const { t } = useTranslation();
  const s = useShareStats().data;
  const localSent = useTree((x) => x.contacts.filter((c) => c.adminSentAt).length);
  return (
    <div className="mb-3 flex divide-x divide-line rounded-chip border border-line">
      <Stat value={Math.max(s?.sentToAdmin ?? 0, localSent)} label={t('home.statSent')} />
      <Stat value={s?.opensTotal ?? 0} label={t('home.statOpens')} />
      <Stat value={s?.signups ?? 0} label={t('home.statSignups')} />
    </div>
  );
}
const FILTERS: TreeFilter[] = ['all', 'new', 'sent'];

function useSendToAdmin() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const sourceOff = useSourceOff();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  return useMutation({
    mutationFn: (list: readonly TreeContact[]) =>
      sendToAdmin(
        account?.phone ?? '',
        list.map((c) => ({ name: c.name || 'عضو', phone: c.phone })),
      ),
    onSuccess: (result, list) => {
      useTree.getState().markSentToAdmin(
        list.map((c) => c.phone),
        result.known,
      );
      if (result.points !== null && account) {
        update({ points: result.points });
        queryClient.setQueryData(queryKeys.points(account.phone), result.points);
      }
      void queryClient.invalidateQueries({ queryKey: ['share-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['tree'] });
      // Numbers still reach the admin; only the points stop while «جهات الاتصال» is off.
      if (result.added > 0 && sourceOff('contacts'))
        toast(t('home.tree.sentAdminNoPoints', { count: result.added }));
      else if (result.capped)
        toast(t('home.tree.sentAdminCapped', { points: result.earned, count: result.added }));
      else if (result.earned > 0)
        toast(t('home.tree.sentAdmin', { points: result.earned, count: result.added }));
      else toastError(t('home.tree.sentAdminNone'));
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}

function MessageChoice() {
  const { t } = useTranslation();
  const ads = useAds().data ?? [];
  const chosen = useChosenAd();
  const setAd = useSendState((s) => s.setAd);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-sub">{t('home.tree.messageLabel')}</span>
      <select
        value={chosen?.id ?? ''}
        onChange={(e) => {
          setAd(e.target.value);
        }}
        className="h-11 w-full appearance-none rounded-chip border border-line bg-surface ps-3 pe-3 text-[16px] outline-none focus:border-ink"
      >
        {ads.map((ad) => (
          <option key={ad.id} value={ad.id}>
            {t('home.tree.messageAd', { title: ad.title || t('home.share.untitled') })}
          </option>
        ))}
        <option value="">{t('home.tree.messageInvite')}</option>
      </select>
    </label>
  );
}

function ContactRow({
  contact,
  selected,
  perContact,
  sending,
  onToggle,
  onSendAdmin,
  onSendWa,
  onRemove,
}: {
  contact: TreeContact;
  selected: boolean;
  perContact: number;
  sending: boolean;
  onToggle: () => void;
  onSendAdmin: () => void;
  onSendWa: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const name = contact.name || contact.phone;
  return (
    <li className={cn('flex items-center gap-2 py-2', selected && 'bg-chip/60')}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={t('home.tree.select', { name })}
          className="size-5 shrink-0 accent-ink"
        />
        <Avatar name={name} seed={contact.phone} size={36} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="flex flex-wrap items-center gap-1">
            <bdi dir="ltr" className="text-xs text-sub tabular-nums">
              {contact.phone}
            </bdi>
            {contact.adminSentAt ? (
              <span className="rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
                {t('home.tree.badge.admin')}
              </span>
            ) : contact.known ? (
              <span className="rounded-chip bg-chip px-1.5 text-xs font-semibold text-sub">
                {t('home.tree.badge.known')}
              </span>
            ) : null}
            {contact.waSentAt ? (
              <span className="rounded-chip bg-chip px-1.5 text-xs font-semibold text-ok">
                {t('home.tree.badge.wa')}
              </span>
            ) : null}
          </span>
        </span>
      </label>
      {isNewContact(contact) ? (
        <button
          type="button"
          disabled={sending}
          onClick={onSendAdmin}
          aria-label={t('home.tree.sendOneAdmin', { name, points: perContact })}
          className="relative grid size-9 shrink-0 place-items-center rounded-full bg-gold text-sm font-bold text-on-gold after:absolute after:-inset-1 after:content-[''] disabled:opacity-50"
        >
          <bdi dir="ltr">+{perContact}</bdi>
        </button>
      ) : null}
      <button
        type="button"
        onClick={onSendWa}
        aria-label={t('home.tree.sendOneWa', { name })}
        data-brand-green=""
        className="relative grid size-9 shrink-0 place-items-center rounded-full bg-wa text-on-wa after:absolute after:-inset-1 after:content-['']"
      >
        <WhatsAppIcon />
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('home.tree.remove', { name })}
        className="relative grid size-9 shrink-0 place-items-center rounded-full text-lg text-sub hover:bg-chip hover:text-danger after:absolute after:-inset-1 after:content-['']"
      >
        <span aria-hidden>×</span>
      </button>
    </li>
  );
}

/** «شجرتك»: the member's numbers, sent to the admin for points or messaged on WhatsApp. */
export function TreeSection() {
  const { t } = useTranslation();
  const contacts = useTree((s) => s.contacts);
  const perContact = useShareStats().data?.perContact ?? 1;
  const adminSend = useSendToAdmin();
  const sendToContact = useSendToContact();
  const queue = useSendState((s) => s.queue);
  const queueDone = useSendState((s) => s.done);
  const focusTree = useSendState((s) => s.focusTree);
  const [filter, setFilter] = useState<TreeFilter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deviceList, setDeviceList] = useState<ContactCandidate[] | null>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    if (focusTree) section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusTree]);

  const visible = useMemo(() => filterContacts(contacts, filter), [contacts, filter]);
  const counts = useMemo(
    () => ({
      all: contacts.length,
      new: contacts.filter(isNewContact).length,
      sent: contacts.filter((c) => c.waSentAt).length,
    }),
    [contacts],
  );
  const chosen = contacts.filter((c) => selected.has(c.phone));
  const chosenNew = chosen.filter(isNewContact);
  const allVisibleSelected = visible.length > 0 && visible.every((c) => selected.has(c.phone));

  const toggle = (phone: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of visible) {
        if (allVisibleSelected) next.delete(c.phone);
        else next.add(c.phone);
      }
      return next;
    });
  };
  const clearSelection = () => {
    setSelected(new Set());
  };

  const sendSelectedToAdmin = () => {
    adminSend.mutate(chosenNew, { onSuccess: clearSelection });
  };

  // Sequential WhatsApp: open the first chat now (this tap), the rest one tap each.
  const startQueue = () => {
    const phones = chosen.map((c) => c.phone);
    const [first, ...rest] = phones;
    if (!first || !sendToContact(first)) return;
    useSendState.getState().startQueue(rest);
    useSendState.setState({ done: 1 });
    clearSelection();
    if (!rest.length) finishQueue();
  };
  const sendNext = () => {
    const next = useSendState.getState().shift();
    if (next) sendToContact(next);
    if (!useSendState.getState().queue.length) finishQueue();
  };
  const finishQueue = () => {
    const done = useSendState.getState().stopQueue();
    if (done) toast(t('home.tree.queue.done', { count: done }));
  };

  const nextInQueue = contacts.find((c) => c.phone === queue[0]);
  const pendingPoints = counts.new * perContact;

  return (
    <section
      ref={section}
      id="tree-section"
      aria-labelledby="tree-title"
      className="scroll-mt-28 ps-4 pe-4 py-4"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 id="tree-title" className="text-lg font-bold">
          {t('home.tree.title')}
        </h2>
        <span className="text-sm text-sub tabular-nums">
          {t('home.tree.count', { count: counts.all })}
        </span>
      </div>
      <p className="mb-3 text-sm text-sub">
        {!counts.all
          ? t('home.tree.startHint')
          : counts.new
            ? t('home.tree.pointsHint', { count: counts.new, points: pendingPoints })
            : t('home.tree.allSentHint')}
      </p>

      <TreeStats />

      <AddContacts deviceList={deviceList} setDeviceList={setDeviceList} />

      <div className="mt-4">
        <MessageChoice />
      </div>

      <div role="group" aria-label={t('home.tree.filter.label')} className="mt-4 flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setLimit(PAGE);
            }}
            className="relative h-9 rounded-chip bg-chip px-3 text-sm font-semibold text-ink after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:bg-chip-hover aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {t(`home.tree.filter.${f}`)}{' '}
            <span className="tabular-nums">({formatCount(counts[f])})</span>
          </button>
        ))}
      </div>

      {visible.length ? (
        <>
          <label className="mt-3 flex min-h-tap cursor-pointer items-center gap-2.5 border-b border-line text-sm font-semibold">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleAll}
              className="size-5 accent-ink"
            />
            {t('home.tree.selectAll')}
          </label>
          <ul className="divide-y divide-line">
            {visible.slice(0, limit).map((c) => (
              <ContactRow
                key={c.phone}
                contact={c}
                selected={selected.has(c.phone)}
                perContact={perContact}
                sending={adminSend.isPending}
                onToggle={() => {
                  toggle(c.phone);
                }}
                onSendAdmin={() => {
                  adminSend.mutate([c]);
                }}
                onSendWa={() => {
                  sendToContact(c.phone);
                }}
                onRemove={() => {
                  useTree.getState().remove(c.phone);
                  setSelected((prev) => {
                    const next = new Set(prev);
                    next.delete(c.phone);
                    return next;
                  });
                }}
              />
            ))}
          </ul>
          {visible.length > limit ? (
            <Button block className="mt-2" onClick={() => setLimit((l) => l + PAGE)}>
              {t('home.tree.more', { count: Math.min(PAGE, visible.length - limit) })}
            </Button>
          ) : null}
        </>
      ) : (
        <p className="py-6 text-center text-sm text-sub">{t(`home.tree.empty.${filter}`)}</p>
      )}

      {queue.length ? (
        <div
          role="region"
          aria-label={t('home.tree.selectionBar')}
          className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-2xl items-center gap-2 border-t border-line bg-surface ps-4 pe-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
        >
          <span className="min-w-0 flex-1 text-sm text-sub tabular-nums">
            {t('home.tree.queue.progress', { done: queueDone, left: queue.length })}
          </span>
          <Button variant="wa" onClick={sendNext}>
            <WhatsAppIcon />
            {t('home.tree.queue.next', { name: nextInQueue?.name || queue[0] })}
          </Button>
          <Button onClick={finishQueue}>{t('home.tree.queue.stop')}</Button>
        </div>
      ) : chosen.length ? (
        <div
          role="region"
          aria-label={t('home.tree.selectionBar')}
          className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-2xl gap-2 border-t border-line bg-surface ps-4 pe-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
        >
          {chosenNew.length ? (
            <Button
              variant="gold"
              className="flex-1"
              disabled={adminSend.isPending}
              onClick={sendSelectedToAdmin}
            >
              {t('home.tree.sendAdmin', { points: chosenNew.length * perContact })}
            </Button>
          ) : null}
          <Button variant="wa" className="flex-1" onClick={startQueue}>
            <WhatsAppIcon />
            {t('home.tree.sendWa', { count: chosen.length })}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
