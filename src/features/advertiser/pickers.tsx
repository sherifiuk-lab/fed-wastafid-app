import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getAdCategories, type CategoryChoice } from '@/api/advertisers';
import { OTHER } from './category';
import { SelectField, TextField } from '@/components/ui/Field';
import { GOVERNORATES } from '@/lib/governorates';

/** «الفئة»: the categories as coloured chips, plus «فئة تانية» to type a new one. */
export function CategoryPicker({
  value,
  onChange,
  error,
}: {
  value: CategoryChoice;
  onChange: (v: CategoryChoice) => void;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['ad-categories'],
    queryFn: getAdCategories,
    staleTime: 5 * 60_000,
  });
  const other = value.id === OTHER;
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-semibold text-sub">
        {t('advertiser.category.label')}
      </legend>
      <div className="flex flex-wrap gap-2">
        {(q.data ?? []).map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={value.id === c.id}
            onClick={() => {
              onChange({ id: c.id, newName: '' });
            }}
            style={{ backgroundColor: c.color }}
            className="relative h-9 rounded-chip px-3 text-sm font-semibold text-white after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface"
          >
            {value.id === c.id ? '✓ ' : ''}
            {c.name}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={other}
          onClick={() => {
            onChange({ id: OTHER, newName: '' });
          }}
          className="relative h-9 rounded-chip bg-chip px-3 text-sm font-semibold after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] aria-pressed:bg-primary aria-pressed:text-on-primary"
        >
          + {t('advertiser.category.other')}
        </button>
      </div>
      {other ? (
        <TextField
          label={t('advertiser.category.newName')}
          hint={t('advertiser.category.newHint')}
          maxLength={30}
          value={value.newName}
          onChange={(e) => {
            onChange({ id: OTHER, newName: e.target.value });
          }}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** «يظهر في»: all of Egypt ('') or one governorate. */
export function GovernoratePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <SelectField
      label={t('advertiser.target.label')}
      placeholder={t('advertiser.target.all')}
      options={GOVERNORATES}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    />
  );
}
