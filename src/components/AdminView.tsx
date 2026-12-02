import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Database,
  Download,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatBrl } from '../shared/maintenanceEngine.ts';
import type {
  AppUser,
  SupabaseConnectionInfo,
  Unit,
  UserRole,
} from '../shared/types.ts';

interface AdminViewProps {
  units: Unit[];
  users: AppUser[];
  supabaseInfo: SupabaseConnectionInfo;
  authToken: string;
  onSaveUnit: (unit: Unit) => Promise<void>;
  onCreateUser: (payload: {
    nome: string;
    email: string;
    password: string;
    role: UserRole;
    unidadeCodigo: string;
  }) => Promise<void>;
  onToggleUserActive: (user: AppUser) => Promise<void>;
  onSyncSupabase: () => Promise<string>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  units,
  users,
  supabaseInfo,
  authToken,
  onSaveUnit,
  onCreateUser,
  onToggleUserActive,
  onSyncSupabase,
}) => {
  const [subTab, setSubTab] = useState<'users' | 'units' | 'supabase'>('users');

  // New user form
  const [uNome, setUNome] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('Usuário Padrão');
  const [uUnit, setUUnit] = useState(units[0]?.codigo || 'RJ');
  const [userFeedback, setUserFeedback] = useState<string | null>(null);

  // New unit form
  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');
  const [unitBudget, setUnitBudget] = useState('15000');

  // SQL preview state
  const [sqlTab, setSqlTab] = useState<'schema' | 'seed'>('schema');
  const [sqlPayload, setSqlPayload] = useState<{ schemaSql: string; seedSql: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    if (subTab === 'supabase' && !sqlPayload) {
      fetch('/api/sql', {
        headers: { Authorization: `Bearer ${authToken}` },
      })
        .then((r) => r.json())
        .then((d) => setSqlPayload(d))
        .catch(() => {});
    }
  }, [subTab, sqlPayload, authToken]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFeedback(null);
    try {
      await onCreateUser({
        nome: uNome,
        email: uEmail,
        password: uPass,
        role: uRole,
        unidadeCodigo: uUnit,
      });
      setUNome('');
      setUEmail('');
      setUPass('');
      setUserFeedback('Usuário criado com sucesso.');
    } catch (err) {
      setUserFeedback((err as Error).message);
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitCode.trim() || !unitName.trim()) return;
    await onSaveUnit({
      codigo: unitCode.trim().toUpperCase(),
      nome: unitName.trim(),
      orcamentoMensal: Number(unitBudget) || 15000,
      alertaPercentual: 80,
      ativa: true,
    });
    setUnitCode('');
    setUnitName('');
  };

  const activeSql = sqlTab === 'schema' ? sqlPayload?.schemaSql || '' : sqlPayload?.seedSql || '';

  const handleCopySql = async () => {
    if (!activeSql) return;
    await navigator.clipboard.writeText(activeSql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSql = () => {
    if (!activeSql) return;
    const blob = new Blob([activeSql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sqlTab === 'schema' ? 'supabase_schema.sql' : 'supabase_seed_9csvs.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const msg = await onSyncSupabase();
      setSyncMessage(msg);
    } catch (err) {
      setSyncMessage((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
            subTab === 'users'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Usuários & RBAC</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('units')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
            subTab === 'units'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Unidades Operacionais</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('supabase')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
            subTab === 'supabase'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Banco Supabase & SQL</span>
        </button>
      </div>

      {subTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <UserPlus className="w-4 h-4 text-blue-700" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Cadastrar Novo Usuário
              </h3>
            </div>

            {userFeedback && (
              <div className="mb-3 p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                {userFeedback}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={uNome}
                  onChange={(e) => setUNome(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Senha Inicial</label>
                <input
                  type="password"
                  minLength={4}
                  required
                  value={uPass}
                  onChange={(e) => setUPass(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Perfil RBAC</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Usuário Padrão">Usuário Padrão</option>
                    <option value="Colaborador">Colaborador (Leitura)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unidade Vinculada</label>
                  <select
                    value={uUnit}
                    onChange={(e) => setUUnit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {units.map((u) => (
                      <option key={u.codigo} value={u.codigo}>
                        {u.codigo}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg cursor-pointer"
              >
                Criar Usuário
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Usuários Cadastrados ({users.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Nome / E-mail</th>
                    <th className="py-2.5 px-4">Perfil</th>
                    <th className="py-2.5 px-4">Unidade</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.nome}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-700">{u.role}</td>
                      <td className="py-3 px-4 font-mono-num text-slate-700">{u.unidadeCodigo}</td>
                      <td className="py-3 px-4">
                        <span className={u.ativo ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                          {u.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onToggleUserActive(u)}
                          className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          {u.ativo ? 'Desativar' : 'Reativar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'units' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
              Nova Unidade Operacional
            </h3>
            <form onSubmit={handleCreateUnit} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Código (ex.: MG, PR)</label>
                <input
                  type="text"
                  required
                  maxLength={12}
                  value={unitCode}
                  onChange={(e) => setUnitCode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nome da Unidade</label>
                <input
                  type="text"
                  required
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  placeholder="Unidade Belo Horizonte"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Orçamento Mensal (R$)
                </label>
                <input
                  type="number"
                  value={unitBudget}
                  onChange={(e) => setUnitBudget(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg cursor-pointer"
              >
                Salvar Unidade
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">Unidades Ativas</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {units.map((u) => (
                <div key={u.codigo} className="px-5 py-3.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-slate-900">
                      {u.codigo} — {u.nome}
                    </p>
                    <p className="text-slate-500">Alerta em {u.alertaPercentual}% do teto</p>
                  </div>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {formatBrl(u.orcamentoMensal)}/mês
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'supabase' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Conexão Supabase PostgreSQL & Realtime
              </h3>
              <p className="text-xs text-slate-600">
                {supabaseInfo.configured
                  ? `Conectado ao Supabase (${supabaseInfo.urlMasked}). Sincronização em tempo real ativa.`
                  : 'Aguardando variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nos Secrets do ambiente. Enquanto isso, execute o schema.sql e seed.sql abaixo no SQL Editor do seu projeto Supabase.'}
              </p>
              {syncMessage && (
                <p className="text-xs font-medium text-blue-700 pt-1">{syncMessage}</p>
              )}
            </div>

            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar CSVs → Supabase</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSqlTab('schema')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    sqlTab === 'schema'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  supabase/schema.sql
                </button>
                <button
                  type="button"
                  onClick={() => setSqlTab('seed')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    sqlTab === 'seed'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  supabase/seed.sql (9 CSVs Populados)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar .sql</span>
                </button>
              </div>
            </div>

            <pre className="p-4 text-[11px] font-mono-num bg-slate-950 text-slate-200 overflow-x-auto max-h-[460px]">
              {activeSql || 'Carregando script SQL...'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
