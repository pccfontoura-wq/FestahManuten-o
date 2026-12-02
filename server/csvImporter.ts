import fs from 'fs';
import path from 'path';
import {
  normalizePlate,
  parseBrlCurrency,
  parseKmNumber,
  parsePtBrFloat,
} from '../src/shared/maintenanceEngine.ts';
import type {
  MonthlyFinancialRecord,
  OdometerHistoryRecord,
  PreventiveRule,
  PreventiveTierCode,
  SectorBudget,
  Unit,
  Vehicle,
} from '../src/shared/types.ts';

const CSV_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');

const FILES = {
  simulador: 'plano_preventiva_frota_festah_Simulador_App_Preventiva__3140a542.csv',
  cronograma: 'plano_preventiva_frota_festah_Cronograma_Por_Veiculo__c8342b2c.csv',
  frota: 'plano_preventiva_frota_festah_Frota_Consolidada__634661ba.csv',
  resumo: 'CONTROLE_FINANCEIRO_resumo_Principal__ed18ca4f.csv',
  fin2022: 'CONTROLE_FINANCEIRO_VEICULOS_2022_Principal__cd9b899a.csv',
  fin2023: 'CONTROLE_FINANCEIRO_VEICULOS_2023_Principal__4b831dea.csv',
  fin2024: 'CONTROLE_FINANCEIRO_VEICULOS_2024_Principal__6c5ac1c6.csv',
  fin2025: 'CONTROLE_FINANCEIRO_VEICULOS_2025_Principal__7a63e177.csv',
  fin2026: 'CONTROLE_FINANCEIRO_VEICULOS_2026_Principal__39ae35ef.csv',
};

const MONTH_COLUMNS: Array<{ headerMatches: string[]; mes: number; label: string }> = [
  { headerMatches: ['JANEIRO'], mes: 1, label: 'Janeiro' },
  { headerMatches: ['FEVEREIRO'], mes: 2, label: 'Fevereiro' },
  { headerMatches: ['MARCO', 'MARÇO'], mes: 3, label: 'Março' },
  { headerMatches: ['ABRIL'], mes: 4, label: 'Abril' },
  { headerMatches: ['MAIO'], mes: 5, label: 'Maio' },
  { headerMatches: ['JUNHO'], mes: 6, label: 'Junho' },
  { headerMatches: ['JULHO'], mes: 7, label: 'Julho' },
  { headerMatches: ['AGOSTO'], mes: 8, label: 'Agosto' },
  { headerMatches: ['SETEMBRO'], mes: 9, label: 'Setembro' },
  { headerMatches: ['OUTUBRO'], mes: 10, label: 'Outubro' },
  { headerMatches: ['NOVEMBRO'], mes: 11, label: 'Novembro' },
  { headerMatches: ['DEZEMBRO'], mes: 12, label: 'Dezembro' },
];

export function parseSemicolonCsv(rawContent: string): string[][] {
  const clean = rawContent.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ';') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows;
}

function readCsvRows(filename: string): string[][] {
  const fullPath = path.join(CSV_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Arquivo CSV não encontrado: ${fullPath}`);
  }
  const content = fs.readFileSync(fullPath, 'utf-8');
  return parseSemicolonCsv(content);
}

export function extractUnitFromId(idStr: string): string {
  const upper = String(idStr || '').toUpperCase();
  if (/\bRJ\b/.test(upper) || upper.includes('- RJ') || upper.includes(' RJ')) {
    return 'RJ';
  }
  if (/\bSP\b/.test(upper) || upper.includes('- SP') || upper.includes(' SP')) {
    return 'SP';
  }
  return 'MATRIZ';
}

function inferModelFromId(idStr: string): string {
  const upper = String(idStr || '').toUpperCase();
  if (upper.includes('15-190')) return 'VW / 15.190';
  if (upper.includes('13-180')) return 'VW / 13.180 CNM';
  if (upper.includes('13-190')) return 'VW / 13.190 CRM';
  if (upper.includes('5-150')) return 'VW / 5.150 DELIVERY';
  if (upper.includes('KOMBI')) return 'VW / KOMBI';
  if (upper.includes('IVECO')) return 'IVECO / DAILY';
  if (upper.includes('VAN')) return 'VAN / UTILITÁRIO';
  if (upper.includes('VM 210')) return 'VOLVO / VM 210';
  if (upper.includes('MERCEDEZ') || upper.includes('ATEGO')) return 'M.BENZ / ATEGO 2426';
  return idStr.trim() || 'Veículo Frota';
}

function inferCategoryFromId(idStr: string): string {
  const upper = String(idStr || '').toUpperCase();
  if (upper.includes('15-190') || upper.includes('13-180') || upper.includes('13-190')) {
    return 'Caminhão (Médio)';
  }
  if (upper.includes('5-150') || upper.includes('IVECO')) {
    return 'Utilitário Carga (VUC)';
  }
  if (upper.includes('KOMBI') || upper.includes('VAN')) {
    return 'Van / Utilitário Leve';
  }
  if (upper.includes('VM 210')) return 'Caminhão (Semipesado)';
  if (upper.includes('ATEGO') || upper.includes('MERCEDEZ')) return 'Caminhão (Pesado/Truck)';
  return 'Utilitário / Frota';
}

function buildDefaultRulesForPlate(placa: string, nowIso: string): PreventiveRule[] {
  return [
    {
      id: `rule-${placa}-BASICA`,
      placa,
      tipoCodigo: 'BASICA',
      tipoNome: 'Básica (Perfil Padrão Editável)',
      intervaloKm: 15000,
      faixaFabricante: '15.000 km (Padrão Frota)',
      prazoMeses: 6,
      alertaAntecipadoKm: 1500,
      checklist: [
        'Trocar óleo do motor e filtro de óleo',
        'Trocar filtro de combustível e drenar separador de água',
        'Inspecionar sistema de freios, pastilhas/lonas e pneus',
        'Verificar níveis de fluidos, iluminação e suspensão',
      ],
      kmUltimaPreventiva: 0,
      dataUltimaPreventiva: null,
      perfilPadraoAuto: true,
      updatedAt: nowIso,
    },
    {
      id: `rule-${placa}-INTERMEDIARIA`,
      placa,
      tipoCodigo: 'INTERMEDIARIA',
      tipoNome: 'Intermediária (Perfil Padrão Editável)',
      intervaloKm: 30000,
      faixaFabricante: '30.000 km (Padrão Frota)',
      prazoMeses: 12,
      alertaAntecipadoKm: 2000,
      checklist: [
        'Tudo da Básica + substituir elemento do filtro de ar e cabine',
        'Inspecionar correias, tensores, bomba d’água e alternador',
        'Verificar sistema de embreagem e arrefecimento',
      ],
      kmUltimaPreventiva: 0,
      dataUltimaPreventiva: null,
      perfilPadraoAuto: true,
      updatedAt: nowIso,
    },
    {
      id: `rule-${placa}-COMPLETA`,
      placa,
      tipoCodigo: 'COMPLETA',
      tipoNome: 'Completa / Maior (Perfil Padrão Editável)',
      intervaloKm: 90000,
      faixaFabricante: '90.000 km (Padrão Frota)',
      prazoMeses: 24,
      alertaAntecipadoKm: 3000,
      checklist: [
        'Tudo das anteriores + trocar óleo da caixa de câmbio e diferencial',
        'Substituir líquido de arrefecimento e fluido de freio',
        'Revisão geral de válvulas, injeção e diagnóstico eletrônico',
      ],
      kmUltimaPreventiva: 0,
      dataUltimaPreventiva: null,
      perfilPadraoAuto: true,
      updatedAt: nowIso,
    },
  ];
}

export interface ImportedCsvData {
  units: Unit[];
  vehicles: Vehicle[];
  preventiveRules: PreventiveRule[];
  financialRecords: MonthlyFinancialRecord[];
  odometerHistory: OdometerHistoryRecord[];
  budgets: SectorBudget[];
  resumoYears: Record<string, { y2022: number; y2023: number; y2024: number; y2025: number; total: number }>;
}

export function importAllCsvData(): ImportedCsvData {
  const nowIso = new Date().toISOString();
  const vehicleMap = new Map<string, Vehicle>();
  const rulesMap = new Map<string, PreventiveRule>();
  const financialRecords: MonthlyFinancialRecord[] = [];
  const odometerHistory: OdometerHistoryRecord[] = [];
  const resumoYears: Record<string, { y2022: number; y2023: number; y2024: number; y2025: number; total: number }> = {};

  // 1. Frota Consolidada (12 CRLV vehicles)
  const frotaRows = readCsvRows(FILES.frota);
  const frotaHeaderIdx = frotaRows.findIndex(
    (r) => r[0]?.toLowerCase() === 'placa' && r.some((c) => c.toLowerCase().includes('chassi'))
  );
  if (frotaHeaderIdx >= 0) {
    for (let i = frotaHeaderIdx + 1; i < frotaRows.length; i++) {
      const row = frotaRows[i];
      if (!row[0] || row[0].toUpperCase().startsWith('RESUMO') || row[0].toUpperCase().startsWith('CATEGORIA')) {
        break;
      }
      const placa = normalizePlate(row[0]);
      if (!placa || placa.length < 6) continue;

      vehicleMap.set(placa, {
        placa,
        codigoIdFrota: row[1] || placa,
        unidadeCodigo: 'MATRIZ',
        marcaModelo: row[1] || '',
        anoFabMod: row[2] || '',
        categoria: row[3] || 'Frota',
        motorizacao: row[4] || '',
        combustivel: row[5] || 'Diesel',
        pbtTon: parsePtBrFloat(row[6]),
        chassi: row[7] || '',
        observacoes: row[8] || '',
        kmAtual: 0,
        kmRodado2023: 0,
        kmRodado2024: 0,
        kmRodado2025: 0,
        custoPorKmResumo: 0,
        totalHistoricoResumo: 0,
        origemDados: 'somente_frota',
        ativo: true,
        updatedAt: nowIso,
      });
    }
  }

  // 2. Cronograma Por Veículo (BASICA, INTERMEDIARIA, COMPLETA)
  const cronoRows = readCsvRows(FILES.cronograma);
  const cronoHeaderIdx = cronoRows.findIndex(
    (r) => r[0]?.toLowerCase() === 'placa' && r.some((c) => c.toLowerCase().includes('código app'))
  );
  if (cronoHeaderIdx >= 0) {
    for (let i = cronoHeaderIdx + 1; i < cronoRows.length; i++) {
      const row = cronoRows[i];
      if (!row[0]) continue;
      const placa = normalizePlate(row[0]);
      if (!placa || placa.length < 6) continue;

      const codigoApp = (row[4] || '').toUpperCase() as PreventiveTierCode;
      if (!['BASICA', 'INTERMEDIARIA', 'COMPLETA'].includes(codigoApp)) continue;

      const checklistRaw = row[9] || '';
      const checklist = checklistRaw
        .split(';')
        .map((s) => s.trim().replace(/\.$/, ''))
        .filter(Boolean);

      const rule: PreventiveRule = {
        id: `rule-${placa}-${codigoApp}`,
        placa,
        tipoCodigo: codigoApp,
        tipoNome: row[3] || codigoApp,
        intervaloKm: parseKmNumber(row[5]) || 15000,
        faixaFabricante: row[6] || '',
        prazoMeses: Number.parseInt(row[7] || '6', 10) || 6,
        alertaAntecipadoKm: parseKmNumber(row[8]) || 1500,
        checklist,
        kmUltimaPreventiva: 0,
        dataUltimaPreventiva: null,
        perfilPadraoAuto: false,
        updatedAt: nowIso,
      };
      rulesMap.set(rule.id, rule);

      if (!vehicleMap.has(placa)) {
        vehicleMap.set(placa, {
          placa,
          codigoIdFrota: row[1] || placa,
          unidadeCodigo: 'MATRIZ',
          marcaModelo: row[1] || '',
          anoFabMod: row[2] || '',
          categoria: 'Frota',
          motorizacao: '',
          combustivel: '',
          pbtTon: null,
          chassi: '',
          observacoes: '',
          kmAtual: 0,
          kmRodado2023: 0,
          kmRodado2024: 0,
          kmRodado2025: 0,
          custoPorKmResumo: 0,
          totalHistoricoResumo: 0,
          origemDados: 'somente_frota',
          ativo: true,
          updatedAt: nowIso,
        });
      }
    }
  }

  // 3. Simulador App Preventiva (initial KM reference if provided)
  const simRows = readCsvRows(FILES.simulador);
  const simHeaderIdx = simRows.findIndex((r) => r[0]?.toLowerCase() === 'placa');
  if (simHeaderIdx >= 0) {
    for (let i = simHeaderIdx + 1; i < simRows.length; i++) {
      const row = simRows[i];
      if (!row[0] || row[0].toLowerCase().startsWith('nota:')) continue;
      const placa = normalizePlate(row[0]);
      if (!placa || placa.length < 6) continue;
      const tier = (row[2] || 'BASICA').toUpperCase() as PreventiveTierCode;
      const kmUltima = parseKmNumber(row[4]);
      const rule = rulesMap.get(`rule-${placa}-${tier}`);
      if (rule && kmUltima > 0) {
        rule.kmUltimaPreventiva = kmUltima;
      }
    }
  }

  // 4. Financial Yearly Files (2022 - 2026) in chronological order so latest ID/unit wins
  const yearlyFiles: Array<{ year: number; file: string }> = [
    { year: 2022, file: FILES.fin2022 },
    { year: 2023, file: FILES.fin2023 },
    { year: 2024, file: FILES.fin2024 },
    { year: 2025, file: FILES.fin2025 },
    { year: 2026, file: FILES.fin2026 },
  ];

  for (const { year, file } of yearlyFiles) {
    const rows = readCsvRows(file);
    const headerIdx = rows.findIndex(
      (r) => r[0]?.toUpperCase() === 'ID' && r.some((c) => c.toUpperCase().includes('VEICULO'))
    );
    if (headerIdx < 0) continue;

    const headers = rows[headerIdx].map((h) => h.toUpperCase().trim());
    const plateColIdx = headers.findIndex((h) => h === 'VEICULOS' || h === 'VEÍCULO' || h === 'PLACA');

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      const idCol = (row[0] || '').trim();
      if (!idCol || idCol.toUpperCase() === 'TOTAL') continue;

      const rawPlate = row[plateColIdx >= 0 ? plateColIdx : 2] || '';
      const placa = normalizePlate(rawPlate);
      if (!placa || placa.length < 6) continue;

      const unidade = extractUnitFromId(idCol);
      const existing = vehicleMap.get(placa);
      if (existing) {
        existing.codigoIdFrota = idCol;
        // Prefer explicit RJ / SP if identified
        if (unidade !== 'MATRIZ' || existing.unidadeCodigo === 'MATRIZ') {
          existing.unidadeCodigo = unidade;
        }
        if (existing.origemDados === 'somente_frota') {
          existing.origemDados = 'frota_e_financeiro';
        }
      } else {
        vehicleMap.set(placa, {
          placa,
          codigoIdFrota: idCol,
          unidadeCodigo: unidade,
          marcaModelo: inferModelFromId(idCol),
          anoFabMod: '',
          categoria: inferCategoryFromId(idCol),
          motorizacao: 'Cadastro importado do financeiro',
          combustivel: idCol.toUpperCase().includes('KOMBI') ? 'Gasolina/Flex' : 'Diesel',
          pbtTon: null,
          chassi: '',
          observacoes: 'Placa originária das planilhas financeiras; perfil preventivo padrão atribuído.',
          kmAtual: 0,
          kmRodado2023: 0,
          kmRodado2024: 0,
          kmRodado2025: 0,
          custoPorKmResumo: 0,
          totalHistoricoResumo: 0,
          origemDados: 'somente_financeiro',
          ativo: true,
          updatedAt: nowIso,
        });
      }

      for (const mCol of MONTH_COLUMNS) {
        const colIdx = headers.findIndex((h) =>
          mCol.headerMatches.some((match) => h === match || h.startsWith(match))
        );
        if (colIdx < 0) continue;
        const valor = parseBrlCurrency(row[colIdx]);
        const mesStr = String(mCol.mes).padStart(2, '0');
        const competencia = `${year}-${mesStr}`;

        // Store non-zero monthly expenses (and also record 2026 months or > 0)
        if (valor > 0) {
          financialRecords.push({
            id: `fin-${placa}-${year}-${mesStr}`,
            placa,
            unidadeCodigo: unidade,
            ano: year,
            mes: mCol.mes,
            competencia,
            valor,
            categoriaDespesa: 'Preventiva',
            descricao: `Despesa consolidada ${mCol.label}/${year} (${idCol})`,
            manutencaoId: null,
            origemCsv: true,
            createdBy: 'importacao_csv',
            createdAt: `${competencia}-15T12:00:00.000Z`,
          });
        }
      }
    }
  }

  // 5. Resumo & Quilometragem (KM Atual + KM Rodado 2023-2025 + Custo/KM)
  const resumoRows = readCsvRows(FILES.resumo);
  const resumoHeaderIdx = resumoRows.findIndex(
    (r) => r[0]?.toUpperCase() === 'ID' && r.some((c) => c.toUpperCase() === 'VEICULOS')
  );
  if (resumoHeaderIdx >= 0) {
    for (let i = resumoHeaderIdx + 1; i < resumoRows.length; i++) {
      const row = resumoRows[i];
      const idCol = (row[0] || '').trim();
      if (!idCol || idCol.toUpperCase() === 'TOTAL') continue;

      const placa = normalizePlate(row[3] || '');
      if (!placa || placa.length < 6) continue;

      const anoCol = (row[2] || '').trim();
      const y2022 = parseBrlCurrency(row[4]);
      const y2023 = parseBrlCurrency(row[5]);
      const y2024 = parseBrlCurrency(row[6]);
      const y2025 = parseBrlCurrency(row[7]);
      const total = parseBrlCurrency(row[8]);
      const km2023 = parseKmNumber(row[9]);
      const km2024 = parseKmNumber(row[10]);
      const km2025 = parseKmNumber(row[11]);
      const kmAtual = parseKmNumber(row[12]);
      const custoPorKm = parseBrlCurrency(row[13]);

      resumoYears[placa] = { y2022, y2023, y2024, y2025, total };

      const unidade = extractUnitFromId(idCol);
      let vehicle = vehicleMap.get(placa);
      if (!vehicle) {
        vehicle = {
          placa,
          codigoIdFrota: idCol,
          unidadeCodigo: unidade,
          marcaModelo: inferModelFromId(idCol),
          anoFabMod: anoCol,
          categoria: inferCategoryFromId(idCol),
          motorizacao: '',
          combustivel: 'Diesel',
          pbtTon: null,
          chassi: '',
          observacoes: '',
          kmAtual,
          kmRodado2023: km2023,
          kmRodado2024: km2024,
          kmRodado2025: km2025,
          custoPorKmResumo: custoPorKm,
          totalHistoricoResumo: total,
          origemDados: 'somente_financeiro',
          ativo: true,
          updatedAt: nowIso,
        };
        vehicleMap.set(placa, vehicle);
      } else {
        if (!vehicle.anoFabMod && anoCol) vehicle.anoFabMod = anoCol;
        if (!vehicle.codigoIdFrota || vehicle.codigoIdFrota === vehicle.placa) {
          vehicle.codigoIdFrota = idCol;
        }
        if (unidade !== 'MATRIZ' && vehicle.unidadeCodigo === 'MATRIZ') {
          vehicle.unidadeCodigo = unidade;
        }
        vehicle.kmAtual = kmAtual;
        vehicle.kmRodado2023 = km2023;
        vehicle.kmRodado2024 = km2024;
        vehicle.kmRodado2025 = km2025;
        vehicle.custoPorKmResumo = custoPorKm;
        vehicle.totalHistoricoResumo = total;
      }

      if (kmAtual > 0) {
        odometerHistory.push({
          id: `odo-init-${placa}`,
          placa,
          kmAnterior: 0,
          kmNovo: kmAtual,
          origem: 'csv_inicial',
          observacao: 'Hodômetro inicial importado da planilha CONTROLE FINANCEIRO resumo',
          registradoPor: 'importacao_csv',
          createdAt: nowIso,
        });
      }
    }
  }

  // 6. Auto-create editable default preventive profiles for plates without rules
  const vehicles = Array.from(vehicleMap.values()).sort((a, b) => a.placa.localeCompare(b.placa));
  for (const v of vehicles) {
    const hasBasica = rulesMap.has(`rule-${v.placa}-BASICA`);
    if (!hasBasica) {
      const defaults = buildDefaultRulesForPlate(v.placa, nowIso);
      for (const r of defaults) {
        rulesMap.set(r.id, r);
      }
    }
  }

  // Ensure unit codes on financialRecords match active vehicle unit if needed
  const units: Unit[] = [
    { codigo: 'RJ', nome: 'Unidade Rio de Janeiro (RJ)', orcamentoMensal: 12000, alertaPercentual: 80, ativa: true },
    { codigo: 'SP', nome: 'Unidade São Paulo (SP)', orcamentoMensal: 15000, alertaPercentual: 80, ativa: true },
    { codigo: 'MATRIZ', nome: 'Operação Matriz / Corporativa', orcamentoMensal: 18000, alertaPercentual: 80, ativa: true },
  ];

  const budgets: SectorBudget[] = [
    { id: 'budget-RJ-TODAS', unidadeCodigo: 'RJ', categoriaDespesa: 'TODAS', limiteMensal: 12000, alertaPct: 80, updatedAt: nowIso },
    { id: 'budget-SP-TODAS', unidadeCodigo: 'SP', categoriaDespesa: 'TODAS', limiteMensal: 15000, alertaPct: 80, updatedAt: nowIso },
    { id: 'budget-MATRIZ-TODAS', unidadeCodigo: 'MATRIZ', categoriaDespesa: 'TODAS', limiteMensal: 18000, alertaPct: 80, updatedAt: nowIso },
  ];

  return {
    units,
    vehicles,
    preventiveRules: Array.from(rulesMap.values()),
    financialRecords,
    odometerHistory,
    budgets,
    resumoYears,
  };
}
