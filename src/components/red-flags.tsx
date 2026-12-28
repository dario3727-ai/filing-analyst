/**
 * The red flags that fired in the years shown, above the tables: one block
 * per rule, one line per year. When none fired it says so in one line. The
 * rules that were checked are listed either way, so "none" means something.
 */
import type { RedFlagGroup } from "@/lib/web/report";
import { NoneShown, ShownForAge } from "./numbers-years";

export function RedFlags({ groups, newestYear, rules }: { groups: RedFlagGroup[]; newestYear: number; rules: string[] }) {
  const ages = groups.flatMap((g) => g.years.map((y) => newestYear - y.fiscalYear));
  return (
    <section aria-label="Red flags" className="flex flex-col gap-4 rounded border border-gray-300 p-5">
      <NoneShown ages={ages}>
        <h2 className="font-medium">No red flags in the years shown</h2>
      </NoneShown>
      {groups.map((g) => (
        // A rule's block shows while its newest year does.
        <ShownForAge key={g.rule} age={newestYear - g.years[0]!.fiscalYear}>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-lg font-semibold">
              <span className="text-red-700">Red flag:</span> {g.label}
            </h2>
            <ul className="flex flex-col gap-1 tabular-nums">
              {g.years.map((y) => (
                <ShownForAge key={y.fiscalYear} age={newestYear - y.fiscalYear}>
                  <li>
                    <span className="font-medium">FY{y.fiscalYear}</span> {y.detail}
                  </li>
                </ShownForAge>
              ))}
            </ul>
            <p className="text-sm text-gray-500">Rule: {g.threshold}</p>
          </div>
        </ShownForAge>
      ))}
      <details className="text-sm text-gray-500">
        <summary className="cursor-pointer">The {rules.length} rules checked</summary>
        <p className="mt-1">{rules.join("; ")}.</p>
      </details>
    </section>
  );
}
