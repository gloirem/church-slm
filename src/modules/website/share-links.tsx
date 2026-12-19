import { Icon, type IconName } from "@/components/ui/icon";

/** Plain share links: no script, no tracker, works on any phone. */
export function ShareLinks({
  url,
  title,
  labels,
}: {
  url: string;
  title: string;
  labels: { title: string; whatsapp: string; facebook: string; email: string };
}) {
  const text = encodeURIComponent(`${title} — ${url}`);
  const links: { icon: IconName; label: string; href: string }[] = [
    { icon: "chat", label: labels.whatsapp, href: `https://wa.me/?text=${text}` },
    { icon: "globe", label: labels.facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
    { icon: "mail", label: labels.email, href: `mailto:?subject=${encodeURIComponent(title)}&body=${text}` },
  ];

  return (
    <div className="flex flex-col gap-3 border-t border-neutral-200 pt-6">
      <h2 className="eyebrow text-neutral-600">{labels.title}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.label}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-neutral-500 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-900 hover:bg-neutral-100"
            >
              <Icon name={link.icon} className="size-4" />
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
