"use client";

import { useId, type ReactNode } from "react";

export function Field({ id: suppliedId, label, description, error, required, children }: {
  id?: string; label: string; description?: string; error?: string; required?: boolean;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: true; "aria-required"?: true }) => ReactNode;
}) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const describedBy = [description && `${id}-description`, error && `${id}-error`].filter(Boolean).join(" ");
  return <div className="grid min-w-0 gap-2">
    <label htmlFor={id} className="text-sm font-bold text-ink">{label}{required && <span aria-hidden="true"> *</span>}</label>
    {children({ id, "aria-describedby": describedBy || undefined, "aria-invalid": error ? true : undefined, "aria-required": required ? true : undefined })}
    {description && <p id={`${id}-description`} className="text-xs text-ink-soft">{description}</p>}
    {error && <p id={`${id}-error`} role="alert" className="text-xs text-danger-700">{error}</p>}
  </div>;
}
