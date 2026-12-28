/** One row's trend over every stored year, drawn on the server (lib/web/trend.ts). */
import { TREND_HEIGHT, TREND_WIDTH, trendLine } from "@/lib/web/trend";

export function TrendLine({ values, label }: { values: readonly (number | null)[]; label: string }) {
  const trend = trendLine(values);
  if (!trend) return null;
  return (
    <svg viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`} width={TREND_WIDTH} height={TREND_HEIGHT} role="img" aria-label={label} className="inline-block align-middle">
      <line x1="2" x2={TREND_WIDTH - 2} y1={trend.zeroY} y2={trend.zeroY} className="stroke-gray-300" strokeWidth="1" />
      <path d={trend.path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={trend.last.x} cy={trend.last.y} r="2.5" fill="currentColor" />
    </svg>
  );
}
