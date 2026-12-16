const PATHS = {
  plus: "M8 3v10M3 8h10",
  gear: "M6.7 1.8h2.6l.4 1.8 1.2.7 1.8-.6L14 6l-1.4 1.3v1.4L14 10l-1.3 2.3-1.8-.6-1.2.7-.4 1.8H6.7l-.4-1.8-1.2-.7-1.8.6L2 10l1.4-1.3V7.3L2 6l1.3-2.3 1.8.6 1.2-.7zM6 8a2 2 0 104 0 2 2 0 10-4 0",
  folder: "M2 4.5h4l1.5 1.5H14v6.5H2z",
  pencil: "M11 2.5l2.5 2.5-8 8H3v-2.5z",
  trash: "M3 5h10M6 5V3h4v2M4.5 5l.7 8.5h5.6l.7-8.5",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  link: "M6.5 9.5l3-3M7 4.5l.9-.9a2.5 2.5 0 013.5 3.5l-.9.9M9 11.5l-.9.9a2.5 2.5 0 01-3.5-3.5l.9-.9",
  export: "M8 10V2.5M5 5.2l3-2.7 3 2.7M3 9.5v4h10v-4",
  info: "M8 7.2v4M8 4.6v.2M2.5 8a5.5 5.5 0 1011 0 5.5 5.5 0 10-11 0",
  book: "M3 3.5h4a1.5 1.5 0 011.5 1.5v8A1.2 1.2 0 007.3 11.8H3zM13 3.5H9A1.5 1.5 0 007.5 5v8a1.2 1.2 0 011.2-1.2H13z",
  chevron: "M5.5 3l5 5-5 5",
} as const;

export default function Icon({ name, size = 14 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
