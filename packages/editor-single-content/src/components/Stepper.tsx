import { Box, ButtonBase, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import type { Step } from '../types';

export const STEPS: { key: Step; label: string }[] = [
  { key: 'category', label: 'Content Type' },
  { key: 'upload', label: 'Upload' },
  { key: 'metadata', label: 'Metadata' },
];

export interface StepperProps {
  active: Step;
  /** Completed steps can be clicked to go back; null disables navigation (e.g. while saving). */
  onStepClick: ((step: Step) => void) | null;
}

export function Stepper({ active, onStepClick }: StepperProps) {
  const activeIndex = STEPS.findIndex((s) => s.key === active);

  return (
    <Box component="ol" aria-label="Progress" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, m: 0, p: 0, listStyle: 'none', flexWrap: 'wrap' }}>
      {STEPS.map((step, i) => {
        const done = i < activeIndex;
        const current = i === activeIndex;
        const clickable = done && !!onStepClick;
        return (
          <Box component="li" key={step.key} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            {i > 0 && <Box aria-hidden sx={{ width: 48, height: '1px', bgcolor: 'divider' }} />}
            <ButtonBase
              disabled={!clickable}
              onClick={() => onStepClick?.(step.key)}
              aria-current={current ? 'step' : undefined}
              sx={{ display: 'flex', alignItems: 'center', gap: 1.5, borderRadius: 1, p: 0.25 }}
            >
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 600,
                  bgcolor: done || current ? 'primary.main' : '#eef0f3',
                  color: done || current ? 'primary.contrastText' : 'text.secondary',
                }}
              >
                {done ? <CheckIcon sx={{ fontSize: 18 }} /> : i + 1}
              </Box>
              <Typography sx={{ fontSize: 16, fontWeight: current ? 500 : 400, color: current ? 'text.primary' : 'text.secondary' }}>
                {step.label}
              </Typography>
            </ButtonBase>
          </Box>
        );
      })}
    </Box>
  );
}
