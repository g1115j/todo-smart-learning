import type { ThemeMode } from './types'

export type PaletteTheme = Exclude<ThemeMode, 'system'>

export interface ThemeOption {
  value: PaletteTheme
  label: string
  desc: string
  dot: string
  preview: string
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    value: 'dark',
    label: '深色',
    desc: '原版深色调',
    dot: 'linear-gradient(135deg, #0b0e14 45%, #4f8cff 45%, #4f8cff 62%, #2ee6a8 62%)',
    preview: 'linear-gradient(135deg, #0b0e14 0%, #0b0e14 44%, #182233 44%, #182233 68%, #2ee6a8 68%)'
  },
  {
    value: 'blue',
    label: '蓝白',
    desc: '清爽蓝白',
    dot: 'linear-gradient(135deg, #eaf2ff 45%, #1f6feb 45%, #1f6feb 62%, #0e9bb0 62%)',
    preview: 'linear-gradient(135deg, #eaf2ff 0%, #eaf2ff 44%, #ffffff 44%, #ffffff 68%, #1f6feb 68%)'
  },
  {
    value: 'gray',
    label: '灰白',
    desc: '中性灰白',
    dot: 'linear-gradient(135deg, #f2f3f5 45%, #6b7280 45%, #6b7280 62%, #4b5563 62%)',
    preview: 'linear-gradient(135deg, #f2f3f5 0%, #f2f3f5 44%, #ffffff 44%, #ffffff 68%, #4b5563 68%)'
  },
  {
    value: 'light',
    label: '浅色调',
    desc: '柔和暖色',
    dot: 'linear-gradient(135deg, #f7f4ef 45%, #7468e8 45%, #7468e8 62%, #1f9d78 62%)',
    preview: 'linear-gradient(135deg, #f7f4ef 0%, #f7f4ef 44%, #fffdf9 44%, #fffdf9 68%, #7468e8 68%)'
  },
  {
    value: 'green',
    label: '护眼绿',
    desc: '豆沙护眼',
    dot: 'linear-gradient(135deg, #cfe8d0 45%, #2f8f4e 45%, #2f8f4e 62%, #7bbd84 62%)',
    preview: 'linear-gradient(135deg, #cfe8d0 0%, #cfe8d0 44%, #e6f4e7 44%, #e6f4e7 68%, #2f8f4e 68%)'
  }
]

const VALID: ThemeMode[] = ['dark', 'blue', 'gray', 'light', 'green', 'system']

export function isValidTheme(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (VALID as string[]).includes(value)
}

/** 将主题解析为实际生效的色调；'system' 按系统深浅色回退为深色或浅色调 */
export function resolveTheme(theme: ThemeMode | undefined, systemLight: boolean): PaletteTheme {
  if (theme === 'system') return systemLight ? 'light' : 'dark'
  if (theme && (VALID as string[]).includes(theme)) return theme
  return 'dark'
}
