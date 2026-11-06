// Every user-facing brand string lives here. Rename the product in one place.
export const BRAND = {
  name: "Mnemoteca",
  tagline: "A library for your memory",
  version: "0.3.0",
  demoUser: "Sunil Dehru",
  origin: "mnēmē (memory) + thēkē (repository) — Greek",
  positioning:
    "The private library for everything you have read, saved, written and photographed. Every file, every format, on your machine.",
} as const;

export const GREETING = (hour: number): string => {
  if (hour < 5) return "Still awake";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};
