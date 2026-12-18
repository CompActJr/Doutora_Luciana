"use client";

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { usePathname } from "next/navigation";

type Tone = "success" | "error";
type Feedback = { source: string; tone: Tone; text: string };
const Notify = createContext<(item: Feedback) => void>(() => {});

// Keep the persistent, accessible message next to the form even after the toast expires.
export function useFeedback(tone: Tone) {
  const [message, setMessage] = useState("");
  const notify = useContext(Notify);
  const source = useId();
  const update = useCallback((text: string) => {
    setMessage(text);
    notify({ source, tone, text });
  }, [notify, source, tone]);
  return [message, update] as const;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<(Feedback & { id: number; path: string }) | null>(null);
  const path = usePathname();
  const sequence = useRef(0);
  const notify = useCallback((feedback: Feedback) => {
    if (!feedback.text) {
      setItem(current => current?.source === feedback.source ? null : current);
      return;
    }
    setItem({ ...feedback, path, id: ++sequence.current });
  }, [path]);
  const dismiss = useCallback(() => setItem(null), []);
  return <Notify.Provider value={notify}>
    {children}
    {item && item.path === path && <Toast key={item.id} item={item} dismiss={dismiss} />}
  </Notify.Provider>;
}

// Radix makes everything outside the current modal inert, including close buttons.
function activeContainer() {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]');
  return dialogs.item(dialogs.length - 1) ?? document.body;
}

function watchDialogs(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-state"] });
  return () => observer.disconnect();
}

function Toast({ item, dismiss }: { item: Feedback; dismiss: () => void }) {
  const container = useSyncExternalStore(watchDialogs, activeContainer, () => null);
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const error = item.tone === "error";
  const Icon = error ? CircleAlert : CircleCheck;
  useLayoutEffect(() => {
    ref.current?.showPopover?.();
  }, [container]);
  useEffect(() => {
    if (hover || focus) return;
    const timer = window.setTimeout(dismiss, error ? 8500 : 4500);
    return () => window.clearTimeout(timer);
  }, [dismiss, error, hover, focus]);

  if (!container) return null;
  return createPortal(
    <div ref={ref} popover="manual" data-toast={item.tone}
      onPointerEnter={event => setHover(event.pointerType === "mouse")} onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      className={`fixed inset-auto top-[max(1rem,env(safe-area-inset-top))] right-4 z-[100] m-0 flex w-[calc(100%-2rem)] max-w-sm items-start gap-3 rounded-card border border-line border-l-4 bg-white p-3 text-sm text-ink shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 ${error ? "border-l-danger-700" : "border-l-success-700"}`}>
      <Icon aria-hidden className={`mt-1 size-5 shrink-0 ${error ? "text-danger-700" : "text-success-700"}`} />
      <div aria-hidden className="min-w-0 flex-1 py-1.5 font-semibold wrap-anywhere">{item.text}</div>
      <button type="button" aria-label="Dispensar aviso" onClick={dismiss}
        className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-ink-soft hover:bg-ivory focus-visible:outline-2">
        <X aria-hidden className="size-5" />
      </button>
    </div>, container);
}
