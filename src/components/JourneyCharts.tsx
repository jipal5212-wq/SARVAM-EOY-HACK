"use client";

import { useMemo, useState } from "react";
import { Award, Check, Copy, Download, Flame, TrendingUp, Zap } from "lucide-react";
import type { HeatmapDay, RatingPoint, TopicStat, WeeklyReportCard } from "@/lib/types";
import { useTheme } from "@/components/ThemeContext";
import { FcpIcon } from "./Nav";

interface JourneyChartsProps {
  ratingHistory: RatingPoint[];
  weakTopics: TopicStat[];
  heatmap: HeatmapDay[];
  weeklyReport: WeeklyReportCard;
  cfHandle?: string | null;
  cfRating?: number;
}

export function JourneyCharts({
  ratingHistory,
  weakTopics,
  heatmap,
  weeklyReport,
  cfHandle,
  cfRating,
}: JourneyChartsProps) {
  const { isLight } = useTheme();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredDay, setHoveredDay] = useState<HeatmapDay | null>(null);
  const [copied, setCopied] = useState(false);

  const ratingChart = useMemo(() => {
    const points = ratingHistory.slice(-24);
    if (points.length === 0) return null;
    const width = 560;
    const height = 190;
    const padX = 28;
    const padY = 22;
    const ratings = points.map((p) => p.rating);
    const minVal = Math.min(...ratings);
    const maxVal = Math.max(...ratings);
    const span = Math.max(maxVal - minVal, 100);
    const yMin = minVal - span * 0.15;
    const yMax = maxVal + span * 0.15;

    const coords = points.map((pt, idx) => {
      const x =
        points.length === 1
          ? width / 2
          : padX + (idx / (points.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.rating - yMin) / (yMax - yMin)) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(height - padY).toFixed(1)} Z`;
    const delta = points[points.length - 1].rating - points[0].rating;
    return { width, height, padX, padY, coords, linePath, areaPath, minVal, maxVal, delta };
  }, [ratingHistory]);

  const heatmapWeeks = useMemo(() => {
    const days = heatmap.slice(-91);
    const weeks: HeatmapDay[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7));
    }
    return weeks;
  }, [heatmap]);

  const activePoint =
    hoveredIdx !== null && ratingChart?.coords[hoveredIdx]
      ? ratingChart.coords[hoveredIdx]
      : ratingChart?.coords[ratingChart.coords.length - 1] ?? null;

  const topTopics = weakTopics.slice(0, 6);
  const maxWeakness = Math.max(...topTopics.map((t) => t.weaknessScore), 1);

  const summaryText = [
    `F*cp Weekly Summary (${weeklyReport.weekStart} to ${weeklyReport.weekEnd})`,
    cfHandle ? `Handle: ${cfHandle}${cfRating ? ` (${cfRating})` : ""}` : null,
    `Solved: ${weeklyReport.questsSolved}/${weeklyReport.questsAttempted}`,
    `Streak: ${weeklyReport.streakCurrent} days`,
    `Avg Time: ${weeklyReport.avgSolveMinutes !== null ? `${weeklyReport.avgSolveMinutes} min` : "N/A"}`,
    `Hints Used: ${weeklyReport.totalHints}`,
    `Early Bonus Badges: ${weeklyReport.bonusBadges}`,
    weeklyReport.topTag ? `Focus Tag: ${weeklyReport.topTag}` : null,
    `Note: ${weeklyReport.verdict}`,
  ]
    .filter(Boolean)
    .join("\n");

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadCard = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = isLight
      ? {
          bg: "#FAF9F5",
          surface: "#FFFFFF",
          border: "#E5E1D7",
          text: "#1D1C19",
          muted: "#6B675E",
          accent: "#C96442",
          success: "#2F7A4D",
          warn: "#9E6A18",
        }
      : {
          bg: "#191816",
          surface: "#22211E",
          border: "#35332E",
          text: "#ECEAE2",
          muted: "#A39E92",
          accent: "#D97757",
          success: "#64B883",
          warn: "#D9A441",
        };

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, 960, 540);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 912, 492);

    ctx.fillStyle = palette.accent;
    ctx.font = "600 16px monospace";
    ctx.fillText("F*CP · WEEKLY SUMMARY", 64, 86);

    ctx.fillStyle = palette.text;
    ctx.font = "600 44px sans-serif";
    ctx.fillText(cfHandle ? `@${cfHandle}` : "Daily Practice", 64, 144);

    ctx.fillStyle = palette.muted;
    ctx.font = "400 18px monospace";
    ctx.fillText(`${weeklyReport.weekStart}  →  ${weeklyReport.weekEnd}`, 64, 178);

    const metrics = [
      { label: "STREAK", value: `${weeklyReport.streakCurrent}d`, color: palette.accent },
      { label: "SOLVED", value: `${weeklyReport.questsSolved}/${weeklyReport.questsAttempted}`, color: palette.success },
      { label: "AVG TIME", value: weeklyReport.avgSolveMinutes !== null ? `${weeklyReport.avgSolveMinutes}m` : "—", color: palette.text },
      { label: "HINTS", value: `${weeklyReport.totalHints}`, color: palette.warn },
    ];

    metrics.forEach((m, idx) => {
      const bx = 64 + idx * 212;
      const by = 224;
      ctx.fillStyle = palette.surface;
      ctx.fillRect(bx, by, 196, 128);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, 196, 128);
      ctx.fillStyle = palette.muted;
      ctx.font = "600 13px monospace";
      ctx.fillText(m.label, bx + 20, by + 38);
      ctx.fillStyle = m.color;
      ctx.font = "600 40px monospace";
      ctx.fillText(m.value, bx + 20, by + 92);
    });

    ctx.fillStyle = palette.surface;
    ctx.fillRect(64, 384, 832, 92);
    ctx.strokeStyle = palette.border;
    ctx.strokeRect(64, 384, 832, 92);
    ctx.fillStyle = palette.accent;
    ctx.font = "600 13px monospace";
    ctx.fillText(`FOCUS TAG: ${(weeklyReport.topTag ?? "GETTING STARTED").toUpperCase()}`, 88, 418);
    ctx.fillStyle = palette.text;
    ctx.font = "500 22px sans-serif";
    ctx.fillText(weeklyReport.verdict, 88, 452);

    const link = document.createElement("a");
    link.download = `fcp-weekly-${weeklyReport.weekEnd}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="ed-card rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                <TrendingUp className="h-4 w-4 text-[var(--accent)]" />
                Rating history
              </h3>
              <p className="font-mono text-xs text-[var(--text-muted)]">Official Codeforces contest curve</p>
            </div>
            {ratingChart && (
              <div className="text-right">
                <div className="font-mono text-lg font-semibold text-[var(--text)]">
                  {activePoint?.rating ?? cfRating ?? 0}
                </div>
                <div
                  className={`font-mono text-xs font-medium ${
                    ratingChart.delta >= 0 ? "text-[var(--success)]" : "text-[var(--danger)]"
                  }`}
                >
                  {ratingChart.delta >= 0 ? `+${ratingChart.delta}` : ratingChart.delta} window
                </div>
              </div>
            )}
          </div>

          {ratingChart ? (
            <div>
              <svg
                viewBox={`0 0 ${ratingChart.width} ${ratingChart.height}`}
                className="h-48 w-full overflow-visible"
              >
                {[0.25, 0.5, 0.75].map((ratio) => {
                  const y = ratingChart.padY + ratio * (ratingChart.height - ratingChart.padY * 2);
                  return (
                    <line
                      key={ratio}
                      x1={ratingChart.padX}
                      x2={ratingChart.width - ratingChart.padX}
                      y1={y}
                      y2={y}
                      stroke="var(--border)"
                      strokeDasharray="4 4"
                    />
                  );
                })}
                <path d={ratingChart.areaPath} fill="var(--accent)" fillOpacity="0.09" />
                <path
                  d={ratingChart.linePath}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {ratingChart.coords.map((pt, idx) => {
                  const isActive =
                    hoveredIdx === idx ||
                    (hoveredIdx === null && idx === ratingChart.coords.length - 1);
                  return (
                    <g
                      key={`${pt.date}-${idx}`}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    >
                      <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 4.8 : 2.8}
                        fill={isActive ? "var(--accent)" : "var(--surface)"}
                        stroke="var(--accent)"
                        strokeWidth="2"
                      />
                    </g>
                  );
                })}
              </svg>
              <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-2 font-mono text-[11px] text-[var(--text-muted)]">
                <span>
                  {activePoint?.date}
                  {activePoint?.contestName ? ` · ${activePoint.contestName.slice(0, 34)}` : ""}
                </span>
                <span>
                  min {ratingChart.minVal} / max {ratingChart.maxVal}
                </span>
              </div>
            </div>
          ) : (
            <div className="ed-subtle flex h-48 flex-col items-center justify-center rounded-xl border-dashed px-4 text-center">
              <p className="text-sm font-medium text-[var(--text)]">No rated contests yet</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Current rating: {cfRating ?? "Unrated"}. Join a Codeforces round to start your chart.
              </p>
            </div>
          )}
        </section>

        <section className="ed-card rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                <Zap className="h-4 w-4 text-[var(--warn)]" />
                Topics to practice
              </h3>
              <p className="font-mono text-xs text-[var(--text-muted)]">Sorted by misses, hints, and solve time</p>
            </div>
          </div>

          {topTopics.length > 0 ? (
            <div className="space-y-3.5">
              {topTopics.map((topic) => {
                const widthPct = Math.max(8, Math.round((topic.weaknessScore / maxWeakness) * 100));
                const barBg =
                  widthPct >= 75
                    ? "var(--danger)"
                    : widthPct >= 45
                    ? "var(--warn)"
                    : "var(--accent)";
                return (
                  <div key={topic.tag}>
                    <div className="mb-1 flex items-center justify-between font-mono text-xs">
                      <span className="font-medium text-[var(--text)]">{topic.tag}</span>
                      <span className="text-[var(--text-muted)]">
                        {topic.solved}/{topic.attempts} AC
                        {topic.avgMinutes !== null ? ` · ${topic.avgMinutes}m` : ""}
                        {topic.avgHints > 0 ? ` · ${topic.avgHints} hints` : ""}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)] border border-[var(--border)]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${widthPct}%`, backgroundColor: barBg }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ed-subtle flex h-48 flex-col items-center justify-center rounded-xl border-dashed px-4 text-center">
              <p className="text-sm font-medium text-[var(--text)]">No topic history yet</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Finish a few daily problems to see which tags take longer.
              </p>
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="ed-card rounded-2xl p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                <Flame className="h-4 w-4 text-[var(--success)]" />
                90-day activity
              </h3>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {hoveredDay
                  ? `${hoveredDay.day}: ${hoveredDay.count} problem(s)${hoveredDay.solved ? " · solved" : ""}`
                  : "Hover a square to see that day's activity"}
              </p>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--text-soft)]">
              <span>Less</span>
              <span className="h-3 w-3 rounded-[3px] border border-[var(--border)] bg-[var(--surface-subtle)]" />
              <span className="h-3 w-3 rounded-[3px] border border-[var(--warn)] bg-[var(--warn-soft)]" />
              <span
                className="h-3 w-3 rounded-[3px] border border-[var(--success)]"
                style={{ backgroundColor: "var(--success)", opacity: 0.55 }}
              />
              <span
                className="h-3 w-3 rounded-[3px] border border-[var(--success)]"
                style={{ backgroundColor: "var(--success)" }}
              />
              <span>More</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5">
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1.5">
                  {week.map((day) => {
                    let tileClass = "border-[var(--border)] bg-[var(--surface-subtle)]";
                    let tileStyle: { backgroundColor?: string; opacity?: number } | undefined;
                    if (day.solved && day.count >= 2) {
                      tileClass = "border-[var(--success)]";
                      tileStyle = { backgroundColor: "var(--success)" };
                    } else if (day.solved) {
                      tileClass = "border-[var(--success)]";
                      tileStyle = { backgroundColor: "var(--success)", opacity: 0.6 };
                    } else if (day.count > 0) {
                      tileClass = "border-[var(--warn)] bg-[var(--warn-soft)]";
                    }
                    return (
                      <button
                        key={day.day}
                        type="button"
                        onMouseEnter={() => setHoveredDay(day)}
                        onMouseLeave={() => setHoveredDay(null)}
                        title={`${day.day}: ${day.count} problem(s)`}
                        style={tileStyle}
                        className={`h-4 w-4 rounded-[4px] border transition hover:scale-110 ${tileClass}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-card rounded-2xl p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FcpIcon className="h-8 w-8" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--text)]">Weekly summary</h3>
                <p className="font-mono text-[10px] text-[var(--text-muted)]">
                  {weeklyReport.weekStart} → {weeklyReport.weekEnd}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--success)]">
              <Award className="h-3 w-3" />
              {weeklyReport.bonusBadges} early
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
            <div className="ed-subtle rounded-xl p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-soft)]">Streak</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-[var(--accent)]">
                {weeklyReport.streakCurrent}d
              </div>
            </div>
            <div className="ed-subtle rounded-xl p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-soft)]">Solved</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-[var(--success)]">
                {weeklyReport.questsSolved}
                <span className="text-xs text-[var(--text-soft)]">/{weeklyReport.questsAttempted}</span>
              </div>
            </div>
            <div className="ed-subtle rounded-xl p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-soft)]">Avg time</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-[var(--text)]">
                {weeklyReport.avgSolveMinutes !== null ? `${weeklyReport.avgSolveMinutes}m` : "—"}
              </div>
            </div>
            <div className="ed-subtle rounded-xl p-3">
              <div className="font-mono text-[10px] uppercase text-[var(--text-soft)]">Hints</div>
              <div className="mt-0.5 font-mono text-xl font-semibold text-[var(--warn)]">
                {weeklyReport.totalHints}
              </div>
            </div>
          </div>

          <div className="ed-subtle mt-3 rounded-xl p-3">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase text-[var(--text-soft)]">
              <span>Note</span>
              <span className="text-[var(--accent)]">{weeklyReport.topTag ?? "getting started"}</span>
            </div>
            <p className="mt-1 text-xs font-medium text-[var(--text)]">{weeklyReport.verdict}</p>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="ed-card flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text)] transition hover:border-[var(--border-strong)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--success)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Copied" : "Copy text"}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCard}
              className="ed-btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save image</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
