"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import styles from "./support.module.css";

export default function CopyDetails({ value, display, label }: { value: string; display: string; label: string }) {
  const details = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      const selection = window.getSelection();
      if (selection && details.current) {
        const range = document.createRange();
        range.selectNodeContents(details.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setStatus("manual");
    }
  }

  return (
    <div className={styles.details}>
      <code ref={details} className={styles.value}>{display}</code>
      <button type="button" className={styles.copy} onClick={() => void copy()}>
        {status === "copied" ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
        <span aria-live="polite">{status === "copied" ? "Скопировано" : label}</span>
      </button>
      <p className={styles.feedback} role="status">
        {status === "manual" ? "Скопируй реквизиты вручную." : ""}
      </p>
    </div>
  );
}
