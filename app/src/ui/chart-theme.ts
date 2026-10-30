/**
 * Chart look of the approved prototype (index.html): blue line #367da2 with a soft area fill,
 * white points ringed in the series color, light grid, muted 10–11px axis text, round legend dots.
 * Series colors are fixed per series entity (slot), never by rank.
 */
export const SERIES_COLORS = ["#367da2", "#21a391", "#c98228", "#8a78c4", "#5d7489"] as const;

export const seriesColor = (slot: number) => SERIES_COLORS[((slot % SERIES_COLORS.length) + SERIES_COLORS.length) % SERIES_COLORS.length];

export const CHART = {
  grid: "#e8edf3",
  label: "#738096",
  guide: "#9aa8b9",
  ink: "#1b2d45",
} as const;
