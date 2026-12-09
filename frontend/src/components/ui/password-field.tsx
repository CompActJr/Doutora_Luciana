"use client";
import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./input";

export function PasswordField(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  const VisibilityIcon = visible ? EyeOff : Eye;
  return <span className="password-field"><Input {...props} type={visible ? "text" : "password"} /><button type="button" className="icon-button" disabled={props.disabled} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} onClick={() => setVisible((value) => !value)}><VisibilityIcon aria-hidden="true" strokeWidth={1.75} className="size-5" /></button></span>;
}
