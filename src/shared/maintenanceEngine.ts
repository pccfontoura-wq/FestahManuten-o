import type {
  CalculatedPreventiveState,
  PreventiveRule,
  PreventiveStatus,
  PreventiveTierCode,
  Vehicle,
} from './types.ts';

export function normalizePlate(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function formatPlateDisplay(plate: string): string {
  const clean = normalizePlate(plate);
  if (clean.length === 7) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

export function parseBrlCurrency(raw: string | undefined | null): number {
  if (!raw) return 0;
  const cleaned = String(raw)
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;
  // Format like 15.517,00 -> 15517.00
  const normalized = cleaned.replace(/\./g, '').replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

export function parseKmNumber(raw: string | undefined | null): number {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/\s+/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;
  // Handle both "102.524" and "566181"
  const digitsOnly = cleaned.replace(/\./g, '').replace(/,/g, '');
  const parsed = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parsePtBrFloat(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = String(raw).replace(/\s+/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return null;
  const parsed = Number.parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatBrl(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value || 0);
}

export function formatKm(value: number): string {
  return `${new Intl.NumberFormat('pt-BR').format(Math.round(value || 0))} km`;
}

export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const parts = isoDate.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return isoDate;
  }
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function evaluatePreventiveRule(
  rule: PreventiveRule,
  kmAtual: number,
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): CalculatedPreventiveState {
  const proximaPreventivaKm = rule.kmUltimaPreventiva + rule.intervaloKm;
  const kmRestantes = proximaPreventivaKm - kmAtual;

  let dataLimite: string | null = null;
  let diasRestantesPrazo: number | null = null;
  if (rule.dataUltimaPreventiva) {
    dataLimite = addMonthsToIsoDate(rule.dataUltimaPreventiva, rule.prazoMeses);
    diasRestantesPrazo = daysBetweenIso(referenceDateIso, dataLimite);
  }

  let status: PreventiveStatus = 'Em Dia';
  let motivoStatus = 'Dentro do ciclo operacional';

  if (kmRestantes <= 0) {
    status = 'Vencida';
    motivoStatus = `Excedido em ${formatKm(Math.abs(kmRestantes))}`;
  } else if (diasRestantesPrazo !== null && diasRestantesPrazo <= 0) {
    status = 'Vencida';
    motivoStatus = `Prazo de ${rule.prazoMeses} meses vencido há ${Math.abs(diasRestantesPrazo)} dia(s)`;
  } else if (kmRestantes <= rule.alertaAntecipadoKm) {
    status = 'Alerta Próximo';
    motivoStatus = `Faltam ${formatKm(kmRestantes)} (alerta ≤ ${formatKm(rule.alertaAntecipadoKm)})`;
  } else if (diasRestantesPrazo !== null && diasRestantesPrazo <= 30) {
    status = 'Alerta Próximo';
    motivoStatus = `Prazo temporal vence em ${diasRestantesPrazo} dia(s)`;
  } else {
    status = 'Em Dia';
    motivoStatus = `Restam ${formatKm(kmRestantes)}`;
  }

  return {
    rule,
    proximaPreventivaKm,
    kmRestantes,
    dataLimite,
    diasRestantesPrazo,
    status,
    motivoStatus,
  };
}

export function getOverallVehiclePreventiveStatus(
  vehicle: Vehicle,
  rules: PreventiveRule[],
  referenceDateIso?: string
): {
  worstStatus: PreventiveStatus;
  primaryPlan: CalculatedPreventiveState | null;
  allPlans: CalculatedPreventiveState[];
} {
  const vehicleRules = rules.filter((r) => r.placa === vehicle.placa);
  if (vehicleRules.length === 0) {
    return {
      worstStatus: 'Em Dia',
      primaryPlan: null,
      allPlans: [],
    };
  }

  const order: Record<PreventiveTierCode, number> = {
    BASICA: 1,
    INTERMEDIARIA: 2,
    COMPLETA: 3,
  };

  const calculated = vehicleRules
    .sort((a, b) => order[a.tipoCodigo] - order[b.tipoCodigo])
    .map((rule) => evaluatePreventiveRule(rule, vehicle.kmAtual, referenceDateIso));

  const priority: Record<PreventiveStatus, number> = {
    Vencida: 3,
    'Alerta Próximo': 2,
    'Em Dia': 1,
  };

  let worst = calculated[0];
  for (const item of calculated) {
    if (priority[item.status] > priority[worst.status]) {
      worst = item;
    } else if (
      priority[item.status] === priority[worst.status] &&
      item.kmRestantes < worst.kmRestantes
    ) {
      worst = item;
    }
  }

  return {
    worstStatus: worst.status,
    primaryPlan: worst,
    allPlans: calculated,
  };
}

export function getTiersToCascadeUpdate(tipo: string): PreventiveTierCode[] {
  if (tipo === 'COMPLETA') {
    return ['COMPLETA', 'INTERMEDIARIA', 'BASICA'];
  }
  if (tipo === 'INTERMEDIARIA') {
    return ['INTERMEDIARIA', 'BASICA'];
  }
  if (tipo === 'BASICA') {
    return ['BASICA'];
  }
  return [];
}
