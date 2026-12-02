import React, { useMemo, useState } from 'react';
import { CheckSquare, Square, Wrench, X } from 'lucide-react';
import {
  formatKm,
  formatPlateDisplay,
  getTiersToCascadeUpdate,
} from '../shared/maintenanceEngine.ts';
import type {
  ExpenseCategory,
  MaintenanceType,
  PreventiveRule,
  Vehicle,
} from '../shared/types.ts';

interface MaintenanceModalProps {
  vehicles: Vehicle[];
  rules: PreventiveRule[];
  initialPlaca?: string;
  onClose: () => void;
  onSave: (payload: {
    placa: string;
    dataExecucao: string;
    kmExecucao: number;
    tipoPreventiva: MaintenanceType;
    categoriaDespesa: ExpenseCategory;
    valor: number;
    fornecedor: string;
    observacoes: string;
    checklistMarcado: string[];
  }) => Promise<void>;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Preventiva',
  'Corretiva',
  'Peças',
  'Lubrificantes',
  'Pneus',
  'Outros',
];

export const MaintenanceModal: React.FC<MaintenanceModalProps> = ({
  vehicles,
  rules,
  initialPlaca,
  onClose,
  onSave,
}) => {
  const defaultPlaca = initialPlaca || vehicles[0]?.placa || '';
  const [placa, setPlaca] = useState(defaultPlaca);
  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.placa === placa),
    [vehicles, placa]
  );

  const [dataExecucao, setDataExecucao] = useState(new Date().toISOString().slice(0, 10));
  const [kmExecucao, setKmExecucao] = useState(String(selectedVehicle?.kmAtual || 0));
  const [tipoPreventiva, setTipoPreventiva] = useState<MaintenanceType>('BASICA');
  const [categoriaDespesa, setCategoriaDespesa] = useState<ExpenseCategory>('Preventiva');
  const [valor, setValor] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRule = useMemo(() => {
    if (!['BASICA', 'INTERMEDIARIA', 'COMPLETA'].includes(tipoPreventiva)) return null;
    return rules.find((r) => r.placa === placa && r.tipoCodigo === tipoPreventiva) || null;
  }, [rules, placa, tipoPreventiva]);

  const cascadeTiers = useMemo(() => getTiersToCascadeUpdate(tipoPreventiva), [tipoPreventiva]);

  const handleVehicleChange = (nextPlaca: string) => {
    setPlaca(nextPlaca);
    const v = vehicles.find((item) => item.placa === nextPlaca);
    if (v) setKmExecucao(String(v.kmAtual));
    setCheckedItems([]);
  };

  const handleTypeChange = (nextType: MaintenanceType) => {
    setTipoPreventiva(nextType);
    setCheckedItems([]);
    if (nextType === 'CORRETIVA') {
      setCategoriaDespesa('Corretiva');
    } else if (['BASICA', 'INTERMEDIARIA', 'COMPLETA'].includes(nextType)) {
      setCategoriaDespesa('Preventiva');
    }
  };

  const toggleItem = (item: string) => {
    setCheckedItems((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const selectAllChecklist = () => {
    if (!activeRule) return;
    if (checkedItems.length === activeRule.checklist.length) {
      setCheckedItems([]);
    } else {
      setCheckedItems([...activeRule.checklist]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const kmNum = Number(kmExecucao);
    const valNum = Number(valor || 0);
    if (!placa) {
      setError('Selecione um veículo.');
      return;
    }
    if (!Number.isFinite(kmNum) || kmNum < 0) {
      setError('KM de execução inválido.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        placa,
        dataExecucao,
        kmExecucao: kmNum,
        tipoPreventiva,
        categoriaDespesa,
        valor: Number.isFinite(valNum) ? valNum : 0,
        fornecedor,
        observacoes,
        checklistMarcado: checkedItems,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Wrench className="w-4 h-4 text-blue-700" />
            <h3 className="font-display text-base font-bold text-slate-900">
              Registrar Manutenção e Atualizar Preventiva
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Veículo (Placa)</label>
              <select
                value={placa}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {vehicles.map((v) => (
                  <option key={v.placa} value={v.placa}>
                    {formatPlateDisplay(v.placa)} · {v.marcaModelo} ({v.unidadeCodigo})
                  </option>
                ))}
              </select>
              {selectedVehicle && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                  Hodômetro atual: {formatKm(selectedVehicle.kmAtual)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tipo de Manutenção / Preventiva
              </label>
              <select
                value={tipoPreventiva}
                onChange={(e) => handleTypeChange(e.target.value as MaintenanceType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="BASICA">Preventiva BÁSICA</option>
                <option value="INTERMEDIARIA">Preventiva INTERMEDIÁRIA</option>
                <option value="COMPLETA">Preventiva COMPLETA / Maior</option>
                <option value="CORRETIVA">Manutenção CORRETIVA</option>
                <option value="OUTRA">Outra / Inspeção Avulsa</option>
              </select>
            </div>
          </div>

          {cascadeTiers.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 text-xs text-blue-900">
              Ao concluir uma preventiva <strong>{tipoPreventiva}</strong>, o sistema atualizará
              automaticamente a referência de KM e data dos ciclos:{' '}
              <span className="font-mono-num font-semibold">{cascadeTiers.join(', ')}</span>.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Data</label>
              <input
                type="date"
                required
                value={dataExecucao}
                onChange={(e) => setDataExecucao(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">KM na Execução</label>
              <input
                type="number"
                min={0}
                required
                value={kmExecucao}
                onChange={(e) => setKmExecucao(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Categoria Despesa
              </label>
              <select
                value={categoriaDespesa}
                onChange={(e) => setCategoriaDespesa(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Oficina / Fornecedor
              </label>
              <input
                type="text"
                value={fornecedor}
                onChange={(e) => setFornecedor(e.target.value)}
                placeholder="Ex.: Auto Center Diesel RJ"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Observações</label>
              <input
                type="text"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Notas sobre peças substituídas ou OS"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {activeRule && activeRule.checklist.length > 0 && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-900">
                    Checklist Técnico · {activeRule.tipoNome}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Ciclo: {formatKm(activeRule.intervaloKm)} ou {activeRule.prazoMeses} meses
                  </p>
                </div>
                <button
                  type="button"
                  onClick={selectAllChecklist}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  {checkedItems.length === activeRule.checklist.length
                    ? 'Desmarcar todos'
                    : 'Marcar todos'}
                </button>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {activeRule.checklist.map((item) => {
                  const isChecked = checkedItems.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleItem(item)}
                      className={`w-full text-left flex items-start gap-2.5 p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-white border-blue-300 text-slate-900'
                          : 'bg-white/70 border-slate-200 text-slate-600 hover:bg-white'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Registrando...' : 'Concluir e Atualizar Ciclo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
