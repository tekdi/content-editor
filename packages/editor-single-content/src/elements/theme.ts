import { alpha, createTheme, type Theme, type ThemeOptions } from '@mui/material/styles';
import type { SingleContentThemeConfig } from '../types';

/** Default brand color, taken from the design screenshots. */
export const DEFAULT_PRIMARY = '#0e5a84';

const BUTTON_RADIUS: Record<NonNullable<SingleContentThemeConfig['buttonShape']>, number | string> = {
  square: 0,
  rounded: 6,
  pill: 999,
};

/**
 * MUI theme from `config.theme`, with portal containers kept inside the shadow root.
 * Invalid colors make MUI throw — the caller falls back to the default theme.
 */
export function buildTheme(container: () => HTMLElement, themeConfig?: SingleContentThemeConfig): Theme {
  const palette: ThemeOptions['palette'] = {
    primary: { main: themeConfig?.primary ?? DEFAULT_PRIMARY },
    ...(themeConfig?.secondary ? { secondary: { main: themeConfig.secondary } } : {}),
    text: { primary: '#1a1d21', secondary: '#5f6b7a' },
    divider: '#e3e6ea',
  };
  const radius = BUTTON_RADIUS[themeConfig?.buttonShape ?? 'rounded'];

  return createTheme({
    palette,
    shape: { borderRadius: 6 },
    typography: { fontFamily: themeConfig?.fontFamily ?? 'inherit', button: { textTransform: 'none', fontWeight: 500 } },
    components: {
      MuiModal: { defaultProps: { container } },
      MuiDialog: { defaultProps: { container } },
      MuiPopover: { defaultProps: { container } },
      MuiMenu: { defaultProps: { container } },
      MuiPopper: { defaultProps: { container } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: radius },
          // Design: a disabled primary button is a faded brand color, not MUI's grey.
          containedPrimary: ({ theme }) => ({
            '&.Mui-disabled': { backgroundColor: alpha(theme.palette.primary.main, 0.5), color: theme.palette.primary.contrastText },
          }),
        },
      },
    },
  });
}
