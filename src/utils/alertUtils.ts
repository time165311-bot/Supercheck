import { ExpiryAlertItem } from '../types';

export const DISMISSED_ALERTS_STORAGE_KEY = 'anesthesia_dismissed_alerts';
export const READ_ALERTS_STORAGE_KEY = 'anesthesia_read_alert_keys';
export const ALERTS_UPDATED_EVENT = 'anesthesia_alerts_updated';

export function getExpiryAlertKey(alert: ExpiryAlertItem): string {
  const sub = alert.subItemLabel ? `_${alert.subItemLabel}` : '';
  const expVal = alert.expDateStr || alert.item.exp || '';
  return `${alert.category}_${alert.groupName || ''}_${alert.item.name}${sub}_${expVal}`;
}

export function getDismissedAlertKeys(): string[] {
  try {
    const saved = localStorage.getItem(DISMISSED_ALERTS_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function dismissExpiryAlertKey(key: string): string[] {
  const existing = getDismissedAlertKeys();
  const updated = existing.includes(key) ? existing : [...existing, key];
  try {
    localStorage.setItem(DISMISSED_ALERTS_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(ALERTS_UPDATED_EVENT, { detail: updated }));
  } catch {
    // ignore storage errors
  }
  return updated;
}

export function clearDismissedAlertKeys(): string[] {
  try {
    localStorage.removeItem(DISMISSED_ALERTS_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(ALERTS_UPDATED_EVENT, { detail: [] }));
  } catch {
    // ignore storage errors
  }
  return [];
}

export function getReadAlertKeys(): string[] {
  try {
    const saved = localStorage.getItem(READ_ALERTS_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markAlertsAsRead(alerts: ExpiryAlertItem[] = []): string[] {
  const existing = getReadAlertKeys();
  const incoming = Array.isArray(alerts) ? alerts.map(getExpiryAlertKey) : [];
  const merged = Array.from(new Set([...existing, ...incoming]));
  if (merged.length === existing.length) return existing;
  try {
    localStorage.setItem(READ_ALERTS_STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent(ALERTS_UPDATED_EVENT, { detail: merged }));
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function getVisibleExpiryAlerts(
  alerts: ExpiryAlertItem[] = [],
  dismissedKeys?: string[]
): ExpiryAlertItem[] {
  const keys = dismissedKeys ?? getDismissedAlertKeys();
  if (!Array.isArray(alerts) || alerts.length === 0) return [];
  if (keys.length === 0) return alerts;
  return alerts.filter((alert) => !keys.includes(getExpiryAlertKey(alert)));
}

export function getUnreadExpiryAlerts(
  alerts: ExpiryAlertItem[] = [],
  dismissedKeys?: string[],
  readKeys?: string[]
): ExpiryAlertItem[] {
  const visible = getVisibleExpiryAlerts(alerts, dismissedKeys);
  if (visible.length === 0) return [];
  const rKeys = readKeys ?? getReadAlertKeys();
  if (rKeys.length === 0) return visible;
  return visible.filter((alert) => !rKeys.includes(getExpiryAlertKey(alert)));
}

