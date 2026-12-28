"use client";

/**
 * A reworded risk's changes, behind a dropdown arrow: the edits alone at first, or, with this risk's own
 * switch on, its whole section with the same edits marked in place (decisions 2026-12-26).
 */
import { Fragment, useState } from "react";
import { edits, type DiffOp } from "@/lib/risks/diff";

const MAX_EDITS_SHOWN = 40;

const Removed = ({ children }: { children: string }) => <del className="bg-red-50 text-red-800">{children}</del>;
const Added = ({ children }: { children: string }) => <ins className="bg-green-50 text-green-800 no-underline">{children}</ins>;

function EditList({ redline }: { redline: DiffOp[][] }) {
  const all = edits(redline.flat());
  return (
    <ul className="flex flex-col gap-2">
      {all.slice(0, MAX_EDITS_SHOWN).map((e, i) => (
        <li key={i}>
          {e.before && <Removed>{e.before}</Removed>}
          {e.before && e.after && " → "}
          {e.after && <Added>{e.after}</Added>}
        </li>
      ))}
      {all.length > MAX_EDITS_SHOWN && <li className="text-gray-500">…and {all.length - MAX_EDITS_SHOWN} more, marked in the whole section.</li>}
    </ul>
  );
}

function WholeSection({ redline }: { redline: DiffOp[][] }) {
  return (
    <div className="flex flex-col gap-3 leading-relaxed">
      {redline.map((paragraph, i) => (
        <p key={i}>
          {paragraph.map((part, j) => (
            <Fragment key={j}>
              {j > 0 && " "}
              {part.op === "delete" ? <Removed>{part.text}</Removed> : part.op === "insert" ? <Added>{part.text}</Added> : part.text}
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}

export function WordingChanges({ changes, redline }: { changes: number; redline: DiffOp[][] }) {
  const [whole, setWhole] = useState(false);
  return (
    <details className="text-[15px]">
      <summary className="cursor-pointer py-1.5 underline-offset-4 hover:underline">
        Show the {changes} wording change{changes === 1 ? "" : "s"}
      </summary>
      <div className="my-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" role="switch" aria-checked={whole} onClick={() => setWhole(!whole)} className="flex cursor-pointer items-center gap-2.5 py-2">
          <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${whole ? "bg-black" : "bg-gray-500"}`}>
            <span className={`h-4 w-4 rounded-full bg-white transition-transform ${whole ? "translate-x-4" : ""}`} />
          </span>
          Show the whole section
        </button>
        <span>
          <Removed>Removed</Removed> <Added>Added</Added>
        </span>
      </div>
      {whole ? <WholeSection redline={redline} /> : <EditList redline={redline} />}
    </details>
  );
}
