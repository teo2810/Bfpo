/** Totali nominale, netto a scadenza e somma complessiva (attivi + ritirati). */
import { quoteBond, nominaleEUR, amountToEur, normalizeValuta, formatLire, formatEUR, daysUntil, addYears, localDayOf } from './quote.js';
import { isRitirato } from './ritirati.js';

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Valore netto a scadenza nella valuta nativa e in euro.
 * Se c'è un valore a scadenza inserito, quello resta prioritario
 * (come in quoteBond alla data di scadenza). Altrimenti si usa la stima
 * a quella data (scaglioni o nominale).
 */
export function valoreNettoAScadenza(bond) {
  const valuta = normalizeValuta(bond?.valuta);
  if (bond?.dataScadenza) {
    const q = quoteBond(bond, bond.dataScadenza);
    const nativo = valuta === 'ITL' ? (q.valoreOriginale ?? 0) : (q.valore ?? 0);
    return { nativo, eur: q.valore ?? 0, valuta };
  }
  const vs = bond?.valoreScadenza;
  if (vs != null && vs !== '' && Number.isFinite(Number(vs))) {
    const nativo = Number(vs);
    return { nativo, eur: amountToEur(nativo, valuta) ?? 0, valuta };
  }
  const nativo = toNum(bond?.nominale);
  return { nativo, eur: nominaleEUR(bond), valuta };
}

/** Importo mostrato in card/riga: netto a scadenza per gli attivi, incassato per i ritirati. */
export function importoScheda(bond) {
  if (isRitirato(bond)) return round2(toNum(bond.importoIncassato));
  return round2(valoreNettoAScadenza(bond).eur);
}

/**
 * Somma i buoni attivi (esclude i ritirati).
 * `nominale.itl` / `nettoScadenza.itl` sono in lire intere.
 * Gli importi in euro sono arrotondati al centesimo.
 */
export function riepilogoValute(bonds) {
  const attivi = (bonds || []).filter((b) => !isRitirato(b));
  const out = {
    hasITL: false,
    hasEUR: false,
    nominale: { itl: 0, eur: 0, totaleEUR: 0 },
    nettoScadenza: { itl: 0, eur: 0, totaleEUR: 0 },
  };
  for (const b of attivi) {
    const v = normalizeValuta(b.valuta);
    const nom = toNum(b.nominale);
    const net = valoreNettoAScadenza(b);
    if (v === 'ITL') {
      out.hasITL = true;
      out.nominale.itl += nom;
      out.nettoScadenza.itl += net.nativo;
    } else {
      out.hasEUR = true;
      out.nominale.eur += nom;
      out.nettoScadenza.eur += net.nativo;
    }
    out.nominale.totaleEUR += nominaleEUR(b);
    out.nettoScadenza.totaleEUR += net.eur;
  }
  out.nominale.itl = Math.round(out.nominale.itl);
  out.nettoScadenza.itl = Math.round(out.nettoScadenza.itl);
  out.nominale.eur = round2(out.nominale.eur);
  out.nettoScadenza.eur = round2(out.nettoScadenza.eur);
  out.nominale.totaleEUR = round2(out.nominale.totaleEUR);
  out.nettoScadenza.totaleEUR = round2(out.nettoScadenza.totaleEUR);
  return out;
}

/**
 * Somma di tutti i buoni, ritirati compresi:
 * incassato dei ritirati + netto a scadenza degli attivi, in euro.
 * `deltaInteressi` = somma − nominale complessivo (stesso insieme, ritirati inclusi).
 * `incassato` / `nettoAttivi` alimentano la barra già ritirato / ancora in essere.
 */
export function riepilogoComplessivo(bonds) {
  const list = bonds || [];
  const attivi = list.filter((b) => !isRitirato(b));
  const ritirati = list.filter(isRitirato);
  const valute = riepilogoValute(attivi);
  let incassato = 0;
  let nominaleRit = 0;
  let nomItl = valute.nominale.itl;
  let nomEur = valute.nominale.eur;
  for (const b of ritirati) {
    incassato += toNum(b.importoIncassato);
    nominaleRit += nominaleEUR(b);
    if (normalizeValuta(b.valuta) === 'ITL') {
      nomItl += toNum(b.nominale);
    } else {
      nomEur += toNum(b.nominale);
    }
  }
  const nettoAttivi = valute.nettoScadenza.totaleEUR;
  const somma = round2(incassato + nettoAttivi);
  const nominale = round2(valute.nominale.totaleEUR + nominaleRit);
  const incassatoR = round2(incassato);
  return {
    somma,
    nominale,
    deltaInteressi: round2(somma - nominale),
    incassato: incassatoR,
    nettoAttivi: round2(nettoAttivi),
    pctIncassato: somma > 0 ? incassatoR / somma : 0,
    hasITL: nomItl > 0 || valute.hasITL,
    hasEUR: nomEur > 0 || valute.hasEUR,
    nominaleItl: Math.round(nomItl),
    nominaleEur: round2(nomEur),
  };
}

/** Riepilogo compatto per i buoni «da ritirare» (insieme già filtrato). */
export function riepilogoDaRitirare(bonds) {
  const list = (bonds || []).filter((b) => !isRitirato(b));
  let netto = 0;
  let nominale = 0;
  let nomItl = 0;
  let nomEur = 0;
  let hasITL = false;
  let hasEUR = false;
  let nextScadenza = null;
  for (const b of list) {
    netto += valoreNettoAScadenza(b).eur;
    nominale += nominaleEUR(b);
    if (normalizeValuta(b.valuta) === 'ITL') {
      hasITL = true;
      nomItl += toNum(b.nominale);
    } else {
      hasEUR = true;
      nomEur += toNum(b.nominale);
    }
    const d = b.dataScadenza;
    if (d && (nextScadenza == null || d < nextScadenza)) nextScadenza = d;
  }
  return {
    count: list.length,
    netto: round2(netto),
    nominale: round2(nominale),
    interessi: round2(netto - nominale),
    hasITL,
    hasEUR,
    nominaleItl: Math.round(nomItl),
    nominaleEur: round2(nomEur),
    nextScadenza,
  };
}

/** Attivo in scadenza o prescrizione entro 90 giorni (stessa soglia di urgencyOf). */
export function isBuonoDaRitirare(bond, now = new Date()) {
  if (isRitirato(bond)) return false;
  const dPres = daysUntil(bond.dataPrescrizione, now);
  if (dPres != null && dPres <= 90) return true;
  const dScad = daysUntil(bond.dataScadenza, now);
  return dScad != null && dScad <= 90;
}

/** Conteggio ritirati / da ritirare sul totale. */
export function conteggioBuoni(bonds, now = new Date()) {
  const list = bonds || [];
  return {
    totale: list.length,
    ritirati: list.filter(isRitirato).length,
    daRitirare: list.filter((b) => isBuonoDaRitirare(b, now)).length,
  };
}

/** Intero o un decimale in italiano (1, 1,5, 12,3). */
function fmtItShort(n) {
  const r = Math.round(Number(n) * 10) / 10;
  if (Number.isInteger(r)) return String(Math.trunc(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return String(r).replace('.', ',');
}

/** Lire compatte per la hero: «L. 1 mln», «L. 1,5 mln»; sotto il milione resta formatLire. */
export function formatLireBreve(value) {
  const n = Math.round(Number(value) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `L. ${sign}${fmtItShort(abs / 1_000_000_000)} mld`;
  if (abs >= 1_000_000) return `L. ${sign}${fmtItShort(abs / 1_000_000)} mln`;
  return `${sign}${formatLire(abs)}`.replace(/^-L\. /, 'L. -');
}

/** Euro compatti: senza centesimi se interi («2.500 €»). */
export function formatEurBreve(value) {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  if (Number.isInteger(n)) {
    const sign = n < 0 ? '-' : '';
    return `${sign}${String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
  }
  return formatEUR(n);
}

/** Nominale ITL/EUR in una riga breve («L. 1 mln · 2.500 €»). */
export function formatNominaleBreve({ hasITL, hasEUR, nominaleItl, nominaleEur } = {}) {
  const parts = [];
  if (hasITL) parts.push(formatLireBreve(nominaleItl));
  if (hasEUR) parts.push(formatEurBreve(nominaleEur));
  return parts.join(' · ');
}

/** Anni di prescrizione dei BFP ordinari (D.P.R. 14 marzo 2001, n. 144 e prassi Poste): 10 anni dalla scadenza. */
export const PRESCRIZIONE_ANNI_BFP = 10;

/** Data di prescrizione del buono: quella indicata, altrimenti scadenza + 10 anni. */
export function dataPrescrizioneDi(bond) {
  if (bond?.dataPrescrizione) return bond.dataPrescrizione;
  if (!bond?.dataScadenza) return null;
  const d = addYears(bond.dataScadenza, PRESCRIZIONE_ANNI_BFP);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** True se la prescrizione è già scaduta (giorno precedente a oggi). Il giorno stesso resta incassabile. */
export function isPrescritto(bond, now = new Date()) {
  if (!bond || isRitirato(bond)) return false;
  const d = daysUntil(dataPrescrizioneDi(bond), now);
  return d != null && d < 0;
}

/**
 * Fine della finestra «in arrivo»: l’ultimo giorno tra la fine del mese successivo
 * e oggi + 60 giorni (si prende la data più lontana), come mezzanotte UTC.
 */
export function fineFinestraIncasso(now = new Date()) {
  const today = localDayOf(now);
  const d = new Date(today);
  const fineMeseSucc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0);
  const piu60 = today + 60 * 86400000;
  return new Date(Math.max(fineMeseSucc, piu60));
}

/**
 * Classificazione per l’incasso: «pronti» (già scaduto e non prescritto),
 * «arrivo» (scade entro la finestra), «prescritto», «altro», o null se ritirato.
 */
export function classificaIncasso(bond, now = new Date()) {
  if (!bond || isRitirato(bond)) return null;
  if (isPrescritto(bond, now)) return 'prescritto';
  const dScad = daysUntil(bond.dataScadenza, now);
  if (dScad == null) return 'altro';
  if (dScad <= 0) return 'pronti';
  const dFine = daysUntil(fineFinestraIncasso(now).toISOString(), now);
  if (dFine != null && dScad <= dFine) return 'arrivo';
  return 'altro';
}

/**
 * Somme nette a scadenza (valoreNettoAScadenza) dei buoni pronti / in arrivo / altri,
 * sul insieme passato (tipicamente già filtrato «da ritirare»).
 */
export function riepilogoIncasso(bonds, now = new Date()) {
  const empty = () => ({ eur: 0, count: 0 });
  const out = {
    pronti: empty(),
    arrivo: empty(),
    prescritti: empty(),
    altro: empty(),
    totale: empty(),
    entro: fineFinestraIncasso(now).toISOString(),
    nextFutura: null,
  };
  for (const b of bonds || []) {
    if (isRitirato(b)) continue;
    const eur = valoreNettoAScadenza(b).eur;
    const kind = classificaIncasso(b, now) || 'altro';
    const bucket = kind === 'pronti' ? out.pronti : kind === 'arrivo' ? out.arrivo : kind === 'prescritto' ? out.prescritti : out.altro;
    bucket.eur += eur;
    bucket.count += 1;
    out.totale.eur += eur;
    out.totale.count += 1;
    const dScad = daysUntil(b.dataScadenza, now);
    if (dScad != null && dScad > 0 && (out.nextFutura == null || b.dataScadenza < out.nextFutura)) {
      out.nextFutura = b.dataScadenza;
    }
  }
  for (const k of ['pronti', 'arrivo', 'prescritti', 'altro', 'totale']) {
    out[k].eur = round2(out[k].eur);
    out[k].eurInteri = Math.round(out[k].eur);
  }
  return out;
}

/**
 * Importo intero in euro per l’anello (22px, 120px).
 * Sotto 10.000 €: «1.136 €». Oltre, forma compatta «12,3k €» o «1,2 mln €»
 * perché la cifra intera non entrerebbe nel disco.
 */
export function formatEurAnello(value) {
  const n = Math.round(Number(value) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${fmtItShort(abs / 1_000_000)} mln €`;
  if (abs >= 10_000) return `${sign}${fmtItShort(abs / 1000)}k €`;
  return `${sign}${String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
}
