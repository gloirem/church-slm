"use client";

import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { acknowledgeRequest } from "./people-actions";

/** Opens WhatsApp with "your request has arrived" and remembers that it was confirmed. */
export function AcknowledgeLink({ requestId, href, done, labels }: { requestId: string; href: string; done: boolean; labels: { confirm: string; done: string } }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => void acknowledgeRequest(requestId).catch(() => null)} className={buttonClasses("secondary")}>
      <Icon name={done ? "check" : "chat"} className="size-4" />
      {done ? labels.done : labels.confirm}
    </a>
  );
}
