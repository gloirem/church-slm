import Image from "next/image";
import { cn } from "@/components/ui/cn";
import type { MediaImage } from "@/modules/website/types";

/**
 * The church's logo on a white disc (logos are drawn for light backgrounds),
 * or a monogram until one is supplied.
 */
export function ChurchLogo({
  logo,
  shortName,
  className = "size-12",
}: {
  logo: MediaImage | null;
  shortName: string;
  className?: string;
}) {
  if (logo) {
    return (
      <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-elev-1", className)}>
        <Image src={logo.src} alt="" width={96} height={96} sizes="64px" className="size-full rounded-full object-contain" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-brand text-caption font-semibold tracking-wide text-white",
        className,
      )}
    >
      {shortName}
    </span>
  );
}
