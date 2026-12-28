import { Alert, Box, Button, CircularProgress, Divider, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import type { ResolvedConfig } from '../config';
import { FieldRenderer } from '../form/FieldRenderer';
import { fieldOptions } from '../form/formModel';
import type { MetadataFormApi } from '../hooks/useMetadataForm';
import type { FormField } from '../types';
import { PreviewPanel, type PlayerSettings, type PreviewSource } from './PreviewPanel';

export type SaveIndicator = 'saved' | 'dirty' | 'saving';

export interface MetadataStepProps {
  config: ResolvedConfig;
  form: MetadataFormApi;
  preview: PreviewSource | null;
  indicator: SaveIndicator;
  disabled: boolean;
  player: PlayerSettings | null;
  /** Content status when not Draft (e.g. already in Review) — shown as a notice; editing stays allowed, as in the old editor. */
  status?: string;
}

function Indicator({ state }: { state: SaveIndicator }) {
  if (state === 'saving')
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary' }}>
        <CircularProgress size={14} /> Saving…
      </Box>
    );
  if (state === 'dirty') return <Box sx={{ color: 'text.secondary' }}>Unsaved changes</Box>;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'success.main' }}>
      <CheckIcon sx={{ fontSize: 20 }} /> Saved
    </Box>
  );
}

function Section({ title, fields, props }: { title: string; fields: FormField[]; props: MetadataStepProps }) {
  const { form, config, disabled } = props;
  if (!fields.length) return null;
  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography component="h3" sx={{ fontSize: 22, fontWeight: 500, mb: 1.5 }}>
        {title}
      </Typography>
      <Divider sx={{ mb: 3 }} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {fields.map((field) => (
          <FieldRenderer
            key={field.code}
            field={field}
            value={form.values[field.code]}
            options={fieldOptions(field, form.fields, form.values, form.framework, config.cascade)}
            config={config}
            richText={config.richTextFields.includes(field.code)}
            error={form.touched[field.code] ? form.errors[field.code] : undefined}
            disabled={disabled || field.editable === false}
            onChange={(v) => form.setValue(field.code, v)}
            onBlur={() => form.blur(field.code)}
          />
        ))}
      </Box>
    </Box>
  );
}

export function MetadataStep(props: MetadataStepProps) {
  const { config, form, preview, indicator } = props;

  if (form.load.status === 'loading' || form.load.status === 'idle') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (form.load.status === 'error') {
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={form.retry}>Retry</Button>}>
        {form.load.message}
      </Alert>
    );
  }

  const basic = config.basicInfoFields
    .map((code) => form.fields.find((f) => f.code === code))
    .filter((f): f is FormField => !!f);
  const details = form.fields.filter((f) => !config.basicInfoFields.includes(f.code));

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: 3.5, alignItems: 'start' }}>
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', minHeight: 28, mb: 3 }} aria-live="polite">
          <Indicator state={indicator} />
        </Box>
        {props.status && props.status !== 'Draft' && (
          <Alert severity="info" sx={{ mb: 3 }}>
            This content is in <strong>{props.status}</strong>. Saving changes updates it in place.
          </Alert>
        )}
        {form.frameworkWarning && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            {form.frameworkWarning}
          </Alert>
        )}
        <Section title="Basic Information" fields={basic} props={props} />
        <Section title="Details" fields={details} props={props} />
      </Box>
      <Box sx={{ position: { md: 'sticky' }, top: { md: 16 } }}>
        <Typography sx={{ color: 'text.secondary', fontSize: 17, mb: 2, minHeight: 28 }}>Preview</Typography>
        <PreviewPanel source={preview} minHeight={300} player={props.player} pdfWarning={config.pdfWarning} />
      </Box>
    </Box>
  );
}
