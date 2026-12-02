import fs from 'fs';
import path from 'path';
import type { ImportedCsvData } from './csvImporter.ts';

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlNum(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'NULL';
  return String(val);
}

function sqlBool(val: boolean): string {
  return val ? 'TRUE' : 'FALSE';
}

function sqlTextArray(arr: string[]): string {
  return `'${JSON.stringify(arr).replace(/'/g, "''")}'::jsonb`;
}

export function generateSchemaSql(): string {
  return `-- ============================================================================
-- FrotaGest - Schema PostgreSQL / Supabase
-- Compativel com Supabase (PostgreSQL 15+), Realtime e Row Level Security (RLS)
-- Chave primaria normalizada: placa (ex: DTB9H16)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Unidades Operacionais (RJ, SP, MATRIZ, etc.)
CREATE TABLE IF NOT EXISTS public.unidades (
  codigo TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  orcamento_mensal NUMERIC(12,2) NOT NULL DEFAULT 15000.00,
  alerta_percentual INTEGER NOT NULL DEFAULT 80,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Veiculos (Unificacao dos 9 CSVs pela Placa normalizada)
CREATE TABLE IF NOT EXISTS public.veiculos (
  placa TEXT PRIMARY KEY CHECK (placa = UPPER(REGEXP_REPLACE(placa, '[^A-Z0-9]', '', 'g'))),
  codigo_id_frota TEXT NOT NULL DEFAULT '',
  unidade_codigo TEXT NOT NULL REFERENCES public.unidades(codigo) ON UPDATE CASCADE,
  marca_modelo TEXT NOT NULL DEFAULT '',
  ano_fab_mod TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'Frota',
  motorizacao TEXT NOT NULL DEFAULT '',
  combustivel TEXT NOT NULL DEFAULT '',
  pbt_ton NUMERIC(8,2),
  chassi TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  km_atual INTEGER NOT NULL DEFAULT 0,
  km_rodado_2023 INTEGER NOT NULL DEFAULT 0,
  km_rodado_2024 INTEGER NOT NULL DEFAULT 0,
  km_rodado_2025 INTEGER NOT NULL DEFAULT 0,
  custo_por_km_resumo NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_historico_resumo NUMERIC(14,2) NOT NULL DEFAULT 0,
  origem_dados TEXT NOT NULL DEFAULT 'frota_e_financeiro',
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Regras Preventivas por Veiculo e Nivel (BASICA, INTERMEDIARIA, COMPLETA)
CREATE TABLE IF NOT EXISTS public.regras_preventivas (
  id TEXT PRIMARY KEY,
  placa TEXT NOT NULL REFERENCES public.veiculos(placa) ON DELETE CASCADE ON UPDATE CASCADE,
  tipo_codigo TEXT NOT NULL CHECK (tipo_codigo IN ('BASICA', 'INTERMEDIARIA', 'COMPLETA')),
  tipo_nome TEXT NOT NULL,
  intervalo_km INTEGER NOT NULL CHECK (intervalo_km > 0),
  faixa_fabricante TEXT NOT NULL DEFAULT '',
  prazo_meses INTEGER NOT NULL DEFAULT 6 CHECK (prazo_meses > 0),
  alerta_antecipado_km INTEGER NOT NULL DEFAULT 1500,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  km_ultima_preventiva INTEGER NOT NULL DEFAULT 0,
  data_ultima_preventiva DATE,
  perfil_padrao_auto BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (placa, tipo_codigo)
);

-- 4. Manutencoes Executadas (Preventivas e Corretivas)
CREATE TABLE IF NOT EXISTS public.manutencoes (
  id TEXT PRIMARY KEY,
  placa TEXT NOT NULL REFERENCES public.veiculos(placa) ON DELETE CASCADE ON UPDATE CASCADE,
  unidade_codigo TEXT NOT NULL REFERENCES public.unidades(codigo) ON UPDATE CASCADE,
  data_execucao DATE NOT NULL,
  km_execucao INTEGER NOT NULL CHECK (km_execucao >= 0),
  tipo_preventiva TEXT NOT NULL CHECK (tipo_preventiva IN ('BASICA', 'INTERMEDIARIA', 'COMPLETA', 'CORRETIVA', 'OUTRA')),
  categoria_despesa TEXT NOT NULL CHECK (categoria_despesa IN ('Preventiva', 'Corretiva', 'Peças', 'Lubrificantes', 'Pneus', 'Outros')),
  valor NUMERIC(12,2) NOT NULL DEFAULT 0,
  fornecedor TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  checklist_marcado JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'sistema',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Lancamentos Financeiros Mensais (2022-2026 + Novos Lancamentos)
CREATE TABLE IF NOT EXISTS public.lancamentos_financeiros_mensais (
  id TEXT PRIMARY KEY,
  placa TEXT NOT NULL REFERENCES public.veiculos(placa) ON DELETE CASCADE ON UPDATE CASCADE,
  unidade_codigo TEXT NOT NULL REFERENCES public.unidades(codigo) ON UPDATE CASCADE,
  ano INTEGER NOT NULL,
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  competencia TEXT NOT NULL,
  valor NUMERIC(12,2) NOT NULL DEFAULT 0,
  categoria_despesa TEXT NOT NULL CHECK (categoria_despesa IN ('Preventiva', 'Corretiva', 'Peças', 'Lubrificantes', 'Pneus', 'Outros')),
  descricao TEXT NOT NULL DEFAULT '',
  manutencao_id TEXT REFERENCES public.manutencoes(id) ON DELETE SET NULL,
  origem_csv BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT 'sistema',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Historico Cronologico de Hodometro
CREATE TABLE IF NOT EXISTS public.historico_hodometro (
  id TEXT PRIMARY KEY,
  placa TEXT NOT NULL REFERENCES public.veiculos(placa) ON DELETE CASCADE ON UPDATE CASCADE,
  km_anterior INTEGER NOT NULL DEFAULT 0,
  km_novo INTEGER NOT NULL CHECK (km_novo >= 0),
  origem TEXT NOT NULL DEFAULT 'atualizacao_km',
  observacao TEXT NOT NULL DEFAULT '',
  registrado_por TEXT NOT NULL DEFAULT 'sistema',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Orcamentos Mensais por Unidade e Categoria
CREATE TABLE IF NOT EXISTS public.orcamentos_setoriais (
  id TEXT PRIMARY KEY,
  unidade_codigo TEXT NOT NULL REFERENCES public.unidades(codigo) ON DELETE CASCADE ON UPDATE CASCADE,
  categoria_despesa TEXT NOT NULL DEFAULT 'TODAS',
  limite_mensal NUMERIC(12,2) NOT NULL DEFAULT 15000,
  alerta_pct INTEGER NOT NULL DEFAULT 80,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (unidade_codigo, categoria_despesa)
);

-- 8. Central de Notificacoes In-App / Realtime
CREATE TABLE IF NOT EXISTS public.notificacoes (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  severidade TEXT NOT NULL CHECK (severidade IN ('critica', 'alerta', 'info')),
  titulo TEXT NOT NULL,
  mensagem TEXT NOT NULL,
  placa TEXT,
  unidade_codigo TEXT,
  lida BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Configuracao e Logs de Disparo de E-mail
CREATE TABLE IF NOT EXISTS public.config_email_notificacoes (
  id TEXT PRIMARY KEY DEFAULT 'default',
  ativo BOOLEAN NOT NULL DEFAULT FALSE,
  destinatarios JSONB NOT NULL DEFAULT '[]'::jsonb,
  webhook_url TEXT NOT NULL DEFAULT '',
  disparar_vencidas BOOLEAN NOT NULL DEFAULT TRUE,
  disparar_proximas BOOLEAN NOT NULL DEFAULT TRUE,
  disparar_orcamento BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.logs_envio_email (
  id TEXT PRIMARY KEY,
  destinatarios JSONB NOT NULL DEFAULT '[]'::jsonb,
  assunto TEXT NOT NULL,
  corpo TEXT NOT NULL,
  tipo_evento TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('enviado', 'enfileirado', 'erro')),
  resposta_provedor TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Usuarios & RBAC (Admin, Usuario Padrao, Colaborador)
CREATE TABLE IF NOT EXISTS public.app_users (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Admin', 'Usuário Padrão', 'Colaborador')),
  unidade_codigo TEXT NOT NULL REFERENCES public.unidades(codigo) ON UPDATE CASCADE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices de Performance
CREATE INDEX IF NOT EXISTS idx_veiculos_unidade ON public.veiculos(unidade_codigo);
CREATE INDEX IF NOT EXISTS idx_regras_placa ON public.regras_preventivas(placa);
CREATE INDEX IF NOT EXISTS idx_fin_competencia ON public.lancamentos_financeiros_mensais(competencia);
CREATE INDEX IF NOT EXISTS idx_fin_placa_ano ON public.lancamentos_financeiros_mensais(placa, ano);
CREATE INDEX IF NOT EXISTS idx_fin_unidade ON public.lancamentos_financeiros_mensais(unidade_codigo);
CREATE INDEX IF NOT EXISTS idx_manut_placa_data ON public.manutencoes(placa, data_execucao DESC);
CREATE INDEX IF NOT EXISTS idx_odo_placa_data ON public.historico_hodometro(placa, created_at DESC);

-- View de Calculo de Proxima Preventiva
CREATE OR REPLACE VIEW public.vw_status_preventivas AS
SELECT
  r.id,
  r.placa,
  v.codigo_id_frota,
  v.unidade_codigo,
  v.marca_modelo,
  v.km_atual,
  r.tipo_codigo,
  r.tipo_nome,
  r.intervalo_km,
  r.prazo_meses,
  r.alerta_antecipado_km,
  r.km_ultima_preventiva,
  r.data_ultima_preventiva,
  (r.km_ultima_preventiva + r.intervalo_km) AS proxima_preventiva_km,
  ((r.km_ultima_preventiva + r.intervalo_km) - v.km_atual) AS km_restantes,
  CASE
    WHEN ((r.km_ultima_preventiva + r.intervalo_km) - v.km_atual) <= 0 THEN 'Vencida'
    WHEN r.data_ultima_preventiva IS NOT NULL AND (r.data_ultima_preventiva + (r.prazo_meses || ' months')::INTERVAL)::DATE <= CURRENT_DATE THEN 'Vencida'
    WHEN ((r.km_ultima_preventiva + r.intervalo_km) - v.km_atual) <= r.alerta_antecipado_km THEN 'Alerta Próximo'
    ELSE 'Em Dia'
  END AS status_operacional
FROM public.regras_preventivas r
JOIN public.veiculos v ON v.placa = r.placa;

-- View de Resumo Financeiro por Veiculo e Ano
CREATE OR REPLACE VIEW public.vw_resumo_financeiro_anual AS
SELECT
  v.placa,
  v.codigo_id_frota,
  v.unidade_codigo,
  v.marca_modelo,
  COALESCE(SUM(f.valor) FILTER (WHERE f.ano = 2022), 0) AS gasto_2022,
  COALESCE(SUM(f.valor) FILTER (WHERE f.ano = 2023), 0) AS gasto_2023,
  COALESCE(SUM(f.valor) FILTER (WHERE f.ano = 2024), 0) AS gasto_2024,
  COALESCE(SUM(f.valor) FILTER (WHERE f.ano = 2025), 0) AS gasto_2025,
  COALESCE(SUM(f.valor) FILTER (WHERE f.ano = 2026), 0) AS gasto_2026,
  COALESCE(SUM(f.valor), 0) AS total_acumulado
FROM public.veiculos v
LEFT JOIN public.lancamentos_financeiros_mensais f ON f.placa = v.placa
GROUP BY v.placa, v.codigo_id_frota, v.unidade_codigo, v.marca_modelo;

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.unidades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.veiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regras_preventivas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manutencoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lancamentos_financeiros_mensais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_hodometro ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orcamentos_setoriais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config_email_notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logs_envio_email ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

-- Politicas de Leitura Autenticada (o backend usa Service Role Key com RBAC por Unidade/Perfil)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'veiculos' AND policyname = 'authenticated_read_veiculos') THEN
    CREATE POLICY authenticated_read_veiculos ON public.veiculos FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'regras_preventivas' AND policyname = 'authenticated_read_regras') THEN
    CREATE POLICY authenticated_read_regras ON public.regras_preventivas FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'lancamentos_financeiros_mensais' AND policyname = 'authenticated_read_fin') THEN
    CREATE POLICY authenticated_read_fin ON public.lancamentos_financeiros_mensais FOR SELECT TO authenticated USING (TRUE);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'manutencoes' AND policyname = 'authenticated_read_manut') THEN
    CREATE POLICY authenticated_read_manut ON public.manutencoes FOR SELECT TO authenticated USING (TRUE);
  END IF;
END $$;

-- Publicacao Supabase Realtime para sincronizacao imediata entre clientes
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.veiculos;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.regras_preventivas;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.manutencoes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.lancamentos_financeiros_mensais;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notificacoes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orcamentos_setoriais;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
`;
}

export function generateSeedSql(data: ImportedCsvData): string {
  const lines: string[] = [
    '-- ============================================================================',
    '-- FrotaGest - Dados Iniciais Populados a partir dos 9 CSVs',
    `-- Gerado automaticamente: ${data.vehicles.length} veiculos, ${data.preventiveRules.length} regras preventivas, ${data.financialRecords.length} lancamentos financeiros`,
    '-- ============================================================================',
    '',
    'BEGIN;',
    '',
    '-- 1. Unidades',
  ];

  for (const u of data.units) {
    lines.push(
      `INSERT INTO public.unidades (codigo, nome, orcamento_mensal, alerta_percentual, ativa) VALUES (${sqlStr(u.codigo)}, ${sqlStr(u.nome)}, ${sqlNum(u.orcamentoMensal)}, ${sqlNum(u.alertaPercentual)}, ${sqlBool(u.ativa)}) ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome;`
    );
  }

  lines.push('', '-- 2. Veiculos');
  for (const v of data.vehicles) {
    lines.push(
      `INSERT INTO public.veiculos (placa, codigo_id_frota, unidade_codigo, marca_modelo, ano_fab_mod, categoria, motorizacao, combustivel, pbt_ton, chassi, observacoes, km_atual, km_rodado_2023, km_rodado_2024, km_rodado_2025, custo_por_km_resumo, total_historico_resumo, origem_dados, ativo) VALUES (${sqlStr(v.placa)}, ${sqlStr(v.codigoIdFrota)}, ${sqlStr(v.unidadeCodigo)}, ${sqlStr(v.marcaModelo)}, ${sqlStr(v.anoFabMod)}, ${sqlStr(v.categoria)}, ${sqlStr(v.motorizacao)}, ${sqlStr(v.combustivel)}, ${sqlNum(v.pbtTon)}, ${sqlStr(v.chassi)}, ${sqlStr(v.observacoes)}, ${sqlNum(v.kmAtual)}, ${sqlNum(v.kmRodado2023)}, ${sqlNum(v.kmRodado2024)}, ${sqlNum(v.kmRodado2025)}, ${sqlNum(v.custoPorKmResumo)}, ${sqlNum(v.totalHistoricoResumo)}, ${sqlStr(v.origemDados)}, ${sqlBool(v.ativo)}) ON CONFLICT (placa) DO UPDATE SET codigo_id_frota = EXCLUDED.codigo_id_frota, marca_modelo = EXCLUDED.marca_modelo, km_atual = EXCLUDED.km_atual;`
    );
  }

  lines.push('', '-- 3. Regras Preventivas');
  for (const r of data.preventiveRules) {
    lines.push(
      `INSERT INTO public.regras_preventivas (id, placa, tipo_codigo, tipo_nome, intervalo_km, faixa_fabricante, prazo_meses, alerta_antecipado_km, checklist, km_ultima_preventiva, data_ultima_preventiva, perfil_padrao_auto) VALUES (${sqlStr(r.id)}, ${sqlStr(r.placa)}, ${sqlStr(r.tipoCodigo)}, ${sqlStr(r.tipoNome)}, ${sqlNum(r.intervaloKm)}, ${sqlStr(r.faixaFabricante)}, ${sqlNum(r.prazoMeses)}, ${sqlNum(r.alertaAntecipadoKm)}, ${sqlTextArray(r.checklist)}, ${sqlNum(r.kmUltimaPreventiva)}, ${sqlStr(r.dataUltimaPreventiva)}, ${sqlBool(r.perfilPadraoAuto)}) ON CONFLICT (placa, tipo_codigo) DO UPDATE SET intervalo_km = EXCLUDED.intervalo_km, checklist = EXCLUDED.checklist;`
    );
  }

  lines.push('', '-- 4. Lancamentos Financeiros Mensais (2022-2026)');
  for (const f of data.financialRecords) {
    lines.push(
      `INSERT INTO public.lancamentos_financeiros_mensais (id, placa, unidade_codigo, ano, mes, competencia, valor, categoria_despesa, descricao, origem_csv, created_by) VALUES (${sqlStr(f.id)}, ${sqlStr(f.placa)}, ${sqlStr(f.unidadeCodigo)}, ${sqlNum(f.ano)}, ${sqlNum(f.mes)}, ${sqlStr(f.competencia)}, ${sqlNum(f.valor)}, ${sqlStr(f.categoriaDespesa)}, ${sqlStr(f.descricao)}, TRUE, 'importacao_csv') ON CONFLICT (id) DO UPDATE SET valor = EXCLUDED.valor;`
    );
  }

  lines.push('', '-- 5. Historico Inicial de Hodometro');
  for (const o of data.odometerHistory) {
    lines.push(
      `INSERT INTO public.historico_hodometro (id, placa, km_anterior, km_novo, origem, observacao, registrado_por) VALUES (${sqlStr(o.id)}, ${sqlStr(o.placa)}, ${sqlNum(o.kmAnterior)}, ${sqlNum(o.kmNovo)}, ${sqlStr(o.origem)}, ${sqlStr(o.observacao)}, ${sqlStr(o.registradoPor)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  lines.push('', '-- 6. Orcamentos Setoriais');
  for (const b of data.budgets) {
    lines.push(
      `INSERT INTO public.orcamentos_setoriais (id, unidade_codigo, categoria_despesa, limite_mensal, alerta_pct) VALUES (${sqlStr(b.id)}, ${sqlStr(b.unidadeCodigo)}, ${sqlStr(b.categoriaDespesa)}, ${sqlNum(b.limiteMensal)}, ${sqlNum(b.alertaPct)}) ON CONFLICT (unidade_codigo, categoria_despesa) DO NOTHING;`
    );
  }

  lines.push('', 'COMMIT;');
  return lines.join('\n');
}

export function writeSqlFilesToDisk(data: ImportedCsvData): { schemaPath: string; seedPath: string } {
  const dir = path.resolve(process.cwd(), 'supabase');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const schemaPath = path.join(dir, 'schema.sql');
  const seedPath = path.join(dir, 'seed.sql');
  fs.writeFileSync(schemaPath, generateSchemaSql(), 'utf-8');
  fs.writeFileSync(seedPath, generateSeedSql(data), 'utf-8');
  return { schemaPath, seedPath };
}
