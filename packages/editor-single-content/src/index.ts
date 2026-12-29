import { SingleContentEditorElement } from './elements/SingleContentEditorElement';

export { SingleContentEditorElement } from './elements/SingleContentEditorElement';
export { SINGLE_CONTENT_EVENTS } from './types';
export { DEFAULT_FILE_TYPES, DEFAULT_YOUTUBE_REGEX } from './config';
export { CATEGORY_ICONS } from './components/CategoryIcon';
export type {
  SingleContentEditorConfig,
  SingleContentThemeConfig,
  SingleContentEvent,
  PrimaryCategoryOption,
  FileTypeOption,
  FormReadRequest,
  ContentRecord,
  FormField,
  FormValues,
} from './types';

export const SINGLE_CONTENT_EDITOR_TAG = 'single-content-editor';

export function registerSingleContentEditor(tag: string = SINGLE_CONTENT_EDITOR_TAG): void {
  if (!customElements.get(tag)) customElements.define(tag, tag === SINGLE_CONTENT_EDITOR_TAG ? SingleContentEditorElement : class extends SingleContentEditorElement {});
}

// Auto-register when loaded as IIFE (plain <script> tag) or imported in a browser.
if (typeof window !== 'undefined' && typeof customElements !== 'undefined') {
  registerSingleContentEditor();
}
