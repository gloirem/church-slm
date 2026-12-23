"use client";

import { Icon } from "@/components/ui/icon";
import { Link, useAppPath } from "@/i18n/navigation";
import { isLessonPath, MEMBER_TABS, memberTabOf, type MemberTab } from "./model";

export type TabLabels = Record<MemberTab, string>;

/** The bar of the member app: at the bottom on a phone, down the left side on a wide screen. */
export function MemberTabs({ labels, title, unread = 0, unreadLabel, hidden = [] }: { labels: TabLabels; title: string; unread?: number; unreadLabel?: string; hidden?: MemberTab[] }) {
  const { path } = useAppPath();
  if (isLessonPath(path)) return null;
  const { tab: current } = memberTabOf(path);
  return (
    <nav aria-label={title} className="member-tabs print:hidden">
      <ul>
        {MEMBER_TABS.filter((tab) => !hidden.includes(tab.key)).map((tab) => (
          <li key={tab.key}>
            <Link href={tab.href} aria-current={tab.key === current ? "page" : undefined}>
              <span className="member-tabs__icon">
                <Icon name={tab.icon} className="size-6" />
                {tab.key === "inbox" && unread > 0 && <b aria-hidden="true">{unread > 9 ? "9+" : unread}</b>}
              </span>
              <span>{labels[tab.key]}</span>
              {tab.key === "inbox" && unread > 0 && <span className="sr-only">{unreadLabel}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Top left: the church on a tab's first screen, the way back everywhere else. */
export function MemberTopStart({ labels, backLabel, children }: { labels: TabLabels; backLabel: string; children: React.ReactNode }) {
  const { path } = useAppPath();
  const { tab, root } = memberTabOf(path);
  if (root) return <div className="flex min-w-0 items-center gap-3">{children}</div>;
  const parent = MEMBER_TABS.find((item) => item.key === tab) ?? MEMBER_TABS[0];
  return (
    <Link href={parent.href} aria-label={`${backLabel} : ${labels[tab]}`} className="-ml-2 flex min-h-11 items-center gap-1 pr-3 text-body font-semibold text-white">
      <Icon name="chevron" className="size-6 rotate-180" />
      {labels[tab]}
    </Link>
  );
}
