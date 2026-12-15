"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { AppCard } from "@/components/app/app-card";
import { Field } from "@/components/app/field";
import { Segmented } from "@/components/app/segmented";
import { StatusBadge, type Status } from "@/components/app/status-badge";
import { ConnectionCard } from "@/components/app/connection-card";
import { AppointmentItem } from "@/components/app/appointment-item";
import { MonthCalendar } from "@/components/app/month-calendar";
import { DayTimeline, type TimelineAppointment } from "@/components/app/day-timeline";
import { WeekGrid } from "@/components/app/week-grid";
import { ChatBubble } from "@/components/app/chat-bubble";
import { ChatComposer } from "@/components/app/chat-composer";
import { PhoneFrame } from "@/components/app/phone-frame";
import { AdjustPanel, type AdjustScope } from "@/components/app/adjust-panel";
import { AdjustSheet } from "@/components/app/adjust-sheet";

const events: TimelineAppointment[] = [
  { id: "a", date: "2026-12-09", startMinute: 9 * 60, endMinute: 10 * 60 + 30, time: "09:00", name: "Pessoa fictícia A", procedure: "Avaliação", status: "confirmed" },
  { id: "b", date: "2026-12-09", startMinute: 9 * 60 + 30, endMinute: 11 * 60, time: "09:30", name: "Pessoa fictícia B", status: "waiting" },
];
const statuses: Status[] = ["connected", "disconnected", "example", "in_use", "confirmed", "waiting", "cancelled"];
const periods = [{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }] as const;

export function ComponentGallery() {
  const [period, setPeriod] = useState("week");
  const [month, setMonth] = useState("2026-12");
  const [selected, setSelected] = useState("2026-12-09");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState("");
  const [instruction, setInstruction] = useState("");
  const [scope, setScope] = useState<AdjustScope>("answer");
  const [open, setOpen] = useState(false);
  const [replySelected, setReplySelected] = useState(false);
  const [canSave, setCanSave] = useState(false);
  const [saved, setSaved] = useState(false);
  const [eventSelected, setEventSelected] = useState("");
  const adjustment = { quote: "Resposta fictícia selecionada para revisão.", instruction, onInstructionChange: setInstruction, scope, onScopeChange: setScope, canSave,
    onSave: () => setSaved(true), feedback: saved ? <p role="status">Callback fictício executado.</p> : undefined };
  return <div className="space-y-6 pb-6" data-testid="component-gallery">
    <h1 className="text-3xl font-bold tracking-tight text-navy-900">Componentes do painel</h1>
    <p className="text-sm text-ink-soft">Catálogo isolado de testes. Todos os dados abaixo são fictícios.</p>
    <div className="grid gap-6 xl:grid-cols-2">
      <AppCard className="gap-5" data-testid="base-card">
        <h2 className="text-xl font-extrabold text-navy-900">Ações e estados</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button>Salvar ajuste</Button><Button variant="secondary">Voltar</Button><Button variant="highlight">Destaque</Button><Button variant="ghost">Descartar</Button><Button size="icon" aria-label="Adicionar"><Plus aria-hidden="true" /></Button><Button disabled>Indisponível</Button>
        </div>
        <Segmented label="Período" value={period} onValueChange={setPeriod} options={periods} />
        <div className="flex flex-wrap gap-2">{statuses.map(status => <StatusBadge key={status} status={status} dot={status === "connected" || status === "disconnected"} />)}</div>
        <AppointmentItem time="17:30" name="Nome fictício bastante longo que deve quebrar linha sem esconder o acesso ao WhatsApp" procedure="Retorno" status="confirmed" phone="+5511999999999" />
        <AppointmentItem time="18:00" name="Pessoa sem telefone" status="waiting" />
        <AppointmentItem time="18:30" name="Pessoa com telefone inválido" status="cancelled" phone="não disponível" />
        <div className="rounded-field bg-chat p-3"><ChatBubble role="patient" time="18:40">Mensagem fictícia do paciente.</ChatBubble><ChatBubble role="assistant" time="18:41" selected={replySelected} onSelect={() => setReplySelected(value => !value)}>Resposta da assistente selecionável para ajuste.</ChatBubble></div>
      </AppCard>
      <AppCard className="gap-5">
        <h2 className="text-xl font-extrabold text-navy-900">Campos</h2>
        <Field label="Título" required description="Informe um título.">{props => <Input {...props} required placeholder="Exemplo de campo" />}</Field>
        <Field label="Categoria">{props => <NativeSelect {...props} defaultValue="consulta"><NativeSelectOption value="consulta">Consulta</NativeSelectOption><NativeSelectOption value="retorno">Retorno</NativeSelectOption></NativeSelect>}</Field>
        <Field label="Orientações" error="Mensagem de validação fictícia.">{props => <Textarea {...props} rows={3} />}</Field>
        <Field label="Campo desabilitado">{props => <Input {...props} disabled value="Indisponível" readOnly />}</Field>
        <div className="rounded-field bg-navy-900 p-3"><Segmented dark label="Modo da conversa" value={period} onValueChange={setPeriod} options={periods} /></div>
      </AppCard>
    </div>
    <div className="grid gap-4 md:grid-cols-3">
      <ConnectionCard integration="whatsapp" title="WhatsApp" status="disconnected" detail="Em preparação" />
      <ConnectionCard integration="google-calendar" title="Google Agenda" status="disconnected" detail="Agenda desconectada" />
      <ConnectionCard integration="openai" title="ChatGPT" dark><p className="text-lg font-extrabold">Consumo indisponível</p></ConnectionCard>
    </div>
    <div className="grid gap-6 xl:grid-cols-2">
      <AppCard><MonthCalendar month={month} selected={selected} today="2026-12-10" counts={{ "2026-12-09": 2 }} week={{ from: "2026-12-07", to: "2026-12-12" }} onSelect={setSelected} onMonthChange={setMonth} /></AppCard>
      <PhoneFrame title="Clínica Dra. Luciana" subtitle="Simulação fictícia">
        <div className="min-h-48 space-y-3 p-3"><ChatBubble role="assistant">Como posso ajudar?</ChatBubble>{sent && <ChatBubble role="patient">{sent}</ChatBubble>}</div>
        <ChatComposer value={message} onValueChange={setMessage} onSend={() => { setSent(message); setMessage(""); }} />
      </PhoneFrame>
    </div>
    <AppCard><h2 className="mb-5 text-xl font-bold">Linha do tempo</h2><DayTimeline date="2026-12-09" label="Consultas fictícias" appointments={events} today="2026-12-09" nowMinute={11 * 60 + 15} onSelect={setEventSelected} />{eventSelected && <p role="status">Consulta selecionada: {eventSelected}</p>}</AppCard>
    <AppCard><WeekGrid days={[{ date: "2026-12-09", label: "Quarta, 9" }, { date: "2026-12-10", label: "Quinta, 10" }]} appointments={events} today="2026-12-09" nowMinute={11 * 60 + 15} /></AppCard>
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="overflow-hidden rounded-card"><AdjustPanel {...adjustment} /></div>
      <AppCard className="gap-4"><p className="text-sm text-ink-soft">Ensaio do painel inferior com teclado, foco e estado indisponível.</p>
        <Button variant="secondary" onClick={() => setCanSave(true)}>Habilitar callback fictício</Button>
        <AdjustSheet {...adjustment} open={open} onOpenChange={setOpen} trigger={<Button>Abrir ajuste móvel</Button>} />
      </AppCard>
    </div>
  </div>;
}
