import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  Info,
  Mail,
  Send,
} from 'lucide-react';
import type {
  AppNotification,
  EmailDispatchLog,
  EmailNotificationConfig,
  UserRole,
} from '../shared/types.ts';

interface AlertsAndEmailViewProps {
  notifications: AppNotification[];
  emailConfig: EmailNotificationConfig;
  emailLogs: EmailDispatchLog[];
  userRole: UserRole;
  pushEnabled: boolean;
  onTogglePush: () => void;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onSaveEmailConfig: (cfg: EmailNotificationConfig) => Promise<void>;
  onDispatchEmail: (recipients?: string[]) => Promise<void>;
}

export const AlertsAndEmailView: React.FC<AlertsAndEmailViewProps> = ({
  notifications,
  emailConfig,
  emailLogs,
  userRole,
  pushEnabled,
  onTogglePush,
  onMarkRead,
  onMarkAllRead,
  onSaveEmailConfig,
  onDispatchEmail,
}) => {
  const isAdmin = userRole === 'Admin';
  const canMark = userRole !== 'Colaborador';
  const [severityFilter, setSeverityFilter] = useState<'TODAS' | 'critica' | 'alerta'>('TODAS');

  const [recipientsText, setRecipientsText] = useState(emailConfig.destinatarios.join(', '));
  const [webhookUrl, setWebhookUrl] = useState(emailConfig.webhookUrl);
  const [ativo, setAtivo] = useState(emailConfig.ativo);
  const [dispararVencidas, setDispararVencidas] = useState(emailConfig.dispararVencidas);
  const [dispararProximas, setDispararProximas] = useState(emailConfig.dispararProximas);
  const [dispararOrcamento, setDispararOrcamento] = useState(emailConfig.dispararOrcamento);
  const [savingCfg, setSavingCfg] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredNotifications = notifications.filter((n) =>
    severityFilter === 'TODAS' ? true : n.severidade === severityFilter
  );

  const parsedRecipients = recipientsText
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.includes('@'));

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    setFeedback(null);
    try {
      await onSaveEmailConfig({
        ativo,
        destinatarios: parsedRecipients,
        webhookUrl: webhookUrl.trim(),
        dispararVencidas,
        dispararProximas,
        dispararOrcamento,
        updatedAt: new Date().toISOString(),
      });
      setFeedback('Configurações de disparo por e-mail salvas.');
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSavingCfg(false);
    }
  };

  const handleDispatchNow = async () => {
    setDispatching(true);
    setFeedback(null);
    try {
      await onDispatchEmail(parsedRecipients);
      setFeedback('Disparo processado e registrado no histórico de envios.');
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: In-App & Push Alert Center */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-700" />
            <h3 className="font-display text-sm font-bold text-slate-900">
              Central de Alertas em Tempo Real ({filteredNotifications.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePush}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer ${
                pushEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {pushEnabled ? 'Push Navegador: Ativo' : 'Ativar Push Navegador'}
            </button>

            {canMark && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Marcar todas lidas</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
          {(['TODAS', 'critica', 'alerta'] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                severityFilter === sev
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sev === 'TODAS' ? 'Todos' : sev === 'critica' ? 'Críticos' : 'Alertas Próximos'}
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
          {filteredNotifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Nenhum alerta pendente nesta categoria.
            </div>
          ) : (
            filteredNotifications.map((n) => {
              const Icon =
                n.severidade === 'critica'
                  ? AlertTriangle
                  : n.severidade === 'alerta'
                    ? Clock
                    : Info;
              const iconClass =
                n.severidade === 'critica'
                  ? 'text-red-600'
                  : n.severidade === 'alerta'
                    ? 'text-amber-600'
                    : 'text-blue-600';

              return (
                <div
                  key={n.id}
                  className={`px-5 py-3.5 flex items-start justify-between gap-4 ${
                    n.lida ? 'bg-white opacity-70' : 'bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconClass}`} />
                    <div>
                      <p className="text-xs font-bold text-slate-900">{n.titulo}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{n.mensagem}</p>
                      <p className="text-[11px] text-slate-400 mt-1 font-mono-num">
                        {new Date(n.createdAt).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </div>
                  {canMark && !n.lida && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="text-xs font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                    >
                      Lida
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Email Configuration & Dispatch Queue/Log */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-1">
            <Mail className="w-4 h-4 text-blue-700" />
            <h3 className="font-display text-sm font-bold text-slate-900">
              Notificações por E-mail & Webhook
            </h3>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Configure destinatários para alertas automáticos e integração com Resend ou Webhook
            HTTPS.
          </p>

          {feedback && (
            <div className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              {feedback}
            </div>
          )}

          <form onSubmit={handleSaveConfig} className="space-y-3 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Habilitar alertas automáticos por e-mail</span>
            </label>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Destinatários (separados por vírgula)
              </label>
              <textarea
                rows={2}
                disabled={!isAdmin}
                value={recipientsText}
                onChange={(e) => setRecipientsText(e.target.value)}
                placeholder="manutencao@empresa.com.br, diretoria@empresa.com.br"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Webhook URL de E-mail (opcional — ou use RESEND_API_KEY no servidor)
              </label>
              <input
                type="url"
                disabled={!isAdmin}
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hook.seuprovedor.com/email-alertas"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="font-medium text-slate-700">Gatilhos de envio:</p>
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={dispararVencidas}
                  onChange={(e) => setDispararVencidas(e.target.checked)}
                />
                <span>Manutenções preventivas vencidas</span>
              </label>
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={dispararProximas}
                  onChange={(e) => setDispararProximas(e.target.checked)}
                />
                <span>Alertas próximos por KM ou prazo</span>
              </label>
              <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={dispararOrcamento}
                  onChange={(e) => setDispararOrcamento(e.target.checked)}
                />
                <span>Orçamento setorial atingido ou excedido</span>
              </label>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer"
                >
                  {savingCfg ? 'Salvando...' : 'Salvar Configuração'}
                </button>
                <button
                  type="button"
                  disabled={dispatching || parsedRecipients.length === 0}
                  onClick={handleDispatchNow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{dispatching ? 'Enviando...' : 'Disparar Resumo Agora'}</span>
                </button>
              </div>
            )}
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h4 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wider">
              Fila & Log de Envios de E-mail ({emailLogs.length})
            </h4>
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {emailLogs.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 text-center">
                Nenhum disparo registrado ainda.
              </p>
            ) : (
              emailLogs.map((log) => (
                <div key={log.id} className="p-4 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{log.assunto}</span>
                    <span
                      className={`font-semibold uppercase text-[10px] ${
                        log.status === 'enviado'
                          ? 'text-emerald-700'
                          : log.status === 'erro'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="text-slate-600">Para: {log.destinatarios.join(', ')}</p>
                  <p className="text-[11px] text-slate-500">{log.respostaProvedor}</p>
                  <p className="text-[10px] text-slate-400 font-mono-num">
                    {new Date(log.createdAt).toLocaleString('pt-BR')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
