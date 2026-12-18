"use client";

import { useFeedback } from "@/components/ui/feedback";

import Image from "next/image";
import logo from "../../../public/brand/logo-vertical-colorida.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { PasswordField } from "@/components/ui/password-field";

export function AuthForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useFeedback("error");
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true); setMessage("");
    let navigating = false;
    try {
      await apiRequest("/auth/sign-in/email", { method: "POST", body: JSON.stringify({
        email: String(form.get("email")).trim(), password: form.get("password"), rememberMe: false,
      }) });
      // O cookie da sessão nova já foi gravado pela API. `replace` tira o
      // login do histórico e `refresh` descarta o cache do roteador, para
      // que layouts protegidos sejam renderizados no servidor com essa sessão.
      navigating = true;
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error && /sessão|permissão|dados/.test(error.message)
        ? "E-mail ou senha inválidos, ou acesso indisponível."
        : error instanceof Error ? error.message : "Não foi possível conectar. Tente novamente.");
    } finally { if (!navigating) setPending(false); } // evita novo envio enquanto o painel abre
  }

  const fieldClass = "h-[50px] px-4 text-base font-normal md:text-[15px] max-md:bg-white";
  return <main className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-sand px-4 py-10 max-md:items-start max-md:bg-ivory max-md:px-6 max-md:pt-[72px] max-md:pb-[160px] [@media(max-width:767px)_and_(max-height:600px)]:pt-6">
    <div aria-hidden="true" className="pointer-events-none absolute -right-[60px] -bottom-20 -z-10 h-[600px] w-[520px] bg-[url('/brand/simbolo-marinho.png')] bg-contain bg-center bg-no-repeat opacity-5 max-md:-right-[122px] max-md:-bottom-[74px] max-md:h-[380px] max-md:w-[340px]" />
    <section className="w-full max-w-[420px] rounded-[28px] bg-white px-9 pt-10 pb-8 shadow-frame max-md:max-w-none max-md:rounded-none max-md:bg-transparent max-md:p-0 max-md:shadow-none" aria-labelledby="auth-title">
      <Image className="mx-auto mb-5 h-auto w-[190px] max-md:mb-6 max-md:w-[200px]" src={logo} unoptimized preload alt="Dra. Luciana Conceição — Odontologia" />
      <h1 id="auth-title" className="text-center text-[26px] leading-[1.3] font-extrabold tracking-tight text-navy-900">Entrar no painel</h1>
      <p className="mt-1 text-center text-sm text-ink-soft">Acesso exclusivo da Dra. Luciana.</p>
        <form id="auth-form" className="mt-6 grid gap-4 max-md:mt-7" onSubmit={submit} aria-busy={pending}>
          <label className="grid gap-1.5 text-sm font-bold">E-mail
            <Input className={fieldClass} placeholder="seu@email.com" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254} disabled={pending} />
          </label>
          <label className="grid gap-1.5 text-sm font-bold">Senha
            <PasswordField className={fieldClass} placeholder="Sua senha" name="password" autoComplete="current-password"
              required minLength={1} maxLength={128} disabled={pending} />
          </label>
        </form>
      {message && <p className="mt-4 text-center text-sm text-ink-soft" role="alert">{message}</p>}
      <div className="mt-[22px] grid gap-5 text-center max-md:fixed max-md:inset-x-6 max-md:bottom-[max(20px,env(safe-area-inset-bottom))] max-md:gap-3 [@media(max-width:767px)_and_(max-height:600px)]:static">
        <Button type="submit" form="auth-form" size="lg" className="w-full text-base shadow-float max-md:min-h-[54px] max-md:shadow-none" disabled={pending}>{pending ? "Aguarde…" : "Entrar"}</Button>
      </div>
    </section>
  </main>;
}
