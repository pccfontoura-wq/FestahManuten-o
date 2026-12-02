import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Gauge,
  Plus,
  Wrench,
} from 'lucide-react';
import {
  formatKm,
  formatPlateDisplay,
  getOverallVehiclePreventiveStatus,
} from '../shared/maintenanceEngine.ts';
import type {
  MonthlyFinancialRecord,
  PreventiveRule,
  Unit,
  UserRole,
  Vehicle,
} from '../shared/types.ts';
import { KmEvolutionChart, MonthlyTrendChart } from './Charts.tsx';

interface OperationalDashboardProps {
  vehicles: Vehicle[];
  allVehiclesCount: number;
  rules: PreventiveRule[];
  financialRecords: MonthlyFinancialRecord[];
  units: Unit[];
  userRole: UserRole;
  userUnit: string;
  onSelectVehicle: (v: Vehicle) => void;
  onOpenOdometer: (v: Vehicle) => void;
  onOpenMaintenance: (v: Vehicle) => void;
  onOpenNewVehicle?: () => void;
}

export const OperationalDashboard: React.FC<OperationalDashboardProps> = ({
  vehicles,
  allVehiclesCount,
  rules,
  financialRecords,
  units,
  userRole,
  userUnit,
  onSelectVehicle,
  onOpenOdometer,
  onOpenMaintenance,
  onOpenNewVehicle,
}) => {
  const enriched = useMemo(() => {
    return vehicles.map((v) => ({
      vehicle: v,
      preventive: getOverallVehiclePreventiveStatus(v, rules),
    }));
  }, [vehicles, rules]);

  const counts = useMemo(() => {
    let vencidas = 0;
    let proximas = 0;
    let emDia = 0;
    let totalKm = 0;
    for (const item of enriched) {
      totalKm += item.vehicle.kmAtual;
      if (item.preventive.worstStatus === 'Vencida') vencidas++;
      else if (item.preventive.worstStatus === 'Alerta Próximo') proximas++;
      else emDia++;
    }
    return { vencidas, proximas, emDia, totalKm };
  }, [enriched]);

  const unitBreakdown = useMemo(() => {
    return units.map((u) => {
      const unitItems = enriched.filter((e) => e.vehicle.unidadeCodigo === u.codigo);
      return {
        unidade: u.codigo,
        nome: u.nome,
        total: unitItems.length,
        vencidas: unitItems.filter((i) => i.preventive.worstStatus === 'Vencida').length,
        proximas: unitItems.filter((i) => i.preventive.worstStatus === 'Alerta Próximo').length,
        emDia: unitItems.filter((i) => i.preventive.worstStatus === 'Em Dia').length,
      };
    });
  }, [units, enriched]);

  const annualHistory = useMemo(() => {
    const byYear: Record<number, number> = { 2022: 0, 2023: 0, 2024: 0, 2025: 0, 2026: 0 };
    for (const r of financialRecords) {
      byYear[r.ano] = (byYear[r.ano] || 0) + r.valor;
    }
    return [2022, 2023, 2024, 2025, 2026].map((y) => ({
      label: String(y),
      valor: byYear[y] || 0,
    }));
  }, [financialRecords]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Frota Filtrada</p>
          <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            {vehicles.length}
            <span className="text-xs font-normal text-slate-400 ml-1">/ {allVehiclesCount}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-red-600 font-medium flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Preventivas Vencidas</span>
          </p>
          <p className="font-mono-num text-2xl font-bold text-red-700 mt-1">{counts.vencidas}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-amber-600 font-medium flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Alerta Próximo</span>
          </p>
          <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">{counts.proximas}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Em Dia</span>
          </p>
          <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">{counts.emDia}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">Hodômetro Acumulado</p>
          <p className="font-mono-num text-xl font-bold text-slate-900 mt-1">
            {formatKm(counts.totalKm)}
          </p>
        </div>
      </div>

      {/* Unit Operational Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {unitBreakdown.map((u) => (
          <div key={u.unidade} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="font-display text-sm font-bold text-slate-900">
                Unidade {u.unidade}
              </span>
              <span className="text-xs font-mono-num text-slate-500">{u.total} veículos</span>
            </div>
            <p className="text-xs text-slate-500 mb-3 truncate">{u.nome}</p>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono-num pt-2 border-t border-slate-100">
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">Vencidas</span>
                <span className="font-bold text-red-700">{u.vencidas}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">Próximas</span>
                <span className="font-bold text-amber-700">{u.proximas}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">Em Dia</span>
                <span className="font-bold text-emerald-700">{u.emDia}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Fleet Preventive Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Matriz Operacional da Frota & Ciclos Preventivos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cálculo automático de Próxima Preventiva, KM Restantes e Status por veículo.
            </p>
          </div>
          {userRole === 'Admin' && onOpenNewVehicle && (
            <button
              type="button"
              onClick={onOpenNewVehicle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Cadastrar Veículo</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Placa / ID</th>
                <th className="py-3 px-4">Unidade</th>
                <th className="py-3 px-4">Modelo & Categoria</th>
                <th className="py-3 px-4 text-right">KM Atual</th>
                <th className="py-3 px-4">Ciclo Crítico</th>
                <th className="py-3 px-4 text-right">Próx. Prev.</th>
                <th className="py-3 px-4 text-right">KM Restantes</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {enriched.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Nenhum veículo encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                enriched.map(({ vehicle, preventive }) => {
                  const canEdit =
                    userRole === 'Admin' ||
                    (userRole === 'Usuário Padrão' && userUnit === vehicle.unidadeCodigo);
                  const plan = preventive.primaryPlan;
                  const StatusIcon =
                    preventive.worstStatus === 'Vencida'
                      ? AlertTriangle
                      : preventive.worstStatus === 'Alerta Próximo'
                        ? Clock
                        : CheckCircle2;
                  const statusClass =
                    preventive.worstStatus === 'Vencida'
                      ? 'text-red-700'
                      : preventive.worstStatus === 'Alerta Próximo'
                        ? 'text-amber-700'
                        : 'text-emerald-700';

                  return (
                    <tr key={vehicle.placa} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono-num font-bold text-slate-900">
                          {formatPlateDisplay(vehicle.placa)}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                          {vehicle.codigoIdFrota}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-700">
                        {vehicle.unidadeCodigo}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{vehicle.marcaModelo}</div>
                        <div className="text-[11px] text-slate-500">
                          {vehicle.categoria}
                          {vehicle.combustivel ? ` · ${vehicle.combustivel}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                        {formatKm(vehicle.kmAtual)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {plan ? (
                          <div>
                            <span className="font-medium text-slate-900">
                              {plan.rule.tipoCodigo}
                            </span>
                            <span className="text-slate-400"> · </span>
                            <span className="font-mono-num text-[11px] text-slate-500">
                              {formatKm(plan.rule.intervaloKm)}
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                        {plan ? formatKm(plan.proximaPreventivaKm) : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-semibold ${
                          plan && plan.kmRestantes <= 0 ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {plan ? formatKm(plan.kmRestantes) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${statusClass}`}>
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{preventive.worstStatus}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenOdometer(vehicle)}
                                title="Atualizar KM"
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Gauge className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenMaintenance(vehicle)}
                                title="Registrar Manutenção"
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Wrench className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectVehicle(vehicle)}
                            title="Abrir Ficha Técnica"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Operational Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Evolução de Custos Anuais (2022–2026)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Consolidado financeiro considerando os filtros de veículo/unidade ativos.
          </p>
          <MonthlyTrendChart data={annualHistory} />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-900 mb-1">
            Evolução de Quilometragem Rodada (2023–2025)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Comparativo anual de rodagem extraído do resumo de frota.
          </p>
          <KmEvolutionChart
            vehicles={vehicles.map((v) => ({
              placa: v.placa,
              marcaModelo: v.marcaModelo,
              km2023: v.kmRodado2023,
              km2024: v.kmRodado2024,
              km2025: v.kmRodado2025,
            }))}
          />
        </div>
      </div>
    </div>
  );
};
