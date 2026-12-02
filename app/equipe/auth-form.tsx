"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Download, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, ShieldCheck, Vault } from "lucide-react";
import { GlowingEffect } from "@/components/aceternity/glowing-effect";
import { Spotlight } from "@/components/aceternity/spotlight";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Notice, Page, PageHeader, Reveal, Surface } from "./(painel)/panel-kit";
import { ErrorBox } from "./(painel)/panel-ui";
import { ThemeToggle } from "./panel-theme";

type Mode = "login" | "setup" | "recover" | "account";
const LABEL = "grid gap-1.5 text-[0.8125rem] font-semibold";
function PasswordField({ label, name, newPassword = false, optional = false }: { label: string; name: string; newPassword?: boolean; optional?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <label className={LABEL}>{label}<span className="relative block">
    <Input name={name} type={visible ? "text" : "password"} autoComplete={newPassword ? "new-password" : "current-password"} required={!optional} minLength={newPassword ? 15 : 1} maxLength={128} className="h-11 pr-11 text-base font-normal"/>
    <button type="button" aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}
      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground">{visible ? <EyeOff className="size-[18px]"/> : <Eye className="size-[18px]"/>}</button>
  </span></label>;
}
const content = {
  login: { title: "Entre na sua conta.", description: "Acesse o cofre e organize os envios da sua loja.", button: "Entrar na equipe" },
  setup: { title: "Seu acesso começa aqui.", description: "Cadastre o e-mail e a senha de quem vai administrar a loja.", button: "Criar administrador" },
  recover: { title: "Recupere seu acesso.", description: "Use o código salvo ao criar a conta para definir uma nova senha.", button: "Redefinir senha" },
  account: { title: "Cuide do seu acesso.", description: "Atualize o e-mail de acesso ou escolha uma nova senha.", button: "Salvar alterações" },
};

/** Full-screen frame of the sign-in pages: grid backdrop, soft spotlight in the dark theme and a glowing card. */
function Stage({ children }: { children: ReactNode }) {
  return <div className="relative isolate flex min-h-svh flex-col overflow-hidden">
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      <div className="panel-grid panel-fade-radial absolute inset-0"/>
      <div className="panel-aura absolute inset-x-0 top-0 h-[28rem]"/>
      <div className="hidden dark:block"><Spotlight/></div>
    </div>
    <header className="flex items-center justify-between px-4 py-4 sm:px-6">
      <Link href="/" className="group inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5"/>Voltar ao formulário</Link>
      <ThemeToggle/>
    </header>
    <main className="flex flex-1 items-center justify-center px-4 pt-4 pb-16">
      <Reveal className="w-full max-w-[440px]">
        <div className="relative rounded-[1.25rem]">
          <GlowingEffect spread={40} glow disabled={false} proximity={80} inactiveZone={0.01} borderWidth={2}/>
          <div className="panel-surface relative rounded-[1.25rem] p-6 sm:p-8">
            <div className="mb-7 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5">
                <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#ffdf70] to-[#f2b51d] text-[#3b2c04] shadow-[inset_0_1px_0_rgb(255_255_255/.6),0_1px_2px_rgb(0_0_0/.25)]"><Vault className="size-[22px]"/></span>
                <span className="panel-display text-2xl font-bold">Poké<span className="text-primary">Cofre</span></span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"><ShieldCheck className="size-3.5"/> Área da equipe</span>
            </div>
            {children}
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">Suas cartas organizadas. Seu acesso protegido.</p>
      </Reveal>
    </main>
  </div>;
}

export default function AuthForm({ mode, initialEmail = "" }: { mode: Mode; initialEmail?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const [token, setToken] = useState(""), [ready, setReady] = useState(mode !== "setup"), [recoveryCode, setRecoveryCode] = useState("");
  const initialized = useRef(false);
  const copy = content[mode];
  useEffect(() => {
    if (mode !== "setup" || initialized.current) return;
    initialized.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get("convite") || "";
    setToken(value); setReady(true);
    // The invitation never enters a request URL or remains in browser history.
    window.history.replaceState(null, "", window.location.pathname);
  }, [mode]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setError(""); setSaved(false);
    const form = event.currentTarget, data = new FormData(form);
    const password = String(data.get("password") || "");
    if ((mode === "setup" || mode === "recover" || (mode === "account" && password)) && password !== String(data.get("confirmPassword") || "")) {
      setError("As senhas não coincidem. Confira os dois campos."); return;
    }
    setBusy(true);
    try {
      const payload: Record<string, string> = { email: String(data.get("email") || "") };
      if (mode !== "account" || password) payload.password = password;
      if (mode === "setup") payload.token = token;
      if (mode === "recover") payload.recoveryCode = String(data.get("recoveryCode") || "");
      if (mode === "account") payload.currentPassword = String(data.get("currentPassword") || "");
      const response = await fetch(`/api/admin/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json() as { error?: string; recoveryCode?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível entrar agora.");
      if (result.recoveryCode) { setRecoveryCode(result.recoveryCode); setToken(""); form.reset(); }
      else if (mode === "account") { setSaved(true); form.querySelectorAll<HTMLInputElement>('input[name*="Password"],input[name="password"]').forEach(input => { input.value = ""; }); }
      else window.location.assign("/equipe");
    } catch (e) { setError(e instanceof Error ? e.message : "Tente novamente em instantes."); }
    finally { setBusy(false); }
  }
  function downloadRecovery() {
    const file = new Blob([`PokéCofre — código de recuperação\n\n${recoveryCode}\n\nGuarde em local privado. Este código permite redefinir sua senha uma única vez.\nRecuperar acesso: ${window.location.origin}/equipe/recuperar\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file), anchor = document.createElement("a");
    anchor.href = url; anchor.download = "pokecofre-codigo-de-recuperacao.txt"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const form = <form onSubmit={submit} className="grid gap-4">
    <label className={LABEL}>E-mail<Input name="email" type="email" autoComplete="username" placeholder="voce@exemplo.com" defaultValue={initialEmail} required maxLength={254} className="h-11 text-base font-normal"/></label>
    {mode === "recover" && <label className={LABEL}>Código de recuperação<Input name="recoveryCode" autoComplete="off" spellCheck={false} required maxLength={100} className="h-11 font-mono text-base font-normal"/></label>}
    {mode === "account" && <PasswordField name="currentPassword" label="Senha atual"/>}
    <PasswordField name="password" label={mode === "login" ? "Senha" : mode === "account" ? "Nova senha (opcional)" : "Crie uma senha"} newPassword={mode !== "login"} optional={mode === "account"}/>
    {mode !== "login" && <><p className="-mt-2 text-xs leading-relaxed text-muted-foreground">Use pelo menos 15 caracteres. Uma frase com várias palavras é uma boa opção.</p><PasswordField name="confirmPassword" label="Confirme a nova senha" newPassword optional={mode === "account"}/></>}
    <ErrorBox>{error}</ErrorBox>
    {saved && <Notice tone="good" icon={Check} role="status">Acesso atualizado. As outras sessões foram encerradas.</Notice>}
    <Button type="submit" className="group mt-1 h-11 w-full text-[0.9375rem]" disabled={busy || !ready}>
      {busy ? <LoaderCircle className="animate-spin"/> : <LockKeyhole/>} {busy ? "Aguarde…" : copy.button}<ArrowRight className="transition-transform group-hover:translate-x-0.5"/>
    </Button>
  </form>;

  // Inside the panel ("Meu acesso") the form is an ordinary page; the other modes are stand-alone screens.
  if (mode === "account") return <Page>
    <PageHeader title="Meu acesso" description={copy.description}/>
    <Reveal delay={0.05} className="max-w-xl"><Surface title={copy.title} note="Confirme sua senha atual para alterar o acesso.">{form}</Surface></Reveal>
  </Page>;

  return <Stage>
    {recoveryCode ? <div role="status" className="grid gap-4">
      <div><h1 className="panel-display text-[1.75rem] leading-tight font-semibold">Guarde sua <span className="text-primary">chave de acesso.</span></h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Este código recupera sua conta se você esquecer a senha. Ele será mostrado apenas agora.</p></div>
      <label className={LABEL}>Código de recuperação<Textarea readOnly value={recoveryCode} aria-label="Código de recuperação" spellCheck={false} className="min-h-20 resize-none font-mono text-[0.9375rem] font-normal break-all"/></label>
      <Button type="button" variant="outline" className="justify-self-start" onClick={downloadRecovery}><Download/> Baixar código</Button>
      <p className="text-xs leading-relaxed text-muted-foreground">Mantenha o código em um local privado. Quem tiver acesso a ele poderá redefinir sua senha.</p>
      <Button asChild className="h-11 w-full text-[0.9375rem]"><a href="/equipe"><Check/> Já guardei. Ir para o painel</a></Button>
    </div> : <>
      <h1 className="panel-display text-[1.75rem] leading-tight font-semibold">{copy.title}</h1>
      <p className="mt-2 mb-6 text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
      {mode === "setup" && ready && !token
        ? <Notice tone="warn">Para cadastrar o administrador, abra o convite privado enviado pelo responsável pelo site. Se a conta já foi criada, <Link className="font-semibold text-primary underline-offset-4 hover:underline" href="/equipe/entrar">entre aqui</Link>.</Notice>
        : form}
      <div className="mt-5 flex justify-center text-sm">
        {mode === "login" ? <Link href="/equipe/recuperar" className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"><KeyRound className="size-4"/> Esqueci minha senha</Link>
          : <Link href="/equipe/entrar" className="font-medium text-primary underline-offset-4 hover:underline">Já tenho uma conta. Entrar</Link>}
      </div>
      {mode === "login" && <p className="mt-4 text-center text-xs text-muted-foreground">Acesso exclusivo para o administrador da loja.</p>}
    </>}
  </Stage>;
}
