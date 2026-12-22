"use client";

import { useEffect, useState } from "react";
import { CalendarClock, MessageCircle, Plus, X } from "lucide-react";
import { Field } from "@/components/app/field";
import { InfoHint } from "@/components/app/info-hint";
import { Segmented } from "@/components/app/segmented";
import { SettingsCard } from "@/components/app/settings-card";
import { Switch, SwitchRow } from "@/components/app/switch-row";
import { Button } from "@/components/ui/button";
import { useFeedback } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { HandoffSettings } from "@/components/handoffs/handoff-workspace";
import { ApiError, apiRequest } from "@/lib/api";
import { samePhone, useHandoffs } from "@/lib/handoffs";
import { useUnsavedChanges } from "@/lib/unsaved-changes";
import { DaysOff } from "./days-off";
import { NumberList } from "./number-list";

type Interval = { day: number; start: string; end: string };
type Policy = { audience?: "test" | "all"; testNumbers?: string[]; ignoredNumbers?: string[]; firstVisitMinutes: number; cassinoDay: number; cassinoAnchor?: string; durationMinutes: number; horizonDays: number; minimumNoticeMinutes: number; cancellationNoticeHours: number; workingDays: number[]; intervals: Interval[]; daysOff: string[] };
type Settings = { revision: number; enabled: boolean; schedulingEnabled: boolean; policy: Policy };

const days = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const week = [1, 2, 3, 4, 5, 6, 0];
const minutes = (value: number) => value % 60 ? `${value} minutos` : value === 60 ? "1 hora" : `${value / 60} horas`;
const hours = (value: number) => value === 0 ? "Sem antecedência" : value % 24 ? minutes(value * 60) : value === 24 ? "1 dia" : `${value / 24} dias`;
const choices: { key: "durationMinutes" | "horizonDays" | "minimumNoticeMinutes" | "cancellationNoticeHours"; label: string; options: number[]; format: (value: number) => string; hint: string }[] = [
  { key: "durationMinutes", label: "Demais consultas", options: [15, 20, 30, 40, 45, 50, 60, 75, 90, 120, 150, 180, 240], format: minutes, hint: "Tempo reservado na agenda para consultas após a primeira." },
  { key: "horizonDays", label: "Oferecer horários até", options: [7, 15, 30, 45, 60, 90], format: value => `${value} dias à frente`, hint: "Até quantos dias a partir de hoje a assistente pode oferecer vagas." },
  { key: "minimumNoticeMinutes", label: "Antecedência para agendar", options: [0, 30, 60, 120, 240, 480, 720, 1440, 2880], format: value => value % 60 ? minutes(value) : hours(value / 60), hint: "Tempo mínimo entre o pedido e a consulta. Com 8 horas, um pedido às 9h só recebe vagas a partir das 17h." },
  { key: "cancellationNoticeHours", label: "Antecedência para alterar", options: [0, 2, 4, 6, 12, 24, 48, 72, 168], format: hours, hint: "Vale para cancelar ou remarcar. Com menos tempo do que isso, a assistente não altera a consulta sozinha." },
];

function scheduleProblem(policy: Policy, day: number) {
  const periods = policy.intervals.filter(item => item.day === day).sort((a, b) => a.start.localeCompare(b.start));
  if (periods.some(item => !item.start || !item.end || item.start >= item.end)) return "O fim precisa ser depois do início.";
  if (periods.some((item, index) => index > 0 && item.start < periods[index - 1].end)) return "Há períodos sobrepostos.";
  return "";
}

export function AutomationSettings({ onSaved }: { onSaved: () => void }) {
  const [value, setValue] = useState<Settings | null>(null), [saved, setSaved] = useState(""), [busy, setBusy] = useState(false);
  const [error, setError] = useFeedback("error"), [notice, setNotice] = useFeedback("success");
  const alertPhone = useHandoffs().data?.alertPhone;
  useEffect(() => {
    let active = true;
    apiRequest<Settings>("/automation-settings").then(loaded => { if (active) { setValue(loaded); setSaved(JSON.stringify(loaded)); } }).catch(() => { if (active) setError("Não foi possível carregar as regras do atendimento."); });
    return () => { active = false; };
  }, [setError]);
  const dirty = Boolean(value && JSON.stringify(value) !== saved);
  const discard = () => { if (saved) setValue(JSON.parse(saved) as Settings); setError(""); };
  useUnsavedChanges(dirty, discard);
  if (!value) return <div className="mt-5 grid gap-5"><HandoffSettings /><p role={error ? "alert" : "status"}>{error || "Carregando regras…"}</p></div>;

  const { policy } = value;
  const change = (next: Partial<Settings>) => { setValue({ ...value, ...next }); setNotice(""); setError(""); };
  const update = (next: Partial<Policy>) => change({ policy: { ...policy, ...next } });
  const testNumbers = policy.testNumbers ?? [];
  const all = policy.audience === "all";
  // A API também confere os dias desligados, então eles contam aqui.
  const invalid = week.some(day => scheduleProblem(policy, day));
  const editInterval = (target: Interval, next: Partial<Interval>) => update({ intervals: policy.intervals.map(item => item === target ? { ...item, ...next } : item) });

  async function save() {
    if (!value) return;
    if (!Number.isInteger(policy.firstVisitMinutes) || policy.firstVisitMinutes < 15 || policy.firstVisitMinutes > 240) { setError("Informe entre 15 e 240 minutos para a primeira consulta."); return; }
    if (policy.cassinoAnchor !== undefined && (!policy.cassinoAnchor || new Date(policy.cassinoAnchor).getUTCDay() !== policy.cassinoDay)) {
      setError("Escolha uma data de atendimento no Cassino que caia em " + days[policy.cassinoDay].toLowerCase() + "."); return;
    }
    if (invalid) { setError("Revise os horários destacados antes de salvar."); return; }
    if (value.schedulingEnabled && !policy.intervals.length) { setError("Informe ao menos um horário para permitir o agendamento."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<Settings>("/automation-settings", { method: "PUT", body: JSON.stringify(value) });
      setValue(result); setSaved(JSON.stringify(result)); onSaved();
      setNotice("Regras salvas. Valem para as próximas mensagens e confirmações.");
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? "As regras mudaram em outra tela. Recarregue a página." : "Não foi possível salvar. Revise os números e os horários.");
    } finally { setBusy(false); }
  }
  function toggleDay(day: number, on: boolean) {
    const empty = !policy.intervals.some(item => item.day === day);
    update({ workingDays: on ? [...policy.workingDays, day].sort() : policy.workingDays.filter(item => item !== day),
      ...(on && empty && policy.intervals.length < 21 ? { intervals: [...policy.intervals, { day, start: "09:00", end: "12:00" }] } : {}) });
  }

  return <div className="mt-5 grid min-w-0 gap-5" aria-busy={busy}>
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
      <SettingsCard icon={MessageCircle} title="Quem a assistente atende" description="Ligue as respostas e escolha quem pode recebê-las.">
        <SwitchRow label="Responder no WhatsApp" checked={value.enabled} disabled={busy} onChange={enabled => change({ enabled })}
          description={value.enabled ? "A assistente responde automaticamente." : "Respostas automáticas desligadas."}
          hint="Desligar interrompe todas as respostas automáticas, sem desconectar o WhatsApp." />
        <div className="grid gap-2">
          <div className="flex items-center gap-1"><span className="text-sm font-bold">Quem recebe respostas</span><InfoHint label="Sobre: Quem recebe respostas">Use “Só números de teste” enquanto estiver conferindo as respostas. Em “Todos”, a assistente responde aos pacientes reais.</InfoHint></div>
          <Segmented label="Quem recebe respostas" className="flex w-full" disabled={busy} value={all ? "all" : "test"} onValueChange={audience => update({ audience })} options={[{ value: "test", label: "Só números de teste" }, { value: "all", label: "Todos" }]} />
          {all && <p className="rounded-field bg-gold-50 px-4 py-3 text-sm text-gold-700">Com as respostas ligadas, a assistente atende pacientes reais.</p>}
        </div>
        {!all && <NumberList label="Números de teste" max={20} numbers={testNumbers} disabled={busy} onChange={numbers => update({ testNumbers: numbers })}
          empty="Nenhum número de teste. Ninguém receberá respostas." hint="Só estes números recebem respostas no modo de teste. Inclua o DDD. Para outro país, comece com + e o código." />}
        {!all && alertPhone && testNumbers.some(number => samePhone(number, alertPhone)) && <p role="status" className="rounded-field bg-gold-50 px-4 py-3 text-sm text-gold-700">Seu número pessoal está nesta lista, mas não receberá respostas porque é o número dos avisos. Use outro celular para testar.</p>}
        {all && <NumberList label="Contatos ignorados" max={200} numbers={policy.ignoredNumbers ?? []} disabled={busy} onChange={numbers => update({ ignoredNumbers: numbers })}
          empty="Nenhum contato ignorado." hint="A assistente nunca responde estes números. Útil para família, fornecedores e colegas. No modo de teste esta lista não aparece: quem não é número de teste já fica sem resposta." />}
      </SettingsCard>
      <HandoffSettings />
    </div>

    <SettingsCard icon={CalendarClock} title="Agenda e horários" description="Quando a assistente pode oferecer consultas. Ela usa a agenda do Google selecionada acima.">
      <SwitchRow label="Permitir agendamento pela assistente" checked={value.schedulingEnabled} disabled={busy} onChange={schedulingEnabled => change({ schedulingEnabled })}
        description="Ela marca, remarca e cancela depois que o paciente confirma."
        hint="Também vale para o simulador, que altera a agenda de verdade após a confirmação. O paciente só altera consultas vinculadas ao WhatsApp dele; as demais são encaminhadas para você." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Field label="Primeira consulta (minutos)" hint="Duração reservada pela assistente na primeira consulta. O padrão é 90 minutos (1h30).">
          {props => <Input {...props} type="number" min={15} max={240} disabled={busy} value={policy.firstVisitMinutes || ""} onChange={e => update({ firstVisitMinutes: Number(e.target.value) })} />}
        </Field>
        {choices.map(({ key, label, options, format, hint }) => <Field key={key} label={label} hint={hint}>
        {props => <NativeSelect {...props} disabled={busy} value={policy[key]} onChange={event => update({ [key]: Number(event.target.value) })}>
          {[...new Set([...options, policy[key]])].sort((a, b) => a - b).map(option => <NativeSelectOption key={option} value={option}>{format(option)}</NativeSelectOption>)}
        </NativeSelect>}
      </Field>)}</div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Dia da semana no Cassino" hint="Nas datas de atendimento no Cassino, o dia inteiro fica reservado para essa cidade. Nos demais dias a assistente agenda em Pelotas.">
          {props => <NativeSelect {...props} disabled={busy} value={policy.cassinoDay} onChange={e => update({ cassinoDay: Number(e.target.value), cassinoAnchor: policy.cassinoAnchor === undefined ? undefined : "" })}>
            {week.map(day => <option key={day} value={day}>{days[day]}</option>)}
          </NativeSelect>}
        </Field>
        <Field label="Frequência no Cassino" hint="Na opção quinzenal, a assistente alterna entre Cassino e Pelotas no dia escolhido. Uma folga não desloca o ciclo.">
          {props => <NativeSelect {...props} disabled={busy} value={policy.cassinoAnchor === undefined ? "weekly" : "alternate"} onChange={e => update({ cassinoAnchor: e.target.value === "weekly" ? undefined : "" })}>
            <option value="weekly">Toda semana</option>
            <option value="alternate">Quinzenal (semanas alternadas)</option>
          </NativeSelect>}
        </Field>
        {policy.cassinoAnchor !== undefined && <Field label="Data de referência no Cassino" hint="Escolha uma data em que a doutora atende no Cassino. A agenda usa esse dia como referência e repete a cada 14 dias.">
          {props => <Input {...props} type="date" disabled={busy} value={policy.cassinoAnchor} onChange={e => update({ cassinoAnchor: e.target.value })} />}
        </Field>}
      </div>
      <p className="text-sm text-ink-soft">Cassino em {days[policy.cassinoDay].toLowerCase()}, {policy.cassinoAnchor === undefined ? "toda semana" : "em semanas alternadas"}. {!policy.workingDays.includes(policy.cassinoDay) && "Esse dia está sem expediente. "}{alertPhone ? "Ao confirmar pelo WhatsApp, a assistente avisa seu número pessoal." : "Configure seu número em Avisos para você para receber confirmações do Cassino pelo WhatsApp."}</p>
      <div>
        <div className="mb-2 flex items-center gap-1"><h3 className="text-sm font-bold">Horários de atendimento</h3><InfoHint label="Sobre: Horários de atendimento">Ligue os dias em que atende e informe os períodos. Para deixar o almoço livre, use dois períodos no mesmo dia.</InfoHint></div>
        <ul className="divide-y divide-line rounded-field border border-line-strong">{week.map(day => {
          const on = policy.workingDays.includes(day), periods = policy.intervals.filter(item => item.day === day), problem = scheduleProblem(policy, day);
          return <li key={day} className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
            <div className="flex min-h-11 items-center gap-3 md:w-48"><Switch aria-label={days[day]} checked={on} disabled={busy} onCheckedChange={checked => toggleDay(day, checked)} /><span className="text-sm font-bold">{days[day]}</span></div>
            {!on && !problem ? <span className="text-sm text-ink-soft">Não atende</span> : <div className="grid min-w-0 flex-1 gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {periods.map((item, index) => <div key={index} className="flex items-center gap-1.5">
                  <Input type="time" className="w-[100px] px-2" aria-label={`${days[day]}, início do período ${index + 1}`} aria-invalid={problem ? true : undefined} disabled={busy} value={item.start} onChange={event => editInterval(item, { start: event.target.value })} />
                  <span className="text-sm text-ink-soft">às</span>
                  <Input type="time" className="w-[100px] px-2" aria-label={`${days[day]}, fim do período ${index + 1}`} aria-invalid={problem ? true : undefined} disabled={busy} value={item.end} onChange={event => editInterval(item, { end: event.target.value })} />
                  <button type="button" disabled={busy} aria-label={`${days[day]}, remover período ${index + 1}`} onClick={() => update({ intervals: policy.intervals.filter(other => other !== item) })} className="grid size-9 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-ivory focus-visible:outline-2"><X aria-hidden="true" className="size-4" /></button>
                </div>)}
                {!periods.length && <span className="text-sm text-ink-soft">Sem horários: nenhuma vaga será oferecida.</span>}
                <Button variant="ghost" size="sm" aria-label={`${days[day]}, adicionar período`} disabled={busy || policy.intervals.length >= 21} onClick={() => update({ intervals: [...policy.intervals, periods.length ? { day, start: "14:00", end: "18:00" } : { day, start: "09:00", end: "12:00" }] })}><Plus />Período</Button>
              </div>
              {problem && <p role="alert" className="text-xs text-danger-700">{problem}</p>}
            </div>}
          </li>;
        })}</ul>
      </div>
      <DaysOff days={policy.daysOff} disabled={busy} onChange={daysOff => update({ daysOff })} />
    </SettingsCard>

    {notice && <p role="status" className="text-sm text-success-700">{notice}</p>}
    {(dirty || busy || error) && <div className="sticky bottom-[96px] z-10 flex flex-wrap items-center gap-3 rounded-card border border-line-strong bg-white p-4 shadow-float md:bottom-4">
      <p role={error ? "alert" : undefined} className={`min-w-0 flex-1 basis-48 text-sm font-bold ${error ? "text-danger-700" : "text-ink"}`}>{error || "Há alterações não salvas."}</p>
      <Button variant="secondary" disabled={busy || !dirty} onClick={discard}>Descartar</Button>
      <Button disabled={busy || !dirty} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar regras de atendimento"}</Button>
    </div>}
  </div>;
}
