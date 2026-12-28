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
    // Keyed by the content id: a config with a different `do_id` (or none) starts a fresh editor
    // instead of keeping the previous step/state — e.g. a host swapping config on the same element.
    const key = config.do_id || config.identifier || 'new';
    return React.createElement(SingleContentEditorView, { key, config, emit: this.emit });
  }
}
