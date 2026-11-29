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
 * Timeline delle date di scadenza (attivi) e dello storico ritirati.
 * Gli attivi usano il netto a scadenza; i ritirati l'importo incassato,
 * posizionati sulla data di ritiro (o sulla scadenza se manca).
 */
export function buildTimeline(bonds, now = new Date()) {
  const out = [];
  for (const b of bonds || []) {
    if (isRitirato(b)) {
      const day = dayOf(b.dataRimborso) ?? dayOf(b.dataScadenza);
      if (day == null) continue;
      const days = daysUntil(new Date(day).toISOString(), now);
      const inc = b.importoIncassato == null || b.importoIncassato === '' ? null : Number(b.importoIncassato);
      out.push({
        bond: b,
        ritirato: true,
        day,
        days,
        netto: Number.isFinite(inc) ? inc : 0,
        incassato: Number.isFinite(inc) ? inc : null,
        dataRimborso: b.dataRimborso || null,
        dataScadenza: b.dataScadenza || null,
        past: true,
        soon: false,
      });
      continue;
    }
    const day = dayOf(b.dataScadenza);
    if (day == null) continue;
    const days = daysUntil(b.dataScadenza, now);
    out.push({
      bond: b,
      ritirato: false,
      day,
      days,
      netto: valoreNettoAScadenza(b).eur,
      past: days < 0,
      soon: days != null && days >= 0 && days <= SOGLIA_SCADENZA_GG,
    });
  }
  return out.sort((a, b) => a.day - b.day || Number(b.ritirato) - Number(a.ritirato) || String(a.bond.numero || '').localeCompare(String(b.bond.numero || '')));
}

/** Raggruppa le scadenze per giorno, con totale netto a scadenza (o incassato per i ritirati). */
export function groupTimelineByDay(items) {
  const map = new Map();
  for (const e of items || []) {
    if (!map.has(e.day)) map.set(e.day, []);
    map.get(e.day).push(e);
  }
  return [...map.entries()].map(([day, list]) => {
    const attivi = list.filter((x) => !x.ritirato);
    const ritirati = list.filter((x) => x.ritirato);
    const allRitirati = attivi.length === 0 && ritirati.length > 0;
    const lead = attivi[0] || list[0];
    return {
      day,
      days: lead.days,
      past: allRitirati ? true : lead.past,
      soon: allRitirati ? false : lead.soon,
      allRitirati,
      items: list,
      count: list.length,
      totale: Math.round(list.reduce((s, x) => s + (x.netto || 0), 0) * 100) / 100,
    };
  });
}

/**
 * Sequenza di nodi per la linea del tempo: anni, mesi, marker «Oggi», giorni.
 * «Oggi» sta tra le date passate e quelle di oggi/future.
 * Il mese corrente (e l'anno, se manca) è sempre presente attorno a «Oggi»,
 * anche quando quel mese non ha scadenze in elenco.
 */
export function nodiLineaTempo(dayGroups, now = new Date()) {
  const nodes = [];
  let lastYear = null;
  let lastMonth = null;
  let oggi = false;
  const nowDay = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const nowYear = nowDay.getUTCFullYear();
  const nowMonthKey = `${nowYear}-${nowDay.getUTCMonth()}`;
  const nowMonthLabel = nowDay.toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' });

  const eraOf = (year) => (year < nowYear ? 'past' : year > nowYear ? 'future' : 'current');

  const emitYearMonth = (year, monthKey, monthLabel) => {
    if (year !== lastYear) {
      nodes.push({ type: 'year', year, era: eraOf(year) });
      lastYear = year;
      lastMonth = null;
    }
    if (monthKey !== lastMonth) {
      nodes.push({ type: 'month', key: monthKey, label: monthLabel, current: monthKey === nowMonthKey, era: eraOf(year) });
      lastMonth = monthKey;
    }
  };

  const emitOggi = () => {
    if (oggi) return;
    emitYearMonth(nowYear, nowMonthKey, nowMonthLabel);
    nodes.push({ type: 'oggi', era: 'current' });
    oggi = true;
  };

  for (const g of dayGroups || []) {
    if (g.days >= 0) emitOggi();
    const d = new Date(g.day);
    const year = d.getUTCFullYear();
    const monthKey = `${year}-${d.getUTCMonth()}`;
    const monthLabel = d.toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' });
    emitYearMonth(year, monthKey, monthLabel);
    nodes.push({ type: 'day', ...g, era: eraOf(year) });
  }
  emitOggi();
  return nodes;
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Somma cumulativa delle voci già passate sopra il mirino della timeline.
 * Ritirati → incassato; scaduti o in scadenza (gialli) → da ritirare (netto);
 * futuri oltre 90 giorni → in arrivo (netto a scadenza), solo se il mirino
 * ha già superato Oggi.
 */
export function sommaSopraMirino(entries = [], afterOggi = false) {
  let incassato = 0;
  let daRitirare = 0;
  let inArrivo = 0;
  let nInc = 0;
  let nDa = 0;
  let nArr = 0;
  for (const e of entries) {
    if (e?.ritirato) {
      const v = Number(e.incassato ?? e.netto);
      incassato += Number.isFinite(v) ? v : 0;
      nInc += 1;
    } else if (e?.past || e?.soon) {
      daRitirare += Number(e.netto) || 0;
      nDa += 1;
    } else {
      inArrivo += Number(e.netto) || 0;
      nArr += 1;
    }
  }
  incassato = round2(incassato);
  daRitirare = round2(daRitirare);
  inArrivo = afterOggi ? round2(inArrivo) : 0;
  const count = nInc + nDa + (afterOggi ? nArr : 0);
  return {
    incassato,
    daRitirare,
    inArrivo,
    totale: round2(incassato + daRitirare + inArrivo),
    count,
    nInc,
    nDa,
    nArr: afterOggi ? nArr : 0,
    afterOggi: !!afterOggi,
  };
}
