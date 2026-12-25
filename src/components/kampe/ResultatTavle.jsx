import '../../styles/resultat-tavle.css';

/**
 * Resultatet af en 2v2-kamp som en tavle: ét hold pr. linje og ét tal pr. sæt. Vinderen står
 * fed med et lime mærke. Bruges, når man bekræfter et resultat, i kvitteringen, når man har
 * indtastet et, og i aktiviteten på Hjem.
 *
 * @param {{
 *   team1: string,
 *   team2: string,
 *   sets: { team1: number, team2: number, tb1?: number | null, tb2?: number | null }[],
 *   winner?: 'team1' | 'team2' | 'draw' | string | null,
 *   meta?: string,
 * }} props
 */
export function ResultatTavle({ team1, team2, sets, winner = null, meta = '' }) {
  const rows = [
    { key: 'team1', name: team1, tb: 'tb1' },
    { key: 'team2', name: team2, tb: 'tb2' },
  ];
  return (
    <div className="pm-tavle">
      {meta ? <p className="pm-tavle-meta">{meta}</p> : null}
      {rows.map((row) => {
        const won = winner === row.key;
        const other = row.key === 'team1' ? 'team2' : 'team1';
        return (
          <div key={row.key} className={won ? 'pm-tavle-row pm-tavle-row--won' : 'pm-tavle-row'}>
            <span className="pm-tavle-name">
              <b>{row.name}</b>
              {won ? <em>Vandt</em> : null}
            </span>
            {sets.map((set, i) => (
              <span key={i} className={set[row.key] > set[other] ? 'pm-tavle-set pm-tavle-set--won' : 'pm-tavle-set'}>
                {set[row.key]}
                {set[row.tb] != null ? <sup>{set[row.tb]}</sup> : null}
              </span>
            ))}
          </div>
        );
      })}
      {winner === 'draw' ? <p className="pm-tavle-draw">Uafgjort</p> : null}
    </div>
  );
}
