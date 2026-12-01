/**
 * Centralized Time & Date Utilities for Indian Standard Time (IST - UTC+5:30)
 * Formats all timestamps into 12-hour format with AM/PM across the entire application.
 */

const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Normalizes input date strings (handling UTC ISO strings stored without 'Z' in SQLite).
 */
function parseDateInput(input: string | number | Date | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;

  if (typeof input === 'number') {
    const d = new Date(input);
    return isNaN(d.getTime()) ? null : d;
  }

  const str = String(input).trim();
  if (!str) return null;

  // If string contains date and time without timezone specifier, treat as UTC
  let normalized = str;
  if (!normalized.includes('T') && normalized.includes(' ')) {
    normalized = normalized.replace(' ', 'T');
  }

  // If ISO without Z or +offset, treat backend SQLite datetime as UTC
  if (normalized.includes('T') && !normalized.endsWith('Z') && !normalized.includes('+') && !normalized.includes('-', 10)) {
    normalized += 'Z';
  }

  const d = new Date(normalized);
  return isNaN(d.getTime()) ? new Date(str) : d;
}

/**
 * Returns formatted 12-hour time in IST (e.g. "12:15:30 AM" or "06:28 PM")
 */
export function formatISTTime(
  dateInput?: string | number | Date | null,
  includeSeconds = true
): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  return d.toLocaleTimeString('en-US', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: true
  });
}

/**
 * Returns formatted 12-hour time in UTC (e.g. "06:45:12 AM" or "01:15 PM")
 */
export function formatUTCTime(
  dateInput?: string | number | Date | null,
  includeSeconds = true,
  hour12 = true
): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  return d.toLocaleTimeString('en-US', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: hour12
  });
}

/**
 * Returns full Date and 12-hour Time in UTC (e.g. "25 Nov 2026, 07:15:30 AM UTC")
 */
export function formatUTCDateTime(
  dateInput?: string | number | Date | null,
  includeSeconds = true
): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  const dateStr = d.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const timeStr = d.toLocaleTimeString('en-US', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: true
  });

  return `${dateStr}, ${timeStr} UTC`;
}

/**
 * Returns formatted date in IST (e.g. "25 Nov 2026" or "Nov 25, 2026")
 */
export function formatISTDate(
  dateInput?: string | number | Date | null
): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  return d.toLocaleDateString('en-US', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

/**
 * Returns full Date and 12-hour Time in IST (e.g. "25 Nov 2026, 12:15:30 AM")
 */
export function formatISTDateTime(
  dateInput?: string | number | Date | null,
  includeSeconds = true
): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  const dateStr = d.toLocaleDateString('en-US', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const timeStr = d.toLocaleTimeString('en-US', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: true
  });

  return `${dateStr}, ${timeStr}`;
}

/**
 * Returns time ago or formatted IST time string
 */
export function formatISTRelativeOrTime(dateInput?: string | number | Date | null): string {
  const d = parseDateInput(dateInput);
  if (!d || isNaN(d.getTime())) return '-';

  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);

  if (diffSec >= 0 && diffSec < 60) return `${diffSec}s ago`;
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec >= 3600 && diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;

  return formatISTDateTime(d, false);
}
