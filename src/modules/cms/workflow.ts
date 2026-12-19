import type { IconName } from "@/components/ui/icon";
import type { Tone } from "@/components/ui/status-chip";
import type { ContentStatus } from "@/services/supabase/types";

export const CMS_PERMISSIONS = [
  "cms.view",
  "cms.create",
  "cms.edit",
  "cms.approve",
  "cms.publish",
  "cms.archive",
  "inquiries.view",
  "inquiries.manage",
] as const;
export type CmsPermission = (typeof CMS_PERMISSIONS)[number];

export type WorkflowAction = "submit" | "return" | "approve" | "publish" | "unpublish" | "archive" | "restore";

export interface Transition {
  action: WorkflowAction;
  to: ContentStatus;
}

export const STATUS_STYLE: Record<ContentStatus, { tone: Tone; icon: IconName }> = {
  draft: { tone: "neutral", icon: "edit" },
  in_review: { tone: "warning", icon: "clock" },
  approved: { tone: "info", icon: "check" },
  published: { tone: "success", icon: "globe" },
  archived: { tone: "neutral", icon: "file" },
};

/**
 * Status changes the interface offers. It mirrors `set_content_status` in the
 * database, which remains the authority: a button shown here can still be refused.
 */
export function availableTransitions(
  status: ContentStatus,
  can: (permission: CmsPermission) => boolean,
  context: { isOwner: boolean; skipReview: boolean },
): Transition[] {
  const ownDraft = context.isOwner && can("cms.create");
  const transitions: (Transition | false)[] = [];

  switch (status) {
    case "draft":
      transitions.push(
        (ownDraft || can("cms.edit")) && { action: "submit", to: "in_review" },
        context.skipReview && can("cms.publish") && { action: "publish", to: "published" },
      );
      break;
    case "in_review":
      transitions.push(
        can("cms.approve") && { action: "approve", to: "approved" },
        (ownDraft || can("cms.edit") || can("cms.approve")) && { action: "return", to: "draft" },
      );
      break;
    case "approved":
      transitions.push(
        can("cms.publish") && { action: "publish", to: "published" },
        (can("cms.approve") || can("cms.publish")) && { action: "return", to: "draft" },
      );
      break;
    case "published":
      transitions.push(can("cms.publish") && { action: "unpublish", to: "draft" });
      break;
    case "archived":
      return can("cms.archive") ? [{ action: "restore", to: "draft" }] : [];
  }
  if (can("cms.archive")) transitions.push({ action: "archive", to: "archived" });
  return transitions.filter((transition) => !!transition);
}

/** Content can be edited only while it is a draft, by its author or by an editor. */
export function canEditContent(
  status: ContentStatus,
  can: (permission: CmsPermission) => boolean,
  isOwner: boolean,
): boolean {
  return status === "draft" && (can("cms.edit") || (isOwner && can("cms.create")));
}
