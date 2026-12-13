import React from "react";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import type { EditorTab } from "./constants";
import { initialForm, isDirty, type CaseForm } from "./helpers";

/** A server error shown next to the field it names. */
export interface FieldErrors {
  diff?: string;
  expected?: string;
  general?: string;
}

/** Form state of the case editor: the fields, the saved baseline (for the dirty flag), the tab and server errors. */
export function useCaseEditorState(initial: EvalCase | EvalCaseDraft | null) {
  const [baseline, setBaseline] = React.useState<CaseForm>(() => initialForm(initial));
  const [form, setForm] = React.useState<CaseForm>(baseline);
  const [saved, setSaved] = React.useState<EvalCase | null>(initial && "id" in initial ? initial : null);
  const [tab, setTab] = React.useState<EditorTab>("diff");
  const [errors, setErrors] = React.useState<FieldErrors>({});

  const setField = <K extends keyof CaseForm>(key: K, value: CaseForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  /** The form is now what is stored: it becomes the baseline and `saved` is the stored case. */
  const markSaved = (stored: EvalCase) => {
    setSaved(stored);
    setBaseline(form);
  };

  return { form, setField, saved, markSaved, tab, setTab, errors, setErrors, dirty: isDirty(baseline, form) };
}
