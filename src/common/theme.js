const GREEN = {
  id: 'green',
  isDark: false,
  bg: '#f4f6f5',
  card: '#ffffff',
  panel: '#ffffff',
  text: '#28312c',
  sub: '#7d8a82',
  faint: '#a5b0a9',
  primary: '#4daf7c',
  primarySoft: '#e8f6ee',
  border: '#e6ece8',
  input: '#eef2ef',
  mask: 'rgba(0, 0, 0, 0.35)',
  bar: '#ffffff',
  danger: '#e05c5c'
}

const BLUE = {
  id: 'blue',
  isDark: false,
  bg: '#f4f7fb',
  card: '#ffffff',
  panel: '#ffffff',
  text: '#28303d',
  sub: '#7b8494',
  faint: '#a5adba',
  primary: '#4a7cff',
  primarySoft: '#e9f0ff',
  border: '#e4e9f2',
  input: '#eef2f8',
  mask: 'rgba(0, 0, 0, 0.35)',
  bar: '#ffffff',
  danger: '#e05c5c'
}

const PINK = {
  id: 'pink',
  isDark: false,
  bg: '#fbf6f8',
  card: '#ffffff',
  panel: '#ffffff',
  text: '#3a2c32',
  sub: '#8a7780',
  faint: '#b5a3ab',
  primary: '#e56a9a',
  primarySoft: '#fdecf3',
  border: '#f0e2e8',
  input: '#f6edf1',
  mask: 'rgba(0, 0, 0, 0.35)',
  bar: '#ffffff',
  danger: '#d94a4a'
}

const DARK = {
  id: 'dark',
  isDark: true,
  bg: '#0f1115',
  card: '#171a21',
  panel: '#171a21',
  text: '#f2f4f8',
  sub: '#8b93a7',
  faint: '#6b7385',
  primary: '#5b8cff',
  primarySoft: '#1b2233',
  border: '#262b36',
  input: '#1b1f28',
  mask: 'rgba(0, 0, 0, 0.55)',
  bar: '#171a21',
  danger: '#ff6b6b'
}

export const THEME_OPTIONS = [
  { id: 'green', name: '主题绿', color: GREEN.primary },
  { id: 'blue', name: '天空蓝', color: BLUE.primary },
  { id: 'pink', name: '樱粉', color: PINK.primary },
  { id: 'dark', name: '深色', color: DARK.primary }
]

export function getTheme(mode) {
  if (mode === 'dark') return DARK
  if (mode === 'blue') return BLUE
  if (mode === 'pink') return PINK
  return GREEN
}
