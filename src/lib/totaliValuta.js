/** Totali nominale e netto a scadenza, distinti per valuta (ITL / EUR) e in euro. */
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
