"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "./field";
import { Icon } from "./icon";

export interface RevealLabels {
  show: string;
  hide: string;
}

/** A password box with an eye: the person can check what they typed. Hidden again when the page is left. */
export function PasswordInput({ reveal, ...props }: Omit<ComponentProps<typeof Input>, "type" | "end"> & { reveal: RevealLabels }) {
  const [shown, setShown] = useState(false);
  return (
    <Input
      {...props}
      type={shown ? "text" : "password"}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      end={
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? reveal.hide : reveal.show}
          aria-pressed={shown}
          title={shown ? reveal.hide : reveal.show}
          className="password-eye absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900"
        >
          <Icon name={shown ? "eyeOff" : "eye"} className="size-5" />
        </button>
      }
    />
  );
}
