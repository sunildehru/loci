import type { SVGProps } from "react";

export type IconName =
  | "library"
  | "search"
  | "settings"
  | "folder"
  | "plus"
  | "close"
  | "arrow-right"
  | "arrow-up"
  | "arrow-down"
  | "enter"
  | "external"
  | "copy"
  | "check"
  | "trash"
  | "refresh"
  | "clock"
  | "command"
  | "image"
  | "doc"
  | "code"
  | "pdf"
  | "sheet"
  | "slide"
  | "media"
  | "archive"
  | "file"
  | "sparkle"
  | "chevron-left"
  | "chevron-right"
  | "more"
  | "eye"
  | "layers"
  | "shield"
  | "keyboard"
  | "info"
  | "stop"
  | "sort";

const paths: Record<IconName, JSX.Element> = {
  library: (
    <>
      <path d="M4 4.5h3.2v15H4zM9.4 4.5h3.2v15H9.4zM14.8 5.6l3-.8 3.7 14.3-3 .8z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2.2M12 18.8V21M4.2 7.5l1.9 1.1M17.9 15.4l1.9 1.1M4.2 16.5l1.9-1.1M17.9 8.6l1.9-1.1" />
    </>
  ),
  folder: <path d="M3.5 7.2a2 2 0 0 1 2-2h3.4l2 2.2h7.6a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  "arrow-right": <path d="M4 12h15m-5.5-5.5L19 12l-5.5 5.5" />,
  "arrow-up": <path d="M12 19V5m-6 6 6-6 6 6" />,
  "arrow-down": <path d="M12 5v14m-6-6 6 6 6-6" />,
  enter: (
    <>
      <path d="M19 5v6a3 3 0 0 1-3 3H6" />
      <path d="m10 10-4 4 4 4" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6M20 4l-8.5 8.5" />
      <path d="M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7" />
      <path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 6.3" />
      <path d="M20 5v6h-6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  command: (
    <path d="M9 9h6v6H9zM9 9V6.5A2.5 2.5 0 1 0 6.5 9zM15 9V6.5A2.5 2.5 0 1 1 17.5 9zM9 15v2.5A2.5 2.5 0 1 1 6.5 15zM15 15v2.5a2.5 2.5 0 1 0 2.5-2.5z" />
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="9.5" r="1.6" />
      <path d="m4 17 4.5-4.5 3.5 3 3-2.5 5 4" />
    </>
  ),
  doc: (
    <>
      <path d="M6 3.5h7l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1z" />
      <path d="M13 3.5V9h5M8.5 13h7M8.5 16.5h5" />
    </>
  ),
  code: <path d="m8.5 8-4.5 4 4.5 4M15.5 8l4.5 4-4.5 4M13.5 5.5l-3 13" />,
  pdf: (
    <>
      <path d="M6 3.5h7l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1z" />
      <path d="M13 3.5V9h5" />
      <path d="M8.5 16.5v-4h1.3a1.3 1.3 0 0 1 0 2.6H8.5M13 16.5v-4h1a2 2 0 0 1 0 4z" />
    </>
  ),
  sheet: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15" />
    </>
  ),
  slide: (
    <>
      <rect x="3" y="4.5" width="18" height="12.5" rx="1.5" />
      <path d="M12 17v3.5M8.5 21h7" />
    </>
  ),
  media: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m10 9.5 4.5 2.5-4.5 2.5z" />
    </>
  ),
  archive: (
    <>
      <rect x="3.5" y="4.5" width="17" height="5" rx="1" />
      <path d="M5 9.5v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9M10 13h4" />
    </>
  ),
  file: (
    <>
      <path d="M6 3.5h7l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1z" />
      <path d="M13 3.5V9h5" />
    </>
  ),
  sparkle: (
    <path d="M12 3.5c.4 4.3 1.7 5.6 6 6-4.3.4-5.6 1.7-6 6-.4-4.3-1.7-5.6-6-6 4.3-.4 5.6-1.7 6-6zM18.5 15c.2 1.8.7 2.3 2.5 2.5-1.8.2-2.3.7-2.5 2.5-.2-1.8-.7-2.3-2.5-2.5 1.8-.2 2.3-.7 2.5-2.5z" />
  ),
  "chevron-left": <path d="m14.5 6-6 6 6 6" />,
  "chevron-right": <path d="m9.5 6 6 6-6 6" />,
  more: (
    <>
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18" cy="12" r="1.2" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  layers: <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" />,
  shield: (
    <>
      <path d="M12 3.5 19 6v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6.5" width="19" height="11" rx="2" />
      <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" />,
  sort: <path d="M8 6h11M8 12h8M8 18h5" />,
};

export function Icon({
  name,
  size = 18,
  ...rest
}: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths[name]}
    </svg>
  );
}

export const LibraryIcon = ({ size = 16 }: { size?: number }) => <Icon name="library" size={size} />;
export const SearchIcon = ({ size = 16 }: { size?: number }) => <Icon name="search" size={size} />;
export const SettingsIcon = ({ size = 16 }: { size?: number }) => <Icon name="settings" size={size} />;
export const PlusIcon = ({ size = 16 }: { size?: number }) => <Icon name="plus" size={size} />;
export const FolderIcon = ({ size = 16 }: { size?: number }) => <Icon name="folder" size={size} />;
export const CloseIcon = ({ size = 16 }: { size?: number }) => <Icon name="close" size={size} />;
export const RefreshIcon = ({ size = 16 }: { size?: number }) => <Icon name="refresh" size={size} />;
export const ArrowIcon = ({ size = 16 }: { size?: number }) => <Icon name="arrow" size={size} />;
