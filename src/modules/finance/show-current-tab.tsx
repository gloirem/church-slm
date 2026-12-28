"use client";

import { useEffect, useRef } from "react";

/** Slides the row of tabs so that the open one is visible, without moving the page. */
export function ShowCurrentTab() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = mark.current?.parentElement;
    const tab = row?.querySelector<HTMLElement>("[aria-current=page]");
    if (!row || !tab) return;
    const gap = tab.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollLeft += gap - (row.clientWidth - tab.offsetWidth) / 2;
  }, []);
  return <span ref={mark} hidden />;
}
