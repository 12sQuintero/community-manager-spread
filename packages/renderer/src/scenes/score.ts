/** Marcador REAL de un partido terminado (de @cms/sports). Solo lo dibuja el motor nativo. */
export interface ScoreData {
  league: string;
  date: string;
  status: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  source: string;
  homeBadgePath?: string;
  awayBadgePath?: string;
  /** Color de cada club: fondo del escudo cuando no hay imagen. */
  homeColor?: string;
  awayColor?: string;
}
