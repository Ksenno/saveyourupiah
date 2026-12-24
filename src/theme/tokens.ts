export const DARK_FOREST_COLORS = {
  bg: {
    canvas: '#111A14',
    surface: '#203627',
    surfaceSecondary: '#18281D',
    tabBar: '#0D140F',
  },
  border: {
    subtle: '#2D4836',
  },
  accent: {
    lime: '#E8FF40',
    sky: '#9DC4D5',
  },
  text: {
    primary: '#EFEFEF',
    secondary: '#9FB0A4',
    onLime: '#111A14',
    onLimeMuted: '#203627',
    onSky: '#111A14',
    onWhite: '#111A14',
  },
  status: {
    error: '#F87171',
  },
} as const;

export const LIGHT_EDITORIAL_COLORS = {
  bg: {
    canvas: '#EFEFEF',
    surface: '#FFFFFF',
    focal: '#203627',
  },
  text: {
    primary: '#203627',
    strong: '#111A14',
  },
  accent: {
    lime: '#E8FF40',
    sky: '#9DC4D5',
  },
} as const;

export const RADII = {
  hero: 20,
  card: 14,
  input: 10,
  pill: 999,
} as const;

export const SPACING = {
  screenX: 20,
  sectionGap: 24,
  cardHero: 20,
  cardStandard: 16,
  listGap: 10,
  minTouch: 44,
} as const;

export const TYPOGRAPHY = {
  fontFamily: "'Helvetica Neue', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  displayTotal: { fontSize: 32, lineHeight: 38, fontWeight: '700' as const, letterSpacing: -0.64 },
  headingScreen: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600' as const,
    letterSpacing: -0.56,
  },
  headingSection: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500' as const,
    letterSpacing: -0.18,
  },
  bodyPrimary: { fontSize: 15, lineHeight: 22, fontWeight: '500' as const, letterSpacing: 0 },
  bodySecondary: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const, letterSpacing: 0 },
  labelMeta: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 0.33 },
} as const;

// Bold flat stroke weight aligned with the Dark Forest editorial palette (R-04).
export const ICON_STROKE_WIDTH = 2.2;
