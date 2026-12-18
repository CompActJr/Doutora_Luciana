"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;

/** Categorias são textos dos próprios registros: a nova só passa a existir quando o item é salvo. */
export function CategoryPicker({ value, categories, onChange }: { value: string; categories: string[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = [...new Set([...categories, ...created, value])].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const typed = name.trim();

  function toggle(next: boolean) {
    setOpen(next);
    if (next) { setCreating(false); setName(""); }
  }
  function create() {
    if (!typed) return;
    const existing = options.find(option => same(option, typed));
    if (!existing) setCreated(previous => [...previous, typed]);
    onChange(existing ?? typed);
    setOpen(false);
  }

  return <div className="grid min-w-0 content-start gap-2 text-sm font-bold">
    <span id="category-label" onClick={() => trigger.current?.focus()}>Categoria</span>
    <DropdownMenu open={open} onOpenChange={toggle}>
      <DropdownMenuTrigger asChild>
        <button ref={trigger} type="button" aria-labelledby="category-label category-value" className="field flex items-center justify-between gap-2 text-left font-normal">
          <span id="category-value" className="truncate">{value || "Escolha uma categoria"}</span><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-labelledby="category-label" className="w-(--radix-dropdown-menu-trigger-width) min-w-72">
        {creating
          // O menu usa letras, setas e Tab para navegar; aqui elas pertencem ao campo.
          ? <div className="grid gap-2 p-2" onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
            <label htmlFor="new-category" className="text-sm font-bold">Nova categoria</label>
            <div className="flex items-center gap-2">
              <input id="new-category" className="field min-w-0 flex-1" autoFocus maxLength={80} value={name} placeholder="Ex.: Pagamentos"
                onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); create(); } }} />
              <Button type="button" size="icon" aria-label="Criar categoria" title="Criar categoria" disabled={!typed} onClick={create}><Check /></Button>
            </div>
          </div>
          : <>
            <DropdownMenuRadioGroup value={value} onValueChange={onChange} className="max-h-60 overflow-y-auto">
              {options.map(option => <DropdownMenuRadioItem key={option} value={option}><span className="min-w-0 break-words">{option}</span></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
            <MenuPrimitive.Separator className="my-1 h-px bg-line" />
            <MenuPrimitive.Item onSelect={event => { event.preventDefault(); setCreating(true); }}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold text-gold-700 outline-none select-none data-[highlighted]:bg-ivory md:min-h-9">
              <Plus className="size-4" aria-hidden="true" />Nova categoria
            </MenuPrimitive.Item>
          </>}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
