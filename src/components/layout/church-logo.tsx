import Image from "next/image";
import type { MediaImage } from "@/modules/website/types";

/** The church's logo, or a monogram placeholder until one is supplied. */
export function ChurchLogo({ logo, shortName }: { logo: MediaImage | null; shortName: string }) {
  if (logo) {
    return <Image src={logo.src} alt="" width={40} height={40} className="size-10 rounded-md object-contain" />;
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand text-caption font-semibold tracking-wide text-white"
    >
      {shortName}
    </span>
  );
}
