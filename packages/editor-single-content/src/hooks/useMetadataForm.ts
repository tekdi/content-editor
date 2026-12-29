import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readFramework, readMetadataForm } from '../api/form';
import type { ResolvedConfig } from '../config';
import { applyChange, changedValues, initialValues, prepareFields, validateAll, validateField } from '../form/formModel';
import type { ContentRecord, EmitFn, FormErrors, FormField, FormValues, Framework } from '../types';

export type FormLoadState = { status: 'idle' | 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

/**
 * Loads the review form + framework once `enabled`, prefilled from `content`.
 * Owns values, the saved baseline (for dirty tracking) and validation errors.
 */
export function useMetadataForm(config: ResolvedConfig, content: ContentRecord | null, enabled: boolean, emit: EmitFn) {
  const [load, setLoad] = useState<FormLoadState>({ status: 'idle' });
  const [fields, setFields] = useState<FormField[]>([]);
  const [framework, setFramework] = useState<Framework | null>(null);
  const [frameworkWarning, setFrameworkWarning] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [baseline, setBaseline] = useState<FormValues>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [reloadKey, setReloadKey] = useState(0);

  const hasContent = !!content;
  useEffect(() => {
    if (!enabled || !hasContent || load.status === 'ready') return;
    let cancelled = false;
    setLoad({ status: 'loading' });
    Promise.all([
      readMetadataForm(config),
      // Without the framework the dependent dropdowns are empty, but the rest of the form still works.
      readFramework(config).catch((err: unknown) => {
        const message = `Couldn't load framework "${config.framework}": ${err instanceof Error ? err.message : String(err)}`;
        if (!cancelled) setFrameworkWarning(message);
        emit('single-content:error', { message, cause: err });
        return null;
      }),
    ])
      .then(([rawFields, fw]) => {
        if (cancelled) return;
        const prepared = prepareFields(rawFields);
        const initial = initialValues(prepared, content, config.defaultContentName);
        setFields(prepared);
        setFramework(fw);
        setValues(initial);
        setBaseline(initial);
        setLoad({ status: 'ready' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Failed to load the metadata form';
        setLoad({ status: 'error', message });
        emit('single-content:error', { message, cause: err });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasContent, reloadKey]);

  const changes = useMemo(() => changedValues(values, baseline), [values, baseline]);
  const dirty = Object.keys(changes).length > 0;
  const isRich = useCallback((code: string) => config.richTextFields.includes(code), [config.richTextFields]);

  // Latest values for callbacks that run back-to-back in one tick (keyword chip commit + blur).
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const setValue = useCallback(
    (code: string, value: unknown) => {
      const next = applyChange(code, value, valuesRef.current, fields, framework, config.cascade);
      valuesRef.current = next;
      setValues(next);
      // Re-validate touched fields: a parent change can clear a required child.
      setErrors((prev) => {
        const out = { ...prev };
        for (const f of fields) if (touched[f.code]) out[f.code] = validateField(f, next[f.code], isRich(f.code));
        return out;
      });
    },
    [fields, framework, touched, isRich, config.cascade]
  );

  const blur = useCallback(
    (code: string) => {
      const field = fields.find((f) => f.code === code);
      if (!field) return;
      setTouched((t) => ({ ...t, [code]: true }));
      setErrors((e) => ({ ...e, [code]: validateField(field, valuesRef.current[code], isRich(code)) }));
    },
    [fields, isRich]
  );

  /** Validates every field; returns the codes that failed (in display order). */
  const validate = useCallback((): string[] => {
    const all = validateAll(fields, values, config.richTextFields);
    setErrors(all);
    setTouched(Object.fromEntries(fields.map((f) => [f.code, true])));
    return fields.filter((f) => all[f.code]).map((f) => f.code);
  }, [fields, values, config.richTextFields]);

  /** After a successful save the current values become the baseline (form is clean). */
  const markSaved = useCallback((saved: FormValues) => setBaseline(saved), []);
  const retry = useCallback(() => {
    setLoad({ status: 'idle' });
    setReloadKey((k) => k + 1);
  }, []);
  const discard = useCallback(() => setValues(baseline), [baseline]);

  return { load, fields, framework, frameworkWarning, values, errors, touched, changes, dirty, setValue, blur, validate, markSaved, retry, discard };
}

export type MetadataFormApi = ReturnType<typeof useMetadataForm>;
