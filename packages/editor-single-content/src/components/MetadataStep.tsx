import { Alert, Box, Button, CircularProgress, Divider, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import type { ResolvedConfig } from '../config';
import { FieldRenderer } from '../form/FieldRenderer';
import { fieldOptions, isTaxonomyField } from '../form/formModel';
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
  /** Content status. Anything but Draft (e.g. Review) makes the form read-only, with a banner. */
  status?: string;
  /** All fields read-only (content not in Draft). */
  readOnly: boolean;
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

function SectionTitle({ title }: { title: string }) {
  return (
    <>
      <Typography component="h3" sx={{ fontSize: 22, fontWeight: 500, mb: 1.5 }}>
        {title}
      </Typography>
      <Divider sx={{ mb: 3 }} />
    </>
  );
}

/** A dependent field (e.g. Sub-domain) stays disabled until a field it depends on has a value. */
function waitingForParent(field: FormField, form: MetadataFormApi): boolean {
  const parents = form.fields.filter((p) => p.depends?.includes(field.code));
  if (!parents.length) return false;
  const filled = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== '');
  return !parents.some((p) => filled(form.values[p.code]));
}

function Field({ field, props }: { field: FormField; props: MetadataStepProps }) {
  const { form, config, disabled } = props;
  return (
    <FieldRenderer
      field={config.fieldLabels[field.code] ? { ...field, label: config.fieldLabels[field.code] } : field}
      value={form.values[field.code]}
      options={fieldOptions(field, form.fields, form.values, form.framework, config.cascade)}
      config={config}
      richText={config.richTextFields.includes(field.code)}
      error={form.touched[field.code] ? form.errors[field.code] : undefined}
      disabled={disabled || props.readOnly || field.editable === false || waitingForParent(field, form)}
      onChange={(v) => form.setValue(field.code, v)}
      onBlur={() => form.blur(field.code)}
    />
  );
}

/** "Basic Information": plain fields, one per row. */
function BasicSection({ fields, props }: { fields: FormField[]; props: MetadataStepProps }) {
  if (!fields.length) return null;
  return (
    <Box component="section" sx={{ mb: 4 }}>
      <SectionTitle title="Basic Information" />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {fields.map((field) => <Field key={field.code} field={field} props={props} />)}
      </Box>
    </Box>
  );
}

/** "Taxonomy": lead fields full width, then a two-column grid (one column on small screens). */
function TaxonomySection({ lead, grid, props }: { lead: FormField[]; grid: FormField[]; props: MetadataStepProps }) {
  if (!lead.length && !grid.length) return null;
  return (
    <Box component="section" sx={{ mb: 4 }}>
      <SectionTitle title="Taxonomy" />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2.5, rowGap: 3 }}>
        {lead.map((field) => (
          <Box key={field.code} sx={{ gridColumn: '1 / -1' }}>
            <Field field={field} props={props} />
          </Box>
        ))}
        {grid.map((field) => <Field key={field.code} field={field} props={props} />)}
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

  // Basic Information: the configured fields in order, then any other plain field (form order).
  // Taxonomy: dropdowns / framework categories / dependency chains, in form order.
  const byCode = (code: string) => form.fields.find((f) => f.code === code);
  const listedBasic = config.basicInfoFields.map(byCode).filter((f): f is FormField => !!f);
  const taxonomy = form.fields.filter(
    (f) => !config.basicInfoFields.includes(f.code) && isTaxonomyField(f, form.fields, form.framework)
  );
  const basic = [
    ...listedBasic,
    ...form.fields.filter((f) => !config.basicInfoFields.includes(f.code) && !taxonomy.includes(f)),
  ];
  const lead = config.taxonomyLeadFields.map(byCode).filter((f): f is FormField => !!f && taxonomy.includes(f));
  const grid = taxonomy.filter((f) => !lead.includes(f));

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: 3.5, alignItems: 'start' }}>
      <Box>
        {!props.readOnly && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', minHeight: 28, mb: 3 }} aria-live="polite">
            <Indicator state={indicator} />
          </Box>
        )}
        {props.readOnly && (
          <Alert severity={props.status === 'Review' ? 'warning' : 'info'} sx={{ mb: 3 }}>
            {props.status === 'Review' ? (
              <>This content is <strong>in review</strong>. It can't be edited until the review is complete.</>
            ) : (
              <>This content is <strong>{props.status}</strong>. Only Draft content can be edited.</>
            )}
          </Alert>
        )}
        {form.frameworkWarning && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            {form.frameworkWarning}
          </Alert>
        )}
        <BasicSection fields={basic} props={props} />
        <TaxonomySection lead={lead} grid={grid} props={props} />
      </Box>
      <Box sx={{ position: { md: 'sticky' }, top: { md: 16 } }}>
        <Typography sx={{ color: 'text.secondary', fontSize: 17, mb: 2, minHeight: 28 }}>Preview</Typography>
        <PreviewPanel source={preview} minHeight={300} player={props.player} pdfWarning={config.pdfWarning} />
      </Box>
    </Box>
  );
}
