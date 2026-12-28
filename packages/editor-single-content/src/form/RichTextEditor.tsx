import { useEffect, useRef, type ReactNode } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import FormatBold from '@mui/icons-material/FormatBold';
import FormatItalic from '@mui/icons-material/FormatItalic';
import FormatUnderlined from '@mui/icons-material/FormatUnderlined';
import FormatListBulleted from '@mui/icons-material/FormatListBulleted';
import FormatListNumbered from '@mui/icons-material/FormatListNumbered';
import InsertLink from '@mui/icons-material/InsertLink';
import { sanitizeHtml } from '../utils/sanitize';

export interface RichTextEditorProps {
  id: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  onChange: (html: string) => void;
  onBlur?: () => void;
}

type Command = { cmd: string; label: string; icon: ReactNode };

const COMMANDS: Command[] = [
  { cmd: 'bold', label: 'Bold', icon: <FormatBold fontSize="small" /> },
  { cmd: 'italic', label: 'Italic', icon: <FormatItalic fontSize="small" /> },
  { cmd: 'underline', label: 'Underline', icon: <FormatUnderlined fontSize="small" /> },
  { cmd: 'insertUnorderedList', label: 'Bulleted list', icon: <FormatListBulleted fontSize="small" /> },
  { cmd: 'insertOrderedList', label: 'Numbered list', icon: <FormatListNumbered fontSize="small" /> },
];

/** Minimal contentEditable editor (B / I / U / lists / link). Output HTML is sanitized. */
export function RichTextEditor({ id, value, placeholder, disabled, error, onChange, onBlur }: RichTextEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | null>(null);

  // Sync external value changes (initial load, reset) without clobbering the caret while typing.
  useEffect(() => {
    if (!ref.current || value === lastEmitted.current) return;
    ref.current.innerHTML = sanitizeHtml(value ?? '');
    lastEmitted.current = value;
  }, [value]);

  const emit = () => {
    if (!ref.current) return;
    // An editor emptied by the user leaves "<br>" behind — treat it as empty.
    const html = ref.current.textContent?.trim() || ref.current.querySelector('li') ? sanitizeHtml(ref.current.innerHTML) : '';
    lastEmitted.current = html;
    onChange(html);
  };

  const exec = (cmd: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, arg);
    emit();
  };

  const addLink = () => {
    const url = window.prompt('Link URL (https://…)');
    if (!url) return;
    if (!/^(https?:|mailto:)/i.test(url.trim())) {
      window.alert('Links must start with https://, http:// or mailto:');
      return;
    }
    exec('createLink', url.trim());
  };

  return (
    <Box
      sx={{
        border: '1px solid',
        borderColor: error ? 'error.main' : '#d5d9df',
        borderRadius: 1.5,
        overflow: 'hidden',
        opacity: disabled ? 0.6 : 1,
        '&:focus-within': { borderColor: error ? 'error.main' : 'primary.main', boxShadow: (t) => `0 0 0 1px ${error ? t.palette.error.main : t.palette.primary.main}` },
      }}
    >
      <Box role="toolbar" aria-label="Formatting" sx={{ display: 'flex', gap: 0.5, px: 1, py: 0.5, bgcolor: '#f8f9fb', borderBottom: '1px solid', borderColor: 'divider' }}>
        {COMMANDS.map((c) => (
          <Tooltip key={c.cmd} title={c.label}>
            <span>
              <IconButton size="small" aria-label={c.label} disabled={disabled}
                onMouseDown={(e) => e.preventDefault() /* keep the selection */} onClick={() => exec(c.cmd)}>
                {c.icon}
              </IconButton>
            </span>
          </Tooltip>
        ))}
        <Tooltip title="Link">
          <span>
            <IconButton size="small" aria-label="Link" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={addLink}>
              <InsertLink fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      <Box
        id={id}
        ref={ref}
        role="textbox"
        aria-multiline
        contentEditable={!disabled}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emit}
        onBlur={onBlur}
        onPaste={(e) => {
          // Paste as plain text: pasted HTML may carry styles/scripts from other pages.
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        sx={{
          minHeight: 120,
          maxHeight: 360,
          overflowY: 'auto',
          resize: 'vertical',
          px: 1.75,
          py: 1.5,
          outline: 'none',
          fontSize: 16,
          lineHeight: 1.5,
          '&:empty::before': { content: 'attr(data-placeholder)', color: '#8a94a3', pointerEvents: 'none' },
          '& ul, & ol': { pl: 3, my: 0.5 },
          '& p': { my: 0.5 },
          '& a': { color: 'primary.main' },
        }}
      />
    </Box>
  );
}
