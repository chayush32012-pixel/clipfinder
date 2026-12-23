"use client";
import { useId, useState } from "react";
import { parseVideoId } from "@/lib/links";

export function LinkForm({ compact = false, onSubmit }: { compact?: boolean; onSubmit: (id: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();

  return (
    <form
      className={compact ? "link-form compact" : "link-form"}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const id = parseVideoId(value);
        if (id) {
          setError("");
          onSubmit(id);
        } else {
          setError(
            value.trim()
              ? "That isn't a YouTube video link. Use one from youtube.com/watch, /live, /shorts or youtu.be."
              : "Paste a link first.",
          );
        }
      }}
    >
      <input
        type="url"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError("");
        }}
        placeholder="Paste a YouTube stream link"
        aria-label="YouTube stream link"
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        autoFocus={!compact}
        autoComplete="off"
        spellCheck={false}
      />
      <button type="submit" className="primary">Find clips</button>
      {error && <p id={errorId} className="form-error" role="alert">{error}</p>}
    </form>
  );
}
