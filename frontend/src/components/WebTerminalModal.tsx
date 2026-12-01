import React, { useEffect, useRef, useState } from 'react';
import { Terminal as TerminalIcon, X, Maximize2, Minimize2, RefreshCw, PowerOff } from 'lucide-react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { Server } from '../types';

interface WebTerminalModalProps {
  server: Server;
  onClose: () => void;
}

export const WebTerminalModal: React.FC<WebTerminalModalProps> = ({ server, onClose }) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<Terminal | null>(null);
  const fitAddonInstance = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const connectTerminal = () => {
    if (!terminalRef.current) return;

    // Clean up previous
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
        cursor: '#38bdf8',
        selectionBackground: 'rgba(56, 189, 248, 0.3)',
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

    term.writeln('\x1b[36mDevOpsHub Web SSH Terminal\x1b[0m');
    term.writeln(`Connecting to \x1b[33m${server.username}@${server.ip_address}:${server.ssh_port}\x1b[0m...`);

    // Determine WebSocket URL
    const isHttps = window.location.protocol === 'https:';
    const wsProto = isHttps ? 'wss:' : 'ws:';
    const wsUrl = `${wsProto}//${window.location.host}/api/ws/terminal/${server.id}`;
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
      term.writeln('\r\n\x1b[31m[Session Disconnected]\x1b[0m');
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
  }, [server.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (fitAddonInstance.current) {
        fitAddonInstance.current.fit();
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [isMaximized]);

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
      <div
        className={`bg-slate-900 border border-slate-800 rounded-xl flex flex-col shadow-2xl transition-all duration-200 overflow-hidden ${
          isMaximized ? 'w-full h-full' : 'max-w-5xl w-full h-[680px]'
        }`}
      >
        {/* Terminal Header */}
        <div className="h-12 bg-slate-950 border-b border-slate-800 px-4 flex items-center justify-between select-none shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
            </div>

            <div className="flex items-center gap-2 text-xs font-mono">
              <TerminalIcon className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-semibold text-white">{server.name}</span>
              <span className="text-slate-500">|</span>
              <span className="text-slate-300">
                {server.username}@{server.ip_address}:{server.ssh_port}
              </span>
            </div>

            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                isConnected
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
              }`}
            >
              {isConnected ? 'ONLINE' : 'DISCONNECTED'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={connectTerminal}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs transition flex items-center gap-1 font-mono"
              title="Reconnect SSH Session"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reconnect</span>
            </button>

            <button
              onClick={() => setIsMaximized(!isMaximized)}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition"
              title={isMaximized ? 'Restore size' : 'Maximize window'}
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 transition"
              title="Close terminal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Terminal Container */}
        <div className="flex-1 bg-[#090d16] p-3 overflow-hidden relative">
          <div ref={terminalRef} className="w-full h-full" />
        </div>

        {/* Footer Quick Bar */}
        <div className="h-8 bg-slate-950 border-t border-slate-800/80 px-4 flex items-center justify-between text-[11px] text-slate-400 font-mono select-none shrink-0">
          <span>Direct Encrypted PTY Session | xterm-256color</span>
          <span className="text-slate-400">Ctrl+C to abort, exit to close</span>
        </div>
      </div>
    </div>
  );
};
