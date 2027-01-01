/** The buttons at the top of «الرئيسية» share one line weight. */
const PATHS = {
  bell: 'M6 16v-5a6 6 0 0112 0v5l1.500 2h-15zM10 20.700a2.200 2.200 0 004 0',
  camera: 'M5 6h9a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zM16 11l5-3v8l-5-3',
  photo:
    'M6 5h12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM4 16l4.500-4.500 4 4 3-3L20 17M15 9h.1',
  sound: 'M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 010 6M19 6.500a8 8 0 010 11',
  quiet: 'M4 10v4h4l5 4V6L8 10zM16.500 10l4 4M20.500 10l-4 4',
} as const;

export function HomeIcon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A photo or a video, in one button: the photo with a small ▶ on its corner. */
export function MediaIcon() {
  return (
    <span aria-hidden className="relative grid place-items-center">
      <HomeIcon name="photo" size={24} />
      <span className="absolute -end-1 -bottom-0.5 grid size-3.5 place-items-center rounded-full bg-air ring-2 ring-chip">
        <svg width="6" height="7" viewBox="0 0 7 8" className="ms-px fill-surface">
          <path d="M.8.600v6.800L6.500 4z" />
        </svg>
      </span>
    </span>
  );
}
