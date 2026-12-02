export type UserRole = 'Admin' | 'Usuário Padrão' | 'Colaborador';

export type PreventiveTierCode = 'BASICA' | 'INTERMEDIARIA' | 'COMPLETA';

export type MaintenanceType =
  | 'BASICA'
  | 'INTERMEDIARIA'
  | 'COMPLETA'
  | 'CORRETIVA'
  | 'OUTRA';

export type ExpenseCategory =
  | 'Preventiva'
  | 'Corretiva'
  | 'Peças'
  | 'Lubrificantes'
  | 'Pneus'
  | 'Outros';

export type PreventiveStatus = 'Vencida' | 'Alerta Próximo' | 'Em Dia';

export interface Unit {
  codigo: string;
  nome: string;
  orcamentoMensal: number;
  alertaPercentual: number;
  ativa: boolean;
}

export interface Vehicle {
  placa: string;
  codigoIdFrota: string;
  unidadeCodigo: string;
  marcaModelo: string;
  anoFabMod: string;
  categoria: string;
  motorizacao: string;
  combustivel: string;
  pbtTon: number | null;
  chassi: string;
  observacoes: string;
  kmAtual: number;
  kmRodado2023: number;
  kmRodado2024: number;
  kmRodado2025: number;
  custoPorKmResumo: number;
  totalHistoricoResumo: number;
  origemDados: 'frota_e_financeiro' | 'somente_frota' | 'somente_financeiro' | 'manual';
  ativo: boolean;
  updatedAt: string;
}

export interface PreventiveRule {
  id: string;
  placa: string;
  tipoCodigo: PreventiveTierCode;
  tipoNome: string;
  intervaloKm: number;
  faixaFabricante: string;
  prazoMeses: number;
  alertaAntecipadoKm: number;
  checklist: string[];
  kmUltimaPreventiva: number;
  dataUltimaPreventiva: string | null;
  perfilPadraoAuto: boolean;
  updatedAt: string;
}

export interface CalculatedPreventiveState {
  rule: PreventiveRule;
  proximaPreventivaKm: number;
  kmRestantes: number;
  dataLimite: string | null;
  diasRestantesPrazo: number | null;
  status: PreventiveStatus;
  motivoStatus: string;
}

export interface MonthlyFinancialRecord {
  id: string;
  placa: string;
  unidadeCodigo: string;
  ano: number;
  mes: number;
  competencia: string; // YYYY-MM
  valor: number;
  categoriaDespesa: ExpenseCategory;
  descricao: string;
  manutencaoId: string | null;
  origemCsv: boolean;
  createdBy: string;
  createdAt: string;
}

export interface MaintenanceRecord {
  id: string;
  placa: string;
  unidadeCodigo: string;
  dataExecucao: string; // YYYY-MM-DD
  kmExecucao: number;
  tipoPreventiva: MaintenanceType;
  categoriaDespesa: ExpenseCategory;
  valor: number;
  fornecedor: string;
  observacoes: string;
  checklistMarcado: string[];
  createdBy: string;
  createdAt: string;
}

export interface OdometerHistoryRecord {
  id: string;
  placa: string;
  kmAnterior: number;
  kmNovo: number;
  origem: 'csv_inicial' | 'atualizacao_km' | 'manutencao' | 'ajuste_admin';
  observacao: string;
  registradoPor: string;
  createdAt: string;
}

export interface SectorBudget {
  id: string;
  unidadeCodigo: string;
  categoriaDespesa: ExpenseCategory | 'TODAS';
  limiteMensal: number;
  alertaPct: number;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  tipo: 'preventiva_vencida' | 'preventiva_proxima' | 'orcamento_alerta' | 'orcamento_excedido' | 'sistema';
  severidade: 'critica' | 'alerta' | 'info';
  titulo: string;
  mensagem: string;
  placa: string | null;
  unidadeCodigo: string | null;
  lida: boolean;
  createdAt: string;
}

export interface EmailNotificationConfig {
  ativo: boolean;
  destinatarios: string[];
  webhookUrl: string;
  dispararVencidas: boolean;
  dispararProximas: boolean;
  dispararOrcamento: boolean;
  updatedAt: string;
}

export interface EmailDispatchLog {
  id: string;
  destinatarios: string[];
  assunto: string;
  corpo: string;
  tipoEvento: string;
  status: 'enviado' | 'enfileirado' | 'erro';
  respostaProvedor: string;
  createdAt: string;
}

export interface AppUser {
  id: string;
  nome: string;
  email: string;
  role: UserRole;
  unidadeCodigo: string;
  ativo: boolean;
  createdAt: string;
}

export interface SupabaseConnectionInfo {
  configured: boolean;
  mode: 'supabase' | 'csv_runtime_fallback';
  urlMasked: string | null;
  realtimeEnabled: boolean;
  lastSyncedAt: string | null;
  counts: {
    vehicles: number;
    rules: number;
    financialRecords: number;
    maintenances: number;
  };
}

export interface FleetStatePayload {
  units: Unit[];
  vehicles: Vehicle[];
  preventiveRules: PreventiveRule[];
  financialRecords: MonthlyFinancialRecord[];
  maintenances: MaintenanceRecord[];
  odometerHistory: OdometerHistoryRecord[];
  budgets: SectorBudget[];
  notifications: AppNotification[];
  emailConfig: EmailNotificationConfig;
  emailLogs: EmailDispatchLog[];
  users: AppUser[];
  supabaseInfo: SupabaseConnectionInfo;
}

export interface GlobalFilters {
  search: string;
  unidade: string;
  categoriaVeiculo: string;
  categoriaDespesa: string;
  statusPreventiva: string;
  anoInicio: number;
  mesInicio: number;
  anoFim: number;
  mesFim: number;
  dataInicio: string;
  dataFim: string;
}
