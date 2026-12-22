"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { QrCode } from "lucide-react";
import type { WhatsappPairingResponse, WhatsappStatusResponse } from "@dra/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useFeedback } from "@/components/ui/feedback";
import { apiRequest } from "@/lib/api";

const POLL_MS = 4000, LIMIT_MS = 3 * 60_000;

export function WhatsappConnection({ connection, onChanged }: { connection?: WhatsappStatusResponse; onChanged: () => void }) {
  const [open, setOpen] = useState<"connect" | "disconnect" | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useFeedback("success");
  const [error, setError] = useFeedback("error");
  const connected = connection?.state === "connected";
  async function disconnect() {
    setBusy(true); setError(""); setNotice("");
    try { await apiRequest("/whatsapp/disconnect", { method: "POST", body: "{}" }); setOpen(null); setNotice("WhatsApp desconectado."); onChanged(); }
    catch { setError("Não foi possível desconectar. Tente novamente."); }
    finally { setBusy(false); }
  }
  return <>
    {connected
      ? <Button variant="outline" className="mt-5 w-full" onClick={() => setOpen("disconnect")}>Desconectar ou trocar número</Button>
      : <Button className="mt-5 w-full" disabled={!connection?.provider} onClick={() => setOpen("connect")}><QrCode />Conectar com QR Code</Button>}
    {notice && <p role="status" className="mt-2 text-sm text-success-700">{notice}</p>}
    <Dialog open={open === "connect"} onOpenChange={next => { if (!next) { setOpen(null); onChanged(); } }}>
      <DialogContent><Pairing onConnected={() => { setOpen(null); setNotice("WhatsApp conectado."); onChanged(); }} /></DialogContent>
    </Dialog>
    <Dialog open={open === "disconnect"} onOpenChange={next => { if (!next && !busy) setOpen(null); }}>
      <DialogContent>
        <DialogTitle>Desconectar o WhatsApp?</DialogTitle>
        <DialogDescription>A assistente para de responder até um número ser conectado de novo pelo QR Code. As conversas continuam no seu celular.</DialogDescription>
        {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={() => setOpen(null)}>Manter conectado</Button><Button variant="destructive" disabled={busy} onClick={() => void disconnect()}>{busy ? "Desconectando…" : "Desconectar"}</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}

function Pairing({ onConnected }: { onConnected: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let active = true, timer: number | undefined;
    const until = Date.now() + LIMIT_MS;
    // O WhatsApp troca o código periodicamente; cada consulta espera a anterior.
    async function poll() {
      try {
        const result = await apiRequest<WhatsappPairingResponse>("/whatsapp/connect", { method: "POST", body: "{}" });
        if (!active) return;
        if (result.state === "connected") { onConnected(); return; }
        setQrCode(result.qrCode);
      } catch {
        if (active) { setQrCode(null); setProblem("Não foi possível gerar o QR Code."); }
        return;
      }
      if (Date.now() > until) { setQrCode(null); setProblem("O tempo para ler o código terminou."); return; }
      timer = window.setTimeout(() => void poll(), POLL_MS);
    }
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
    // onConnected muda a cada renderização; a consulta só recomeça ao tentar de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  return <>
    <DialogTitle>Conectar WhatsApp</DialogTitle>
    <DialogDescription>Use o celular com o número que vai atender os pacientes.</DialogDescription>
    <ol className="list-decimal space-y-1 pl-5 text-sm text-ink"><li>Abra o WhatsApp no celular.</li><li>Toque em <strong>Aparelhos conectados</strong>.</li><li>Toque em <strong>Conectar um aparelho</strong> e aponte para o código.</li></ol>
    <div className="mx-auto grid aspect-square w-full max-w-64 place-items-center rounded-field border border-line-strong bg-white p-3 text-center text-sm">
      {qrCode ? <Image src={qrCode} alt="QR Code para conectar o WhatsApp" width={240} height={240} unoptimized className="size-full" />
        : problem ? <div className="grid justify-items-center gap-3"><p role="alert">{problem}</p><Button variant="secondary" onClick={() => { setProblem(""); setAttempt(value => value + 1); }}>Gerar novo código</Button></div>
          : <p role="status">Gerando código…</p>}
    </div>
    <p className="text-center text-xs text-ink-soft">O código se renova sozinho. Esta janela fecha quando conectar.</p>
  </>;
}
