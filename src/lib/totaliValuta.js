/** Totali nominale, netto a scadenza e somma complessiva (attivi + ritirati). */
import { quoteBond, nominaleEUR, amountToEur, normalizeValuta } from './quote.js';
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
  for (const b of list) {
    netto += valoreNettoAScadenza(b).eur;
    nominale += nominaleEUR(b);
  }
  return {
    count: list.length,
    netto: round2(netto),
    nominale: round2(nominale),
    interessi: round2(netto - nominale),
  };
}
