import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkPostLimit } from '@/api/posts';
import { createStory, uploadStoryFile } from '@/api/stories';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { UploadProblem } from '@/features/admin/media';
import { useSession } from '@/state/session';
import { prepareStory, STORY_CAPTION_MAX, type PreparedStory } from './media';
import { storyKeys } from './queries';
import { useStoryDraft } from './storyDraft';

/** After a file is picked (stories row or writing box): a preview, a line of text, «نزّل الحالة». */
export function StoryCreateSheet() {
  const { t } = useTranslation();
  const file = useStoryDraft((s) => s.file);
  const post = useStoryDraft((s) => s.post);
  const onClose = useStoryDraft((s) => s.clear);
  return (
    <Sheet
      open={file !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t(post ? 'khawater.video.title' : 'khawater.stories.newTitle')}
    >
      {file ? (
        <Create
          key={`${file.name}-${String(file.size)}`}
          file={file}
          post={post}
          onDone={onClose}
        />
      ) : null}
    </Sheet>
  );
}

function Create({ file, post, onDone }: { file: File; post: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [ready, setReady] = useState<PreparedStory | null>(null);
  const [progress, setProgress] = useState(0);
  const [caption, setCaption] = useState('');
  const [asPost, setAsPost] = useState(true);
  const [busy, setBusy] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    let live = true;
    prepareStory(file, (f) => {
      if (live) setProgress(f);
    })
      .then((r) => {
        if (live) setReady(r);
      })
      .catch((e: unknown) => {
        if (!live) return;
        toastError(
          e instanceof UploadProblem ? t(`khawater.stories.problems.${e.kind}`) : errorText(e),
        );
        done.current();
      });
    return () => {
      live = false;
    };
  }, [file, t, errorText]);

  const preview = useMemo(() => (ready ? URL.createObjectURL(ready.blob) : ''), [ready]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const publish = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await checkPostLimit(phone, ready.type === 'video' ? 'video' : 'photo');
      const url = await uploadStoryFile(phone, ready.blob, ready.ext);
      const poster = ready.poster
        ? await uploadStoryFile(phone, ready.poster, 'jpg').catch(() => '')
        : '';
      await createStory(phone, {
        url,
        type: ready.type,
        width: ready.width,
        height: ready.height,
        poster,
        caption: caption.trim(),
        post: asPost,
      });
      await qc.invalidateQueries({ queryKey: storyKeys.all });
      if (asPost) await qc.invalidateQueries({ queryKey: ['posts'] });
      toast(t(post ? 'khawater.video.posted' : 'khawater.stories.posted'));
      onDone();
    } catch (e) {
      toastError(errorText(e));
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <p role="status" className="py-10 text-center text-sm text-sub">
        {progress > 0
          ? t('khawater.stories.shrinking', { n: Math.round(progress * 100) })
          : t('khawater.stories.preparing')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="mx-auto h-[46dvh] max-h-[420px] overflow-hidden rounded-2xl bg-black">
        {ready.type === 'image' ? (
          <img
            src={preview}
            alt={t('khawater.stories.preview')}
            className="h-full w-auto object-contain"
          />
        ) : (
          <video
            src={preview}
            aria-label={t('khawater.stories.preview')}
            className="h-full w-auto object-contain"
            muted
            playsInline
            autoPlay
            loop
          />
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="sr-only">{t('khawater.stories.caption')}</span>
        <input
          value={caption}
          maxLength={STORY_CAPTION_MAX}
          onChange={(e) => {
            setCaption(e.target.value);
          }}
          placeholder={t(post ? 'khawater.video.caption' : 'khawater.stories.caption')}
          className="h-12 rounded-chip border border-line bg-surface px-4 fs-15"
        />
      </label>
      {post ? null : (
        <label className="flex min-h-11 items-center gap-3 rounded-chip bg-chip px-4 text-sm font-bold">
          <input
            type="checkbox"
            checked={asPost}
            onChange={(e) => {
              setAsPost(e.target.checked);
            }}
            className="size-5 accent-brand"
          />
          {t('khawater.stories.asPost')}
        </label>
      )}
      <p className="text-xs text-sub">
        {t(post ? 'khawater.video.hint' : 'khawater.stories.hint')}
      </p>
      <Button
        type="button"
        variant={post ? 'primary' : 'secondary'}
        disabled={busy}
        onClick={() => void publish()}
      >
        {t(
          busy
            ? 'khawater.stories.posting'
            : post
              ? 'khawater.video.post'
              : 'khawater.stories.post',
        )}
      </Button>
    </div>
  );
}
