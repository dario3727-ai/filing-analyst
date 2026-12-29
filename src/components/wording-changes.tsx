"use client";

/**
 * A reworded risk's changes, behind a dropdown arrow: the edits alone at first, or, with this risk's own
 * switch on, its whole section with the same edits marked in place (decisions 2026-12-26).
 */
import { Fragment, useState } from "react";
import { edits, type DiffOp } from "@/lib/risks/diff";
import { Switch } from "./switch";

const MAX_EDITS_SHOWN = 40;

const Removed = ({ children }: { children: string }) => <del className="bg-red-100 text-red-800">{children}</del>;
const Added = ({ children }: { children: string }) => <ins className="bg-green-100 text-green-800 no-underline">{children}</ins>;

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

/** In a gray box, so the report's own words stand apart from the page's text around them. */
function WholeSection({ redline }: { redline: DiffOp[][] }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-gray-100 p-4 leading-relaxed sm:px-5">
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
        <Switch on={whole} onChange={setWhole}>
          Show the whole section
        </Switch>
        <span>
          <Removed>Removed</Removed> <Added>Added</Added>
        </span>
      </div>
      {whole ? <WholeSection redline={redline} /> : <EditList redline={redline} />}
    </details>
  );
}
