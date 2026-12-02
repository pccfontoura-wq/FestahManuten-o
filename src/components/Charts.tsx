import React, { useState } from 'react';
import { formatBrl, formatKm } from '../shared/maintenanceEngine.ts';

export interface MonthlyPoint {
  label: string;
  valor: number;
}

export const MonthlyTrendChart: React.FC<{
  data: MonthlyPoint[];
  budgetLine?: number;
}> = ({ data, budgetLine }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-500">
        Nenhum dado financeiro para o período selecionado.
      </div>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.valor), budgetLine || 0, 1000);
  const width = 720;
  const height = 220;
  const padL = 62;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const barW = Math.max(6, Math.min(28, plotW / data.length - 4));

  const yFor = (val: number) => padT + plotH - (val / maxVal) * plotH;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = maxVal * t;
          const y = yFor(val);
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#e2e8f0" strokeWidth={1} />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono-num"
              >
                {val >= 1000 ? `${Math.round(val / 1000)}k` : Math.round(val)}
              </text>
            </g>
          );
        })}

        {budgetLine && budgetLine > 0 && (
          <g>
            <line
              x1={padL}
              x2={width - padR}
              y1={yFor(budgetLine)}
              y2={yFor(budgetLine)}
              stroke="#dc2626"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <text
              x={width - padR}
              y={yFor(budgetLine) - 5}
              textAnchor="end"
              className="fill-red-600 text-[10px] font-semibold"
            >
              Teto Orçamento: {formatBrl(budgetLine)}
            </text>
          </g>
        )}

        {data.map((d, idx) => {
          const xCenter = padL + ((idx + 0.5) / data.length) * plotW;
          const x = xCenter - barW / 2;
          const barH = (d.valor / maxVal) * plotH;
          const y = padT + plotH - barH;
          const overBudget = Boolean(budgetLine && budgetLine > 0 && d.valor > budgetLine);
          const isHovered = hoveredIdx === idx;
          const showLabel = data.length <= 14 || idx % Math.ceil(data.length / 10) === 0;

          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(2, barH)}
                rx={3}
                fill={overBudget ? '#dc2626' : isHovered ? '#1e40af' : '#2563eb'}
                opacity={hoveredIdx !== null && !isHovered ? 0.65 : 1}
              />
              {showLabel && (
                <text
                  x={xCenter}
                  y={height - 12}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono-num"
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && data[hoveredIdx] && (
        <div className="mt-1 flex items-center justify-between text-xs bg-slate-900 text-white px-3 py-1.5 rounded-lg">
          <span className="font-mono-num">{data[hoveredIdx].label}</span>
          <span className="font-mono-num font-semibold">{formatBrl(data[hoveredIdx].valor)}</span>
        </div>
      )}
    </div>
  );
};

export interface UnitBudgetPoint {
  unidade: string;
  gasto: number;
  orcamento: number;
  alertaPct: number;
}

export const UnitBudgetChart: React.FC<{ data: UnitBudgetPoint[] }> = ({ data }) => {
  if (data.length === 0) {
    return <div className="text-xs text-slate-500 py-8 text-center">Sem dados por unidade.</div>;
  }
  const maxVal = Math.max(...data.flatMap((d) => [d.gasto, d.orcamento]), 1000);

  return (
    <div className="space-y-4">
      {data.map((d) => {
        const pct = d.orcamento > 0 ? (d.gasto / d.orcamento) * 100 : 0;
        const barPct = Math.min(100, (d.gasto / maxVal) * 100);
        const budgetPct = Math.min(100, (d.orcamento / maxVal) * 100);
        const isExceeded = pct > 100;
        const isWarning = !isExceeded && pct >= d.alertaPct;

        return (
          <div key={d.unidade} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">{d.unidade}</span>
                <span className="text-slate-400">·</span>
                <span
                  className={`font-medium ${
                    isExceeded
                      ? 'text-red-600'
                      : isWarning
                        ? 'text-amber-600'
                        : 'text-emerald-700'
                  }`}
                >
                  {pct.toFixed(0)}% do orçamento
                </span>
              </div>
              <div className="font-mono-num text-slate-700">
                <span className="font-semibold text-slate-900">{formatBrl(d.gasto)}</span>
                <span className="text-slate-400"> / {formatBrl(d.orcamento)}</span>
              </div>
            </div>

            <div className="relative h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isExceeded ? 'bg-red-600' : isWarning ? 'bg-amber-500' : 'bg-blue-600'
                }`}
                style={{ width: `${barPct}%` }}
              />
              {d.orcamento > 0 && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/60"
                  style={{ left: `${budgetPct}%` }}
                  title={`Teto: ${formatBrl(d.orcamento)}`}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const CategoryBreakdownChart: React.FC<{
  data: Array<{ categoria: string; valor: number }>;
}> = ({ data }) => {
  const total = data.reduce((s, d) => s + d.valor, 0);
  if (total === 0) {
    return (
      <div className="text-xs text-slate-500 py-8 text-center">
        Nenhuma despesa registrada neste recorte.
      </div>
    );
  }

  const colors = ['#2563eb', '#0f172a', '#d97706', '#059669', '#dc2626', '#64748b'];

  return (
    <div className="space-y-3">
      {data.map((d, idx) => {
        const pct = (d.valor / total) * 100;
        return (
          <div key={d.categoria} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{d.categoria}</span>
              <span className="font-mono-num text-slate-900 font-semibold">
                {formatBrl(d.valor)} <span className="text-slate-400 font-normal">({pct.toFixed(1)}%)</span>
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: colors[idx % colors.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const KmEvolutionChart: React.FC<{
  vehicles: Array<{
    placa: string;
    marcaModelo: string;
    km2023: number;
    km2024: number;
    km2025: number;
  }>;
}> = ({ vehicles }) => {
  const active = vehicles
    .filter((v) => v.km2023 + v.km2024 + v.km2025 > 0)
    .sort((a, b) => b.km2025 - a.km2025)
    .slice(0, 8);

  if (active.length === 0) {
    return (
      <div className="text-xs text-slate-500 py-8 text-center">
        Sem histórico de KM rodado para os veículos filtrados.
      </div>
    );
  }

  const maxKm = Math.max(...active.flatMap((v) => [v.km2023, v.km2024, v.km2025]), 1);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" /> 2023
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" /> 2024
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" /> 2025
        </span>
      </div>

      <div className="space-y-2.5">
        {active.map((v) => (
          <div key={v.placa} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className="col-span-3 truncate">
              <span className="font-mono-num font-semibold text-slate-900">{v.placa}</span>
            </div>
            <div className="col-span-6 space-y-1">
              <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                <div className="h-full bg-slate-400" style={{ width: `${(v.km2023 / maxKm) * 100}%` }} />
              </div>
              <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                <div className="h-full bg-blue-400" style={{ width: `${(v.km2024 / maxKm) * 100}%` }} />
              </div>
              <div className="h-1.5 bg-slate-100 rounded overflow-hidden">
                <div className="h-full bg-blue-700" style={{ width: `${(v.km2025 / maxKm) * 100}%` }} />
              </div>
            </div>
            <div className="col-span-3 text-right font-mono-num text-[11px] text-slate-700">
              {formatKm(v.km2025)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
