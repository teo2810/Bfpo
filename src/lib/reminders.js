import { listBonds, updateBondNotified, setMeta } from './db.js';
import { daysUntil, formatEUR } from './quote.js';
import { valoreNettoAScadenza } from './totaliValuta.js';
import { isRitirato } from './ritirati.js';

const THRESHOLDS = [7, 30, 60, 90];

/**
 * Soglia più stringente già raggiunta: la più piccola tra quelle >= giorni rimasti.
 * Un `.find` su [90, 60, 30, 7] restituiva sempre 90.
 */
export function pickThreshold(days) {
  if (days == null || days < 0) return undefined;
  return THRESHOLDS.find((t) => days <= t);
}

export const GROUP_TAG = 'cassetto-scadenze';
const GROUP_MAX_LINES = 3;

const KEY_LABEL = { scadenza: 'Scadenza', prescrizione: 'Prescrizione' };

/** Notifica singola: identica a quella storica (un solo buono in scadenza). */
export function singleNotification({ bond, key, days }) {
  const label = KEY_LABEL[key] || 'Scadenza';
  return {
    title: days === 0 ? `${label} oggi` : `${label} tra ${days} ${days === 1 ? 'giorno' : 'giorni'}`,
    body: `Buono ${bond.serie || ''} n. ${bond.numero || ''} — controlla Cassetto.`.replace(/\s+/g, ' '),
  };
}

function groupLine({ bond, key, days }) {
  const lab = key === 'prescrizione' ? 'Prescr.' : 'Scad.';
  const when = days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} gg`;
  const eur = valoreNettoAScadenza(bond).eur;
  const importo = Number.isFinite(eur) && eur > 0 ? ` · ${formatEUR(eur)}` : '';
  return `${lab} ${when} · n. ${bond.numero || '—'}${importo}`.replace(/\s+/g, ' ');
}

/**
 * Funzione pura: da una lista di avvisi dovuti ({bond, key, days}) ricava le notifiche da mostrare.
 * - nessun avviso → []
 * - un solo buono → la notifica singola storica (una per avviso, come prima)
 * - più buoni → UNA notifica di gruppo, con tag fisso (sostituisce, non si accumula):
 *   titolo «N buoni in scadenza», corpo con i primi 3 (più urgenti) e «+ altri K».
 */
export function buildReminderNotifications(due) {
  const list = (due || []).filter((d) => d && d.bond);
  if (!list.length) return [];
  const buoni = new Set(list.map((d) => d.bond.id ?? d.bond));
  if (buoni.size === 1) return list.map(singleNotification);
  const ordered = [...list].sort((a, b) => a.days - b.days || String(a.bond.numero || '').localeCompare(String(b.bond.numero || '')));
  const n = buoni.size;
  const keys = new Set(ordered.map((d) => d.key));
  const what = keys.size > 1 ? 'da controllare' : keys.has('prescrizione') ? 'in prescrizione' : 'in scadenza';
  const lines = ordered.slice(0, GROUP_MAX_LINES).map(groupLine);
  const altri = ordered.length - lines.length;
  if (altri > 0) lines.push(`+ altri ${altri}`);
  return [{ title: `${n} buoni ${what}`, body: lines.join('\n'), tag: GROUP_TAG }];
}

async function notify(title, body, tag) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try {
    if (navigator.serviceWorker?.controller) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, { body, icon: 'icons/icon-192.svg', tag: tag ?? title + body });
    } else {
      new Notification(title, tag ? { body, icon: 'icons/icon-192.svg', tag } : { body, icon: 'icons/icon-192.svg' });
    }
    if ('setAppBadge' in navigator) navigator.setAppBadge().catch(() => {});
  } catch {
    // best-effort: se il browser nega, ignoriamo silenziosamente.
  }
}

/**
 * Da chiamare all'avvio, su visibilitychange e su periodicsync.
 * Aggiorna lastOpened e invia notifiche best-effort per soglie non ancora notificate.
 * Non pianifica nulla per quando l'app è chiusa: è solo un controllo eseguito quando gira.
 */
export async function runReminderCheck() {
  await setMeta('lastOpened', new Date().toISOString());
  const bonds = await listBonds();
  const now = new Date();
  const due = [];

  for (const bond of bonds) {
    if (isRitirato(bond)) continue;
    for (const [field, key] of [
      ['dataScadenza', 'scadenza'],
      ['dataPrescrizione', 'prescrizione'],
    ]) {
      const days = daysUntil(bond[field], now);
      if (days == null) continue;
      const threshold = pickThreshold(days);
      if (!threshold) continue;
      const already = bond.lastNotified?.[key]?.[threshold];
      if (already) continue;
      due.push({ bond, key, days, threshold });
    }
  }

  // Più buoni in scadenza all'avvio → una sola notifica di gruppo (v32), non una per buono.
  for (const n of buildReminderNotifications(due)) await notify(n.title, n.body, n.tag);
  // Dedupe invariato: ogni avviso incluso viene segnato come già notificato per la sua soglia.
  for (const { bond, key, threshold } of due) {
    await updateBondNotified(bond.id, {
      [key]: { ...bond.lastNotified?.[key], [threshold]: true },
    });
  }
  const dueCount = due.length;
  return { dueCount, checkedAt: now.toISOString() };
}

export async function requestNotificationPermission() {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function tryRegisterPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg || !('periodicSync' in reg)) return false;
    const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (status.state !== 'granted') return false;
    await reg.periodicSync.register('cassetto-check', { minInterval: 24 * 60 * 60 * 1000 });
    return true;
  } catch {
    return false;
  }
}
