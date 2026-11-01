import { imageSrc } from "../lib/bridge";
import type { Kind } from "../lib/types";
import { Icon, type IconName } from "./Icons";

const glyph: Record<Kind, IconName> = {
  doc: "doc",
  code: "code",
  pdf: "pdf",
  image: "image",
  sheet: "sheet",
  slide: "slide",
  media: "media",
  archive: "archive",
  file: "file",
};

export function KindIcon({
  kind,
  path,
  size = 34,
  thumb = false,
}: {
  kind: Kind;
  path?: string;
  size?: number;
  thumb?: boolean;
}) {
  const dimension = { width: size, height: size };
  if (thumb && kind === "image" && path) {
    return (
      <span className={`kind kind-image kind-thumb k-image`} style={dimension}>
        <img src={imageSrc(path)} alt="" loading="lazy" draggable={false} />
      </span>
    );
  }
  return (
    <span className={`kind k-${kind}`} style={dimension}>
      <Icon name={glyph[kind]} size={Math.round(size * 0.5)} />
    </span>
  );
}
