"use client";
import { useEffect, useRef, useState } from "react";
import { estimate, processedTokens } from "../lib/agent-pricing";
import { loadModelDetails, perMillion, type ModelDetails } from "../lib/model-details";
import type { AgentHour } from "../lib/agent-usage-types";
import { agentIcon, modelIcon } from "../lib/agent-icons";
import { modelName } from "../lib/model-name";
import { AgentMark } from "./agent-mark";

export type DetailSelection = {
  kind: "agent" | "model";
  id: string;
  name: string;
  animate: boolean;
};
const number = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const money = (n: number) =>
  n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const action =
  "inline-flex min-w-0 items-center gap-2 rounded-md bg-transparent p-0 text-left text-ink hover:bg-transparent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

export function AgentDetails({
  selection,
  hours,
  onSelect,
  onClose,
  openLink,
}: {
  selection: DetailSelection;
  hours: AgentHour[];
  onSelect: (value: DetailSelection) => void;
  onClose: () => void;
  openLink?: (url: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [model, setModel] = useState<ModelDetails | null>(null);
  const [state, setState] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [linkError, setLinkError] = useState("");
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finish = () => {
    dialog.current?.close();
    onClose();
  };
  const dismiss = (pointer: boolean) => {
    const node = dialog.current;
    if (!node || closeTimer.current) return;
    const duration = pointer
      ? Number.parseFloat(getComputedStyle(node).getPropertyValue("--motion-modal-duration")) || 0
      : 0;
    if (!duration) {
      finish();
      return;
    }
    node.dataset.motion = "true";
    node.dataset.closing = "true";
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      finish();
    }, duration);
  };
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      node.close();
    };
  }, []);
  useEffect(() => {
    if (selection.kind !== "model") return;
    let active = true;
    setState("loading");
    setModel(null);
    setLinkError("");
    loadModelDetails(selection.id)
      .then((value) => {
        if (active) {
          setModel(value);
          setState(value ? "ready" : "missing");
        }
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, [selection.id, selection.kind, retry]);
  const rows = hours.filter((h) =>
    selection.kind === "model" ? h.model === selection.id : h.provider === selection.id,
  );
  const tokens = rows.reduce((n, h) => n + processedTokens(h), 0);
  const priced = rows.some((h) => estimate(h, h.model) !== null);
  const cost = rows.reduce((n, h) => n + (estimate(h, h.model)?.cost ?? 0), 0);
  const models = [...new Set(rows.map((h) => h.model))];
  const facts = model
    ? [
        ["Context window", model.context_length ? `${number(model.context_length)} tokens` : null],
        [
          "Maximum output",
          model.top_provider?.max_completion_tokens
            ? `${number(model.top_provider.max_completion_tokens)} tokens`
            : null,
        ],
        ["Input", model.architecture?.input_modalities?.join(", ")],
        ["Output", model.architecture?.output_modalities?.join(", ")],
      ].filter(([, value]) => value)
    : [];
  return (
    <dialog
      ref={dialog}
      data-motion={selection.animate}
      className="agent-details m-auto max-h-[calc(100dvh_-_32px)] w-[min(640px,calc(100vw_-_32px))] max-w-none overflow-auto rounded-[18px] border border-line bg-bg p-7 text-ink backdrop:bg-[#0009] max-[600px]:p-5"
      aria-labelledby="agent-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        finish();
      }}
      onClose={() => {
        if (dialog.current && !dialog.current.open) onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          dismiss(event.detail > 0);
      }}
    >
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <AgentMark
            icon={selection.kind === "agent" ? agentIcon(selection.id) : modelIcon(selection.id)}
            name={selection.name}
          />
          <h2 id="agent-detail-title" className="m-0 break-words text-[20px] font-semibold">
            {selection.name}
          </h2>
        </div>
        <button
          className="quiet shrink-0"
          aria-label="Close details"
          onClick={(event) => dismiss(event.detail > 0)}
        >
          ✕
        </button>
      </header>
      {selection.kind === "model" && (
        <p className="mt-2 mb-0 break-all text-[12px] text-muted">{selection.id}</p>
      )}
      <dl className="my-6 grid grid-cols-2 gap-4 border-y border-line py-4">
        <div>
          <dt className="text-[12px] text-muted">Processed tokens</dt>
          <dd className="m-0 mt-1 text-[22px]">{number(tokens)}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-muted">Your API estimate</dt>
          <dd className="m-0 mt-1 text-[22px]">{priced ? money(cost) : "Unpriced"}</dd>
        </div>
      </dl>
      {selection.kind === "agent" ? (
        <>
          <h3 className="text-[14px]">Models used in this range</h3>
          {models.length ? (
            <ul className="m-0 list-none p-0">
              {models.map((id) => (
                <li key={id} className="border-b border-line py-3">
                  <button
                    className={action}
                    onClick={(event) =>
                      onSelect({
                        kind: "model",
                        id,
                        name: modelName(id),
                        animate: event.detail > 0,
                      })
                    }
                  >
                    <AgentMark icon={modelIcon(id)} name={modelName(id)} />
                    <span className="break-words">{modelName(id)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No model usage recorded in this range.</p>
          )}
        </>
      ) : (
        <>
          <p role="status" className="text-sm text-muted">
            {state === "loading"
              ? "Loading model details from OpenRouter…"
              : state === "error"
                ? "Could not load model details. Your usage is still available."
                : state === "missing"
                  ? "This model is not listed on OpenRouter. Your usage is still available."
                  : "Model details from OpenRouter"}
          </p>
          {state === "error" && (
            <button className="quiet" onClick={() => setRetry((n) => n + 1)}>
              Retry model details
            </button>
          )}
          {model && (
            <>
              <h3 className="mb-2 text-[16px]">{model.name}</h3>
              <p className="m-0 text-[12px] break-all text-muted">{model.id}</p>
              <p className="text-sm leading-relaxed text-secondary">{model.description}</p>
              <dl className="my-5 grid grid-cols-2 gap-4">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[12px] text-muted">{label}</dt>
                    <dd className="m-0 mt-1 text-sm">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2">
                {[
                  ["tools", "Tool calling"],
                  ["reasoning", "Reasoning"],
                  ["structured_outputs", "Structured output"],
                ]
                  .filter(([key]) => model.supported_parameters?.includes(key))
                  .map(([, label]) => (
                    <span
                      key={label}
                      className="rounded-md bg-surface px-2 py-1 text-[12px] text-secondary"
                    >
                      {label}
                    </span>
                  ))}
              </div>
              <h3 className="mt-6 text-[14px]">OpenRouter rates per million tokens</h3>
              <dl className="grid grid-cols-2 gap-4">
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
                      <dt className="text-[12px] text-muted">{label}</dt>
                      <dd className="m-0 mt-1 text-sm">{money(value)}</dd>
                    </div>
                  );
                })}
              </dl>
              <p className="text-[12px] leading-relaxed text-muted">
                These are OpenRouter’s listed rates for {model.id}. Your usage estimate uses the
                app’s standard API rates; provider and model variants may differ.
              </p>
              <a
                className="text-sm text-accent underline underline-offset-4"
                href={`https://openrouter.ai/${model.id.split("/").map(encodeURIComponent).join("/")}`}
                target="_blank"
                rel="noreferrer"
                onClick={
                  openLink
                    ? (event) => {
                        event.preventDefault();
                        void openLink(event.currentTarget.href).catch(() =>
                          setLinkError("Could not open your browser. Try again."),
                        );
                      }
                    : undefined
                }
              >
                View on OpenRouter
              </a>
              {linkError && (
                <p role="status" className="text-sm text-muted">
                  {linkError}
                </p>
              )}
            </>
          )}
        </>
      )}
    </dialog>
  );
}
