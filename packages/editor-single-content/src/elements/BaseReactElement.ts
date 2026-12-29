import type { ReactElement } from 'react';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import createCache, { type EmotionCache } from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { ThemeProvider, type Theme } from '@mui/material/styles';
import ScopedCssBaseline from '@mui/material/ScopedCssBaseline';
import type { EmitFn, SingleContentEditorConfig } from '../types';
import { buildTheme } from './theme';

/**
 * Shadow root + Emotion cache scoped to it + React root + the `config` input
 * (JS property or JSON attribute) + DOM event emission. Subclasses implement `renderView`.
 */
export abstract class BaseReactElement extends HTMLElement {
  static get observedAttributes(): string[] {
    return ['config'];
  }

  private root: Root | null = null;
  private emotionCache: EmotionCache | null = null;
  private theme: Theme;
  private themeKey = '';
  private mountPoint: HTMLDivElement;
  private portalPoint: HTMLDivElement;
  private _config: SingleContentEditorConfig | null = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    this.mountPoint = document.createElement('div');
    this.mountPoint.style.height = '100%';
    // MUI portals (Dialog, Menu, Popper) default to document.body — outside the shadow root,
    // so unstyled. Keep them inside the shadow tree instead.
    this.portalPoint = document.createElement('div');
    const hostStyle = document.createElement('style');
    hostStyle.textContent = ':host { display: block; }';
    shadow.append(hostStyle, this.mountPoint, this.portalPoint);
    this.theme = buildTheme(this.portalContainer);
  }

  private portalContainer = () => this.portalPoint;

  private syncTheme(config: SingleContentEditorConfig): void {
    const key = JSON.stringify(config.theme ?? {});
    if (key === this.themeKey) return;
    this.themeKey = key;
    try {
      this.theme = buildTheme(this.portalContainer, config.theme);
    } catch (err) {
      this.theme = buildTheme(this.portalContainer);
      this.emit('single-content:error', { message: 'Invalid "theme" in config — using default theme', cause: err });
    }
  }

  get config(): SingleContentEditorConfig | null {
    return this._config;
  }

  set config(value: SingleContentEditorConfig | string | null) {
    if (typeof value === 'string') {
      this.attributeChangedCallback('config', null, value);
      return;
    }
    this._config = value;
    this.render();
  }

  attributeChangedCallback(name: string, _old: string | null, next: string | null): void {
    if (name !== 'config' || next === null) return;
    try {
      this.config = JSON.parse(next) as SingleContentEditorConfig;
    } catch (err) {
      this.emit('single-content:error', { message: 'Invalid JSON in "config" attribute', cause: err });
    }
  }

  connectedCallback(): void {
    // Emotion injects <style> into document.head by default, which never reaches a shadow tree.
    this.emotionCache ??= createCache({ key: 'sce', container: this.shadowRoot! });
    this.root ??= createRoot(this.mountPoint);
    this.render();
  }

  disconnectedCallback(): void {
    this.root?.unmount();
    this.root = null;
  }

  protected emit: EmitFn = (event, detail) => {
    this.dispatchEvent(new CustomEvent(event, { detail, bubbles: true, composed: true }));
  };

  protected abstract renderView(config: SingleContentEditorConfig): ReactElement;

  private render(): void {
    if (!this.root || !this.emotionCache || !this._config) return;
    this.syncTheme(this._config);
    this.root.render(
      React.createElement(
        CacheProvider,
        { value: this.emotionCache },
        React.createElement(
          ThemeProvider,
          { theme: this.theme },
          React.createElement(
            ScopedCssBaseline,
            // Form controls don't inherit the page font by default.
            { sx: { height: '100%', bgcolor: '#fff', '& button, & input, & textarea, & select': { fontFamily: 'inherit' } } },
            this.renderView(this._config)
          )
        )
      )
    );
  }
}
