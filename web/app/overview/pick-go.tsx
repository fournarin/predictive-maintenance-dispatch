"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** The press, with the name of whoever was picked on it. Without a script it says only where, and still sends. */
export function PickGo({ machine, names }: { machine: string; names: Record<string, string> }) {
  const button = useRef<HTMLButtonElement>(null);
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => {
    const form = button.current?.form;
    if (!form) return;
    const read = () => setWho(names[String(new FormData(form).get("assignee") ?? "")] ?? null);
    read();
    form.addEventListener("change", read);
    return () => form.removeEventListener("change", read);
  }, [names]);
  return (
    <button ref={button} type="submit" className="btn primary ctl-go">
      {who ? `ส่ง ${who} ไป ${machine}` : `ส่งไป ${machine}`}
      <ArrowRight size={18} aria-hidden="true" />
    </button>
  );
}
