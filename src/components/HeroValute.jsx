import { formatEUR, formatLire, ITL_PER_EUR } from '../lib/quote.js';

/** Tabella compatta Nominale / Netto a scadenza × Lire, Euro, Totale €. */
export default function HeroValute({ riepilogo: r }) {
  if (!r || (!r.hasITL && !r.hasEUR)) return null;
  return (
    <div className="hero-fx" data-testid="hero-valute">
      <table>
        <caption className="sr-only">Nominale e netto a scadenza per valuta</caption>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Voce</span></th>
            <th scope="col">Nominale</th>
            <th scope="col">Netto a scadenza</th>
          </tr>
        </thead>
        <tbody>
          {r.hasITL && (
            <tr data-testid="valute-itl">
              <th scope="row">Lire</th>
              <td data-testid="valute-nom-itl">{formatLire(r.nominale.itl)}</td>
              <td data-testid="valute-net-itl">{formatLire(r.nettoScadenza.itl)}</td>
            </tr>
          )}
          {r.hasEUR && (
            <tr data-testid="valute-eur">
              <th scope="row">Euro</th>
              <td data-testid="valute-nom-eur">{formatEUR(r.nominale.eur)}</td>
              <td data-testid="valute-net-eur">{formatEUR(r.nettoScadenza.eur)}</td>
            </tr>
          )}
          <tr className="tot" data-testid="valute-tot">
            <th scope="row">Totale €</th>
            <td data-testid="valute-nom-tot">{formatEUR(r.nominale.totaleEUR)}</td>
            <td data-testid="valute-net-tot">{formatEUR(r.nettoScadenza.totaleEUR)}</td>
          </tr>
        </tbody>
      </table>
      {r.hasITL && (
        <p className="hero-fx-note">
          Cambio fisso 1 € = {ITL_PER_EUR.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })} lire
        </p>
      )}
    </div>
  );
}
