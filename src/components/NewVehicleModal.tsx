import React, { useState } from 'react';
import { Truck, X } from 'lucide-react';
import type { Unit, Vehicle } from '../shared/types.ts';

interface NewVehicleModalProps {
  units: Unit[];
  onClose: () => void;
  onSave: (payload: Partial<Vehicle> & { placa: string }) => Promise<void>;
}

export const NewVehicleModal: React.FC<NewVehicleModalProps> = ({ units, onClose, onSave }) => {
  const [placa, setPlaca] = useState('');
  const [codigoIdFrota, setCodigoIdFrota] = useState('');
  const [unidadeCodigo, setUnidadeCodigo] = useState(units[0]?.codigo || 'MATRIZ');
  const [marcaModelo, setMarcaModelo] = useState('');
  const [anoFabMod, setAnoFabMod] = useState('');
  const [categoria, setCategoria] = useState('Utilitário Carga (VUC)');
  const [combustivel, setCombustivel] = useState('Diesel');
  const [kmAtual, setKmAtual] = useState('0');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        placa,
        codigoIdFrota: codigoIdFrota || placa.toUpperCase(),
        unidadeCodigo,
        marcaModelo,
        anoFabMod,
        categoria,
        combustivel,
        kmAtual: Number(kmAtual) || 0,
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
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-700" />
            <h3 className="font-display text-base font-bold text-slate-900">
              Cadastrar Novo Veículo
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Placa</label>
              <input
                type="text"
                required
                value={placa}
                onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                placeholder="ABC1D23"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unidade Ativa</label>
              <select
                value={unidadeCodigo}
                onChange={(e) => setUnidadeCodigo(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {units.map((u) => (
                  <option key={u.codigo} value={u.codigo}>
                    {u.codigo} — {u.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Marca / Modelo</label>
              <input
                type="text"
                required
                value={marcaModelo}
                onChange={(e) => setMarcaModelo(e.target.value)}
                placeholder="IVECO / DAILY 35S14"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">ID Interno Frota</label>
              <input
                type="text"
                value={codigoIdFrota}
                onChange={(e) => setCodigoIdFrota(e.target.value)}
                placeholder="IVECO 5 - RJ"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Categoria</label>
              <input
                type="text"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ano Fab/Mod</label>
              <input
                type="text"
                value={anoFabMod}
                onChange={(e) => setAnoFabMod(e.target.value)}
                placeholder="2025/2026"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">KM Inicial</label>
              <input
                type="number"
                min={0}
                value={kmAtual}
                onChange={(e) => setKmAtual(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Combustível</label>
            <input
              type="text"
              value={combustivel}
              onChange={(e) => setCombustivel(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg cursor-pointer"
            >
              {saving ? 'Cadastrando...' : 'Salvar Veículo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
