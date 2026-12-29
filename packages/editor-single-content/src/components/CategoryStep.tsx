import { Alert, Box, Button, ButtonBase, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import type { PrimaryCategoryOption } from '../types';
import { CategoryIcon } from './CategoryIcon';

export interface CategoryStepProps {
  categories: PrimaryCategoryOption[];
  selected: string | null;
  busy: boolean;
  onSelect: (value: string) => void;
  onContinue: () => void;
  /** Close the editor (fires `single-content:cancel`, so the host can go back). */
  onClose: () => void;
}

export function CategoryStep({ categories, selected, busy, onSelect, onContinue, onClose }: CategoryStepProps) {
  if (!categories.length) {
    return <Alert severity="warning">No content types configured — pass "primaryCategories" in the config.</Alert>;
  }

  return (
    <Box>
      <Typography sx={{ color: 'text.secondary', fontSize: 17, mb: 3 }}>Choose the type of content you want to create.</Typography>

      <Box role="radiogroup" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.5 }}>
        {categories.map((c) => {
          const isSelected = c.value === selected;
          return (
            <ButtonBase
              key={c.value}
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(c.value)}
              sx={(theme) => ({
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                textAlign: 'left',
                p: 3.5,
                minHeight: 188,
                borderRadius: 1.5,
                border: '2px solid',
                borderColor: isSelected ? 'primary.main' : 'divider',
                bgcolor: isSelected ? alpha(theme.palette.primary.main, 0.04) : '#fff',
                transition: 'border-color .15s, background-color .15s',
                '&:hover': { borderColor: isSelected ? 'primary.main' : alpha(theme.palette.primary.main, 0.4) },
                '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
              })}
            >
              <Box
                sx={(theme) => ({
                  width: 58,
                  height: 58,
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: alpha(theme.palette.primary.main, 0.1),
                  mb: 3,
                })}
              >
                <CategoryIcon icon={c.MUIicon} category={c.value} />
              </Box>
              <Typography sx={{ fontWeight: 600, fontSize: 17, mb: 0.75 }}>{c.name}</Typography>
              <Typography sx={{ color: 'text.secondary', fontSize: 15 }}>{c.Description ?? c.description}</Typography>
            </ButtonBase>
          );
        })}
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 3.5 }}>
        <Button color="inherit" size="large" onClick={onClose} disabled={busy}>
          Close
        </Button>
        <Button variant="contained" size="large" endIcon={<ArrowForwardIcon />} disabled={!selected || busy} onClick={onContinue}>
          Continue
        </Button>
      </Box>
    </Box>
  );
}
