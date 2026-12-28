import { useEffect, useState, type ReactNode } from 'react';
import { Autocomplete, Box, ButtonBase, Checkbox, Chip, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import ImageOutlined from '@mui/icons-material/ImageOutlined';
import HelpOutline from '@mui/icons-material/HelpOutline';
import { suggestKeywords } from '../api/misc';
import type { ResolvedConfig } from '../config';
import type { FormField } from '../types';
import { AppIconPicker } from './AppIconPicker';
import type { Option } from './formModel';
import { RichTextEditor } from './RichTextEditor';

export interface FieldRendererProps {
  field: FormField;
  value: unknown;
  options: Option[];
  richText: boolean;
  error?: string;
  disabled: boolean;
  onChange: (value: unknown) => void;
  onBlur: () => void;
  /** Needed by fields that call APIs (app icon picker, keyword suggestions). */
  config?: ResolvedConfig;
}

function labelOf(field: FormField): string {
  const raw = field.label ?? field.name ?? field.code;
  // The form config has lower-case labels such as "keywords".
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Label above the input, red * for required, (?) tooltip when the config has a longer description. */
function FieldLabel({ field, htmlFor }: { field: FormField; htmlFor: string }) {
  const label = labelOf(field);
  const help = field.description && field.description.toLowerCase() !== label.toLowerCase() ? field.description : null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 1 }}>
      <Typography component="label" htmlFor={htmlFor} sx={{ fontWeight: 500, fontSize: 16 }}>
        {label}
        {field.required && (
          <Box component="span" sx={{ color: 'error.main', ml: 0.5 }} aria-hidden>
            *
          </Box>
        )}
      </Typography>
      {help && (
        <Tooltip title={help}>
          <HelpOutline sx={{ fontSize: 18, color: 'text.secondary' }} aria-label={help} />
        </Tooltip>
      )}
    </Box>
  );
}

function Wrapper({ field, id, error, children }: { field: FormField; id: string; error?: string; children: ReactNode }) {
  return (
    <Box>
      <FieldLabel field={field} htmlFor={id} />
      {children}
      {error && (
        <Typography role="alert" sx={{ color: 'error.main', fontSize: 13, mt: 0.75 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}

function addKeywords(existing: string[], incoming: string[]): string[] {
  const next = [...existing];
  for (const raw of incoming) {
    const k = raw.trim();
    if (k && !next.includes(k)) next.push(k);
  }
  return next;
}

/**
 * Free-text chips: added on Enter, on comma (pasting `a, b` adds two) and on blur.
 * With `config.keywordSuggest`, typing 3+ characters offers server suggestions.
 */
function KeywordsInput({ id, field, value, error, disabled, onChange, onBlur, config }: FieldRendererProps & { id: string }) {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const keywords = Array.isArray(value) ? (value as string[]) : [];

  useEffect(() => {
    const text = input.trim();
    if (!config?.keywordSuggest || text.length < 3) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      void suggestKeywords(config, text).then((terms) => !cancelled && setSuggestions(terms));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [input, config]);

  return (
    <Autocomplete<string, true, false, true>
      id={id}
      multiple
      freeSolo
      options={suggestions.filter((s) => !keywords.includes(s))}
      disabled={disabled}
      value={keywords}
      inputValue={input}
      onInputChange={(_, text, reason) => {
        if (reason === 'input' && text.includes(',')) {
          const parts = text.split(',');
          setInput(parts.pop() ?? '');
          onChange(addKeywords(keywords, parts));
          return;
        }
        setInput(text);
      }}
      onChange={(_, next) => onChange(addKeywords([], next))}
      onBlur={() => {
        if (input.trim()) onChange(addKeywords(keywords, [input]));
        setInput('');
        onBlur();
      }}
      renderTags={(tags, getTagProps) =>
        tags.map((tag, index) => {
          const { key, ...rest } = getTagProps({ index });
          return <Chip key={key} label={tag} size="small" {...rest} />;
        })
      }
      renderInput={(params) => (
        <TextField {...params} error={!!error} placeholder={keywords.length ? 'Add another keyword' : 'Type a keyword and press Enter'} />
      )}
      aria-label={field.label}
    />
  );
}

export function FieldRenderer(props: FieldRendererProps) {
  const { field, value, options, richText, error, disabled, onChange, onBlur } = props;
  const id = `sce-field-${field.code}`;

  if (richText) {
    return (
      <Wrapper field={field} id={id} error={error}>
        <RichTextEditor id={id} value={(value as string) ?? ''} placeholder={field.placeholder ?? 'Add a description…'}
          disabled={disabled} error={!!error} onChange={onChange} onBlur={onBlur} />
      </Wrapper>
    );
  }

  switch (field.inputType) {
    case 'keywordsuggestion':
    case 'keywords':
      return (
        <Wrapper field={field} id={id} error={error}>
          <KeywordsInput {...props} id={id} />
        </Wrapper>
      );

    case 'multiselect': {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      const byValue = new Map(options.map((o) => [o.value, o]));
      // Keep saved values that aren't in the option list visible, so they aren't silently lost.
      const current = selected.map((v) => byValue.get(v) ?? { value: v, label: v });
      return (
        <Wrapper field={field} id={id} error={error}>
          <Autocomplete<Option, true>
            id={id}
            multiple
            disableCloseOnSelect
            options={options}
            value={current}
            disabled={disabled}
            isOptionEqualToValue={(a, b) => a.value === b.value}
            getOptionLabel={(o) => o.label}
            onChange={(_, next) => onChange(next.map((o) => o.value))}
            onBlur={onBlur}
            noOptionsText={options.length ? 'No matches' : 'No options — select the fields above first'}
            renderOption={(liProps, option, { selected: isSel }) => {
              const { key, ...rest } = liProps as typeof liProps & { key: string };
              return (
                <li key={key} {...rest}>
                  <Checkbox size="small" checked={isSel} sx={{ mr: 1, p: 0.5 }} />
                  {option.label}
                </li>
              );
            }}
            renderTags={(tags, getTagProps) =>
              tags.map((tag, index) => {
                const { key, ...rest } = getTagProps({ index });
                return <Chip key={key} label={tag.label} size="small" {...rest} />;
              })
            }
            renderInput={(params) => <TextField {...params} error={!!error} placeholder={current.length ? undefined : field.placeholder} />}
          />
        </Wrapper>
      );
    }

    case 'select': {
      const v = Array.isArray(value) ? value[0] : value;
      const current = v ? options.find((o) => o.value === v) ?? { value: String(v), label: String(v) } : null;
      return (
        <Wrapper field={field} id={id} error={error}>
          <Autocomplete<Option>
            id={id}
            options={options}
            value={current}
            disabled={disabled}
            isOptionEqualToValue={(a, b) => a.value === b.value}
            getOptionLabel={(o) => o.label}
            onChange={(_, next) => onChange(next?.value ?? '')}
            onBlur={onBlur}
            renderInput={(params) => <TextField {...params} error={!!error} placeholder={field.placeholder} />}
          />
        </Wrapper>
      );
    }

    case 'file':
      return (
        <Wrapper field={field} id={id} error={error}>
          <AppIconField {...props} id={id} />
        </Wrapper>
      );

    case 'textarea':
      return (
        <Wrapper field={field} id={id} error={error}>
          <TextField id={id} fullWidth multiline minRows={3} value={(value as string) ?? ''} disabled={disabled} error={!!error}
            placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
        </Wrapper>
      );

    default:
      return (
        <Wrapper field={field} id={id} error={error}>
          <TextField id={id} fullWidth value={(value as string) ?? ''} disabled={disabled} error={!!error}
            placeholder={field.code === 'name' ? undefined : field.placeholder}
            onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
        </Wrapper>
      );
  }
}

/** App icon: thumbnail + "Add an image" (asset browser). Without config (no API access) it falls back to a URL box. */
function AppIconField({ id, value, error, disabled, onChange, onBlur, config }: FieldRendererProps & { id: string }) {
  const [open, setOpen] = useState(false);
  const url = typeof value === 'string' ? value : '';
  if (!config) {
    return (
      <TextField id={id} fullWidth value={url} disabled={disabled} error={!!error} placeholder="Image URL (https://…)"
        onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
    );
  }
  const openPicker = () => !disabled && setOpen(true);
  return (
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'stretch' }}>
      <ButtonBase
        id={id}
        onClick={openPicker}
        disabled={disabled}
        sx={(theme) => ({
          flex: 1, minHeight: 66, px: 3, borderRadius: 1.5, border: '2px dashed',
          borderColor: error ? 'error.main' : '#d5d9df', justifyContent: 'flex-start', gap: 1.25,
          color: 'text.secondary', fontSize: 16, fontFamily: 'inherit',
          '&:hover': { borderColor: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.03) },
        })}
      >
        <FileUploadOutlined sx={{ fontSize: 20 }} />
        {url ? 'Click to change the image' : 'Click to upload an image'}
      </ButtonBase>
      <Box sx={{ position: 'relative', flexShrink: 0 }}>
        <ButtonBase
          onClick={openPicker}
          disabled={disabled}
          aria-label={url ? 'Change thumbnail' : 'Choose thumbnail'}
          sx={{
            width: 96, height: 96, borderRadius: 1.5, border: '1px solid', borderColor: 'divider', bgcolor: '#f8f9fb', overflow: 'hidden',
          }}
        >
          {url ? (
            <Box component="img" src={url} alt="Thumbnail" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <ImageOutlined sx={{ fontSize: 30, color: 'text.secondary' }} />
          )}
        </ButtonBase>
        {url && !disabled && (
          <IconButton
            size="small"
            aria-label="Remove thumbnail"
            onClick={() => { onChange(''); onBlur(); }}
            sx={{ position: 'absolute', top: -10, right: -10, bgcolor: '#fff', border: '1px solid', borderColor: 'divider', '&:hover': { bgcolor: '#fff' } }}
          >
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Box>
      <AppIconPicker
        config={config}
        open={open}
        onClose={() => setOpen(false)}
        onSelect={(picked) => { onChange(picked); onBlur(); }}
      />
    </Box>
  );
}
