import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import {
  getOverallVehiclePreventiveStatus,
  getTiersToCascadeUpdate,
  normalizePlate,
} from '../src/shared/maintenanceEngine.ts';
import type {
  AppNotification,
  AppUser,
  EmailDispatchLog,
  EmailNotificationConfig,
  ExpenseCategory,
  FleetStatePayload,
  MaintenanceRecord,
  MaintenanceType,
  MonthlyFinancialRecord,
  OdometerHistoryRecord,
  PreventiveRule,
  SectorBudget,
  SupabaseConnectionInfo,
  Unit,
  UserRole,
  Vehicle,
} from '../src/shared/types.ts';
import { hashPassword } from './auth.ts';
import { importAllCsvData } from './csvImporter.ts';
import { writeSqlFilesToDisk } from './sqlGenerator.ts';

export interface StoredUser extends AppUser {
  passwordHash: string;
}

interface InternalStore {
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
  users: StoredUser[];
  lastSyncedAt: string | null;
}

function isSafeExternalWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class FleetStore {
  private data: InternalStore;
  private supabase: SupabaseClient | null = null;
  private supabaseConfigured = false;
  private supabaseReady = false;
  private onBroadcast: ((event: string, payload?: unknown) => void) | null = null;

  constructor() {
    const imported = importAllCsvData();
    writeSqlFilesToDisk(imported);

    const nowIso = new Date().toISOString();
    this.data = {
      units: imported.units,
      vehicles: imported.vehicles,
      preventiveRules: imported.preventiveRules,
      financialRecords: imported.financialRecords,
      maintenances: [],
      odometerHistory: imported.odometerHistory,
      budgets: imported.budgets,
      notifications: [],
      emailConfig: {
        ativo: false,
        destinatarios: [],
        webhookUrl: '',
        dispararVencidas: true,
        dispararProximas: true,
        dispararOrcamento: true,
        updatedAt: nowIso,
      },
      emailLogs: [],
      users: [],
      lastSyncedAt: null,
    };

    this.evaluateAndRefreshAlerts();

    const sbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
    const sbKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      '';

    if (sbUrl && sbKey) {
      this.supabase = createClient(sbUrl, sbKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      this.supabaseConfigured = true;
    }
  }

  public setBroadcaster(fn: (event: string, payload?: unknown) => void) {
    this.onBroadcast = fn;
  }

  private emit(event: string, payload?: unknown) {
    if (this.onBroadcast) {
      this.onBroadcast(event, payload);
    }
  }

  public async initFromSupabaseIfAvailable(): Promise<void> {
    if (!this.supabase) return;
    try {
      const { data: dbVehicles, error } = await this.supabase.from('veiculos').select('*');
      if (error) {
        console.warn('Supabase tabelas ainda nao criadas ou inacessiveis:', error.message);
        this.supabaseReady = false;
        return;
      }
      this.supabaseReady = true;
      if (!dbVehicles || dbVehicles.length === 0) {
        await this.syncCsvToSupabase();
      } else {
        await this.pullFromSupabase();
      }
    } catch (err) {
      console.warn('Falha ao inicializar Supabase:', err);
      this.supabaseReady = false;
    }
  }

  public async pullFromSupabase(): Promise<void> {
    if (!this.supabase) return;
    const [
      unitsRes,
      vehiclesRes,
      rulesRes,
      finRes,
      maintRes,
      odoRes,
      budgetsRes,
      notifRes,
      emailCfgRes,
      emailLogsRes,
      usersRes,
    ] = await Promise.all([
      this.supabase.from('unidades').select('*'),
      this.supabase.from('veiculos').select('*'),
      this.supabase.from('regras_preventivas').select('*'),
      this.supabase.from('lancamentos_financeiros_mensais').select('*'),
      this.supabase.from('manutencoes').select('*').order('data_execucao', { ascending: false }),
      this.supabase.from('historico_hodometro').select('*').order('created_at', { ascending: false }),
      this.supabase.from('orcamentos_setoriais').select('*'),
      this.supabase.from('notificacoes').select('*').order('created_at', { ascending: false }).limit(100),
      this.supabase.from('config_email_notificacoes').select('*').eq('id', 'default').maybeSingle(),
      this.supabase.from('logs_envio_email').select('*').order('created_at', { ascending: false }).limit(50),
      this.supabase.from('app_users').select('*'),
    ]);

    if (unitsRes.error || vehiclesRes.error) {
      throw new Error(unitsRes.error?.message || vehiclesRes.error?.message || 'Erro ao ler Supabase');
    }

    if (unitsRes.data && unitsRes.data.length > 0) {
      this.data.units = unitsRes.data.map((u) => ({
        codigo: u.codigo,
        nome: u.nome,
        orcamentoMensal: Number(u.orcamento_mensal),
        alertaPercentual: Number(u.alerta_percentual),
        ativa: Boolean(u.ativa),
      }));
    }

    if (vehiclesRes.data && vehiclesRes.data.length > 0) {
      this.data.vehicles = vehiclesRes.data.map((v) => ({
        placa: v.placa,
        codigoIdFrota: v.codigo_id_frota,
        unidadeCodigo: v.unidade_codigo,
        marcaModelo: v.marca_modelo,
        anoFabMod: v.ano_fab_mod,
        categoria: v.categoria,
        motorizacao: v.motorizacao,
        combustivel: v.combustivel,
        pbtTon: v.pbt_ton !== null ? Number(v.pbt_ton) : null,
        chassi: v.chassi,
        observacoes: v.observacoes,
        kmAtual: Number(v.km_atual),
        kmRodado2023: Number(v.km_rodado_2023),
        kmRodado2024: Number(v.km_rodado_2024),
        kmRodado2025: Number(v.km_rodado_2025),
        custoPorKmResumo: Number(v.custo_por_km_resumo),
        totalHistoricoResumo: Number(v.total_historico_resumo),
        origemDados: v.origem_dados,
        ativo: Boolean(v.ativo),
        updatedAt: v.updated_at,
      }));
    }

    if (rulesRes.data && rulesRes.data.length > 0) {
      this.data.preventiveRules = rulesRes.data.map((r) => ({
        id: r.id,
        placa: r.placa,
        tipoCodigo: r.tipo_codigo,
        tipoNome: r.tipo_nome,
        intervaloKm: Number(r.intervalo_km),
        faixaFabricante: r.faixa_fabricante,
        prazoMeses: Number(r.prazo_meses),
        alertaAntecipadoKm: Number(r.alerta_antecipado_km),
        checklist: Array.isArray(r.checklist) ? r.checklist : [],
        kmUltimaPreventiva: Number(r.km_ultima_preventiva),
        dataUltimaPreventiva: r.data_ultima_preventiva,
        perfilPadraoAuto: Boolean(r.perfil_padrao_auto),
        updatedAt: r.updated_at,
      }));
    }

    if (finRes.data && finRes.data.length > 0) {
      this.data.financialRecords = finRes.data.map((f) => ({
        id: f.id,
        placa: f.placa,
        unidadeCodigo: f.unidade_codigo,
        ano: Number(f.ano),
        mes: Number(f.mes),
        competencia: f.competencia,
        valor: Number(f.valor),
        categoriaDespesa: f.categoria_despesa,
        descricao: f.descricao,
        manutencaoId: f.manutencao_id,
        origemCsv: Boolean(f.origem_csv),
        createdBy: f.created_by,
        createdAt: f.created_at,
      }));
    }

    if (maintRes.data) {
      this.data.maintenances = maintRes.data.map((m) => ({
        id: m.id,
        placa: m.placa,
        unidadeCodigo: m.unidade_codigo,
        dataExecucao: m.data_execucao,
        kmExecucao: Number(m.km_execucao),
        tipoPreventiva: m.tipo_preventiva,
        categoriaDespesa: m.categoria_despesa,
        valor: Number(m.valor),
        fornecedor: m.fornecedor,
        observacoes: m.observacoes,
        checklistMarcado: Array.isArray(m.checklist_marcado) ? m.checklist_marcado : [],
        createdBy: m.created_by,
        createdAt: m.created_at,
      }));
    }

    if (odoRes.data) {
      this.data.odometerHistory = odoRes.data.map((o) => ({
        id: o.id,
        placa: o.placa,
        kmAnterior: Number(o.km_anterior),
        kmNovo: Number(o.km_novo),
        origem: o.origem,
        observacao: o.observacao,
        registradoPor: o.registrado_por,
        createdAt: o.created_at,
      }));
    }

    if (budgetsRes.data && budgetsRes.data.length > 0) {
      this.data.budgets = budgetsRes.data.map((b) => ({
        id: b.id,
        unidadeCodigo: b.unidade_codigo,
        categoriaDespesa: b.categoria_despesa,
        limiteMensal: Number(b.limite_mensal),
        alertaPct: Number(b.alerta_pct),
        updatedAt: b.updated_at,
      }));
    }

    if (notifRes.data) {
      this.data.notifications = notifRes.data.map((n) => ({
        id: n.id,
        tipo: n.tipo,
        severidade: n.severidade,
        titulo: n.titulo,
        mensagem: n.mensagem,
        placa: n.placa,
        unidadeCodigo: n.unidade_codigo,
        lida: Boolean(n.lida),
        createdAt: n.created_at,
      }));
    }

    if (emailCfgRes.data) {
      this.data.emailConfig = {
        ativo: Boolean(emailCfgRes.data.ativo),
        destinatarios: Array.isArray(emailCfgRes.data.destinatarios) ? emailCfgRes.data.destinatarios : [],
        webhookUrl: emailCfgRes.data.webhook_url || '',
        dispararVencidas: Boolean(emailCfgRes.data.disparar_vencidas),
        dispararProximas: Boolean(emailCfgRes.data.disparar_proximas),
        dispararOrcamento: Boolean(emailCfgRes.data.disparar_orcamento),
        updatedAt: emailCfgRes.data.updated_at,
      };
    }

    if (emailLogsRes.data) {
      this.data.emailLogs = emailLogsRes.data.map((l) => ({
        id: l.id,
        destinatarios: Array.isArray(l.destinatarios) ? l.destinatarios : [],
        assunto: l.assunto,
        corpo: l.corpo,
        tipoEvento: l.tipo_evento,
        status: l.status,
        respostaProvedor: l.resposta_provedor,
        createdAt: l.created_at,
      }));
    }

    if (usersRes.data) {
      this.data.users = usersRes.data.map((u) => ({
        id: u.id,
        nome: u.nome,
        email: u.email,
        passwordHash: u.password_hash,
        role: u.role,
        unidadeCodigo: u.unidade_codigo,
        ativo: Boolean(u.ativo),
        createdAt: u.created_at,
      }));
    }

    this.data.lastSyncedAt = new Date().toISOString();
    this.supabaseReady = true;
  }

  public async syncCsvToSupabase(): Promise<{ synced: boolean; message: string }> {
    if (!this.supabase) {
      return {
        synced: false,
        message: 'Variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não configuradas no ambiente.',
      };
    }

    const { error: uErr } = await this.supabase.from('unidades').upsert(
      this.data.units.map((u) => ({
        codigo: u.codigo,
        nome: u.nome,
        orcamento_mensal: u.orcamentoMensal,
        alerta_percentual: u.alertaPercentual,
        ativa: u.ativa,
      })),
      { onConflict: 'codigo' }
    );
    if (uErr) throw new Error(`Erro ao sincronizar unidades: ${uErr.message}`);

    const { error: vErr } = await this.supabase.from('veiculos').upsert(
      this.data.vehicles.map((v) => ({
        placa: v.placa,
        codigo_id_frota: v.codigoIdFrota,
        unidade_codigo: v.unidadeCodigo,
        marca_modelo: v.marcaModelo,
        ano_fab_mod: v.anoFabMod,
        categoria: v.categoria,
        motorizacao: v.motorizacao,
        combustivel: v.combustivel,
        pbt_ton: v.pbtTon,
        chassi: v.chassi,
        observacoes: v.observacoes,
        km_atual: v.kmAtual,
        km_rodado_2023: v.kmRodado2023,
        km_rodado_2024: v.kmRodado2024,
        km_rodado_2025: v.kmRodado2025,
        custo_por_km_resumo: v.custoPorKmResumo,
        total_historico_resumo: v.totalHistoricoResumo,
        origem_dados: v.origemDados,
        ativo: v.ativo,
        updated_at: v.updatedAt,
      })),
      { onConflict: 'placa' }
    );
    if (vErr) throw new Error(`Erro ao sincronizar veiculos: ${vErr.message}`);

    const { error: rErr } = await this.supabase.from('regras_preventivas').upsert(
      this.data.preventiveRules.map((r) => ({
        id: r.id,
        placa: r.placa,
        tipo_codigo: r.tipoCodigo,
        tipo_nome: r.tipoNome,
        intervalo_km: r.intervaloKm,
        faixa_fabricante: r.faixaFabricante,
        prazo_meses: r.prazoMeses,
        alerta_antecipado_km: r.alertaAntecipadoKm,
        checklist: r.checklist,
        km_ultima_preventiva: r.kmUltimaPreventiva,
        data_ultima_preventiva: r.dataUltimaPreventiva,
        perfil_padrao_auto: r.perfilPadraoAuto,
        updated_at: r.updatedAt,
      })),
      { onConflict: 'id' }
    );
    if (rErr) throw new Error(`Erro ao sincronizar regras preventivas: ${rErr.message}`);

    // Upsert financial records in chunks of 100
    for (let i = 0; i < this.data.financialRecords.length; i += 100) {
      const chunk = this.data.financialRecords.slice(i, i + 100);
      const { error: fErr } = await this.supabase.from('lancamentos_financeiros_mensais').upsert(
        chunk.map((f) => ({
          id: f.id,
          placa: f.placa,
          unidade_codigo: f.unidadeCodigo,
          ano: f.ano,
          mes: f.mes,
          competencia: f.competencia,
          valor: f.valor,
          categoria_despesa: f.categoriaDespesa,
          descricao: f.descricao,
          manutencao_id: f.manutencaoId,
          origem_csv: f.origemCsv,
          created_by: f.createdBy,
          created_at: f.createdAt,
        })),
        { onConflict: 'id' }
      );
      if (fErr) throw new Error(`Erro ao sincronizar financeiro: ${fErr.message}`);
    }

    if (this.data.odometerHistory.length > 0) {
      const { error: oErr } = await this.supabase.from('historico_hodometro').upsert(
        this.data.odometerHistory.map((o) => ({
          id: o.id,
          placa: o.placa,
          km_anterior: o.kmAnterior,
          km_novo: o.kmNovo,
          origem: o.origem,
          observacao: o.observacao,
          registrado_por: o.registradoPor,
          created_at: o.createdAt,
        })),
        { onConflict: 'id' }
      );
      if (oErr) throw new Error(`Erro ao sincronizar hodometro: ${oErr.message}`);
    }

    if (this.data.budgets.length > 0) {
      const { error: bErr } = await this.supabase.from('orcamentos_setoriais').upsert(
        this.data.budgets.map((b) => ({
          id: b.id,
          unidade_codigo: b.unidadeCodigo,
          categoria_despesa: b.categoriaDespesa,
          limite_mensal: b.limiteMensal,
          alerta_pct: b.alertaPct,
          updated_at: b.updatedAt,
        })),
        { onConflict: 'id' }
      );
      if (bErr) throw new Error(`Erro ao sincronizar orcamentos: ${bErr.message}`);
    }

    this.data.lastSyncedAt = new Date().toISOString();
    this.supabaseReady = true;
    this.emit('state:updated', { reason: 'supabase_sync' });
    return {
      synced: true,
      message: `${this.data.vehicles.length} veículos e ${this.data.financialRecords.length} lançamentos sincronizados com o Supabase.`,
    };
  }

  public getSupabaseInfo(): SupabaseConnectionInfo {
    const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
    const masked = rawUrl ? rawUrl.replace(/^(https:\/\/[a-z0-9]{4})[a-z0-9-]+(.*)$/i, '$1••••$2') : null;
    return {
      configured: this.supabaseConfigured && this.supabaseReady,
      mode: this.supabaseConfigured && this.supabaseReady ? 'supabase' : 'csv_runtime_fallback',
      urlMasked: masked,
      realtimeEnabled: true,
      lastSyncedAt: this.data.lastSyncedAt,
      counts: {
        vehicles: this.data.vehicles.length,
        rules: this.data.preventiveRules.length,
        financialRecords: this.data.financialRecords.length,
        maintenances: this.data.maintenances.length,
      },
    };
  }

  public getPublicState(): FleetStatePayload {
    return {
      units: this.data.units,
      vehicles: this.data.vehicles,
      preventiveRules: this.data.preventiveRules,
      financialRecords: this.data.financialRecords,
      maintenances: this.data.maintenances,
      odometerHistory: this.data.odometerHistory,
      budgets: this.data.budgets,
      notifications: this.data.notifications,
      emailConfig: this.data.emailConfig,
      emailLogs: this.data.emailLogs,
      users: this.data.users.map(({ passwordHash: _ph, ...safe }) => safe),
      supabaseInfo: this.getSupabaseInfo(),
    };
  }

  // --- Users & Auth ---
  public getUsersCount(): number {
    return this.data.users.length;
  }

  public async getUserById(id: string): Promise<StoredUser | null> {
    return this.data.users.find((u) => u.id === id) || null;
  }

  public async getUserByEmail(email: string): Promise<StoredUser | null> {
    const clean = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === clean) || null;
  }

  public async createUser(input: {
    nome: string;
    email: string;
    password: string;
    role: UserRole;
    unidadeCodigo: string;
  }): Promise<AppUser> {
    const cleanEmail = input.email.trim().toLowerCase();
    if (this.data.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error('Já existe um usuário cadastrado com este e-mail.');
    }
    const user: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      nome: input.nome.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(input.password),
      role: input.role,
      unidadeCodigo: input.unidadeCodigo,
      ativo: true,
      createdAt: new Date().toISOString(),
    };

    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('app_users').insert({
        id: user.id,
        nome: user.nome,
        email: user.email,
        password_hash: user.passwordHash,
        role: user.role,
        unidade_codigo: user.unidadeCodigo,
        ativo: user.ativo,
        created_at: user.createdAt,
      });
      if (error) throw new Error(error.message);
    }

    this.data.users.push(user);
    this.emit('state:updated', { reason: 'user_created' });
    const { passwordHash: _ph, ...safe } = user;
    return safe;
  }

  public async updateUser(
    id: string,
    patch: Partial<{ nome: string; role: UserRole; unidadeCodigo: string; ativo: boolean; password: string }>
  ): Promise<AppUser> {
    const user = this.data.users.find((u) => u.id === id);
    if (!user) throw new Error('Usuário não encontrado.');

    if (patch.nome !== undefined) user.nome = patch.nome.trim();
    if (patch.role !== undefined) user.role = patch.role;
    if (patch.unidadeCodigo !== undefined) user.unidadeCodigo = patch.unidadeCodigo;
    if (patch.ativo !== undefined) user.ativo = patch.ativo;
    if (patch.password && patch.password.trim().length >= 4) {
      user.passwordHash = hashPassword(patch.password.trim());
    }

    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase
        .from('app_users')
        .update({
          nome: user.nome,
          role: user.role,
          unidade_codigo: user.unidadeCodigo,
          ativo: user.ativo,
          password_hash: user.passwordHash,
        })
        .eq('id', id);
      if (error) throw new Error(error.message);
    }

    this.emit('state:updated', { reason: 'user_updated' });
    const { passwordHash: _ph, ...safe } = user;
    return safe;
  }

  // --- Units ---
  public async upsertUnit(unit: Unit): Promise<Unit> {
    const cleanCode = unit.codigo.trim().toUpperCase();
    const normalized: Unit = { ...unit, codigo: cleanCode };
    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('unidades').upsert(
        {
          codigo: normalized.codigo,
          nome: normalized.nome,
          orcamento_mensal: normalized.orcamentoMensal,
          alerta_percentual: normalized.alertaPercentual,
          ativa: normalized.ativa,
        },
        { onConflict: 'codigo' }
      );
      if (error) throw new Error(error.message);
    }

    const idx = this.data.units.findIndex((u) => u.codigo === cleanCode);
    if (idx >= 0) this.data.units[idx] = normalized;
    else this.data.units.push(normalized);

    // Ensure default budget row exists for unit
    const hasBudget = this.data.budgets.some(
      (b) => b.unidadeCodigo === cleanCode && b.categoriaDespesa === 'TODAS'
    );
    if (!hasBudget) {
      await this.upsertBudget({
        id: `budget-${cleanCode}-TODAS`,
        unidadeCodigo: cleanCode,
        categoriaDespesa: 'TODAS',
        limiteMensal: normalized.orcamentoMensal,
        alertaPct: normalized.alertaPercentual,
        updatedAt: new Date().toISOString(),
      });
    }

    this.evaluateAndRefreshAlerts();
    this.emit('state:updated', { reason: 'unit_upserted' });
    return normalized;
  }

  // --- Vehicles ---
  public getVehicle(placaRaw: string): Vehicle | undefined {
    const placa = normalizePlate(placaRaw);
    return this.data.vehicles.find((v) => v.placa === placa);
  }

  public async upsertVehicle(input: Partial<Vehicle> & { placa: string }): Promise<Vehicle> {
    const placa = normalizePlate(input.placa);
    if (!placa || placa.length < 6) {
      throw new Error('Placa inválida.');
    }
    const nowIso = new Date().toISOString();
    const existing = this.data.vehicles.find((v) => v.placa === placa);
    const vehicle: Vehicle = existing
      ? {
          ...existing,
          ...input,
          placa,
          updatedAt: nowIso,
        }
      : {
          placa,
          codigoIdFrota: input.codigoIdFrota || placa,
          unidadeCodigo: input.unidadeCodigo || 'MATRIZ',
          marcaModelo: input.marcaModelo || 'Novo Veículo',
          anoFabMod: input.anoFabMod || '',
          categoria: input.categoria || 'Utilitário Carga (VUC)',
          motorizacao: input.motorizacao || '',
          combustivel: input.combustivel || 'Diesel',
          pbtTon: input.pbtTon ?? null,
          chassi: input.chassi || '',
          observacoes: input.observacoes || '',
          kmAtual: input.kmAtual ?? 0,
          kmRodado2023: 0,
          kmRodado2024: 0,
          kmRodado2025: 0,
          custoPorKmResumo: 0,
          totalHistoricoResumo: 0,
          origemDados: 'manual',
          ativo: input.ativo ?? true,
          updatedAt: nowIso,
        };

    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('veiculos').upsert(
        {
          placa: vehicle.placa,
          codigo_id_frota: vehicle.codigoIdFrota,
          unidade_codigo: vehicle.unidadeCodigo,
          marca_modelo: vehicle.marcaModelo,
          ano_fab_mod: vehicle.anoFabMod,
          categoria: vehicle.categoria,
          motorizacao: vehicle.motorizacao,
          combustivel: vehicle.combustivel,
          pbt_ton: vehicle.pbtTon,
          chassi: vehicle.chassi,
          observacoes: vehicle.observacoes,
          km_atual: vehicle.kmAtual,
          km_rodado_2023: vehicle.kmRodado2023,
          km_rodado_2024: vehicle.kmRodado2024,
          km_rodado_2025: vehicle.kmRodado2025,
          custo_por_km_resumo: vehicle.custoPorKmResumo,
          total_historico_resumo: vehicle.totalHistoricoResumo,
          origem_dados: vehicle.origemDados,
          ativo: vehicle.ativo,
          updated_at: vehicle.updatedAt,
        },
        { onConflict: 'placa' }
      );
      if (error) throw new Error(error.message);
    }

    if (existing) {
      const idx = this.data.vehicles.findIndex((v) => v.placa === placa);
      this.data.vehicles[idx] = vehicle;
    } else {
      this.data.vehicles.push(vehicle);
      // Add default preventive rules if none exist
      const hasRules = this.data.preventiveRules.some((r) => r.placa === placa);
      if (!hasRules) {
        const defaultBasica: PreventiveRule = {
          id: `rule-${placa}-BASICA`,
          placa,
          tipoCodigo: 'BASICA',
          tipoNome: 'Básica (Perfil Padrão Editável)',
          intervaloKm: 15000,
          faixaFabricante: '15.000 km',
          prazoMeses: 6,
          alertaAntecipadoKm: 1500,
          checklist: ['Trocar óleo e filtro de óleo', 'Verificar freios e pneus'],
          kmUltimaPreventiva: vehicle.kmAtual,
          dataUltimaPreventiva: nowIso.slice(0, 10),
          perfilPadraoAuto: true,
          updatedAt: nowIso,
        };
        await this.updatePreventiveRule(defaultBasica);
      }
    }

    this.evaluateAndRefreshAlerts();
    this.emit('state:updated', { reason: 'vehicle_upserted', placa });
    return vehicle;
  }

  // --- Preventive Rules ---
  public async updatePreventiveRule(rule: PreventiveRule): Promise<PreventiveRule> {
    const updated: PreventiveRule = {
      ...rule,
      updatedAt: new Date().toISOString(),
    };
    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('regras_preventivas').upsert(
        {
          id: updated.id,
          placa: updated.placa,
          tipo_codigo: updated.tipoCodigo,
          tipo_nome: updated.tipoNome,
          intervalo_km: updated.intervaloKm,
          faixa_fabricante: updated.faixaFabricante,
          prazo_meses: updated.prazoMeses,
          alerta_antecipado_km: updated.alertaAntecipadoKm,
          checklist: updated.checklist,
          km_ultima_preventiva: updated.kmUltimaPreventiva,
          data_ultima_preventiva: updated.dataUltimaPreventiva,
          perfil_padrao_auto: updated.perfilPadraoAuto,
          updated_at: updated.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) throw new Error(error.message);
    }

    const idx = this.data.preventiveRules.findIndex((r) => r.id === updated.id);
    if (idx >= 0) this.data.preventiveRules[idx] = updated;
    else this.data.preventiveRules.push(updated);

    this.evaluateAndRefreshAlerts();
    this.emit('state:updated', { reason: 'rule_updated', placa: updated.placa });
    return updated;
  }

  // --- Odometer Update ---
  public async updateVehicleOdometer(params: {
    placa: string;
    kmNovo: number;
    observacao?: string;
    registradoPor: string;
  }): Promise<{ vehicle: Vehicle; odometerEntry: OdometerHistoryRecord }> {
    const placa = normalizePlate(params.placa);
    const vehicle = this.data.vehicles.find((v) => v.placa === placa);
    if (!vehicle) throw new Error('Veículo não encontrado.');
    if (!Number.isFinite(params.kmNovo) || params.kmNovo < 0) {
      throw new Error('KM inválido.');
    }

    const nowIso = new Date().toISOString();
    const kmAnterior = vehicle.kmAtual;
    vehicle.kmAtual = Math.round(params.kmNovo);
    vehicle.updatedAt = nowIso;

    const entry: OdometerHistoryRecord = {
      id: `odo-${crypto.randomUUID()}`,
      placa,
      kmAnterior,
      kmNovo: vehicle.kmAtual,
      origem: 'atualizacao_km',
      observacao: params.observacao?.trim() || 'Atualização de hodômetro',
      registradoPor: params.registradoPor,
      createdAt: nowIso,
    };

    if (this.supabase && this.supabaseReady) {
      const { error: vErr } = await this.supabase
        .from('veiculos')
        .update({ km_atual: vehicle.kmAtual, updated_at: nowIso })
        .eq('placa', placa);
      if (vErr) throw new Error(vErr.message);

      const { error: oErr } = await this.supabase.from('historico_hodometro').insert({
        id: entry.id,
        placa: entry.placa,
        km_anterior: entry.kmAnterior,
        km_novo: entry.kmNovo,
        origem: entry.origem,
        observacao: entry.observacao,
        registrado_por: entry.registradoPor,
        created_at: entry.createdAt,
      });
      if (oErr) throw new Error(oErr.message);
    }

    this.data.odometerHistory.unshift(entry);
    this.evaluateAndRefreshAlerts();
    this.emit('vehicle:km_updated', { placa, kmAtual: vehicle.kmAtual });
    return { vehicle, odometerEntry: entry };
  }

  // --- Maintenance Logging + Cascade + Financial Entry ---
  public async logMaintenance(params: {
    placa: string;
    dataExecucao: string;
    kmExecucao: number;
    tipoPreventiva: MaintenanceType;
    categoriaDespesa: ExpenseCategory;
    valor: number;
    fornecedor?: string;
    observacoes?: string;
    checklistMarcado?: string[];
    createdBy: string;
  }): Promise<{ maintenance: MaintenanceRecord }> {
    const placa = normalizePlate(params.placa);
    const vehicle = this.data.vehicles.find((v) => v.placa === placa);
    if (!vehicle) throw new Error('Veículo não encontrado.');

    const nowIso = new Date().toISOString();
    const kmExec = Math.round(params.kmExecucao);
    const maint: MaintenanceRecord = {
      id: `mnt-${crypto.randomUUID()}`,
      placa,
      unidadeCodigo: vehicle.unidadeCodigo,
      dataExecucao: params.dataExecucao,
      kmExecucao: kmExec,
      tipoPreventiva: params.tipoPreventiva,
      categoriaDespesa: params.categoriaDespesa,
      valor: Math.round((params.valor || 0) * 100) / 100,
      fornecedor: params.fornecedor?.trim() || '',
      observacoes: params.observacoes?.trim() || '',
      checklistMarcado: params.checklistMarcado || [],
      createdBy: params.createdBy,
      createdAt: nowIso,
    };

    // 1. Update odometer if execution KM >= current KM (or record odometer log)
    const kmAnterior = vehicle.kmAtual;
    if (kmExec >= vehicle.kmAtual) {
      vehicle.kmAtual = kmExec;
      vehicle.updatedAt = nowIso;
    }

    const odoEntry: OdometerHistoryRecord = {
      id: `odo-${crypto.randomUUID()}`,
      placa,
      kmAnterior,
      kmNovo: kmExec,
      origem: 'manutencao',
      observacao: `Manutenção ${params.tipoPreventiva} (${params.categoriaDespesa})`,
      registradoPor: params.createdBy,
      createdAt: nowIso,
    };

    // 2. Cascade preventive rules (COMPLETA -> INTERMEDIARIA & BASICA; INTERMEDIARIA -> BASICA)
    const tiersToUpdate = getTiersToCascadeUpdate(params.tipoPreventiva);
    const updatedRules: PreventiveRule[] = [];
    for (const tier of tiersToUpdate) {
      const rule = this.data.preventiveRules.find(
        (r) => r.placa === placa && r.tipoCodigo === tier
      );
      if (rule) {
        rule.kmUltimaPreventiva = kmExec;
        rule.dataUltimaPreventiva = params.dataExecucao;
        rule.updatedAt = nowIso;
        updatedRules.push(rule);
      }
    }

    // 3. Create financial expense entry if valor > 0
    let finEntry: MonthlyFinancialRecord | null = null;
    if (maint.valor > 0) {
      const [yStr, mStr] = params.dataExecucao.split('-');
      const ano = Number.parseInt(yStr, 10) || new Date().getFullYear();
      const mes = Number.parseInt(mStr, 10) || new Date().getMonth() + 1;
      finEntry = {
        id: `fin-${crypto.randomUUID()}`,
        placa,
        unidadeCodigo: vehicle.unidadeCodigo,
        ano,
        mes,
        competencia: `${ano}-${String(mes).padStart(2, '0')}`,
        valor: maint.valor,
        categoriaDespesa: params.categoriaDespesa,
        descricao: `${params.tipoPreventiva} - ${params.observacoes || params.fornecedor || 'Manutenção registrada'}`,
        manutencaoId: maint.id,
        origemCsv: false,
        createdBy: params.createdBy,
        createdAt: nowIso,
      };
    }

    if (this.supabase && this.supabaseReady) {
      const { error: mErr } = await this.supabase.from('manutencoes').insert({
        id: maint.id,
        placa: maint.placa,
        unidade_codigo: maint.unidadeCodigo,
        data_execucao: maint.dataExecucao,
        km_execucao: maint.kmExecucao,
        tipo_preventiva: maint.tipoPreventiva,
        categoria_despesa: maint.categoriaDespesa,
        valor: maint.valor,
        fornecedor: maint.fornecedor,
        observacoes: maint.observacoes,
        checklist_marcado: maint.checklistMarcado,
        created_by: maint.createdBy,
        created_at: maint.createdAt,
      });
      if (mErr) throw new Error(mErr.message);

      await this.supabase
        .from('veiculos')
        .update({ km_atual: vehicle.kmAtual, updated_at: vehicle.updatedAt })
        .eq('placa', placa);

      await this.supabase.from('historico_hodometro').insert({
        id: odoEntry.id,
        placa: odoEntry.placa,
        km_anterior: odoEntry.kmAnterior,
        km_novo: odoEntry.kmNovo,
        origem: odoEntry.origem,
        observacao: odoEntry.observacao,
        registrado_por: odoEntry.registradoPor,
        created_at: odoEntry.createdAt,
      });

      for (const r of updatedRules) {
        await this.supabase
          .from('regras_preventivas')
          .update({
            km_ultima_preventiva: r.kmUltimaPreventiva,
            data_ultima_preventiva: r.dataUltimaPreventiva,
            updated_at: r.updatedAt,
          })
          .eq('id', r.id);
      }

      if (finEntry) {
        await this.supabase.from('lancamentos_financeiros_mensais').insert({
          id: finEntry.id,
          placa: finEntry.placa,
          unidade_codigo: finEntry.unidadeCodigo,
          ano: finEntry.ano,
          mes: finEntry.mes,
          competencia: finEntry.competencia,
          valor: finEntry.valor,
          categoria_despesa: finEntry.categoriaDespesa,
          descricao: finEntry.descricao,
          manutencao_id: finEntry.manutencaoId,
          origem_csv: false,
          created_by: finEntry.createdBy,
          created_at: finEntry.createdAt,
        });
      }
    }

    this.data.maintenances.unshift(maint);
    this.data.odometerHistory.unshift(odoEntry);
    if (finEntry) {
      this.data.financialRecords.unshift(finEntry);
    }

    this.evaluateAndRefreshAlerts();
    this.emit('maintenance:logged', { maint });
    return { maintenance: maint };
  }

  // --- Financial Expense Entry ---
  public async addFinancialRecord(params: {
    placa: string;
    competencia: string; // YYYY-MM
    valor: number;
    categoriaDespesa: ExpenseCategory;
    descricao: string;
    createdBy: string;
  }): Promise<MonthlyFinancialRecord> {
    const placa = normalizePlate(params.placa);
    const vehicle = this.data.vehicles.find((v) => v.placa === placa);
    if (!vehicle) throw new Error('Veículo não encontrado.');
    const [yStr, mStr] = params.competencia.split('-');
    const ano = Number.parseInt(yStr, 10);
    const mes = Number.parseInt(mStr, 10);
    if (!ano || !mes || mes < 1 || mes > 12) {
      throw new Error('Competência inválida. Use AAAA-MM.');
    }

    const record: MonthlyFinancialRecord = {
      id: `fin-${crypto.randomUUID()}`,
      placa,
      unidadeCodigo: vehicle.unidadeCodigo,
      ano,
      mes,
      competencia: `${ano}-${String(mes).padStart(2, '0')}`,
      valor: Math.round(params.valor * 100) / 100,
      categoriaDespesa: params.categoriaDespesa,
      descricao: params.descricao.trim() || 'Lançamento financeiro manual',
      manutencaoId: null,
      origemCsv: false,
      createdBy: params.createdBy,
      createdAt: new Date().toISOString(),
    };

    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('lancamentos_financeiros_mensais').insert({
        id: record.id,
        placa: record.placa,
        unidade_codigo: record.unidadeCodigo,
        ano: record.ano,
        mes: record.mes,
        competencia: record.competencia,
        valor: record.valor,
        categoria_despesa: record.categoriaDespesa,
        descricao: record.descricao,
        manutencao_id: null,
        origem_csv: false,
        created_by: record.createdBy,
        created_at: record.createdAt,
      });
      if (error) throw new Error(error.message);
    }

    this.data.financialRecords.unshift(record);
    this.evaluateAndRefreshAlerts();
    this.emit('state:updated', { reason: 'financial_added', placa });
    return record;
  }

  // --- Budgets ---
  public async upsertBudget(budget: SectorBudget): Promise<SectorBudget> {
    const updated: SectorBudget = {
      ...budget,
      id: budget.id || `budget-${budget.unidadeCodigo}-${budget.categoriaDespesa}`,
      updatedAt: new Date().toISOString(),
    };

    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('orcamentos_setoriais').upsert(
        {
          id: updated.id,
          unidade_codigo: updated.unidadeCodigo,
          categoria_despesa: updated.categoriaDespesa,
          limite_mensal: updated.limiteMensal,
          alerta_pct: updated.alertaPct,
          updated_at: updated.updatedAt,
        },
        { onConflict: 'unidade_codigo,categoria_despesa' }
      );
      if (error) throw new Error(error.message);
    }

    const idx = this.data.budgets.findIndex(
      (b) =>
        b.unidadeCodigo === updated.unidadeCodigo &&
        b.categoriaDespesa === updated.categoriaDespesa
    );
    if (idx >= 0) this.data.budgets[idx] = updated;
    else this.data.budgets.push(updated);

    this.evaluateAndRefreshAlerts();
    this.emit('state:updated', { reason: 'budget_updated' });
    return updated;
  }

  // --- Alerts & Notifications ---
  public evaluateAndRefreshAlerts(): void {
    const nowIso = new Date().toISOString();
    const existingKeys = new Set(
      this.data.notifications.map((n) => `${n.tipo}|${n.placa || ''}|${n.unidadeCodigo || ''}`)
    );

    const newNotifications: AppNotification[] = [];

    // 1. Check Preventive Maintenance Statuses
    for (const v of this.data.vehicles) {
      const status = getOverallVehiclePreventiveStatus(v, this.data.preventiveRules);
      if (status.worstStatus === 'Vencida' && status.primaryPlan) {
        const key = `preventiva_vencida|${v.placa}|${v.unidadeCodigo}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newNotifications.push({
            id: `notif-venc-${v.placa}`,
            tipo: 'preventiva_vencida',
            severidade: 'critica',
            titulo: `Preventiva vencida · ${v.placa}`,
            mensagem: `${v.marcaModelo} (${v.unidadeCodigo}): ${status.primaryPlan.rule.tipoCodigo} — ${status.primaryPlan.motivoStatus}.`,
            placa: v.placa,
            unidadeCodigo: v.unidadeCodigo,
            lida: false,
            createdAt: nowIso,
          });
        }
      } else if (status.worstStatus === 'Alerta Próximo' && status.primaryPlan) {
        const key = `preventiva_proxima|${v.placa}|${v.unidadeCodigo}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newNotifications.push({
            id: `notif-prox-${v.placa}`,
            tipo: 'preventiva_proxima',
            severidade: 'alerta',
            titulo: `Preventiva próxima · ${v.placa}`,
            mensagem: `${v.marcaModelo} (${v.unidadeCodigo}): ${status.primaryPlan.rule.tipoCodigo} — ${status.primaryPlan.motivoStatus}.`,
            placa: v.placa,
            unidadeCodigo: v.unidadeCodigo,
            lida: false,
            createdAt: nowIso,
          });
        }
      }
    }

    // 2. Check Monthly Sector Budgets against latest active competence (or current month)
    const latestCompetencia =
      this.data.financialRecords
        .map((f) => f.competencia)
        .sort()
        .pop() || nowIso.slice(0, 7);

    for (const budget of this.data.budgets) {
      if (budget.limiteMensal <= 0) continue;
      const spent = this.data.financialRecords
        .filter(
          (f) =>
            f.unidadeCodigo === budget.unidadeCodigo &&
            f.competencia === latestCompetencia &&
            (budget.categoriaDespesa === 'TODAS' || f.categoriaDespesa === budget.categoriaDespesa)
        )
        .reduce((acc, cur) => acc + cur.valor, 0);

      const pct = (spent / budget.limiteMensal) * 100;
      if (pct >= 100) {
        const key = `orcamento_excedido||${budget.unidadeCodigo}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newNotifications.push({
            id: `notif-bud-exc-${budget.unidadeCodigo}-${latestCompetencia}`,
            tipo: 'orcamento_excedido',
            severidade: 'critica',
            titulo: `Orçamento excedido · Unidade ${budget.unidadeCodigo}`,
            mensagem: `Competência ${latestCompetencia}: gasto de R$ ${spent.toFixed(2)} atingiu ${pct.toFixed(0)}% do teto de R$ ${budget.limiteMensal.toFixed(2)}.`,
            placa: null,
            unidadeCodigo: budget.unidadeCodigo,
            lida: false,
            createdAt: nowIso,
          });
        }
      } else if (pct >= budget.alertaPct) {
        const key = `orcamento_alerta||${budget.unidadeCodigo}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newNotifications.push({
            id: `notif-bud-warn-${budget.unidadeCodigo}-${latestCompetencia}`,
            tipo: 'orcamento_alerta',
            severidade: 'alerta',
            titulo: `Alerta de orçamento · Unidade ${budget.unidadeCodigo}`,
            mensagem: `Competência ${latestCompetencia}: consumo em ${pct.toFixed(0)}% do orçamento configurado.`,
            placa: null,
            unidadeCodigo: budget.unidadeCodigo,
            lida: false,
            createdAt: nowIso,
          });
        }
      }
    }

    if (newNotifications.length > 0) {
      this.data.notifications = [...newNotifications, ...this.data.notifications].slice(0, 120);
      if (this.supabase && this.supabaseReady) {
        void this.supabase.from('notificacoes').upsert(
          newNotifications.map((n) => ({
            id: n.id,
            tipo: n.tipo,
            severidade: n.severidade,
            titulo: n.titulo,
            mensagem: n.mensagem,
            placa: n.placa,
            unidade_codigo: n.unidadeCodigo,
            lida: n.lida,
            created_at: n.createdAt,
          })),
          { onConflict: 'id' }
        );
      }
    }
  }

  public async markNotificationRead(id: string): Promise<void> {
    const n = this.data.notifications.find((item) => item.id === id);
    if (n) {
      n.lida = true;
      if (this.supabase && this.supabaseReady) {
        await this.supabase.from('notificacoes').update({ lida: true }).eq('id', id);
      }
      this.emit('state:updated', { reason: 'notification_read' });
    }
  }

  public async markAllNotificationsRead(): Promise<void> {
    this.data.notifications.forEach((n) => {
      n.lida = true;
    });
    if (this.supabase && this.supabaseReady) {
      await this.supabase.from('notificacoes').update({ lida: true }).eq('lida', false);
    }
    this.emit('state:updated', { reason: 'notifications_read_all' });
  }

  // --- Email Configuration & Dispatch ---
  public async updateEmailConfig(cfg: EmailNotificationConfig): Promise<EmailNotificationConfig> {
    const updated: EmailNotificationConfig = {
      ...cfg,
      updatedAt: new Date().toISOString(),
    };
    if (this.supabase && this.supabaseReady) {
      const { error } = await this.supabase.from('config_email_notificacoes').upsert(
        {
          id: 'default',
          ativo: updated.ativo,
          destinatarios: updated.destinatarios,
          webhook_url: updated.webhookUrl,
          disparar_vencidas: updated.dispararVencidas,
          disparar_proximas: updated.dispararProximas,
          disparar_orcamento: updated.dispararOrcamento,
          updated_at: updated.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) throw new Error(error.message);
    }
    this.data.emailConfig = updated;
    this.emit('state:updated', { reason: 'email_config_updated' });
    return updated;
  }

  public async dispatchEmailAlerts(customRecipients?: string[]): Promise<EmailDispatchLog> {
    const recipients =
      customRecipients && customRecipients.length > 0
        ? customRecipients
        : this.data.emailConfig.destinatarios;

    if (recipients.length === 0) {
      throw new Error('Informe ao menos um destinatário de e-mail para realizar o disparo.');
    }

    const criticalAlerts = this.data.notifications.filter((n) => !n.lida || n.severidade === 'critica');
    const assunto = `[FrotaGest] Resumo de Alertas (${criticalAlerts.length} pendência(s))`;
    const corpoLines = [
      `Resumo Operacional e Financeiro FrotaGest`,
      `Data/Hora: ${new Date().toLocaleString('pt-BR')}`,
      `Total de alertas ativos: ${criticalAlerts.length}`,
      '',
      ...criticalAlerts.slice(0, 20).map((a) => `- [${a.severidade.toUpperCase()}] ${a.titulo}: ${a.mensagem}`),
    ];
    const corpo = corpoLines.join('\n');

    let status: 'enviado' | 'enfileirado' | 'erro' = 'enfileirado';
    let respostaProvedor = 'Registrado na fila de envio (configure RESEND_API_KEY ou Webhook HTTPS para disparo automático externo).';

    const resendKey = process.env.RESEND_API_KEY;
    const webhookUrl = this.data.emailConfig.webhookUrl || process.env.EMAIL_WEBHOOK_URL || '';

    if (resendKey) {
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM || 'FrotaGest <alertas@frotagest.app>',
            to: recipients,
            subject: assunto,
            text: corpo,
          }),
        });
        const json = await resp.json().catch(() => ({}));
        if (resp.ok) {
          status = 'enviado';
          respostaProvedor = `Resend API OK (${(json as { id?: string }).id || resp.status})`;
        } else {
          status = 'erro';
          respostaProvedor = `Resend HTTP ${resp.status}: ${JSON.stringify(json)}`;
        }
      } catch (err) {
        status = 'erro';
        respostaProvedor = `Erro Resend: ${(err as Error).message}`;
      }
    } else if (webhookUrl) {
      if (!isSafeExternalWebhookUrl(webhookUrl)) {
        status = 'erro';
        respostaProvedor = 'URL de webhook inválida ou bloqueada por política de rede segura.';
      } else {
        try {
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipients,
              subject: assunto,
              text: corpo,
              alertsCount: criticalAlerts.length,
              timestamp: new Date().toISOString(),
            }),
          });
          status = resp.ok ? 'enviado' : 'erro';
          respostaProvedor = `Webhook HTTP ${resp.status}`;
        } catch (err) {
          status = 'erro';
          respostaProvedor = `Erro Webhook: ${(err as Error).message}`;
        }
      }
    }

    const log: EmailDispatchLog = {
      id: `mail-${crypto.randomUUID()}`,
      destinatarios: recipients,
      assunto,
      corpo,
      tipoEvento: 'disparo_manual_ou_alerta',
      status,
      respostaProvedor,
      createdAt: new Date().toISOString(),
    };

    if (this.supabase && this.supabaseReady) {
      await this.supabase.from('logs_envio_email').insert({
        id: log.id,
        destinatarios: log.destinatarios,
        assunto: log.assunto,
        corpo: log.corpo,
        tipo_evento: log.tipoEvento,
        status: log.status,
        resposta_provedor: log.respostaProvedor,
        created_at: log.createdAt,
      });
    }

    this.data.emailLogs.unshift(log);
    this.emit('state:updated', { reason: 'email_dispatched' });
    return log;
  }
}
