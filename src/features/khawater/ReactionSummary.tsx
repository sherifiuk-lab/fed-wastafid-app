import { useTranslation } from 'react-i18next';
import { reactionOf, topKinds } from './reactions';

/** Up to three reaction faces, overlapping, most used first. */
export function ReactionFaces({
  counts,
  size = 20,
}: {
  counts: Record<string, number>;
  size?: number;
}) {
  const { t } = useTranslation();
  const kinds = topKinds(counts);
  if (!kinds.length) return null;
  return (
    <span
      className="flex ps-1.5"
      role="img"
      aria-label={kinds
        .map((k) => `${t(`khawater.reactions.${k}`)} ${String(counts[k] ?? 0)}`)
        .join('، ')}
    >
      {kinds.map((k) => {
        const r = reactionOf(k);
        return (
          <span
            key={k}
            aria-hidden
            className="-ms-0.5 grid place-items-center"
            style={{ width: size, height: size, fontSize: size * 0.8 }}
          >
            {r?.emoji}
          </span>
        );
      })}
    </span>
  );
}
