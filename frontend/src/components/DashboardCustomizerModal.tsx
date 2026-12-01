import React from 'react';
import {
  SlidersHorizontal,
  X,
  Pin,
  PinOff,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
  BarChart3,
  Bot,
  Activity,
  Server as ServerIcon,
  Sliders,
  Sparkles
} from 'lucide-react';

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  pinned: boolean;
  order: number;
}

interface DashboardCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  widgets: DashboardWidgetConfig[];
  onToggleEnabled: (id: string) => void;
  onTogglePin: (id: string) => void;
  onMove: (id: string, direction: 'up' | 'down') => void;
  onApplyPreset: (preset: 'default' | 'sre' | 'minimal' | 'infra') => void;
  onReset: () => void;
}

const getWidgetIcon = (id: string) => {
  switch (id) {
    case 'kpi_cards':
      return <BarChart3 className="w-4 h-4 text-blue-400" />;
    case 'watchdog_widget':
      return <Bot className="w-4 h-4 text-amber-400" />;
    case 'infra_health_resources':
      return <Activity className="w-4 h-4 text-emerald-400" />;
    case 'servers_alerts':
      return <ServerIcon className="w-4 h-4 text-cyan-400" />;
    case 'services_actions_ssl':
      return <Sliders className="w-4 h-4 text-purple-400" />;
    default:
      return <SlidersHorizontal className="w-4 h-4 text-slate-400" />;
  }
};

export const DashboardCustomizerModal: React.FC<DashboardCustomizerModalProps> = ({
  isOpen,
  onClose,
  widgets,
  onToggleEnabled,
  onTogglePin,
  onMove,
  onApplyPreset,
  onReset
}) => {
  if (!isOpen) return null;

  const sortedList = [...widgets].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return a.order - b.order;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#0b1320] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#0d1829]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">Customize Dashboard Layout</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Pin favorite widgets to the top, toggle visibility, and reorder.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Presets Section */}
        <div className="px-5 py-3 border-b border-slate-800/80 bg-slate-900/30">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-semibold uppercase tracking-wider text-[11px] text-slate-300">Quick Presets</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => onApplyPreset('default')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
            >
              Default Layout
            </button>
            <button
              onClick={() => onApplyPreset('sre')}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-medium border border-amber-500/30 transition cursor-pointer"
            >
              SRE & Incident Focus
            </button>
            <button
              onClick={() => onApplyPreset('minimal')}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-xs font-medium border border-cyan-500/30 transition cursor-pointer"
            >
              Minimalist
            </button>
            <button
              onClick={() => onApplyPreset('infra')}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium border border-emerald-500/30 transition cursor-pointer"
            >
              Infrastructure First
            </button>
          </div>
        </div>

        {/* Widgets Reorder List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {sortedList.map((w, index) => {
            const isFirst = index === 0;
            const isLast = index === sortedList.length - 1;

            return (
              <div
                key={w.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${w.enabled
                  ? w.pinned
                    ? 'bg-blue-600/10 border-blue-500/30 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  : 'bg-slate-950/40 border-slate-850 opacity-50 text-slate-500'
                  }`}
              >
                {/* Left: Icon, Title, Description */}
                <div className="flex items-center gap-3 min-w-0 pr-2">
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                    {getWidgetIcon(w.id)}
                  </div>
                  <div className="truncate">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold truncate ${w.enabled ? 'text-white' : 'text-slate-400'}`}>
                        {w.title}
                      </span>
                      {w.pinned && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-0.5">
                          <Pin className="w-2.5 h-2.5" /> Pinned
                        </span>
                      )}
                      {!w.enabled && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-mono uppercase bg-slate-800 text-slate-400 border border-slate-700">
                          Hidden
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {w.description}
                    </p>
                  </div>
                </div>

                {/* Right: Controls (Pin, Visibility, Up, Down) */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Pin Toggle */}
                  <button
                    onClick={() => onTogglePin(w.id)}
                    className={`p-1.5 rounded-lg border transition cursor-pointer ${w.pinned
                      ? 'bg-blue-500/20 border-blue-500/40 text-blue-400 hover:bg-blue-500/30'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700'
                      }`}
                    title={w.pinned ? 'Unpin from top' : 'Pin to top of dashboard'}
                  >
                    {w.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  </button>

                  {/* Visibility Eye Toggle */}
                  <button
                    onClick={() => onToggleEnabled(w.id)}
                    className={`p-1.5 rounded-lg border transition cursor-pointer ${w.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                      : 'bg-slate-800 border-slate-700 text-slate-500 hover:text-white'
                      }`}
                    title={w.enabled ? 'Hide widget' : 'Show widget'}
                  >
                    {w.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>

                  {/* Move Up */}
                  <button
                    onClick={() => onMove(w.id, 'up')}
                    disabled={isFirst}
                    className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>

                  {/* Move Down */}
                  <button
                    onClick={() => onMove(w.id, 'down')}
                    disabled={isLast}
                    className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/80">
          <button
            onClick={onReset}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span>Reset to Default</span>
          </button>

          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
};

