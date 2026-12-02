import React from 'react';
import { Filter, RotateCcw, Search } from 'lucide-react';
import type { GlobalFilters, Unit } from '../shared/types.ts';

interface FilterBarProps {
  filters: GlobalFilters;
  units: Unit[];
  categories: string[];
  onChange: (next: GlobalFilters) => void;
  onReset: () => void;
  showExpenseFilter?: boolean;
  showStatusFilter?: boolean;
}

const EXPENSE_CATEGORIES = ['TODAS', 'Preventiva', 'Corretiva', 'Peças', 'Lubrificantes', 'Pneus', 'Outros'];
const PREVENTIVE_STATUSES = ['TODOS', 'Vencida', 'Alerta Próximo', 'Em Dia'];
const YEARS = [2022, 2023, 2024, 2025, 2026];
const MONTHS = [
  { v: 1, l: 'Jan' },
  { v: 2, l: 'Fev' },
  { v: 3, l: 'Mar' },
  { v: 4, l: 'Abr' },
  { v: 5, l: 'Mai' },
  { v: 6, l: 'Jun' },
  { v: 7, l: 'Jul' },
  { v: 8, l: 'Ago' },
  { v: 9, l: 'Set' },
  { v: 10, l: 'Out' },
  { v: 11, l: 'Nov' },
  { v: 12, l: 'Dez' },
];

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  units,
  categories,
  onChange,
  onReset,
  showExpenseFilter = true,
  showStatusFilter = true,
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <Filter className="w-3.5 h-3.5 text-blue-700" />
          <span>Filtros Combinados</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Limpar filtros</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Buscar por placa, modelo ou ID..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          value={filters.unidade}
          onChange={(e) => onChange({ ...filters, unidade: e.target.value })}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          aria-label="Filtrar por unidade"
        >
          <option value="TODAS">Unidade: Todas</option>
          {units.map((u) => (
            <option key={u.codigo} value={u.codigo}>
              Unidade: {u.codigo}
            </option>
          ))}
        </select>

        <select
          value={filters.categoriaVeiculo}
          onChange={(e) => onChange({ ...filters, categoriaVeiculo: e.target.value })}
          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          aria-label="Filtrar por categoria do veículo"
        >
          <option value="TODAS">Categoria Veículo: Todas</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        {showStatusFilter && (
          <select
            value={filters.statusPreventiva}
            onChange={(e) => onChange({ ...filters, statusPreventiva: e.target.value })}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            aria-label="Filtrar por status preventivo"
          >
            {PREVENTIVE_STATUSES.map((s) => (
              <option key={s} value={s}>
                Status: {s === 'TODOS' ? 'Todos' : s}
              </option>
            ))}
          </select>
        )}

        {showExpenseFilter && (
          <select
            value={filters.categoriaDespesa}
            onChange={(e) => onChange({ ...filters, categoriaDespesa: e.target.value })}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            aria-label="Filtrar por categoria de despesa"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                Despesa: {c === 'TODAS' ? 'Todas' : c}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
        <span className="text-slate-500 font-medium">Período Financeiro:</span>
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">De</span>
          <select
            value={filters.mesInicio}
            onChange={(e) => onChange({ ...filters, mesInicio: Number(e.target.value) })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          >
            {MONTHS.map((m) => (
              <option key={m.v} value={m.v}>
                {m.l}
              </option>
            ))}
          </select>
          <select
            value={filters.anoInicio}
            onChange={(e) => onChange({ ...filters, anoInicio: Number(e.target.value) })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">Até</span>
          <select
            value={filters.mesFim}
            onChange={(e) => onChange({ ...filters, mesFim: Number(e.target.value) })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          >
            {MONTHS.map((m) => (
              <option key={m.v} value={m.v}>
                {m.l}
              </option>
            ))}
          </select>
          <select
            value={filters.anoFim}
            onChange={(e) => onChange({ ...filters, anoFim: Number(e.target.value) })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <span className="text-slate-500">Data exata:</span>
          <input
            type="date"
            value={filters.dataInicio}
            onChange={(e) => onChange({ ...filters, dataInicio: e.target.value })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          />
          <span className="text-slate-400">–</span>
          <input
            type="date"
            value={filters.dataFim}
            onChange={(e) => onChange({ ...filters, dataFim: e.target.value })}
            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono-num"
          />
        </div>
      </div>
    </div>
  );
};
