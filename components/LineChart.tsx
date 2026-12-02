/**
 * Small server-rendered SVG line chart. One y-axis, 2px lines, recessive grid, direct end labels,
 * a legend for 2+ series, native hover tooltips on every point, and a table view.
 * Series colours were checked for colour-blind separation (teal #008C84 vs orange #BF5627).
 */
export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

export interface ChartReference {
  value: number;
  label: string;
}

// A narrow canvas keeps the 12px labels legible when the chart is squeezed onto a phone.
const W = 420;
const H = 230;
const PAD = { top: 16, right: 44, bottom: 28, left: 36 };
const FONT = 12;

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? raw;
  const lo = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

/** Last-point labels (value only; the legend names the series), nudged apart so they never overlap. */
function endLabels(series: ChartSeries[], y: (v: number) => number, days: number) {
  const labels = series
    .map((s) => ({ name: s.name, text: String(s.values[days - 1]), y: y(s.values[days - 1]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + FONT + 2);
  return labels;
}

export function LineChart({
  title,
  series,
  reference,
  unit,
  floorAtZero = true,
}: {
  title: string;
  series: ChartSeries[];
  reference?: ChartReference;
  unit: string;
  floorAtZero?: boolean;
}) {
  const days = series[0]?.values.length ?? 0;
  if (days === 0) return null;
  const all = [...series.flatMap((s) => s.values), ...(reference ? [reference.value] : [])];
  const rawMin = floorAtZero ? 0 : Math.min(...all);
  const ticks = niceTicks(rawMin, Math.max(...all) * 1.05);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const x = (i: number) => PAD.left + (days === 1 ? 0 : (i / (days - 1)) * (W - PAD.left - PAD.right));
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - PAD.top - PAD.bottom);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">{title}</span>
        {(series.length > 1 || reference) && (
          <span className="flex flex-wrap gap-3 text-xs">
            {series.length > 1 &&
              series.map((s) => (
                <span key={s.name} className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} aria-hidden />
                  {s.name}
                </span>
              ))}
            {reference && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t-[1.5px] border-dashed border-coffee" aria-hidden />
                {reference.label}
              </span>
            )}
          </span>
        )}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#E7D6BE" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={FONT} fill="#8A5A37">
              {t}
            </text>
          </g>
        ))}
        {Array.from({ length: days }, (_, i) => i).filter((i) => i === 0 || (i + 1) % 2 === 0).map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={FONT} fill="#8A5A37">
            {i + 1}
          </text>
        ))}
        {reference && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(reference.value)} y2={y(reference.value)} stroke="#7E4015" strokeWidth={1.5} strokeDasharray="5 4" />
          </g>
        )}
        {series.map((s) => (
          <g key={s.name}>
            <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {s.values.map((v, i) => (
              <g key={i}>
                <circle cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke="#FFFFFF" strokeWidth={2} />
                {/* Larger invisible hit area; the browser shows the title on hover. */}
                <circle cx={x(i)} cy={y(v)} r={11} fill="transparent">
                  <title>{`${s.name}, day ${i + 1}: ${v} ${unit}`}</title>
                </circle>
              </g>
            ))}
          </g>
        ))}
        {endLabels(series, y, days).map((l) => (
          <text key={l.name} x={x(days - 1) + 8} y={l.y + 4} fontSize={FONT} fill="#7E4015" fontWeight={600}>
            {l.text}
          </text>
        ))}
      </svg>
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-muted">Show as a table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="pr-3">Day</th>
                {series.map((s) => (
                  <th key={s.name} className="pr-3">
                    {s.name} ({unit})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: days }, (_, i) => (
                <tr key={i} className="border-t border-hairline">
                  <td className="pr-3">{i + 1}</td>
                  {series.map((s) => (
                    <td key={s.name} className="pr-3">
                      {s.values[i]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
