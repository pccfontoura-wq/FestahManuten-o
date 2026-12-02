import * as XLSX from 'xlsx';
import { formatPlateDisplay, getOverallVehiclePreventiveStatus } from '../shared/maintenanceEngine.ts';
import type {
  GlobalFilters,
  MaintenanceRecord,
  MonthlyFinancialRecord,
  PreventiveRule,
  Unit,
  Vehicle,
} from '../shared/types.ts';

export function exportFilteredReportToExcel(params: {
  vehicles: Vehicle[];
  rules: PreventiveRule[];
  financialRecords: MonthlyFinancialRecord[];
  maintenances: MaintenanceRecord[];
  units: Unit[];
  filters: GlobalFilters;
}) {
  const { vehicles, rules, financialRecords, maintenances, units, filters } = params;

  // Sheet 1: Resumo por Veículo
  const vehicleSummaryRows = vehicles.map((v) => {
    const prev = getOverallVehiclePreventiveStatus(v, rules);
    const vehicleFin = financialRecords.filter((f) => f.placa === v.placa);
    const totalPeriodo = vehicleFin.reduce((s, r) => s + r.valor, 0);
    const kmTotalHistorico = v.kmRodado2023 + v.kmRodado2024 + v.kmRodado2025;
    const custoKmPeriodo = kmTotalHistorico > 0 ? totalPeriodo / kmTotalHistorico : v.custoPorKmResumo;

    return {
      Placa: formatPlateDisplay(v.placa),
      'Placa Normalizada': v.placa,
      'ID Frota': v.codigoIdFrota,
      Unidade: v.unidadeCodigo,
      'Marca / Modelo': v.marcaModelo,
      Categoria: v.categoria,
      'KM Atual': v.kmAtual,
      'Status Preventivo': prev.worstStatus,
      'Próxima Preventiva (KM)': prev.primaryPlan ? prev.primaryPlan.proximaPreventivaKm : '-',
      'KM Restantes': prev.primaryPlan ? prev.primaryPlan.kmRestantes : '-',
      'Gasto no Período Filtrado (R$)': Number(totalPeriodo.toFixed(2)),
      'Custo/KM Estimado (R$/km)': Number(custoKmPeriodo.toFixed(2)),
      'Total Histórico CSV (R$)': Number(v.totalHistoricoResumo.toFixed(2)),
    };
  });

  // Sheet 2: Resumo por Unidade
  const unitSummaryRows = units.map((u) => {
    const unitVehicles = vehicles.filter((v) => v.unidadeCodigo === u.codigo);
    const unitFin = financialRecords.filter((f) => f.unidadeCodigo === u.codigo);
    const total = unitFin.reduce((s, r) => s + r.valor, 0);
    const kmSum = unitVehicles.reduce((s, v) => s + v.kmRodado2023 + v.kmRodado2024 + v.kmRodado2025, 0);
    return {
      Unidade: u.codigo,
      'Nome da Unidade': u.nome,
      'Qtd. Veículos': unitVehicles.length,
      'Orçamento Mensal (R$)': u.orcamentoMensal,
      'Gasto no Período Filtrado (R$)': Number(total.toFixed(2)),
      'KM Rodado 2023-2025': kmSum,
      'Custo Médio/KM (R$/km)': kmSum > 0 ? Number((total / kmSum).toFixed(2)) : 0,
    };
  });

  // Sheet 3: Lançamentos Mensais Filtrados
  const finRows = financialRecords.map((f) => ({
    Competência: f.competencia,
    Ano: f.ano,
    Mês: f.mes,
    Placa: f.placa,
    Unidade: f.unidadeCodigo,
    Categoria: f.categoriaDespesa,
    'Valor (R$)': Number(f.valor.toFixed(2)),
    Descrição: f.descricao,
    Origem: f.origemCsv ? 'Planilha CSV' : 'Lançamento App',
  }));

  // Sheet 4: Manutenções Registradas
  const maintRows = maintenances.map((m) => ({
    Data: m.dataExecucao,
    Placa: m.placa,
    Unidade: m.unidadeCodigo,
    'KM Execução': m.kmExecucao,
    Tipo: m.tipoPreventiva,
    Categoria: m.categoriaDespesa,
    'Valor (R$)': Number(m.valor.toFixed(2)),
    Fornecedor: m.fornecedor,
    Observações: m.observacoes,
    'Itens Concluídos': m.checklistMarcado.length,
    Responsável: m.createdBy,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(vehicleSummaryRows), 'Resumo_Por_Veiculo');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(unitSummaryRows), 'Resumo_Por_Unidade');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(finRows), 'Lancamentos_Mensais');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      maintRows.length > 0 ? maintRows : [{ Mensagem: 'Nenhuma manutenção registrada no período filtrado.' }]
    ),
    'Manutencoes'
  );

  const unitTag = filters.unidade === 'TODAS' ? 'TodasUnidades' : filters.unidade;
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `FrotaGest_Relatorio_${unitTag}_${dateTag}.xlsx`);
}
