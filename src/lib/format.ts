import { locale, t } from "./i18n";

export function bytes(n: number): string {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u += 1;
  }
  return `${u === 0 ? v : v.toFixed(v >= 10 ? 0 : 1)} ${units[u]}`;
}

export function relative(ts: number | null | undefined): string {
  if (!ts) return t("time.never");
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diff < 60) return t("time.now");
  if (diff < 3600) return t("time.minutes", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("time.hours", { n: Math.floor(diff / 3600) });
  if (diff < 86400 * 7) return t("time.days", { n: Math.floor(diff / 86400) });
  return new Date(ts * 1000).toLocaleDateString(locale(), { month: "short", day: "numeric" });
}

export function compact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

export function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export function dirname(path: string): string {
  const norm = path.replace(/\\/g, "/");
  const idx = norm.lastIndexOf("/");
  return idx > 0 ? norm.slice(0, idx) : path;
}

export function homeShort(path: string): string {
  const norm = path.replace(/\\/g, "/");
  const m = norm.match(/^\/(?:home|Users)\/[^/]+/);
  if (m) return `~${norm.slice(m[0].length)}`;
  const win = norm.match(/^[A-Za-z]:\/Users\/[^/]+/);
  if (win) return `~${norm.slice(win[0].length)}`;
  return norm;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}
