import { GFR_CATEGORIES, formatDate, type EgfrPoint } from "@kidney/rules";

/**
 * eGFR over time, drawn as SVG with the KDIGO G bands shaded behind the line. Hand-drawn rather
 * than a chart library: it is one small chart, and this keeps it free of inline styles (the app's
 * Content-Security-Policy allows none) and easy to make accessible. Each point links to its row
 * in the results table, which is also the chart's text alternative.
 */

const WIDTH = 640;
const HEIGHT = 260;
const MARGIN = { top: 12, right: 48, bottom: 28, left: 40 };
const PLOT_W = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const DAY = 24 * 60 * 60 * 1000;

export function EgfrChart({ points }: { points: readonly EgfrPoint[] }) {
  if (points.length === 0) {
    return (
      <section className="panel" aria-labelledby="trend-heading">
        <h2 id="trend-heading">Kidney function trend</h2>
        <p className="empty">No eGFR or creatinine results to chart.</p>
      </section>
    );
  }

  const times = points.map((p) => Date.parse(p.date));
  // One result (or all on one day): widen the axis so the point sits in the middle.
  const start = Math.min(...times) - (times.length === 1 ? 30 * DAY : 0);
  const end = Math.max(...times) + (times.length === 1 ? 30 * DAY : 0);
  const yMax = Math.max(120, Math.ceil((Math.max(...points.map((p) => p.value)) + 10) / 10) * 10);
  const x = (t: number) => MARGIN.left + (end === start ? PLOT_W / 2 : ((t - start) / (end - start)) * PLOT_W);
  const y = (v: number) => MARGIN.top + PLOT_H - (Math.min(v, yMax) / yMax) * PLOT_H;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const calculated = points.some((p) => p.source === "calculated");
  const description =
    points.length === 1
      ? `One eGFR: ${Math.round(first.value)} on ${formatDate(first.date)}.`
      : `${points.length} eGFR values, from ${Math.round(first.value)} on ${formatDate(first.date)} to ${Math.round(last.value)} on ${formatDate(last.date)}.`;

  // Bands from the KDIGO table: each runs from its minimum up to the next category's.
  const bands = GFR_CATEGORIES.map((c, i) => ({
    ...c,
    top: i === 0 ? yMax : GFR_CATEGORIES[i - 1]!.min,
  }));
  const xTicks = times.length === 1 ? [times[0]!] : [start, start + (end - start) / 2, end];

  return (
    <section className="panel" aria-labelledby="trend-heading">
      <h2 id="trend-heading">Kidney function trend</h2>
      <figure className="egfr-chart">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-labelledby="egfr-chart-title" aria-describedby="egfr-chart-desc">
          <title id="egfr-chart-title">eGFR over time, with CKD stage bands</title>
          <desc id="egfr-chart-desc">{description}</desc>
          {bands.map((b) => (
            <g key={b.category} className={`band band-${b.category}`}>
              <rect x={MARGIN.left} y={y(b.top)} width={PLOT_W} height={y(b.min) - y(b.top)} />
              <text x={WIDTH - MARGIN.right + 6} y={(y(b.min) + y(b.top)) / 2} dominantBaseline="middle">{b.category}</text>
            </g>
          ))}
          {[15, 30, 45, 60, 90].map((v) => (
            <text key={v} className="tick" x={MARGIN.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{v}</text>
          ))}
          {xTicks.map((t, i) => (
            <text
              key={t}
              className="tick"
              x={x(t)}
              y={HEIGHT - 8}
              textAnchor={xTicks.length === 1 ? "middle" : i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
            >
              {formatDate(new Date(t).toISOString())}
            </text>
          ))}
          <polyline className="line" points={points.map((p, i) => `${x(times[i]!)},${y(p.value)}`).join(" ")} />
          {points.map((p, i) => {
            const label = `eGFR ${Math.round(p.value)} on ${formatDate(p.date)}${p.source === "calculated" ? ", calculated from creatinine" : ""}`;
            const dot = <circle className={`point ${p.source}`} cx={x(times[i]!)} cy={y(p.value)} r={5}><title>{label}</title></circle>;
            return p.observationId ? <a key={`${p.date}-${i}`} href={`#lab-${p.observationId}`} aria-label={label}>{dot}</a> : <g key={`${p.date}-${i}`}>{dot}</g>;
          })}
        </svg>
        <figcaption>
          eGFR in mL/min/1.73m². Shaded bands are the KDIGO GFR categories.
          {calculated && " Hollow points are calculated from creatinine with the CKD-EPI 2021 equation (race-free), because the lab did not report an eGFR."}
        </figcaption>
      </figure>
    </section>
  );
}
