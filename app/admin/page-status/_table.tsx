"use client";

import { useState, useTransition } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { buttonClass } from "@/components/ui/button";
import { savePageSummaryAction } from "./actions";

/** The page list with each summary editable in place (laser-tender components/SummaryEditor.tsx). */
export function PageStatusTable({ props }: { props: ServerDataTableProps }) {
  return <ServerDataTable {...props} cells={{ summary: (r) => <SummaryEditor key={`${r.path}:${r.summary}`} pageKey={String(r.path)} label={String(r.page)} text={String(r.summary ?? "")} /> }} />;
}

function SummaryEditor({ pageKey, label, text }: { pageKey: string; label: string; text: string }) {
  const [value, setValue] = useState(text);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const res = await savePageSummaryAction(pageKey, value);
      setMessage(res.success ? "Saved" : (res.error ?? "Could not save"));
    });
  return (
    <div className="flex min-w-80 flex-col gap-1">
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setMessage("");
        }}
        rows={2}
        aria-label={`Summary for ${label}`}
        className="w-full rounded-control border border-line bg-surface p-1 text-label"
      />
      <div className="flex items-center gap-2">
        <button type="button" className={buttonClass()} disabled={pending || value.trim() === text} onClick={save}>
          {pending ? "Saving..." : "Save"}
        </button>
        <span role="status" className="text-caption text-ink-2">
          {message}
        </span>
      </div>
    </div>
  );
}
