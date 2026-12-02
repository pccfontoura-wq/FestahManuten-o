import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Gauge,
  Save,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatBrl,
  formatKm,
  formatPlateDisplay,
  getOverallVehiclePreventiveStatus,
} from '../shared/maintenanceEngine.ts';
import type {
  MaintenanceRecord,
  MonthlyFinancialRecord,
  OdometerHistoryRecord,
  PreventiveRule,
  Unit,
  UserRole,
  Vehicle,
} from '../shared/types.ts';

interface VehicleDrawerProps {
  vehicle: Vehicle;
  units: Unit[];
  rules: PreventiveRule[];
  maintenances: MaintenanceRecord[];
  odometerHistory: OdometerHistoryRecord[];
  financialRecords: MonthlyFinancialRecord[];
  userRole: UserRole;
  userUnit: string;
  onClose: () => void;
  onOpenOdometer: (v: Vehicle) => void;
  onOpenMaintenance: (v: Vehicle) => void;
  onSaveVehicle: (patch: Partial<Vehicle> & { placa: string }) => Promise<void>;
  onSaveRule: (rule: PreventiveRule) => Promise<void>;
}

export const VehicleDrawer: React.FC<VehicleDrawerProps> = ({
  vehicle,
  units,
  rules,
  maintenances,
  odometerHistory,
  financialRecords,
  userRole,
  userUnit,
  onClose,
  onOpenOdometer,
  onOpenMaintenance,
  onSaveVehicle,
  onSaveRule,
}) => {
  const isAdmin = userRole === 'Admin';
  const canMutateVehicle = isAdmin || (userRole === 'Usuário Padrão' && userUnit === vehicle.unidadeCodigo);

  const [editingInfo, setEditingInfo] = useState(false);
  const [unidadeCodigo, setUnidadeCodigo] = useState(vehicle.unidadeCodigo);
  const [marcaModelo, setMarcaModelo] = useState(vehicle.marcaModelo);
  const [categoria, setCategoria] = useState(vehicle.categoria);
  const [observacoes, setObservacoes] = useState(vehicle.observacoes);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState<PreventiveRule | null>(null);
  const [saving, setSaving] = useState(false);

  const preventiveInfo = useMemo(
    () => getOverallVehiclePreventiveStatus(vehicle, rules),
    [vehicle, rules]
  );

  const vehicleMaintenances = useMemo(
    () => maintenances.filter((m) => m.placa === vehicle.placa),
    [maintenances, vehicle.placa]
  );

  const vehicleOdometer = useMemo(
    () => odometerHistory.filter((o) => o.placa === vehicle.placa).slice(0, 15),
    [odometerHistory, vehicle.placa]
  );

  const yearlyTotals = useMemo(() => {
    const map: Record<number, number> = { 2022: 0, 2023: 0, 2024: 0, 2025: 0, 2026: 0 };
    for (const f of financialRecords) {
      if (f.placa === vehicle.placa) {
        map[f.ano] = (map[f.ano] || 0) + f.valor;
      }
    }
    return map;
  }, [financialRecords, vehicle.placa]);

  const handleSaveVehicle = async () => {
    setSaving(true);
    try {
      await onSaveVehicle({
        placa: vehicle.placa,
        unidadeCodigo,
        marcaModelo,
        categoria,
        observacoes,
      });
      setEditingInfo(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRule = async () => {
    if (!ruleDraft) return;
    setSaving(true);
    try {
      await onSaveRule(ruleDraft);
      setEditingRuleId(null);
      setRuleDraft(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
      <div className="bg-white w-full max-w-2xl h-full border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono-num font-bold text-slate-900">
                {formatPlateDisplay(vehicle.placa)}
              </span>
              <span>·</span>
              <span>Unidade {vehicle.unidadeCodigo}</span>
              <span>·</span>
              <span>{vehicle.codigoIdFrota}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {vehicle.marcaModelo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Quick Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">Hodômetro Atual</p>
              <p className="font-mono-num text-2xl font-bold text-slate-900">
                {formatKm(vehicle.kmAtual)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canMutateVehicle && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenOdometer(vehicle)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Atualizar KM</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMaintenance(vehicle)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Lançar Manutenção</span>
                  </button>
                </>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setEditingInfo((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar Ficha</span>
                </button>
              )}
            </div>
          </div>

          {editingInfo && isAdmin && (
            <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-900">Editar Cadastro & Unidade Ativa</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Unidade</label>
                  <select
                    value={unidadeCodigo}
                    onChange={(e) => setUnidadeCodigo(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {units.map((u) => (
                      <option key={u.codigo} value={u.codigo}>
                        {u.codigo} — {u.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Marca / Modelo
                  </label>
                  <input
                    type="text"
                    value={marcaModelo}
                    onChange={(e) => setMarcaModelo(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Categoria</label>
                  <input
                    type="text"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Observações</label>
                <input
                  type="text"
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInfo(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveVehicle}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Alterações</span>
                </button>
              </div>
            </div>
          )}

          {/* Technical CRLV Specifications */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Especificações Técnicas (CRLV)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-3 gap-x-4 text-xs border border-slate-200 rounded-xl p-4">
              <div>
                <p className="text-slate-400">Categoria</p>
                <p className="font-medium text-slate-900 mt-0.5">{vehicle.categoria || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Ano Fab / Mod</p>
                <p className="font-mono-num font-medium text-slate-900 mt-0.5">
                  {vehicle.anoFabMod || '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Combustível</p>
                <p className="font-medium text-slate-900 mt-0.5">{vehicle.combustivel || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Motorização / Norma</p>
                <p className="font-medium text-slate-900 mt-0.5">{vehicle.motorizacao || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">PBT (t)</p>
                <p className="font-mono-num font-medium text-slate-900 mt-0.5">
                  {vehicle.pbtTon !== null ? `${vehicle.pbtTon.toFixed(2)} t` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Chassi (VIN)</p>
                <p className="font-mono-num font-medium text-slate-900 mt-0.5 break-all">
                  {vehicle.chassi || '—'}
                </p>
              </div>
              {vehicle.observacoes && (
                <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-100">
                  <p className="text-slate-400">Observações</p>
                  <p className="text-slate-700 mt-0.5">{vehicle.observacoes}</p>
                </div>
              )}
            </div>
          </div>

          {/* Preventive Rules & Live Calculation */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Planos Preventivos (Básica · Intermediária · Completa)
            </h3>
            <div className="space-y-3">
              {preventiveInfo.allPlans.map((plan) => {
                const isEditingThis = editingRuleId === plan.rule.id && ruleDraft;
                const StatusIcon =
                  plan.status === 'Vencida'
                    ? AlertTriangle
                    : plan.status === 'Alerta Próximo'
                      ? Clock
                      : CheckCircle2;
                const statusColor =
                  plan.status === 'Vencida'
                    ? 'text-red-700'
                    : plan.status === 'Alerta Próximo'
                      ? 'text-amber-700'
                      : 'text-emerald-700';

                return (
                  <div
                    key={plan.rule.id}
                    className="border border-slate-200 rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {plan.rule.tipoCodigo} — {plan.rule.tipoNome}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Intervalo: {formatKm(plan.rule.intervaloKm)} · Prazo: {plan.rule.prazoMeses}{' '}
                          meses · Alerta: {formatKm(plan.rule.alertaAntecipadoKm)}
                          {plan.rule.perfilPadraoAuto ? ' · Perfil Padrão Auto' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold ${statusColor}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          <span>{plan.status}</span>
                        </span>
                        {isAdmin && !isEditingThis && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRuleId(plan.rule.id);
                              setRuleDraft({ ...plan.rule });
                            }}
                            className="text-xs text-blue-700 hover:underline cursor-pointer"
                          >
                            Editar Regra
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 font-mono-num">
                      <div>
                        <span className="text-[10px] text-slate-500 block font-sans">Última Prev.</span>
                        <span className="font-semibold text-slate-900">
                          {formatKm(plan.rule.kmUltimaPreventiva)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block font-sans">Próxima (KM)</span>
                        <span className="font-semibold text-slate-900">
                          {formatKm(plan.proximaPreventivaKm)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block font-sans">KM Restantes</span>
                        <span
                          className={`font-semibold ${
                            plan.kmRestantes <= 0 ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          {formatKm(plan.kmRestantes)}
                        </span>
                      </div>
                    </div>

                    {isEditingThis && ruleDraft && (
                      <div className="pt-2 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] text-slate-500 block">Intervalo (km)</label>
                          <input
                            type="number"
                            value={ruleDraft.intervaloKm}
                            onChange={(e) =>
                              setRuleDraft({ ...ruleDraft, intervaloKm: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block">Prazo (meses)</label>
                          <input
                            type="number"
                            value={ruleDraft.prazoMeses}
                            onChange={(e) =>
                              setRuleDraft({ ...ruleDraft, prazoMeses: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block">Alerta (km)</label>
                          <input
                            type="number"
                            value={ruleDraft.alertaAntecipadoKm}
                            onChange={(e) =>
                              setRuleDraft({
                                ...ruleDraft,
                                alertaAntecipadoKm: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block">KM Última Prev.</label>
                          <input
                            type="number"
                            value={ruleDraft.kmUltimaPreventiva}
                            onChange={(e) =>
                              setRuleDraft({
                                ...ruleDraft,
                                kmUltimaPreventiva: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-4 flex justify-end gap-2 mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRuleId(null);
                              setRuleDraft(null);
                            }}
                            className="px-2.5 py-1 text-slate-600 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveRule}
                            className="px-3 py-1 bg-blue-700 text-white rounded font-semibold cursor-pointer"
                          >
                            Salvar Regra
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Financial Annual Totals */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Histórico Financeiro Consolidado (2022–2026)
            </h3>
            <div className="grid grid-cols-5 gap-2 text-xs border border-slate-200 rounded-xl p-3">
              {[2022, 2023, 2024, 2025, 2026].map((year) => (
                <div key={year}>
                  <p className="text-slate-400 font-mono-num">{year}</p>
                  <p className="font-mono-num font-semibold text-slate-900 mt-0.5">
                    {formatBrl(yearlyTotals[year] || 0)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Maintenance Log */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Manutenções Registradas ({vehicleMaintenances.length})
            </h3>
            {vehicleMaintenances.length === 0 ? (
              <p className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl p-4 text-center">
                Nenhuma manutenção lançada manualmente após a importação inicial dos CSVs.
              </p>
            ) : (
              <div className="space-y-2">
                {vehicleMaintenances.map((m) => (
                  <div
                    key={m.id}
                    className="border border-slate-200 rounded-lg p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {m.tipoPreventiva} · {m.categoriaDespesa}
                      </p>
                      <p className="text-slate-500">
                        {m.dataExecucao} · {formatKm(m.kmExecucao)} · {m.fornecedor || 'Oficina interna'}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatBrl(m.valor)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Odometer History */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Histórico de Hodômetro
            </h3>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {vehicleOdometer.map((o) => (
                <div key={o.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{o.observacao}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(o.createdAt).toLocaleString('pt-BR')} · {o.registradoPor}
                    </p>
                  </div>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {formatKm(o.kmNovo)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
