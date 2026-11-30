"use client";
import { useState } from "react";
import { isMonochromeMark } from "../lib/brand-marks";

export function AgentMark({ icon, name }: { icon: string | null; name: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span
      className="inline-flex size-[26px] shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      {icon && failed !== icon ? (
        <img
          className="block size-[22px] rounded-[5px] object-contain"
          data-brand-monochrome={isMonochromeMark(icon)}
          src={icon}
          alt=""
          width={22}
          height={22}
          onError={() => setFailed(icon)}
        />
      ) : (
        <span className="flex size-[22px] items-center justify-center rounded-[5px] bg-raised text-[11px] text-secondary">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}
