import { daysUntil, dayOf, maturazione } from './quote.js';
import { isRitirato } from './ritirati.js';
import { valoreNettoAScadenza } from './totaliValuta.js';

/** Giorni entro i quali una scadenza futura è «in scadenza» (ambra). */
export const SOGLIA_SCADENZA_GG = 90;

/** Tutte le date rilevanti (scadenza e prescrizione) dei buoni, in ordine cronologico. */
export function buildEvents(bonds, now = new Date()) {
  const out = [];
  for (const b of bonds) {
    if (isRitirato(b)) continue;
    for (const [field, kind] of [['dataScadenza', 'scadenza'], ['dataPrescrizione', 'prescrizione']]) {
      const day = dayOf(b[field]);
      if (day == null) continue;
      out.push({ bond: b, kind, day, days: daysUntil(b[field], now), mat: maturazione(b, now) });
    }
  }
  return out.sort((a, b) => a.day - b.day || String(a.bond.numero).localeCompare(String(b.bond.numero)));
}

/** Raggruppa gli eventi per giorno, conservando tutti i buoni di quella data. */
export function groupEventsByDay(events) {
  const map = new Map();
  for (const e of events) {
    if (!map.has(e.day)) map.set(e.day, []);
    map.get(e.day).push(e);
  }
  return [...map.entries()].map(([day, items]) => ({
    day,
    days: items[0].days,
    items,
  }));
}

/** Raggruppa i giorni per mese solare (UTC), per intestazioni in elenco. */
export function groupDaysByMonth(dayGroups) {
  const months = [];
  for (const g of dayGroups) {
    const d = new Date(g.day);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
    const last = months[months.length - 1];
    if (!last || last.key !== key) {
      months.push({
        key,
        label: d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        days: [g],
      });
    } else {
      last.days.push(g);
    }
  }
  return months;
}

/** Buoni distinti di un giorno, con conteggio e totale stimato (per la hero e il gruppo). */
export function riepilogoGiorno(items, _date = new Date()) {
  const map = new Map();
  for (const e of items || []) {
    const b = e?.bond;
    if (b?.id != null && !map.has(b.id)) map.set(b.id, { bond: b, kinds: [] });
    if (b?.id != null) map.get(b.id).kinds.push(e.kind);
  }
  const bonds = [...map.values()].map((x) => {
    const valore = valoreNettoAScadenza(x.bond).eur;
    return { ...x, valore };
  });
  const totale = bonds.reduce((s, x) => s + x.valore, 0);
  return { count: bonds.length, totale, bonds: bonds.map((x) => x.bond), entries: bonds };
}


/** Livello badge dalla distanza in giorni dalla scadenza: scaduto / warn (≤90) / ok. */
export function livelloScadenza(days) {
  if (days == null) return 'ok';
  if (days < 0) return 'scaduto';
  if (days <= SOGLIA_SCADENZA_GG) return 'warn';
  return 'ok';
}

/**
 * Timeline delle sole date di scadenza (esclude ritirati).
 * Ogni voce porta il netto a scadenza, allineato a card e totali.
 */
export function buildTimeline(bonds, now = new Date()) {
  const out = [];
  for (const b of bonds || []) {
    if (isRitirato(b)) continue;
    const day = dayOf(b.dataScadenza);
    if (day == null) continue;
    const days = daysUntil(b.dataScadenza, now);
    out.push({
      bond: b,
      day,
      days,
      netto: valoreNettoAScadenza(b).eur,
      past: days < 0,
      soon: days != null && days >= 0 && days <= SOGLIA_SCADENZA_GG,
    });
  }
  return out.sort((a, b) => a.day - b.day || String(a.bond.numero || '').localeCompare(String(b.bond.numero || '')));
}

/** Raggruppa le scadenze per giorno, con totale netto a scadenza. */
export function groupTimelineByDay(items) {
  const map = new Map();
  for (const e of items || []) {
    if (!map.has(e.day)) map.set(e.day, []);
    map.get(e.day).push(e);
  }
  return [...map.entries()].map(([day, list]) => ({
    day,
    days: list[0].days,
    past: list[0].past,
    soon: list[0].soon,
    items: list,
    count: list.length,
    totale: Math.round(list.reduce((s, x) => s + x.netto, 0) * 100) / 100,
  }));
}

/**
 * Sequenza di nodi per la linea del tempo: anni, mesi, marker «Oggi», giorni.
 * «Oggi» sta tra le date passate e quelle di oggi/future.
 */
export function nodiLineaTempo(dayGroups) {
  const nodes = [];
  let lastYear = null;
  let lastMonth = null;
  let oggi = false;
  const emitOggi = () => {
    if (!oggi) {
      nodes.push({ type: 'oggi' });
      oggi = true;
    }
  };
  for (const g of dayGroups || []) {
    if (g.days >= 0) emitOggi();
    const d = new Date(g.day);
    const year = d.getUTCFullYear();
    const monthKey = `${year}-${d.getUTCMonth()}`;
    if (year !== lastYear) {
      nodes.push({ type: 'year', year });
      lastYear = year;
      lastMonth = null;
    }
    if (monthKey !== lastMonth) {
      nodes.push({
        type: 'month',
        key: monthKey,
        label: d.toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' }),
      });
      lastMonth = monthKey;
    }
    nodes.push({ type: 'day', ...g });
  }
  emitOggi();
  return nodes;
}
