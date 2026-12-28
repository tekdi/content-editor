import React from 'react';
import type { SingleContentEditorConfig } from '../types';
import { SingleContentEditorView } from '../views/SingleContentEditorView';
import { BaseReactElement } from './BaseReactElement';

/**
 * `<single-content-editor>` — 3-step single content upload:
 * Content Type → Upload (file or YouTube URL) → Metadata (save draft / send for review).
 */
export class SingleContentEditorElement extends BaseReactElement {
  protected renderView(config: SingleContentEditorConfig) {
    return React.createElement(SingleContentEditorView, { config, emit: this.emit });
  }
}
