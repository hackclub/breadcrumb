"use client";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { loadModelDetails, perMillion, type ModelDetails } from "../lib/model-details";

const number = (value: number) => new Intl.NumberFormat("en-US").format(value);
const money = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(value);

export function ProfileModelDetails({ id, name }: { id: string; name: string }) {
  const panelId = useId();
  const container = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [model, setModel] = useState<ModelDetails | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const open = position !== null;
  function show() {
    const rect = trigger.current!.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 24);
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    setPosition({
      width,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      ...(below >= Math.min(420, above)
        ? { top: rect.bottom, maxHeight: Math.min(420, below - 12) }
        : { bottom: window.innerHeight - rect.top, maxHeight: Math.min(420, above - 12) }),
    });
  }
  useEffect(() => {
    if (!open) return;
    let active = true;
    setState("loading");
    setModel(null);
    loadModelDetails(id)
      .then((value) => {
        if (!active) return;
        setModel(value);
        setState(value ? "ready" : "missing");
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, [open, id, retry]);
  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const scroll = (event: Event) => {
      if (container.current?.contains(event.target as Node)) return;
      if (container.current?.contains(document.activeElement)) show();
      else close();
    };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", scroll, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", scroll, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <span
      ref={container}
      className="min-w-0"
      onMouseEnter={show}
      onMouseLeave={() => {
        if (!container.current?.contains(document.activeElement)) setPosition(null);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPosition(null);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="block max-w-full rounded-none bg-transparent p-0 text-left font-normal text-inherit underline decoration-dotted decoration-muted underline-offset-4 hover:bg-transparent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent wrap-anywhere"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onFocus={show}
        onClick={show}
      >
        {name}
      </button>
      {open && (
        <span className="fixed z-50 flex flex-col py-2" style={position}>
          <span
            id={panelId}
            role="region"
            aria-label={`${name} model details`}
            className="block overflow-y-auto rounded-lg border border-line bg-surface p-4 text-[12px] leading-relaxed text-ink shadow-lg"
          >
            <span className="block font-medium">{model?.name ?? name}</span>
            <span role="status" className="mt-1 block text-[11px] text-muted">
              {state === "loading"
                ? "Loading model details…"
                : state === "error"
                  ? "Could not load model details from OpenRouter."
                  : state === "missing"
                    ? "This model is not listed on OpenRouter."
                    : "Model details from OpenRouter"}
            </span>
            {state === "error" && (
              <button type="button" className="quiet mt-2" onClick={() => setRetry((n) => n + 1)}>
                Retry model details
              </button>
            )}
            {model && (
              <>
                {model.description && (
                  <span className="mt-3 block whitespace-pre-line text-secondary">
                    {model.description}
                  </span>
                )}
                <dl className="my-3 grid grid-cols-2 gap-3 [&_dd]:m-0 [&_dt]:text-[11px] [&_dt]:text-muted">
                  {[
                    [
                      "Context window",
                      model.context_length ? `${number(model.context_length)} tokens` : null,
                    ],
                    [
                      "Maximum output",
                      model.top_provider?.max_completion_tokens
                        ? `${number(model.top_provider.max_completion_tokens)} tokens`
                        : null,
                    ],
                    ["Input", model.architecture?.input_modalities?.join(", ")],
                    ["Output", model.architecture?.output_modalities?.join(", ")],
                  ].map(([label, value]) =>
                    value ? (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
                <span className="block text-secondary">
                  {[
                    ["tools", "Tool calling"],
                    ["reasoning", "Reasoning"],
                    ["structured_outputs", "Structured output"],
                  ]
                    .filter(([key]) => model.supported_parameters?.includes(key))
                    .map(([, label]) => label)
                    .join(", ")}
                </span>
                <span className="mt-3 block font-medium">OpenRouter rates per million tokens</span>
                <dl className="my-2 grid grid-cols-2 gap-3 [&_dd]:m-0 [&_dt]:text-[11px] [&_dt]:text-muted">
                  {(
                    [
                      ["Input", "prompt"],
                      ["Output", "completion"],
                      ["Cached input", "input_cache_read"],
                      ["Cache writes", "input_cache_write"],
                    ] as const
                  ).map(([label, key]) => {
                    const value = perMillion(model.pricing?.[key]);
                    return value === null ? null : (
                      <div key={key}>
                        <dt>{label}</dt>
                        <dd>{money(value)}</dd>
                      </div>
                    );
                  })}
                </dl>
                <span className="my-3 block text-[11px] text-muted">
                  Listed rates may differ from the app’s API estimates.
                </span>
                <a
                  href={`https://openrouter.ai/${model.id.split("/").map(encodeURIComponent).join("/")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent underline underline-offset-4"
                >
                  View on OpenRouter
                </a>
              </>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
