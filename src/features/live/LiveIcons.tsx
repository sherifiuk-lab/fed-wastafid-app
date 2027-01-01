/** The line icons of the broadcast, one weight for all. */
const PATHS = {
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5',
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  micOff:
    'M9 5.5a3 3 0 016 .5v5M9 9v2a3 3 0 004 2.8M5 11a7 7 0 0010.500 6M19 11a7 7 0 01-.6 2.800M12 18v3M4 4l16 16',
  chat: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v8a2 2 0 01-2 2h-7l-5 4v-4a2 2 0 01-2-2z',
  gift: 'M5 9h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1v-2a1 1 0 011-1zM6 13v7h12v-7M12 9v11M12 9C9 9 7 7.500 7.800 5.700 9 3.600 12 6 12 9zM12 9c3 0 5-1.500 4.200-3.300C15 3.600 12 6 12 9z',
  flip: 'M4 9a8 8 0 0114-2l2 2M20 4v5h-5M20 15a8 8 0 01-14 2l-2-2M4 20v-5h5',
  screen: 'M5 4h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 21h8M12 17v4',
  camera: 'M4 7h10a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V9a2 2 0 012-2zM16 11l6-3v8l-6-3',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  people:
    'M9 4.500a3.500 3.500 0 110 7 3.500 3.500 0 010-7zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3.500 3.500 0 010 6.500M18 14.500c2 .8 3 2.800 3 5.500',
  smile:
    'M12 3a9 9 0 110 18 9 9 0 010-18zM8 14c1 1.600 2.400 2.400 4 2.400s3-.8 4-2.400M9 9.500v.1M15 9.500v.1',
  send: 'M20 4L4 11l6 3 3 6zM20 4L10 14',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  calendar:
    'M6 6h12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2zM4 11h16M8 3v5M16 3v5',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  shrink: 'M20 4l-7 7M13 5v6h6M4 20l7-7M11 19v-6H5',
  reel: 'M8 4h8a4 4 0 014 4v8a4 4 0 01-4 4H8a4 4 0 01-4-4V8a4 4 0 014-4zM10 9l5 3-5 3z',
  ticket: 'M4 7h16v3.500a1.800 1.800 0 000 3.500V17H4v-3a1.800 1.800 0 000-3.500zM14 7v10',
  sound: 'M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 010 6M19 6.500a8 8 0 010 11',
  poll: 'M5 20v-7M12 20V4M19 20v-11',
  clock: 'M12 4a8.5 8.500 0 110 17 8.500 8.500 0 010-17zM12 8.500v4.500l3 2',
  check: 'M5 12.500l4.500 4.500L19 7.500',
} as const;
export type LiveIconName = keyof typeof PATHS;

export function LiveIcon({ name, size = 22 }: { name: LiveIconName; size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Heart({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className={className}>
      <path
        fill="currentColor"
        d="M12 20.500S3.500 15.500 3.500 9.300C3.500 6.400 5.700 4.500 8 4.500c1.800 0 3.200 1 4 2.500.8-1.500 2.200-2.500 4-2.500 2.300 0 4.500 1.900 4.500 4.800 0 6.200-8.500 11.200-8.500 11.200z"
      />
    </svg>
  );
}
