import React, { useEffect, useRef, useState } from 'react';
import { Terminal as TerminalIcon, X, Maximize2, Minimize2, RefreshCw, PowerOff, Boxes, Cloud } from 'lucide-react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { DockerContainer } from '../types';

interface ContainerExecModalProps {
  container: DockerContainer;
  onClose: () => void;
}

export const ContainerExecModal: React.FC<ContainerExecModalProps> = ({ container, onClose }) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<Terminal | null>(null);
  const fitAddonInstance = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const connectTerminal = () => {
    if (!terminalRef.current) return;

    // Clean up previous connections
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    if (xtermInstance.current) {
      xtermInstance.current.dispose();
      xtermInstance.current = null;
    }

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontSize: 13,
      fontFamily: 'Consolas, "Courier New", monospace, "Fira Code"',
      theme: {
        background: '#090d16',
        foreground: '#e2e8f0',
        cursor: '#06b6d4',
        selectionBackground: 'rgba(6, 182, 212, 0.3)',
        black: '#0f172a',
        red: '#f43f5e',
        green: '#10b981',
        yellow: '#f59e0b',
        blue: '#3b82f6',
        magenta: '#d946ef',
        cyan: '#06b6d4',
        white: '#f8fafc',
        brightBlack: '#475569',
        brightRed: '#fb7185',
        brightGreen: '#34d399',
        brightYellow: '#fbbf24',
        brightBlue: '#60a5fa',
        brightMagenta: '#e879f9',
        brightCyan: '#22d3ee',
        brightWhite: '#ffffff'
      }
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();

    xtermInstance.current = term;
    fitAddonInstance.current = fitAddon;

    term.writeln('\x1b[36mDevOpsHub Container Exec Terminal\x1b[0m');
    term.writeln(
      `Attaching interactive shell to \x1b[33m${container.name}\x1b[0m (${container.id.substring(0, 12)}) on \x1b[35m${container.host_name}\x1b[0m...`
    );

    // Determine WebSocket URL
    const isHttps = window.location.protocol === 'https:';
    const wsProto = isHttps ? 'wss:' : 'ws:';
    const hostParam = container.host_id ? `?host_id=${container.host_id}` : '';
    const wsUrl = `${wsProto}//${window.location.host}/api/ws/docker/exec/${container.id}${hostParam}`;
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      term.write(event.data);
    };

    ws.onclose = () => {
      setIsConnected(false);
      term.writeln('\r\n\x1b[31m[Container Exec Session Ended]\x1b[0m');
    };

    ws.onerror = () => {
      setIsConnected(false);
      term.writeln('\r\n\x1b[31m[WebSocket Connection Error]\x1b[0m');
    };

    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });
  };

  useEffect(() => {
    connectTerminal();

    const handleResize = () => {
      if (fitAddonInstance.current) {
        fitAddonInstance.current.fit();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (socketRef.current) socketRef.current.close();
      if (xtermInstance.current) xtermInstance.current.dispose();
    };
  }, [container.id, container.host_id]);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        className={`bg-slate-900 border border-slate-800 rounded-xl flex flex-col shadow-2xl transition-all duration-200 overflow-hidden ${
          isMaximized ? 'w-[98vw] h-[95vh]' : 'w-[900px] h-[600px] max-w-full'
        }`}
      >
        {/* Terminal Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800 select-none">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-600/20 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Boxes className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white text-sm">docker exec: {container.name}</span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                    isConnected
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`}
                  />
                  {isConnected ? 'LIVE' : 'DISCONNECTED'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 font-mono mt-0.5">
                <span className="text-cyan-400">{container.image}</span>
                <span>•</span>
                <span>ID: {container.id.substring(0, 12)}</span>
                <span>•</span>
                <span className="text-blue-400 flex items-center gap-1">
                  <Cloud className="w-3 h-3" />
                  {container.host_name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={connectTerminal}
              title="Reconnect"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              title={isMaximized ? 'Restore size' : 'Maximize'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              title="Close Exec Terminal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Terminal Container */}
        <div className="flex-1 bg-[#090d16] p-3 relative overflow-hidden">
          <div ref={terminalRef} className="w-full h-full" />
        </div>

        {/* Terminal Footer Bar */}
        <div className="px-4 py-2 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500 font-mono select-none">
          <div className="flex items-center gap-4">
            <span>
              Tip: Run <code className="text-cyan-400">exit</code> to end session
            </span>
            <span>•</span>
            <span>
              Keyboard interrupt: <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300">Ctrl+C</kbd>
            </span>
          </div>
          <div>
            <span>DevOpsHub Container Exec</span>
          </div>
        </div>
      </div>
    </div>
  );
};
