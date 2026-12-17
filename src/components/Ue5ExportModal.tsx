import { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { buildCombinedUe5ExportText, UE5_SOURCE_FILES } from '../engine/ue5ExportBundle';

interface Ue5ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function Ue5ExportModal({ open, onClose }: Ue5ExportModalProps) {
  const [selectedPath, setSelectedPath] = useState(UE5_SOURCE_FILES[0].path);
  const [filterKind, setFilterKind] = useState<'all' | 'h' | 'cpp'>('all');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const visibleFiles = UE5_SOURCE_FILES.filter((f) => {
    if (filterKind === 'h') return f.path.endsWith('.h');
    if (filterKind === 'cpp') return f.path.endsWith('.cpp');
    return true;
  });

  const activeFile =
    UE5_SOURCE_FILES.find((f) => f.path === selectedPath) ?? visibleFiles[0] ?? UE5_SOURCE_FILES[0];

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadBundle = () => {
    const content = buildCombinedUe5ExportText();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'TerraViva_UE5_Source.cpp.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const headerCount = UE5_SOURCE_FILES.filter((f) => f.path.endsWith('.h')).length;
  const cppCount = UE5_SOURCE_FILES.filter((f) => f.path.endsWith('.cpp')).length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Exportar código C++ para Unreal Engine 5"
    >
      <div className="w-full max-w-4xl rounded-xl border border-slate-800 bg-[#0d1320] text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Código fuente C++ para Unreal Engine 5 ({UE5_SOURCE_FILES.length} archivos)
            </h2>
            <p className="text-xs text-slate-400">
              Cesium for Unreal · Nanite · Lumen · Niagara · Audio Procedural · Cabeceras (.h) e Implementaciones (.cpp)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copiado' : 'Copiar archivo'}
            </button>
            <button
              type="button"
              onClick={handleDownloadBundle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar paquete C++
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-800/80 bg-[#080c15] text-[11px]">
          <button
            type="button"
            onClick={() => setFilterKind('all')}
            className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
              filterKind === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Todos ({UE5_SOURCE_FILES.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterKind('h')}
            className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
              filterKind === 'h' ? 'bg-sky-600/25 text-sky-300 border border-sky-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Public (.h · {headerCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterKind('cpp')}
            className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
              filterKind === 'cpp' ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Private (.cpp · {cppCount})
          </button>
        </div>

        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-800 overflow-x-auto bg-[#090e18]">
          {visibleFiles.map((file) => {
            const active = file.path === activeFile.path;
            const shortName = file.path.split('/').pop() ?? file.path;
            const isCpp = file.path.endsWith('.cpp');
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-sky-300 border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <span
                  className={`text-[10px] font-mono px-1 rounded ${
                    isCpp ? 'bg-emerald-950/80 text-emerald-300' : 'bg-sky-950/80 text-sky-300'
                  }`}
                >
                  {isCpp ? '.cpp' : file.path.endsWith('.cs') ? '.cs' : '.h'}
                </span>
                <span>{shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 bg-[#070b12]">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>{activeFile.title}</span>
            <span className="font-mono text-[11px] text-slate-500">{activeFile.path}</span>
          </div>
          <pre className="max-h-[50vh] overflow-auto rounded-lg border border-slate-800/80 bg-[#0b101b] p-4 text-xs leading-relaxed text-slate-200 font-mono select-text">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
