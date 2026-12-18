"use client";

import { useFeedback } from "@/components/ui/feedback";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { AppCard } from "@/components/app/app-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUnsavedChanges } from "@/lib/unsaved-changes";

type Policy = {audience?:"test"|"all";ignoredNumbers?:string[];durationMinutes:number;horizonDays:number;minimumNoticeMinutes:number;cancellationNoticeHours:number;workingDays:number[];intervals:{day:number;start:string;end:string}[];daysOff:string[]};
type Settings = {revision:number;enabled:boolean;schedulingEnabled:boolean;policy:Policy};
const days=["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
export function AutomationSettings({hasTestNumbers,onSaved}:{hasTestNumbers?:boolean;onSaved:()=>void}) {
  const [value,setValue]=useState<Settings|null>(null),[saved,setSaved]=useState(""),[error,setError]=useFeedback("error"),[busy,setBusy]=useState(false),[notice,setNotice]=useFeedback("success");
  useEffect(()=>{let active=true;apiRequest<Settings>("/automation-settings").then(v=>{if(active){setValue(v);setSaved(JSON.stringify(v));}}).catch(()=>{if(active)setError("Não foi possível carregar as regras do atendimento.");});return()=>{active=false;};},[setError]);
  const dirty=Boolean(value&&JSON.stringify(value)!==saved);
  useUnsavedChanges(dirty,()=>{if(saved)setValue(JSON.parse(saved) as Settings);});
  if(!value)return <AppCard><h2 className="text-xl font-bold">Atendimento e agendamento</h2><p role={error?"alert":"status"}>{error||"Carregando regras…"}</p></AppCard>;
  const policy=(p:Partial<Policy>)=>{setValue({...value,policy:{...value.policy,...p}});setNotice("");};
  return <AppCard className="mt-5 p-6"><form className="space-y-5" onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");setNotice("");try{const v=await apiRequest<Settings>("/automation-settings",{method:"PUT",body:JSON.stringify({...value,policy:{...value.policy,ignoredNumbers:[...new Set((value.policy.ignoredNumbers??[]).map(n=>n.replace(/[+().\s-]/g,"")).filter(Boolean))],daysOff:value.policy.daysOff.map(d=>d.trim()).filter(Boolean)}})});setValue(v);setSaved(JSON.stringify(v));onSaved();setNotice("Regras salvas. Valem para as próximas mensagens e confirmações.");}catch{setError("Não foi possível salvar. Revise os números e os períodos. Se houver conflito, recarregue a página.");}finally{setBusy(false);}}}>
    <div><h2 className="text-xl font-bold">Atendimento e agendamento</h2><p className="mt-2 text-sm text-ink-soft">A assistente usa a agenda selecionada no painel e o fuso dela. Trocar a agenda ou estas regras exige uma nova confirmação dos horários pendentes.</p></div>
    <fieldset disabled={busy} className="space-y-5"><legend className="sr-only">Regras da assistente</legend>
      <label className="flex items-center gap-3"><input type="checkbox" checked={value.enabled} onChange={e=>setValue({...value,enabled:e.target.checked})}/>Responder no WhatsApp</label>
      <label className="block text-sm">Quem pode receber respostas
        <select className="mt-1 block min-h-11 w-full rounded-field border border-line bg-white px-3" value={value.policy.audience??"test"} onChange={e=>policy({audience:e.target.value==="all"?"all":"test"})}>
          <option value="test">Somente números de teste</option>
          <option value="all">Atender todos, exceto contatos ignorados</option>
        </select>
      </label>
      <p className="text-sm text-ink-soft">{!value.enabled?"Respostas automáticas desligadas.":value.policy.audience==="all"?"Ao salvar, a assistente poderá responder a pacientes reais.":hasTestNumbers===false?"Nenhum número de teste cadastrado. Ninguém receberá respostas.":"Apenas os números de teste cadastrados poderão receber respostas."}</p>
      <label className="block text-sm">Contatos ignorados nos dois modos (até 200, um por linha, com código do país e DDD)
        <textarea className="mt-1 block w-full rounded-field border border-line bg-white p-3" rows={3} value={value.policy.ignoredNumbers?.join("\n")??""} onChange={e=>policy({ignoredNumbers:e.target.value.split("\n")})}/>
      </label>
      <label className="flex items-center gap-3"><input type="checkbox" checked={value.schedulingEnabled} onChange={e=>setValue({...value,schedulingEnabled:e.target.checked})}/>Permitir agendamento pela assistente</label>
      <p className="text-sm text-ink-soft">Essa opção também permite que o simulador consulte e altere o Google Agenda após sua confirmação, mesmo com as respostas do WhatsApp desligadas.</p>
      <fieldset><legend className="mb-3 font-bold">Dias de atendimento</legend><div className="flex flex-wrap gap-4">{days.map((day,i)=><label key={day} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.policy.workingDays.includes(i)} onChange={e=>policy({workingDays:e.target.checked?[...value.policy.workingDays,i].sort():value.policy.workingDays.filter(d=>d!==i)})}/>{day}</label>)}</div></fieldset>
      <div className="grid gap-4 sm:grid-cols-2">{([ ["durationMinutes","Duração da consulta (minutos)",15,240],["horizonDays","Oferecer horários nos próximos dias",1,90],["minimumNoticeMinutes","Antecedência para agendar (minutos)",0,10080],["cancellationNoticeHours","Antecedência para cancelar ou remarcar (horas)",0,168] ] as const).map(([key,label,min,max])=><label key={key} className="space-y-2 text-sm"><span>{label}</span><Input type="number" required min={min} max={max} value={value.policy[key]} onChange={e=>policy({[key]:Number(e.target.value)})}/></label>)}</div>
      <div className="space-y-3"><h3 className="font-bold">Períodos de atendimento</h3><p className="text-sm text-ink-soft">Cadastre somente horários confirmados pela doutora. Dias sem período não oferecem consultas.</p>
        {value.policy.intervals.map((v,i)=><div key={i} className="flex flex-wrap items-end gap-2"><label className="text-sm">Dia<select aria-label={`Dia do período ${i+1}`} className="mt-1 block min-h-11 rounded-field border border-line bg-white px-3" value={v.day} onChange={e=>policy({intervals:value.policy.intervals.map((a,j)=>j===i?{...a,day:Number(e.target.value)}:a)})}>{days.map((d,j)=><option key={d} value={j}>{d}</option>)}</select></label><label className="text-sm">Início<Input aria-label={`Início do período ${i+1}`} type="time" required value={v.start} onChange={e=>policy({intervals:value.policy.intervals.map((a,j)=>j===i?{...a,start:e.target.value}:a)})}/></label><label className="text-sm">Fim<Input aria-label={`Fim do período ${i+1}`} type="time" required value={v.end} onChange={e=>policy({intervals:value.policy.intervals.map((a,j)=>j===i?{...a,end:e.target.value}:a)})}/></label><Button type="button" variant="ghost" aria-label={`Remover período ${i+1}`} onClick={()=>policy({intervals:value.policy.intervals.filter((_,j)=>j!==i)})}>Remover</Button></div>)}
        <Button type="button" variant="secondary" disabled={value.policy.intervals.length>=21} onClick={()=>policy({intervals:[...value.policy.intervals,{day:1,start:"09:00",end:"12:00"}]})}>Adicionar período</Button>
      </div>
      <label className="block space-y-2 text-sm"><span>Dias sem atendimento (uma data AAAA-MM-DD por linha)</span><textarea className="block min-h-24 w-full rounded-field border border-line bg-white p-3" value={value.policy.daysOff.join("\n")} onChange={e=>policy({daysOff:e.target.value.split("\n")})}/></label>
      <p className="text-sm text-ink-soft">Para confirmar, cancelar ou remarcar, a consulta precisa estar vinculada ao WhatsApp que a agendou. Consultas antigas são encaminhadas à doutora. O paciente confirma cada alteração antes da gravação.</p>
    </fieldset>
    {error&&<p role="alert" className="text-danger-700">{error}</p>}{notice&&<p role="status" className="text-success-700">{notice}</p>}
    <Button type="submit" disabled={busy||!dirty}>{busy?"Salvando…":"Salvar regras de atendimento"}</Button>
  </form></AppCard>;
}
