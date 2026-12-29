import type { ComponentType } from 'react';
import type { SvgIconProps } from '@mui/material';
import ArticleOutlined from '@mui/icons-material/ArticleOutlined';
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import AudiotrackOutlined from '@mui/icons-material/AudiotrackOutlined';
import AutoStoriesOutlined from '@mui/icons-material/AutoStoriesOutlined';
import BrushOutlined from '@mui/icons-material/BrushOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import ExtensionOutlined from '@mui/icons-material/ExtensionOutlined';
import HelpOutline from '@mui/icons-material/HelpOutline';
import ImageOutlined from '@mui/icons-material/ImageOutlined';
import ImportContactsOutlined from '@mui/icons-material/ImportContactsOutlined';
import InsertDriveFileOutlined from '@mui/icons-material/InsertDriveFileOutlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import PictureAsPdfOutlined from '@mui/icons-material/PictureAsPdfOutlined';
import QuizOutlined from '@mui/icons-material/QuizOutlined';
import SchoolOutlined from '@mui/icons-material/SchoolOutlined';
import ScienceOutlined from '@mui/icons-material/ScienceOutlined';
import SportsEsportsOutlined from '@mui/icons-material/SportsEsportsOutlined';
import TouchAppOutlined from '@mui/icons-material/TouchAppOutlined';
import VideoLibraryOutlined from '@mui/icons-material/VideoLibraryOutlined';

/**
 * Icons a host can name in `primaryCategories[].MUIicon`. Importing all of
 * `@mui/icons-material` would add megabytes to the IIFE bundle, so only this set is
 * bundled; add an import + entry here to support another name. Names without the
 * `Outlined` suffix resolve to the outlined variant (`Edit` → `EditOutlined`).
 */
export const CATEGORY_ICONS: Record<string, ComponentType<SvgIconProps>> = {
  ArticleOutlined,
  AssignmentOutlined,
  AudiotrackOutlined,
  AutoStoriesOutlined,
  BrushOutlined,
  CategoryOutlined,
  DescriptionOutlined,
  EditOutlined,
  ExtensionOutlined,
  ImageOutlined,
  ImportContactsOutlined,
  InsertDriveFileOutlined,
  MenuBookOutlined,
  PictureAsPdfOutlined,
  QuizOutlined,
  SchoolOutlined,
  ScienceOutlined,
  SportsEsportsOutlined,
  TouchAppOutlined,
  VideoLibraryOutlined,
};

/** Icon used when `MUIicon` is missing, keyed by the category value from the design. */
const DEFAULT_BY_CATEGORY: Record<string, string> = {
  'Learning Resource': 'DescriptionOutlined',
  Story: 'ImportContactsOutlined',
  Interactive: 'SportsEsportsOutlined',
  Activity: 'EditOutlined',
};

const IS_IMAGE_URL = /^(https?:\/\/|data:image\/|\/)/i;

export function CategoryIcon({ icon, category, size = 26 }: { icon?: string; category: string; size?: number }) {
  const name = icon?.trim() || DEFAULT_BY_CATEGORY[category] || '';
  if (IS_IMAGE_URL.test(name)) {
    return <img src={name} alt="" width={size} height={size} style={{ objectFit: 'contain' }} />;
  }
  const Icon = CATEGORY_ICONS[name] ?? CATEGORY_ICONS[`${name}Outlined`] ?? HelpOutline;
  if (name && Icon === HelpOutline) console.warn(`[single-content-editor] Unknown MUIicon "${name}"`);
  return <Icon sx={{ fontSize: size, color: 'primary.main' }} />;
}
