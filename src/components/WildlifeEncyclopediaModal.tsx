import { BookOpen, Camera, X } from 'lucide-react';
import type { CapturedWildlifePhoto } from '../engine/types';
import { WILDLIFE_CATALOG } from '../engine/WorldEventsAndWildlife';

interface WildlifeEncyclopediaModalProps {
  open: boolean;
  onClose: () => void;
  photos: CapturedWildlifePhoto[];
  discoveredSpeciesIds: string[];
}

export function WildlifeEncyclopediaModal({
  open,
  onClose,
  photos,
  discoveredSpeciesIds,
}: WildlifeEncyclopediaModalProps) {
  if (!open) return null;

  const speciesList = Object.values(WILDLIFE_CATALOG);
  const discoveredCount = speciesList.filter((s) => discoveredSpeciesIds.includes(s.id)).length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enciclopedia de campo y fotografía de fauna"
    >
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-xl border border-slate-800 bg-[#0d1320] text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100 font-display">
                Enciclopedia Naturalista de Campo
              </h2>
              <p className="text-xs text-slate-400">
                {discoveredCount} de {speciesList.length} especies catalogadas · {photos.length}{' '}
                {photos.length === 1 ? 'fotografía registrada' : 'fotografías registradas'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar enciclopedia"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-800/80 bg-[#090e18] grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
          {speciesList.map((sp) => {
            const found = discoveredSpeciesIds.includes(sp.id);
            return (
              <div
                key={sp.id}
                className={`rounded-md border px-2.5 py-2 text-xs ${
                  found
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-800 bg-[#0c121e] text-slate-400'
                }`}
              >
                <div className="font-medium truncate">{sp.commonName}</div>
                <div className="text-[11px] italic text-slate-400 truncate">{sp.scientificName}</div>
              </div>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {photos.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Camera className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-300">
                Aún no has capturado fotografías en tu cuaderno de campo
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Entra a una ciudad en modo Peatón, Piloto o Vista ciudad, pulsa la tecla C para abrir
                el visor teleobjetivo, apunta a aves, ciervos o ballenas y captura con Enter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {photos.map((photo) => (
                <article
                  key={photo.id}
                  className="rounded-lg border border-slate-800 bg-[#090e18] overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-[#04070d] overflow-hidden border-b border-slate-800">
                    <img
                      src={photo.dataUrl}
                      alt={photo.commonName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-100">{photo.commonName}</h3>
                      <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                        {photo.cityName} · {photo.timestamp}
                      </span>
                    </div>
                    <div className="text-xs italic text-emerald-300/90">{photo.scientificName}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{photo.fact}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
