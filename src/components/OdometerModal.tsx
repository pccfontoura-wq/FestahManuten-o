import React, { useState } from 'react';
import { Gauge, X } from 'lucide-react';
import { formatKm, formatPlateDisplay } from '../shared/maintenanceEngine.ts';
import type { Vehicle } from '../shared/types.ts';

interface OdometerModalProps {
  vehicle: Vehicle;
  onClose: () => void;
  onSave: (kmNovo: number, observacao: string) => Promise<void>;
}

export const OdometerModal: React.FC<OdometerModalProps> = ({ vehicle, onClose, onSave }) => {
  const [kmNovo, setKmNovo] = useState(String(vehicle.kmAtual));
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(kmNovo);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Informe um valor de hodômetro válido.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(parsed, observacao);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-4 h-4 text-blue-700" />
            <h3 className="font-display text-base font-bold text-slate-900">
              Atualizar Hodômetro · {formatPlateDisplay(vehicle.placa)}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="text-xs text-slate-600 flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <span>{vehicle.marcaModelo}</span>
            <span className="font-mono-num font-semibold text-slate-900">
              Atual: {formatKm(vehicle.kmAtual)}
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Novo KM Atual (Hodômetro)
            </label>
            <input
              type="number"
              min={0}
              required
              value={kmNovo}
              onChange={(e) => setKmNovo(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Observação (opcional)
            </label>
            <input
              type="text"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: Leitura semanal de pátio ou abastecimento"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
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
              {saving ? 'Salvando...' : 'Salvar Hodômetro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
