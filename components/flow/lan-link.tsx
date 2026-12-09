import { LAN_LINKS, LAN_TOOLTIP } from "@/lib/flow/types";

const LABEL = { terminal: "Open in terminal", tenders: "Open in tender dashboard" } as const;
type ListApp = keyof typeof LABEL;

/**
 * A row's way into the office-LAN app it came from. For now it opens the app's list page (user's choice, 09-Dec-26), so
 * the row's number is shown beside it to search there. Works on the office network only: the tooltip says so.
 */
export function LanLink({ app, number }: { app: ListApp; number?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <a
        href={LAN_LINKS[app].url}
        target="_blank"
        rel="noopener noreferrer"
        title={`${LAN_TOOLTIP}. Opens ${LAN_LINKS[app].name}${number ? `; search ${number} there` : ""}.`}
        className="font-medium text-primary hover:underline"
      >
        {LABEL[app]}
        <span aria-hidden> ↗</span>
        <span className="sr-only"> (new tab, office network only)</span>
      </a>
      {number && <span className="num text-caption text-ink-2">{number}</span>}
    </span>
  );
}

/**
 * A page on the office file server (LAN_LINKS.docs). A plain link only (user, 10-Dec-26): documents stay on the office
 * server, and the dashboard never fetches, embeds or stores a document list.
 */
export function OfficeLink({ path, label }: { path: string; label: string }) {
  return (
    <a
      href={`${LAN_LINKS.docs.url}${path}`}
      target="_blank"
      rel="noopener noreferrer"
      title={LAN_TOOLTIP}
      className="inline-flex items-center whitespace-nowrap font-medium text-primary hover:underline"
    >
      {label}
      <span aria-hidden> ↗</span>
      <span className="sr-only"> (new tab, office network only)</span>
    </a>
  );
}

/** The item's documents on the office server. */
export const DocsLink = ({ chainKey }: { chainKey: string }) => <OfficeLink path={`chain/${encodeURIComponent(chainKey)}`} label={LAN_LINKS.docs.name} />;

/** A tender's kit: statutory, financial and technical annexures mapped for it, on the office file server. */
export const TenderKitLink = ({ tender }: { tender: string }) => <OfficeLink path={`tender/${encodeURIComponent(tender)}`} label="Tender kit (office server)" />;
