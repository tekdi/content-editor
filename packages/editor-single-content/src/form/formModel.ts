import { htmlToText } from '../utils/sanitize';
import type { ContentRecord, FormErrors, FormField, FormValues, Framework, FrameworkTerm } from '../types';

export interface Option {
  value: string;
  label: string;
}

export interface CascadeOptions {
  mode: 'intersection' | 'union';
  clearDependents: boolean;
}

/**
 * Form field code → content field. The review form calls the app icon `appicon`, but the
 * content stores it as `appIcon` (the old editor saves `contentMeta.appIcon`).
 */
export const CONTENT_KEY: Record<string, string> = { appicon: 'appIcon' };

/** Form values → update payload keys. */
export function toContentPayload(values: FormValues): FormValues {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [CONTENT_KEY[k] ?? k, v]));
}

/** Fields that hold a list of values (multiselect, keywords). */
export function isListField(field: FormField): boolean {
  return (
    field.dataType === 'list' ||
    field.inputType === 'multiselect' ||
    field.inputType === 'keywordsuggestion' ||
    field.inputType === 'keywords'
  );
}

export function isEmpty(value: unknown, richText = false): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return (richText ? htmlToText(value) : value.trim()) === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Visible fields sorted by `index`, with the title forced required (the screen marks it with *). */
export function prepareFields(fields: FormField[]): FormField[] {
  return fields
    .filter((f) => f.visible !== false && f.code)
    .map((f) => (f.code === 'name' ? { ...f, required: true } : f))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

/** Value to prefill a field with, from the content record. The auto-generated title shows as empty. */
export function initialValues(fields: FormField[], content: ContentRecord | null, defaultName: string): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    let v = content?.[field.code] ?? (CONTENT_KEY[field.code] ? content?.[CONTENT_KEY[field.code]] : undefined);
    if (field.code === 'name' && v === defaultName) v = '';
    if (isListField(field)) values[field.code] = Array.isArray(v) ? v : v ? [v] : [];
    else values[field.code] = Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
  }
  return values;
}

/** Fields whose value differs from `base` (blank and missing count as equal). */
export function changedValues(values: FormValues, base: FormValues): FormValues {
  return Object.fromEntries(
    Object.entries(values).filter(([code, value]) => {
      const before = base[code];
      if (isEmpty(value) && isEmpty(before)) return false;
      return JSON.stringify(value) !== JSON.stringify(before);
    })
  );
}

// ---------- options ----------

function rangeOptions(field: FormField): Option[] | null {
  if (!field.range?.length) return null;
  return field.range.map((r) => {
    const value = String(r.key ?? r.value ?? r.name ?? '');
    return { value, label: String(r.name ?? value) };
  });
}

/**
 * Taxonomy field: a dropdown, a framework category, or part of a dependency chain (domain → subDomain →
 * subject). Everything else (title, description, keywords, thumbnail…) is basic information.
 */
export function isTaxonomyField(field: FormField, fields: FormField[], framework: Framework | null): boolean {
  if (field.inputType === 'select' || field.inputType === 'multiselect' || field.inputType === 'dropdown') return true;
  if (framework?.categories.some((c) => c.code === field.code)) return true;
  if (field.depends?.length) return true;
  return fields.some((f) => f.depends?.includes(field.code));
}

function categoryTerms(framework: Framework | null, code: string): FrameworkTerm[] | null {
  const category = framework?.categories.find((c) => c.code === code);
  return category?.terms ? [...category.terms].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) : null;
}

function categoryIndex(framework: Framework | null, code: string): number {
  return framework?.categories.find((c) => c.code === code)?.index ?? 0;
}

/**
 * Options for `field`.
 * - `range` in the form config wins.
 * - Otherwise the framework category with the same code supplies the terms, narrowed by
 *   the selected values of every field that lists this one in its `depends`. When several
 *   parents are set (domain and subDomain both narrow subject), the most specific one
 *   — the highest framework category index — decides. With several values selected in that
 *   parent, `union` (default) offers terms associated with any of them; `intersection` (old editor)
 *   keeps only terms associated with all of them.
 * Values are term names: that is what the content stores (e.g. `domain: ["Learning for School"]`).
 */
export function fieldOptions(
  field: FormField,
  fields: FormField[],
  values: FormValues,
  framework: Framework | null,
  cascade: CascadeOptions = { mode: 'union', clearDependents: true }
): Option[] {
  const fromRange = rangeOptions(field);
  if (fromRange) return fromRange;

  const terms = categoryTerms(framework, field.code);
  if (!terms) return [];

  const parents = fields
    .filter((p) => p.depends?.includes(field.code))
    .map((p) => ({ parent: p, selected: toArray(values[p.code]) }))
    .filter((p) => p.selected.length > 0)
    .sort((a, b) => categoryIndex(framework, b.parent.code) - categoryIndex(framework, a.parent.code));

  let allowed: Set<string> | null = null;
  for (const { parent, selected } of parents) {
    const parentTerms = (categoryTerms(framework, parent.code) ?? []).filter((t) => selected.includes(t.name));
    const perTerm = parentTerms.map(
      (t) => new Set((t.associations ?? []).filter((a) => a.category === field.code).map((a) => a.name))
    );
    // A parent whose selected terms carry no associations for this category doesn't narrow it (old editor:
    // "falls back to the full master list").
    if (!perTerm.some((set) => set.size > 0)) continue;
    let names: Set<string>;
    if (cascade.mode === 'union') {
      names = new Set(perTerm.flatMap((set) => [...set]));
    } else {
      names = new Set(perTerm[0]);
      for (const set of perTerm.slice(1)) for (const n of [...names]) if (!set.has(n)) names.delete(n);
    }
    allowed = names;
    break;
  }

  return terms.filter((t) => !allowed || allowed.has(t.name)).map((t) => ({ value: t.name, label: t.name }));
}

function toArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return value ? [String(value)] : [];
}

/**
 * Applies `code = value`, then fixes the dependent fields — repeated so a change cascades
 * (domain → subDomain → subject). `clearDependents` (old editor) empties them; otherwise only
 * values that are no longer valid options are dropped.
 */
export function applyChange(
  code: string,
  value: unknown,
  values: FormValues,
  fields: FormField[],
  framework: Framework | null,
  cascade: CascadeOptions = { mode: 'union', clearDependents: true }
): FormValues {
  const next: FormValues = { ...values, [code]: value };
  if (cascade.clearDependents && JSON.stringify(values[code]) !== JSON.stringify(value)) {
    const queue = [...(fields.find((f) => f.code === code)?.depends ?? [])];
    const cleared = new Set<string>();
    while (queue.length) {
      const childCode = queue.shift()!;
      if (cleared.has(childCode)) continue;
      cleared.add(childCode);
      const child = fields.find((f) => f.code === childCode);
      if (!child) continue;
      next[childCode] = isListField(child) ? [] : '';
      queue.push(...(child.depends ?? []));
    }
    return next;
  }
  const queue = [code];
  const seen = new Set<string>();
  while (queue.length) {
    const current = fields.find((f) => f.code === queue.shift());
    if (!current || seen.has(current.code)) continue;
    seen.add(current.code);
    for (const childCode of current.depends ?? []) {
      const child = fields.find((f) => f.code === childCode);
      if (!child) continue;
      const allowed = new Set(fieldOptions(child, fields, next, framework, cascade).map((o) => o.value));
      const before = next[childCode];
      if (Array.isArray(before)) {
        const kept = before.filter((v) => allowed.has(String(v)));
        if (kept.length !== before.length) next[childCode] = kept;
      } else if (before && !allowed.has(String(before))) {
        next[childCode] = '';
      }
      queue.push(childCode);
    }
  }
  return next;
}

// ---------- validation ----------

export function validateField(field: FormField, value: unknown, richText: boolean): string | undefined {
  if (field.required && isEmpty(value, richText)) return `${field.label ?? field.name ?? field.code} is required`;
  return undefined;
}

export function validateAll(fields: FormField[], values: FormValues, richTextFields: string[]): FormErrors {
  const errors: FormErrors = {};
  for (const field of fields) {
    const error = validateField(field, values[field.code], richTextFields.includes(field.code));
    if (error) errors[field.code] = error;
  }
  return errors;
}
