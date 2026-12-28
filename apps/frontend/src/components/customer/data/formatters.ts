export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const HONORIFIC_RE = /^(mr|mrs|ms|miss|smt|shri|shree|kumari|dr|er|prof)\.?$/i;
const INITIAL_RE = /^[a-z]\.?$/i;

function titleCaseWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/(^|[-'.])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

export function formatDisplayName(name?: string | null): string {
  if (!name) return "";
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const isUniformCase =
    cleaned === cleaned.toUpperCase() || cleaned === cleaned.toLowerCase();
  if (!isUniformCase) return cleaned;
  return cleaned
    .split(" ")
    .map((part) => (INITIAL_RE.test(part) ? part.toUpperCase() : titleCaseWord(part)))
    .join(" ");
}

export function getFirstName(name?: string | null): string {
  const formatted = formatDisplayName(name);
  if (!formatted) return "there";
  const parts = formatted.split(" ").filter(Boolean);
  let idx = 0;
  while (idx < parts.length - 1 && HONORIFIC_RE.test(parts[idx])) {
    idx += 1;
  }
  const rest = parts.slice(idx);
  const firstFullWord = rest.find((part) => !INITIAL_RE.test(part));
  return firstFullWord || rest[0] || "there";
}

export function formatDisplayAddress(address?: string | null): string {
  if (!address) return "";
  const normalized = address
    .trim()
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ");
  if (!normalized) return "";
  return normalized
    .split(", ")
    .map((segment) => {
      const letters = segment.replace(/[^a-zA-Z]/g, "");
      if (letters.length > 2 && letters === letters.toUpperCase()) {
        return segment.split(" ").map(titleCaseWord).join(" ");
      }
      return segment;
    })
    .join(", ");
}

export function getInitials(name?: string | null): string {
  if (!name) return "CU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const CORPORATE_STOP_WORDS = new Set([
  "private",
  "pvt",
  "limited",
  "ltd",
  "llp",
  "inc",
  "opc",
  "co",
  "corp",
  "corporation",
  "e-platform",
  "platform",
  "enterprises",
  "enterprise",
  "solutions",
  "services",
  "technologies",
  "technology",
  "systems",
  "partners",
  "partner",
  "communications",
  "communication",
  "telecom",
  "telecommunications",
  "infra",
  "infrastructure",
  "india",
  "ventures",
  "group",
  "holdings",
]);

/**
 * Formats any ISP partner company name into a short, fixed-size display brand name
 * so large banner typography never shrinks or overflows:
 * - "Sai Net" -> "Sai Net"
 * - "Xtreme fiber YYL" -> "Xtreme Fiber"
 * - "SARTH E-PLATFORM PRIVATE LIMITED" -> "Sarth"
 * - "MetroNet Partners" -> "MetroNet"
 */
export function formatShortBrandName(rawName?: string | null): string {
  if (!rawName) return "Fiber WiFi";
  const cleaned = rawName.trim().replace(/\s+/g, " ");
  if (!cleaned) return "Fiber WiFi";

  const rawWords = cleaned.split(" ");
  const coreWords: string[] = [];
  for (const word of rawWords) {
    const normalized = word.toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!normalized) continue;
    if (coreWords.length > 0 && CORPORATE_STOP_WORDS.has(normalized)) {
      break;
    }
    coreWords.push(word);
  }

  // Drop trailing 2-3 char uppercase branch codes (e.g. "YYL") when 2+ words precede it
  if (coreWords.length >= 3 && /^[A-Z0-9]{2,3}$/.test(coreWords[coreWords.length - 1])) {
    coreWords.pop();
  }

  const isAllUpperInput = cleaned === cleaned.toUpperCase();
  const formatToken = (word: string) => {
    if (word !== word.toUpperCase() && word !== word.toLowerCase()) return word;
    if (!isAllUpperInput && word.length <= 3 && word === word.toUpperCase() && /^[A-Z]+$/.test(word)) {
      return word;
    }
    return titleCaseWord(word);
  };

  const formatted = coreWords.map(formatToken);
  const fullCore = formatted.join(" ");
  if (fullCore.length <= 14) return fullCore;

  if (formatted.length >= 2) {
    const twoWords = `${formatted[0]} ${formatted[1]}`;
    if (twoWords.length <= 14) return twoWords;
  }

  return formatted[0] || "Fiber WiFi";
}

export function formatInr(amount: number | null | undefined): string {
  const safe = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function daysUntil(isoDate?: string | null): number | null {
  if (!isoDate) return null;
  const target = new Date(isoDate).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatDateShort(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDayLabel(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd;
  return d.toLocaleDateString("en-IN", { weekday: "short" });
}

export function formatDayShort(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return yyyyMmDd;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "Just started";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function formatTimeShort(isoDate?: string | null): string {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatRelativeDate(isoDate?: string | null): string {
  if (!isoDate) return "";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) return `Today, ${formatTimeShort(isoDate)}`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function canReopenWithin24h(status?: string | null, resolvedAt?: string | null): boolean {
  if (status !== "RESOLVED" || !resolvedAt) return false;
  const resolvedMs = new Date(resolvedAt).getTime();
  if (Number.isNaN(resolvedMs)) return false;
  return Date.now() - resolvedMs < 24 * 60 * 60 * 1000;
}

export function formatOpticalQuality(dbm: number | null | undefined): {
  label: string;
  tone: "good" | "warn" | "bad";
} | null {
  if (dbm === null || dbm === undefined || !Number.isFinite(dbm)) return null;
  if (dbm >= -23) return { label: `Strong (${dbm} dBm)`, tone: "good" };
  if (dbm >= -27) return { label: `Fair (${dbm} dBm)`, tone: "warn" };
  return { label: `Weak (${dbm} dBm)`, tone: "bad" };
}
