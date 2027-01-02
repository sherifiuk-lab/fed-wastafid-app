import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkPostLimit } from '@/api/posts';
import { createStory, uploadStoryFile } from '@/api/stories';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { UploadProblem } from '@/features/admin/media';
import { loadPage } from '@/lib/chunkError';
import { useSession } from '@/state/session';
import { isVideo, prepareStory, STORY_CAPTION_MAX, type PreparedStory } from './media';
import { storyKeys } from './queries';
import { useStoryDraft } from './storyDraft';

const VideoEditor = lazy(async () => {
  const { VideoEditor } = await loadPage(() => import('../editor/VideoEditor'));
  return { default: VideoEditor };
});

/** Uploads a finished picture or video and puts it in the stories row, and in «خواطر» if asked. */
function usePublish() {
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  return async (ready: PreparedStory, caption: string, asPost: boolean) => {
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
      caption,
      post: asPost,
    });
    await qc.invalidateQueries({ queryKey: storyKeys.all });
    if (asPost) await qc.invalidateQueries({ queryKey: ['posts'] });
  };
}

/** After a file is picked: a photo gets a preview and a line of text, a video its editor. */
export function StoryCreateSheet() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const publish = usePublish();
  const file = useStoryDraft((s) => s.file);
  const post = useStoryDraft((s) => s.post);
  const onClose = useStoryDraft((s) => s.clear);
  const video = file !== null && isVideo(file);
  return (
    <>
      {video ? (
        <Suspense fallback={null}>
          <VideoEditor
            key={`${file.name}-${String(file.size)}`}
            file={file}
            post={post}
            onClose={onClose}
            onPublish={async (ready, caption, asPost) => {
              try {
                await publish(ready, caption, asPost);
              } catch (e) {
                toastError(errorText(e));
                throw e;
              }
              toast(t(post ? 'khawater.video.posted' : 'khawater.stories.posted'));
              onClose();
            }}
          />
        </Suspense>
      ) : null}
      <Sheet
        open={file !== null && !video}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
        title={t('khawater.stories.newTitle')}
      >
        {file && !video ? (
          <Create key={`${file.name}-${String(file.size)}`} file={file} onDone={onClose} />
        ) : null}
      </Sheet>
    </>
  );
}

function Create({ file, onDone }: { file: File; onDone: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const send = usePublish();
  const [ready, setReady] = useState<PreparedStory | null>(null);
  const [caption, setCaption] = useState('');
  const [asPost, setAsPost] = useState(true);
  const [busy, setBusy] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    let live = true;
    prepareStory(file)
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
      await send(ready, caption.trim(), asPost);
      toast(t('khawater.stories.posted'));
      onDone();
    } catch (e) {
      toastError(errorText(e));
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <p role="status" className="py-10 text-center text-sm text-sub">
        {t('khawater.stories.preparing')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="mx-auto h-[46dvh] max-h-[420px] overflow-hidden rounded-2xl bg-black">
        <img
          src={preview}
          alt={t('khawater.stories.preview')}
          className="h-full w-auto object-contain"
        />
      </div>
      <label className="flex flex-col gap-1">
        <span className="sr-only">{t('khawater.stories.caption')}</span>
        <input
          value={caption}
          maxLength={STORY_CAPTION_MAX}
          onChange={(e) => {
            setCaption(e.target.value);
          }}
          placeholder={t('khawater.stories.caption')}
          className="h-12 rounded-chip border border-line bg-surface px-4 fs-15"
        />
      </label>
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
      <p className="text-xs text-sub">{t('khawater.stories.hint')}</p>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void publish()}>
        {t(busy ? 'khawater.stories.posting' : 'khawater.stories.post')}
      </Button>
    </div>
  );
}
