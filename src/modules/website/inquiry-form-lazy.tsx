"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * The form needs its validation library before it can be used, so it is
 * downloaded after the page is readable instead of with it: contact details
 * and service times never wait for form code on a slow network.
 */
export const LazyInquiryForm = dynamic(() => import("./inquiry-form").then((module) => module.InquiryForm), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-36" />
      <Skeleton className="h-11 w-48" />
    </div>
  ),
});
