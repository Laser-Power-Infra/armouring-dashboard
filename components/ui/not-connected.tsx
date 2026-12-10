import type { ReactNode } from "react";

/** In place of a page's figures and lists when their source is not connected (lib/not-connected.ts). */
export function NotConnected({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div role="status" className="rounded-panel border border-dashed border-line-2 bg-surface px-5 py-6">
      <p className="text-title">{message}</p>
      <p className="mt-1 text-label text-ink-2">
        {children ??
          "Yahan jo figures dikhte, woh is source se aate hain. Source connect hone ke baad yeh page data dikhayega; tab tak koi 0 nahi dikhaya jata."}
      </p>
    </div>
  );
}
