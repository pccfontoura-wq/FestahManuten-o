import React, { useMemo } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { exportFilteredReportToExcel } from '../lib/excelExport.ts';
import {
  formatBrl,
  formatKm,
  formatPlateDisplay,
  getOverallVehiclePreventiveStatus,
} from '../shared/maintenanceEngine.ts';
import type {
  GlobalFilters,
  MaintenanceRecord,
  MonthlyFinancialRecord,
  PreventiveRule,
  Unit,
  Vehicle,
} from '../shared/types.ts';

interface ReportsViewProps {
  vehicles: Vehicle[];
  rules: PreventiveRule[];
  financialRecords: MonthlyFinancialRecord[];
  maintenances: MaintenanceRecord[];
  units: Unit[];
  filters: GlobalFilters;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  vehicles,
  rules,
  financialRecords,
  maintenances,
  units,
  filters,
}) => {
  const unitRows = useMemo(() => {
    return units.map((u) => {
      const unitVehicles = vehicles.filter((v) => v.unidadeCodigo === u.codigo);
      const unitFin = financialRecords.filter((f) => f.unidadeCodigo === u.codigo);
      const unitMaint = maintenances.filter((m) => m.unidadeCodigo === u.codigo);
      const totalGasto = unitFin.reduce((s, f) => s + f.valor, 0);
      const kmHistorico = unitVehicles.reduce(
        (s, v) => s + v.kmRodado2023 + v.kmRodado2024 + v.kmRodado2025,
        0
      );
      return {
        unidade: u,
        qtdVeiculos: unitVehicles.length,
        qtdManutencoes: unitMaint.length,
        totalGasto,
        kmHistorico,
        custoPorKm: kmHistorico > 0 ? totalGasto / kmHistorico : 0,
      };
    });
  }, [units, vehicles, financialRecords, maintenances]);

  const vehicleRows = useMemo(() => {
    return vehicles.map((v) => {
      const prev = getOverallVehiclePreventiveStatus(v, rules);
      const vFin = financialRecords.filter((f) => f.placa === v.placa);
      const vMaint = maintenances.filter((m) => m.placa === v.placa);
      const totalGasto = vFin.reduce((s, f) => s + f.valor, 0);
      const kmRodadoTotal = v.kmRodado2023 + v.kmRodado2024 + v.kmRodado2025;
      const custoPorKm = kmRodadoTotal > 0 ? totalGasto / kmRodadoTotal : v.custoPorKmResumo;
      return {
        vehicle: v,
        status: prev.worstStatus,
        qtdLancamentos: vFin.length,
        qtdManutencoes: vMaint.length,
        totalGasto,
        kmRodadoTotal,
        custoPorKm,
      };
    });
  }, [vehicles, rules, financialRecords, maintenances]);

  const handleExport = () => {
    exportFilteredReportToExcel({
      vehicles,
      rules,
      financialRecords,
      maintenances,
      units,
      filters,
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Relatórios Mensais Consolidados por Unidade e Veículo
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Os números abaixo e o arquivo Excel (.xlsx) gerado respeitam integralmente os filtros
            ativos acima.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Exportar Excel (.xlsx)</span>
        </button>
      </div>

      {/* Report by Unit */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Consolidado por Unidade Operacional
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Unidade</th>
                <th className="py-2.5 px-4 text-right">Veículos</th>
                <th className="py-2.5 px-4 text-right">Orçamento Mensal</th>
                <th className="py-2.5 px-4 text-right">KM Rodado (23–25)</th>
                <th className="py-2.5 px-4 text-right">Custo / KM</th>
                <th className="py-2.5 px-4 text-right">Total Gasto (Filtro)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {unitRows.map((row) => (
                <tr key={row.unidade.codigo} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {row.unidade.codigo} · <span className="font-normal text-slate-600">{row.unidade.nome}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">{row.qtdVeiculos}</td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBrl(row.unidade.orcamentoMensal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatKm(row.kmHistorico)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBrl(row.custoPorKm)}/km
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                    {formatBrl(row.totalGasto)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Report by Vehicle */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Detalhamento por Veículo (Custo Total & Custo por KM Rodado)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Placa</th>
                <th className="py-2.5 px-4">Unidade</th>
                <th className="py-2.5 px-4">Modelo</th>
                <th className="py-2.5 px-4">Status Preventiva</th>
                <th className="py-2.5 px-4 text-right">KM Atual</th>
                <th className="py-2.5 px-4 text-right">Custo / KM</th>
                <th className="py-2.5 px-4 text-right">Total no Período</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {vehicleRows.map((row) => (
                <tr key={row.vehicle.placa} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono-num font-bold text-slate-900">
                    {formatPlateDisplay(row.vehicle.placa)}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{row.vehicle.unidadeCodigo}</td>
                  <td className="py-3 px-4 text-slate-800">{row.vehicle.marcaModelo}</td>
                  <td className="py-3 px-4 font-medium text-slate-700">{row.status}</td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatKm(row.vehicle.kmAtual)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBrl(row.custoPorKm)}/km
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                    {formatBrl(row.totalGasto)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
