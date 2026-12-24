"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** The press, with the name of whoever was picked on it. Without a script it says only where, and still sends. */
export function PickGo({ machine, names, asked, children }: { machine: string; names: Record<string, string>; asked: Record<string, string>; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => {
    const form = button.current?.form;
    if (!form) return;
    const read = () => setWho(String(new FormData(form).get("assignee") ?? "") || null);
    read();
    form.addEventListener("change", read);
    return () => form.removeEventListener("change", read);
  }, []);
  return (
    <>
      {/* Sending them here takes them off another question, which is said before the press. */}
      {who && asked[who] && <p className="ctl-asked">{`${names[who]} ถูกเสนอไว้ให้ ${asked[who]} งานนั้นจะต้องรอ`}</p>}
      <div className="ctl-pick-go">
        <button ref={button} type="submit" className="btn primary ctl-go">
          {who ? `ส่ง ${names[who]} ไป ${machine}` : `ส่งไป ${machine}`}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
        {children}
      </div>
    </>
  );
}
