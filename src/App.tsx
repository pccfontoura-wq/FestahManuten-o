import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  DollarSign,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Wrench,
  X,
} from 'lucide-react';
import { AdminView } from './components/AdminView.tsx';
import { AlertsAndEmailView } from './components/AlertsAndEmailView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { FilterBar } from './components/FilterBar.tsx';
import { FinancialDashboard } from './components/FinancialDashboard.tsx';
import { MaintenanceModal } from './components/MaintenanceModal.tsx';
import { NewVehicleModal } from './components/NewVehicleModal.tsx';
import { OdometerModal } from './components/OdometerModal.tsx';
import { OperationalDashboard } from './components/OperationalDashboard.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { VehicleDrawer } from './components/VehicleDrawer.tsx';
import { getSupabaseBrowserClient } from './lib/supabaseClient.ts';
import { getOverallVehiclePreventiveStatus } from './shared/maintenanceEngine.ts';
import type {
  AppUser,
  EmailNotificationConfig,
  ExpenseCategory,
  FleetStatePayload,
  GlobalFilters,
  MaintenanceType,
  PreventiveRule,
  SectorBudget,
  SupabaseConnectionInfo,
  Unit,
  UserRole,
  Vehicle,
} from './shared/types.ts';

type ActiveTab = 'operational' | 'financial' | 'alerts' | 'reports' | 'admin';

const DEFAULT_FILTERS: GlobalFilters = {
  search: '',
  unidade: 'TODAS',
  categoriaVeiculo: 'TODAS',
  categoriaDespesa: 'TODAS',
  statusPreventiva: 'TODOS',
  anoInicio: 2022,
  mesInicio: 1,
  anoFim: 2026,
  mesFim: 12,
  dataInicio: '',
  dataFim: '',
};

interface AuthBootstrapInfo {
  needsAdminSetup: boolean;
  adminPasscodeConfigured: boolean;
  units: Unit[];
  supabaseInfo: SupabaseConnectionInfo;
}

export default function App() {
  const [authBootstrap, setAuthBootstrap] = useState<AuthBootstrapInfo | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [fleetState, setFleetState] = useState<FleetStatePayload | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('operational');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [filters, setFilters] = useState<GlobalFilters>(DEFAULT_FILTERS);
  const [pushEnabled, setPushEnabled] = useState(false);

  const [selectedVehiclePlaca, setSelectedVehiclePlaca] = useState<string | null>(null);
  const [odometerVehicle, setOdometerVehicle] = useState<Vehicle | null>(null);
  const [maintenanceInitialPlaca, setMaintenanceInitialPlaca] = useState<string | null>(null);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [showNewVehicleModal, setShowNewVehicleModal] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadAuthBootstrap = useCallback(async () => {
    const res = await fetch('/api/auth/status');
    const data = await res.json();
    setAuthBootstrap(data);
  }, []);

  useEffect(() => {
    void loadAuthBootstrap();
  }, [loadAuthBootstrap]);

  const fetchState = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || authToken;
      if (!token) return;
      setLoadingState(true);
      try {
        const res = await fetch('/api/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setAuthToken(null);
          setCurrentUser(null);
          return;
        }
        const data = (await res.json()) as FleetStatePayload;
        setFleetState(data);
      } finally {
        setLoadingState(false);
      }
    },
    [authToken]
  );

  // Real-time WebSocket + Optional Supabase Realtime subscription
  useEffect(() => {
    if (!authToken) return;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(authToken)}`);
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event && msg.event !== 'connected') {
            void fetchState(authToken);
            if (pushEnabled && 'Notification' in window && Notification.permission === 'granted') {
              if (msg.event === 'maintenance:logged') {
                new Notification('FrotaGest · Manutenção Registrada', {
                  body: `Manutenção sincronizada em tempo real.`,
                });
              }
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    const sb = getSupabaseBrowserClient();
    const channel = sb
      ? sb
          .channel('frota-realtime')
          .on('postgres_changes', { event: '*', schema: 'public' }, () => {
            void fetchState(authToken);
          })
          .subscribe()
      : null;

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      if (sb && channel) {
        void sb.removeChannel(channel);
      }
    };
  }, [authToken, fetchState, pushEnabled]);

  const apiCall = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      if (!authToken) throw new Error('Sessão não autenticada.');
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          ...(options.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao processar operação.');
      }
      await fetchState(authToken);
      return data as T;
    },
    [authToken, fetchState]
  );

  // Filtered datasets
  const categories = useMemo(() => {
    if (!fleetState) return [];
    return Array.from(new Set(fleetState.vehicles.map((v) => v.categoria).filter(Boolean))).sort();
  }, [fleetState]);

  const filteredVehicles = useMemo(() => {
    if (!fleetState) return [];
    const q = filters.search.trim().toLowerCase();
    return fleetState.vehicles.filter((v) => {
      if (filters.unidade !== 'TODAS' && v.unidadeCodigo !== filters.unidade) return false;
      if (filters.categoriaVeiculo !== 'TODAS' && v.categoria !== filters.categoriaVeiculo) {
        return false;
      }
      if (q) {
        const hit =
          v.placa.toLowerCase().includes(q) ||
          v.marcaModelo.toLowerCase().includes(q) ||
          v.codigoIdFrota.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (filters.statusPreventiva !== 'TODOS') {
        const status = getOverallVehiclePreventiveStatus(v, fleetState.preventiveRules).worstStatus;
        if (status !== filters.statusPreventiva) return false;
      }
      return true;
    });
  }, [fleetState, filters]);

  const filteredPlateSet = useMemo(
    () => new Set(filteredVehicles.map((v) => v.placa)),
    [filteredVehicles]
  );

  const filteredFinancialRecords = useMemo(() => {
    if (!fleetState) return [];
    const startComp = `${filters.anoInicio}-${String(filters.mesInicio).padStart(2, '0')}`;
    const endComp = `${filters.anoFim}-${String(filters.mesFim).padStart(2, '0')}`;
    return fleetState.financialRecords.filter((f) => {
      if (!filteredPlateSet.has(f.placa)) return false;
      if (filters.categoriaDespesa !== 'TODAS' && f.categoriaDespesa !== filters.categoriaDespesa) {
        return false;
      }
      if (filters.dataInicio || filters.dataFim) {
        const dateStr = f.createdAt.slice(0, 10);
        if (filters.dataInicio && dateStr < filters.dataInicio) return false;
        if (filters.dataFim && dateStr > filters.dataFim) return false;
      } else {
        if (f.competencia < startComp || f.competencia > endComp) return false;
      }
      return true;
    });
  }, [fleetState, filteredPlateSet, filters]);

  const filteredMaintenances = useMemo(() => {
    if (!fleetState) return [];
    return fleetState.maintenances.filter((m) => {
      if (!filteredPlateSet.has(m.placa)) return false;
      if (filters.categoriaDespesa !== 'TODAS' && m.categoriaDespesa !== filters.categoriaDespesa) {
        return false;
      }
      if (filters.dataInicio && m.dataExecucao < filters.dataInicio) return false;
      if (filters.dataFim && m.dataExecucao > filters.dataFim) return false;
      return true;
    });
  }, [fleetState, filteredPlateSet, filters]);

  const unreadAlertsCount = useMemo(
    () => (fleetState ? fleetState.notifications.filter((n) => !n.lida).length : 0),
    [fleetState]
  );

  const selectedVehicle = useMemo(
    () =>
      fleetState && selectedVehiclePlaca
        ? fleetState.vehicles.find((v) => v.placa === selectedVehiclePlaca) || null
        : null,
    [fleetState, selectedVehiclePlaca]
  );

  const handleTogglePush = async () => {
    if (!('Notification' in window)) {
      showToast('Navegador não suporta notificações push nativas.');
      return;
    }
    if (Notification.permission === 'granted') {
      setPushEnabled((p) => !p);
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setPushEnabled(true);
      showToast('Notificações Push ativadas.');
    } else {
      showToast('Permissão de notificação negada pelo navegador.');
    }
  };

  if (!authToken || !currentUser) {
    if (!authBootstrap) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm text-slate-600">
          Carregando sistema de gestão de frota Festah...
        </div>
      );
    }
    return (
      <AuthScreen
        needsAdminSetup={authBootstrap.needsAdminSetup}
        adminPasscodeConfigured={authBootstrap.adminPasscodeConfigured}
        units={authBootstrap.units}
        supabaseInfo={authBootstrap.supabaseInfo}
        onAuthenticated={(token, user) => {
          setAuthToken(token);
          setCurrentUser(user);
          void fetchState(token);
        }}
      />
    );
  }

  if (!fleetState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm text-slate-600">
        Sincronizando frota e histórico financeiro...
      </div>
    );
  }

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: 'operational', label: 'Operacional & Frota', icon: LayoutDashboard },
    { id: 'financial', label: 'Financeiro & Orçamentos', icon: DollarSign },
    { id: 'alerts', label: 'Alertas & E-mail', icon: Bell },
    { id: 'reports', label: 'Relatórios & Excel', icon: FileSpreadsheet },
    { id: 'admin', label: 'Administração & SQL', icon: Shield, adminOnly: true },
  ];

  const pageTitles: Record<ActiveTab, string> = {
    operational: 'Dashboard Operacional & Preventivas',
    financial: 'Dashboard Financeiro & Análise de Gastos',
    alerts: 'Central de Alertas & Notificações',
    reports: 'Relatórios Mensais & Exportação Excel',
    admin: 'Administração, Unidades, RBAC & Supabase',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_e1mkdee1mkdee1mk__1__48d38723.jfif"
              alt="Festah Móveis para Eventos"
              referrerPolicy="no-referrer"
              className="h-10 w-auto object-contain mix-blend-multiply"
              style={{ filter: 'brightness(1.25) contrast(2.2)' }}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems
              .filter((item) => !item.adminOnly || currentUser.role === 'Admin')
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'alerts' && unreadAlertsCount > 0 && (
                      <span className="font-mono-num text-[11px] font-bold text-amber-300">
                        {unreadAlertsCount}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{currentUser.nome}</p>
            <p className="text-slate-400 truncate">
              {currentUser.role} · Unidade {currentUser.unidadeCodigo}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setAuthToken(null);
              setCurrentUser(null);
              setFleetState(null);
              void loadAuthBootstrap();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
              {pageTitles[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              title="Central de Alertas"
            >
              <Bell className="w-4 h-4" />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[16px] h-4 rounded-full bg-red-600 text-white text-[10px] font-mono-num font-bold flex items-center justify-center">
                  {unreadAlertsCount}
                </span>
              )}
            </button>

            {currentUser.role !== 'Colaborador' && (
              <button
                type="button"
                onClick={() => {
                  const defaultV =
                    currentUser.role === 'Usuário Padrão'
                      ? fleetState.vehicles.find(
                          (v) => v.unidadeCodigo === currentUser.unidadeCodigo
                        )
                      : filteredVehicles[0];
                  setMaintenanceInitialPlaca(defaultV?.placa || fleetState.vehicles[0]?.placa || null);
                  setShowMaintenanceModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Lançar Manutenção</span>
              </button>
            )}
          </div>
        </header>

        <main className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
          {toastMsg && (
            <div className="bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg flex items-center justify-between">
              <span>{toastMsg}</span>
              <button type="button" onClick={() => setToastMsg(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {(activeTab === 'operational' || activeTab === 'financial' || activeTab === 'reports') && (
            <FilterBar
              filters={filters}
              units={fleetState.units}
              categories={categories}
              onChange={setFilters}
              onReset={() => setFilters(DEFAULT_FILTERS)}
              showExpenseFilter={activeTab !== 'operational'}
              showStatusFilter={activeTab !== 'financial'}
            />
          )}

          {loadingState && !fleetState && (
            <div className="text-xs text-slate-500">Atualizando dados...</div>
          )}

          {activeTab === 'operational' && (
            <OperationalDashboard
              vehicles={filteredVehicles}
              allVehiclesCount={fleetState.vehicles.length}
              rules={fleetState.preventiveRules}
              financialRecords={filteredFinancialRecords}
              units={fleetState.units}
              userRole={currentUser.role}
              userUnit={currentUser.unidadeCodigo}
              onSelectVehicle={(v) => setSelectedVehiclePlaca(v.placa)}
              onOpenOdometer={(v) => setOdometerVehicle(v)}
              onOpenMaintenance={(v) => {
                setMaintenanceInitialPlaca(v.placa);
                setShowMaintenanceModal(true);
              }}
              onOpenNewVehicle={() => setShowNewVehicleModal(true)}
            />
          )}

          {activeTab === 'financial' && (
            <FinancialDashboard
              vehicles={filteredVehicles}
              financialRecords={filteredFinancialRecords}
              units={fleetState.units}
              budgets={fleetState.budgets}
              userRole={currentUser.role}
              userUnit={currentUser.unidadeCodigo}
              onAddFinancialRecord={async (payload) => {
                await apiCall('/api/financial', {
                  method: 'POST',
                  body: JSON.stringify(payload),
                });
                showToast('Despesa financeira registrada.');
              }}
              onSaveBudget={async (budget: SectorBudget) => {
                await apiCall('/api/budgets', {
                  method: 'POST',
                  body: JSON.stringify(budget),
                });
                showToast('Orçamento atualizado.');
              }}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsAndEmailView
              notifications={fleetState.notifications}
              emailConfig={fleetState.emailConfig}
              emailLogs={fleetState.emailLogs}
              userRole={currentUser.role}
              pushEnabled={pushEnabled}
              onTogglePush={handleTogglePush}
              onMarkRead={async (id) => {
                await apiCall(`/api/notifications/${id}/read`, { method: 'PATCH' });
              }}
              onMarkAllRead={async () => {
                await apiCall('/api/notifications/read-all', { method: 'POST' });
              }}
              onSaveEmailConfig={async (cfg: EmailNotificationConfig) => {
                await apiCall('/api/notifications/email-config', {
                  method: 'PUT',
                  body: JSON.stringify(cfg),
                });
                showToast('Configurações de e-mail salvas.');
              }}
              onDispatchEmail={async (destinatarios) => {
                await apiCall('/api/notifications/dispatch-email', {
                  method: 'POST',
                  body: JSON.stringify({ destinatarios }),
                });
                showToast('Disparo de e-mail registrado.');
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              vehicles={filteredVehicles}
              rules={fleetState.preventiveRules}
              financialRecords={filteredFinancialRecords}
              maintenances={filteredMaintenances}
              units={fleetState.units}
              filters={filters}
            />
          )}

          {activeTab === 'admin' && currentUser.role === 'Admin' && (
            <AdminView
              units={fleetState.units}
              users={fleetState.users}
              supabaseInfo={fleetState.supabaseInfo}
              authToken={authToken}
              onSaveUnit={async (unit) => {
                await apiCall('/api/units', { method: 'POST', body: JSON.stringify(unit) });
                showToast('Unidade salva com sucesso.');
              }}
              onCreateUser={async (payload) => {
                await apiCall('/api/users', { method: 'POST', body: JSON.stringify(payload) });
                showToast('Usuário cadastrado.');
              }}
              onToggleUserActive={async (user) => {
                await apiCall(`/api/users/${user.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ ativo: !user.ativo }),
                });
                showToast('Status do usuário atualizado.');
              }}
              onSyncSupabase={async () => {
                const res = await apiCall<{ message: string }>('/api/supabase/sync', {
                  method: 'POST',
                });
                return res.message;
              }}
            />
          )}
        </main>
      </div>

      {/* Vehicle Detail Drawer */}
      {selectedVehicle && (
        <VehicleDrawer
          vehicle={selectedVehicle}
          units={fleetState.units}
          rules={fleetState.preventiveRules}
          maintenances={fleetState.maintenances}
          odometerHistory={fleetState.odometerHistory}
          financialRecords={fleetState.financialRecords}
          userRole={currentUser.role}
          userUnit={currentUser.unidadeCodigo}
          onClose={() => setSelectedVehiclePlaca(null)}
          onOpenOdometer={(v) => setOdometerVehicle(v)}
          onOpenMaintenance={(v) => {
            setMaintenanceInitialPlaca(v.placa);
            setShowMaintenanceModal(true);
          }}
          onSaveVehicle={async (patch) => {
            await apiCall('/api/vehicles', {
              method: 'POST',
              body: JSON.stringify(patch),
            });
            showToast('Ficha do veículo atualizada.');
          }}
          onSaveRule={async (rule: PreventiveRule) => {
            await apiCall(`/api/rules/${rule.id}`, {
              method: 'PUT',
              body: JSON.stringify(rule),
            });
            showToast('Regra preventiva atualizada.');
          }}
        />
      )}

      {/* Odometer Modal */}
      {odometerVehicle && (
        <OdometerModal
          vehicle={odometerVehicle}
          onClose={() => setOdometerVehicle(null)}
          onSave={async (kmNovo, observacao) => {
            await apiCall(`/api/vehicles/${odometerVehicle.placa}/odometer`, {
              method: 'POST',
              body: JSON.stringify({ kmNovo, observacao }),
            });
            showToast(`Hodômetro de ${odometerVehicle.placa} atualizado.`);
          }}
        />
      )}

      {/* Maintenance Modal */}
      {showMaintenanceModal && (
        <MaintenanceModal
          vehicles={
            currentUser.role === 'Usuário Padrão'
              ? fleetState.vehicles.filter((v) => v.unidadeCodigo === currentUser.unidadeCodigo)
              : fleetState.vehicles
          }
          rules={fleetState.preventiveRules}
          initialPlaca={maintenanceInitialPlaca || undefined}
          onClose={() => setShowMaintenanceModal(false)}
          onSave={async (payload: {
            placa: string;
            dataExecucao: string;
            kmExecucao: number;
            tipoPreventiva: MaintenanceType;
            categoriaDespesa: ExpenseCategory;
            valor: number;
            fornecedor: string;
            observacoes: string;
            checklistMarcado: string[];
          }) => {
            await apiCall('/api/maintenances', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            showToast(`Manutenção de ${payload.placa} registrada e ciclos preventivos atualizados.`);
          }}
        />
      )}

      {/* New Vehicle Modal */}
      {showNewVehicleModal && (
        <NewVehicleModal
          units={fleetState.units}
          onClose={() => setShowNewVehicleModal(false)}
          onSave={async (payload) => {
            await apiCall('/api/vehicles', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            showToast('Veículo cadastrado com perfil preventivo inicial.');
          }}
        />
      )}
    </div>
  );
}
