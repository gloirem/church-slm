import { PageSkeleton } from "@/components/ui/page-skeleton";

/** Shown at once on every click to a page of this space, while the server prepares it. */
export default function Loading() {
  return <PageSkeleton />;
}
