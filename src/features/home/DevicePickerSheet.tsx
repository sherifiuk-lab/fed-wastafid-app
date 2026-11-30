import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import type { ContactCandidate } from '@/lib/contacts/parse';
import { toLatinDigits } from '@/lib/phone';

/** In-app picker for the native address book: the member chooses who joins the tree. */
export function DevicePickerSheet({
  contacts,
  onClose,
  onAdd,
}: {
  contacts: readonly ContactCandidate[] | null;
  onClose: () => void;
  onAdd: (picked: ContactCandidate[]) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const list = useMemo(() => {
    const q = toLatinDigits(query).trim().toLowerCase();
    return (contacts ?? []).filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q),
    );
  }, [contacts, query]);

  const toggle = (phone: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  };

  return (
    <Sheet
      open={contacts !== null}
      onOpenChange={(o) => !o && onClose()}
      title={t('home.tree.devicePicker.title')}
    >
      <div className="flex flex-col gap-3 pb-2">
        <TextField
          label={t('home.tree.devicePicker.search')}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
        {list.length ? (
          <ul className="max-h-[50dvh] divide-y divide-line overflow-y-auto">
            {list.map((c) => (
              <li key={c.phone}>
                <label className="flex min-h-tap cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={picked.has(c.phone)}
                    onChange={() => {
                      toggle(c.phone);
                    }}
                    className="size-5 shrink-0 accent-ink"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.name || c.phone}</span>
                    <bdi dir="ltr" className="text-xs text-sub tabular-nums">
                      {c.phone}
                    </bdi>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-sub">{t('home.tree.devicePicker.empty')}</p>
        )}
        <Button
          variant="primary"
          size="lg"
          block
          disabled={!picked.size}
          onClick={() => {
            onAdd((contacts ?? []).filter((c) => picked.has(c.phone)));
          }}
        >
          {t('home.tree.devicePicker.addSelected', { count: picked.size })}
        </Button>
      </div>
    </Sheet>
  );
}
