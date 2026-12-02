import React, { useState } from 'react';
import { ShieldCheck, Lock, Building2, ArrowRight } from 'lucide-react';
import type { AppUser, SupabaseConnectionInfo, Unit } from '../shared/types.ts';

interface AuthScreenProps {
  needsAdminSetup: boolean;
  adminPasscodeConfigured: boolean;
  units: Unit[];
  supabaseInfo: SupabaseConnectionInfo;
  onAuthenticated: (token: string, user: AppUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  needsAdminSetup,
  adminPasscodeConfigured,
  units,
  supabaseInfo,
  onAuthenticated,
}) => {
  const [nome, setNome] = useState('Gestor de Frota');
  const [email, setEmail] = useState('pccfontoura@gmail.com');
  const [password, setPassword] = useState('');
  const [unidadeCodigo, setUnidadeCodigo] = useState('MATRIZ');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = needsAdminSetup ? '/api/auth/bootstrap-admin' : '/api/auth/login';
      const body = needsAdminSetup
        ? { nome, email, password, unidadeCodigo }
        : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha na autenticação.');
      }
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 bg-slate-900 text-slate-100 p-8 flex flex-col justify-between">
          <div>
            <div className="mb-8">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_e1mkdee1mkdee1mk__1__48d38723.jfif"
                alt="Festah Móveis para Eventos"
                referrerPolicy="no-referrer"
                className="w-full max-w-[235px] h-auto object-contain mix-blend-screen"
                style={{ filter: 'brightness(1.28) contrast(2.4) invert(1)' }}
              />
            </div>

            <h1 className="font-display text-2xl font-bold text-white leading-snug mb-3">
              Gestão de Frota, Preventivas e Controle Financeiro
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Plataforma integrada com as 9 bases históricas (2022–2026), motor automático de
              ciclos preventivos por KM e prazo, orçamentos por unidade e sincronização em tempo
              real.
            </p>
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-6 text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Veículos carregados</span>
              <span className="font-mono-num font-semibold text-white">
                {supabaseInfo.counts.vehicles} placas normalizadas
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Regras preventivas</span>
              <span className="font-mono-num font-semibold text-white">
                {supabaseInfo.counts.rules} planos ativos
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Lançamentos 2022–2026</span>
              <span className="font-mono-num font-semibold text-white">
                {supabaseInfo.counts.financialRecords} registros
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Persistência</span>
              <span className="font-medium text-white">
                {supabaseInfo.configured ? 'Supabase PostgreSQL' : 'Runtime CSV + SQL Supabase'}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 mb-2">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {needsAdminSetup
                  ? 'Configuração Inicial de Acesso'
                  : 'Autenticação Corporativa (RBAC)'}
              </span>
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {needsAdminSetup
                ? 'Criar Conta Administrador Principal'
                : 'Entrar no Painel de Frota'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {needsAdminSetup
                ? 'Defina a senha inicial do Administrador para gerenciar unidades, veículos, preventivas e cadastrar usuários Padrão ou Colaboradores.'
                : 'Acesse com seu e-mail e senha vinculados à sua Unidade (RJ, SP ou Matriz).'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsAdminSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                E-mail Corporativo
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@empresa.com.br"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {adminPasscodeConfigured && !needsAdminSetup
                  ? 'Senha (ou ADMIN_PASSCODE)'
                  : 'Senha de Acesso'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
            </div>

            {needsAdminSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Unidade Principal do Administrador
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <select
                    value={unidadeCodigo}
                    onChange={(e) => setUnidadeCodigo(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {units.map((u) => (
                      <option key={u.codigo} value={u.codigo}>
                        {u.codigo} — {u.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <span>
                {loading
                  ? 'Autenticando...'
                  : needsAdminSetup
                    ? 'Configurar Administrador e Entrar'
                    : 'Entrar no Sistema'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-500 space-y-1">
            <p className="font-medium text-slate-700">Níveis de Permissão RBAC:</p>
            <p>Admin: acesso total a unidades, veículos, regras, orçamentos e usuários.</p>
            <p>Usuário Padrão: edita KM, manutenções e despesas apenas da sua unidade.</p>
            <p>Colaborador: visualização completa em modo leitura.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
