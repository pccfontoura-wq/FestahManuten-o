import React, { useMemo, useState } from 'react';
import { AlertTriangle, DollarSign, Plus, Save } from 'lucide-react';
import { formatBrl, formatPlateDisplay } from '../shared/maintenanceEngine.ts';
import type {
  ExpenseCategory,
  MonthlyFinancialRecord,
  SectorBudget,
  Unit,
  UserRole,
  Vehicle,
} from '../shared/types.ts';
import {
  CategoryBreakdownChart,
  MonthlyTrendChart,
  UnitBudgetChart,
} from './Charts.tsx';

interface FinancialDashboardProps {
  vehicles: Vehicle[];
  financialRecords: MonthlyFinancialRecord[];
  units: Unit[];
  budgets: SectorBudget[];
  userRole: UserRole;
  userUnit: string;
  onAddFinancialRecord: (payload: {
    placa: string;
    competencia: string;
    valor: number;
    categoriaDespesa: ExpenseCategory;
    descricao: string;
  }) => Promise<void>;
  onSaveBudget: (budget: SectorBudget) => Promise<void>;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Preventiva',
  'Corretiva',
  'Peças',
  'Lubrificantes',
  'Pneus',
  'Outros',
];

export const FinancialDashboard: React.FC<FinancialDashboardProps> = ({
  vehicles,
  financialRecords,
  units,
  budgets,
  userRole,
  userUnit,
  onAddFinancialRecord,
  onSaveBudget,
}) => {
  const isAdmin = userRole === 'Admin';
  const canAddExpense = userRole !== 'Colaborador';

  const writableVehicles = useMemo(() => {
    if (isAdmin) return vehicles;
    if (userRole === 'Usuário Padrão') {
      return vehicles.filter((v) => v.unidadeCodigo === userUnit);
    }
    return [];
  }, [vehicles, isAdmin, userRole, userUnit]);

  const [showAddForm, setShowAddForm] = useState(false);
  const [placa, setPlaca] = useState(writableVehicles[0]?.placa || vehicles[0]?.placa || '');
  const [competencia, setCompetencia] = useState(new Date().toISOString().slice(0, 7));
  const [categoriaDespesa, setCategoriaDespesa] = useState<ExpenseCategory>('Corretiva');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);

  const [editingBudgetUnit, setEditingBudgetUnit] = useState<string | null>(null);
  const [budgetLimitDraft, setBudgetLimitDraft] = useState('');
  const [budgetAlertDraft, setBudgetAlertDraft] = useState('80');

  const totalSpent = useMemo(
    () => financialRecords.reduce((s, r) => s + r.valor, 0),
    [financialRecords]
  );

  const monthlySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of financialRecords) {
      map.set(r.competencia, (map.get(r.competencia) || 0) + r.valor);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-24)
      .map(([label, val]) => ({ label, valor: val }));
  }, [financialRecords]);

  const latestCompetencia = useMemo(() => {
    if (financialRecords.length === 0) return new Date().toISOString().slice(0, 7);
    return financialRecords
      .map((f) => f.competencia)
      .sort()
      .pop()!;
  }, [financialRecords]);

  const unitBudgetComparison = useMemo(() => {
    return units.map((u) => {
      const budget = budgets.find(
        (b) => b.unidadeCodigo === u.codigo && b.categoriaDespesa === 'TODAS'
      );
      const orcamento = budget ? budget.limiteMensal : u.orcamentoMensal;
      const alertaPct = budget ? budget.alertaPct : u.alertaPercentual;
      const gasto = financialRecords
        .filter((f) => f.unidadeCodigo === u.codigo && f.competencia === latestCompetencia)
        .reduce((s, r) => s + r.valor, 0);
      return {
        unidade: u.codigo,
        gasto,
        orcamento,
        alertaPct,
        budgetObj: budget || {
          id: `budget-${u.codigo}-TODAS`,
          unidadeCodigo: u.codigo,
          categoriaDespesa: 'TODAS' as const,
          limiteMensal: orcamento,
          alertaPct,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, [units, budgets, financialRecords, latestCompetencia]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of financialRecords) {
      map.set(r.categoriaDespesa, (map.get(r.categoriaDespesa) || 0) + r.valor);
    }
    return Array.from(map.entries())
      .map(([categoria, v]) => ({ categoria, valor: v }))
      .sort((a, b) => b.valor - a.valor);
  }, [financialRecords]);

  const topVehiclesByCost = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of financialRecords) {
      map.set(r.placa, (map.get(r.placa) || 0) + r.valor);
    }
    return vehicles
      .map((v) => ({
        vehicle: v,
        totalPeriodo: map.get(v.placa) || 0,
      }))
      .sort((a, b) => b.totalPeriodo - a.totalPeriodo);
  }, [vehicles, financialRecords]);

  const totalBudgetSum = unitBudgetComparison.reduce((s, u) => s + u.orcamento, 0);
  const exceededUnitsCount = unitBudgetComparison.filter(
    (u) => u.orcamento > 0 && (u.gasto / u.orcamento) * 100 >= u.alertaPct
  ).length;

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExpense(true);
    try {
      await onAddFinancialRecord({
        placa: placa || writableVehicles[0]?.placa,
        competencia,
        valor: Number(valor || 0),
        categoriaDespesa,
        descricao,
      });
      setValor('');
      setDescricao('');
      setShowAddForm(false);
    } finally {
      setSavingExpense(false);
    }
  };

  const handleSaveUnitBudget = async (unitCode: string) => {
    const current = unitBudgetComparison.find((u) => u.unidade === unitCode);
    if (!current) return;
    await onSaveBudget({
      ...current.budgetObj,
      limiteMensal: Number(budgetLimitDraft) || 0,
      alertaPct: Number(budgetAlertDraft) || 80,
    });
    setEditingBudgetUnit(null);
  };

  return (
    <div className="space-y-6">
      {/* Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Gasto Total no Período</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {formatBrl(totalSpent)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Orçamento Mensal Consolidado</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {formatBrl(totalBudgetSum)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Competência de Referência</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {latestCompetencia}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Setores em Alerta / Excesso</p>
          <p
            className={`font-mono-num text-2xl font-bold mt-1 flex items-center gap-2 ${
              exceededUnitsCount > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {exceededUnitsCount > 0 && <AlertTriangle className="w-5 h-5" />}
            <span>{exceededUnitsCount}</span>
          </p>
        </div>
      </div>

      {/* Add Expense Action & Form */}
      {canAddExpense && writableVehicles.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-blue-700" />
              <span className="text-xs font-bold text-slate-900">
                Lançamento de Despesas por Veículo e Categoria
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'Fechar Formulário' : 'Lançar Despesa'}</span>
            </button>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddExpense}
              className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Veículo</label>
                <select
                  value={placa || writableVehicles[0]?.placa}
                  onChange={(e) => setPlaca(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {writableVehicles.map((v) => (
                    <option key={v.placa} value={v.placa}>
                      {formatPlateDisplay(v.placa)} · {v.unidadeCodigo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Competência (Mês)
                </label>
                <input
                  type="month"
                  required
                  value={competencia}
                  onChange={(e) => setCompetencia(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Categoria</label>
                <select
                  value={categoriaDespesa}
                  onChange={(e) => setCategoriaDespesa(e.target.value as ExpenseCategory)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Valor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-2.5 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Descrição</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: Troca de pneus"
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={savingExpense}
                    className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 cursor-pointer"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Comparative Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Evolução Mensal de Gastos vs Teto Consolidado
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Últimas 24 competências filtradas com linha de referência orçamentária.
          </p>
          <MonthlyTrendChart data={monthlySeries} budgetLine={totalBudgetSum} />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Orçamento Mensal por Unidade ({latestCompetencia})
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Comparativo entre gasto real e limite mensal configurado por setor.
          </p>
          <UnitBudgetChart data={unitBudgetComparison} />

          {isAdmin && (
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                Configurar Teto Orçamentário (Admin)
              </p>
              <div className="flex flex-wrap gap-2">
                {unitBudgetComparison.map((u) => (
                  <button
                    key={u.unidade}
                    type="button"
                    onClick={() => {
                      setEditingBudgetUnit(u.unidade);
                      setBudgetLimitDraft(String(u.orcamento));
                      setBudgetAlertDraft(String(u.alertaPct));
                    }}
                    className="px-2.5 py-1 text-xs border border-slate-200 hover:border-blue-400 rounded-md text-slate-700 cursor-pointer"
                  >
                    Ajustar {u.unidade}: {formatBrl(u.orcamento)}
                  </button>
                ))}
              </div>

              {editingBudgetUnit && (
                <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-end gap-2 text-xs">
                  <div>
                    <span className="block text-[10px] text-slate-500">Unidade</span>
                    <span className="font-bold text-slate-900">{editingBudgetUnit}</span>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Limite Mensal (R$)</label>
                    <input
                      type="number"
                      value={budgetLimitDraft}
                      onChange={(e) => setBudgetLimitDraft(e.target.value)}
                      className="w-28 px-2 py-1 border border-slate-300 rounded font-mono-num bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Alerta (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={budgetAlertDraft}
                      onChange={(e) => setBudgetAlertDraft(e.target.value)}
                      className="w-16 px-2 py-1 border border-slate-300 rounded font-mono-num bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveUnitBudget(editingBudgetUnit)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-700 text-white font-semibold rounded cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Category Breakdown & Vehicle Cost Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Gastos por Categoria de Despesa
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Distribuição por Preventiva, Corretiva, Peças, Lubrificantes, Pneus e Outros.
          </p>
          <CategoryBreakdownChart data={categoryBreakdown} />
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Ranking Financeiro por Veículo e Custo/KM
            </h3>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Placa</th>
                  <th className="py-2.5 px-4">Unidade</th>
                  <th className="py-2.5 px-4">Modelo</th>
                  <th className="py-2.5 px-4 text-right">Custo/KM CSV</th>
                  <th className="py-2.5 px-4 text-right">Total no Período</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {topVehiclesByCost.map(({ vehicle, totalPeriodo }) => (
                  <tr key={vehicle.placa} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">
                      {formatPlateDisplay(vehicle.placa)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{vehicle.unidadeCodigo}</td>
                    <td className="py-2.5 px-4 text-slate-800">{vehicle.marcaModelo}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">
                      {formatBrl(vehicle.custoPorKmResumo)}/km
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                      {formatBrl(totalPeriodo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
