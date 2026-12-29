import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Link,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import { APP_ICON_TYPES, IMAGE_PAGE_SIZE, imageUrl, searchImages, uploadImageAsset, type ImageAsset } from '../api/assets';
import type { ResolvedConfig } from '../config';
import { formatBytes } from '../utils/files';

export interface AppIconPickerProps {
  config: ResolvedConfig;
  open: boolean;
  onClose: () => void;
  onSelect: (url: string) => void;
}

type TabKey = 'mine' | 'all';

/** The old asset browser for `appicon`: pick an existing image asset or upload a new one. */
export function AppIconPicker({ config, open, onClose, onSelect }: AppIconPickerProps) {
  const [tab, setTab] = useState<TabKey>('mine');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ImageAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ImageAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  /**
   * Paging state. The server is paged with a fixed `limit: 10` and `offset` 0, 10, 20…
   * Results without an image file are skipped, so a request can yield fewer than 10 usable
   * images: more requests are made until 10 are collected, and any extra usable images are
   * kept in `buffer` for the next "Load more". `seen` drops duplicates when the result set
   * shifts between requests (someone creates an image meanwhile).
   */
  const paging = useRef({ offset: 0, total: Infinity, buffer: [] as ImageAsset[], seen: new Set<string>() });

  const load = useCallback(
    async (reset: boolean) => {
      const id = ++requestId.current;
      if (reset) {
        paging.current = { offset: 0, total: Infinity, buffer: [], seen: new Set() };
        setItems([]);
        setHasMore(false);
      }
      const st = paging.current;
      setLoading(true);
      setError(null);
      try {
        for (let round = 0; round < 10 && st.buffer.length < IMAGE_PAGE_SIZE && st.offset < st.total; round++) {
          const page = await searchImages(config, { mine: tab === 'mine', query, offset: st.offset });
          if (id !== requestId.current) return;
          st.total = page.content.length < IMAGE_PAGE_SIZE ? st.offset + page.content.length : page.count;
          st.offset += IMAGE_PAGE_SIZE;
          for (const asset of page.content) {
            if (imageUrl(asset) && !st.seen.has(asset.identifier)) {
              st.seen.add(asset.identifier);
              st.buffer.push(asset);
            }
          }
        }
        const next = st.buffer.splice(0, IMAGE_PAGE_SIZE);
        setItems((prev) => [...prev, ...next]);
        setHasMore(st.buffer.length > 0 || st.offset < st.total);
      } catch (err) {
        if (id === requestId.current) setError(err instanceof Error ? err.message : 'Failed to load images');
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [config, tab, query]
  );

  // Reload on open / tab change / search (debounced).
  useEffect(() => {
    if (!open) return;
    setSelected(null);
    const t = setTimeout(() => void load(true), query ? 400 : 0);
    return () => clearTimeout(t);
  }, [open, tab, query, load]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!APP_ICON_TYPES.includes(file.type)) {
      setError('Only JPG and PNG images can be used as an app icon.');
      return;
    }
    if (file.size > config.appIconMaxSizeBytes) {
      setError(`The image is ${formatBytes(file.size)}. The maximum size is ${formatBytes(config.appIconMaxSizeBytes)}.`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      onSelect(await uploadImageAsset(config, file));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth aria-labelledby="sce-appicon-title">
      <DialogTitle id="sce-appicon-title" sx={{ fontWeight: 500 }}>
        Add an image
      </DialogTitle>
      <DialogContent dividers sx={{ minHeight: 420 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, flexWrap: 'wrap' }}>
          <Tabs value={tab} onChange={(_, v: TabKey) => setTab(v)} sx={{ minHeight: 40 }}>
            <Tab value="mine" label="My images" sx={{ minHeight: 40 }} />
            <Tab value="all" label="All images" sx={{ minHeight: 40 }} />
          </Tabs>
          <TextField
            size="small"
            placeholder="Search images"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ flex: 1, minWidth: 200 }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
          />
          <input ref={fileRef} type="file" hidden accept=".jpg,.jpeg,.png" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          <Button variant="outlined" startIcon={uploading ? <CircularProgress size={16} /> : <FileUploadOutlined />}
            disabled={uploading} onClick={() => fileRef.current?.click()}>
            Upload and use
          </Button>
        </Box>
        <Typography sx={{ fontSize: 13, color: 'text.secondary', mb: 2 }}>
          JPG or PNG, up to {formatBytes(config.appIconMaxSizeBytes)}.
        </Typography>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {!loading && items.length === 0 && !error && (
          <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
            No result found.
            {tab === 'mine' && (
              <>
                {' '}
                <Link component="button" onClick={() => setTab('all')}>Click here to search in All Images</Link>
              </>
            )}
          </Box>
        )}

        <Box
          role="listbox"
          aria-label="Images"
          sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 1.5 }}
        >
          {items.map((asset) => {
            const isSel = selected?.identifier === asset.identifier;
            return (
              <ButtonBase
                key={asset.identifier}
                role="option"
                aria-selected={isSel}
                onClick={() => setSelected(asset)}
                onDoubleClick={() => { onSelect(imageUrl(asset)!); onClose(); }}
                sx={{
                  display: 'flex', flexDirection: 'column', alignItems: 'stretch', borderRadius: 1, overflow: 'hidden',
                  border: '2px solid', borderColor: isSel ? 'primary.main' : 'divider',
                }}
              >
                <Box component="img" src={asset.thumbnail || imageUrl(asset)} alt="" loading="lazy"
                  sx={{ width: '100%', height: 96, objectFit: 'cover', bgcolor: '#f3f4f6' }} />
                <Typography noWrap sx={{ fontSize: 12, px: 1, py: 0.5, textAlign: 'left' }} title={asset.name}>{asset.name}</Typography>
              </ButtonBase>
            );
          })}
          {/* "Load more" sits right after the last card, so it is visible without scrolling past the grid. */}
          {items.length > 0 && (hasMore || loading) && (
            <ButtonBase
              onClick={() => void load(false)}
              disabled={loading}
              aria-label="Load more images"
              sx={{
                minHeight: 128, borderRadius: 1, border: '2px dashed', borderColor: 'divider',
                display: 'flex', flexDirection: 'column', gap: 1, color: 'primary.main', fontSize: 14, fontWeight: 500,
                '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' },
              }}
            >
              {loading ? <CircularProgress size={24} /> : <><ExpandMoreIcon />Load more</>}
            </ButtonBase>
          )}
        </Box>

        {loading && items.length === 0 && <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={28} /></Box>}
        {!loading && items.length > 0 && !hasMore && items.length >= IMAGE_PAGE_SIZE && (
          <Typography sx={{ textAlign: 'center', fontSize: 13, color: 'text.secondary', pt: 2 }}>No more images.</Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button color="inherit" onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!selected} onClick={() => { onSelect(imageUrl(selected!)!); onClose(); }}>
          Select
        </Button>
      </DialogActions>
    </Dialog>
  );
}
