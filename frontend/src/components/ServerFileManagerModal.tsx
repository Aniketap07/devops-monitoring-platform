import React, { useState, useEffect } from 'react';
import { Server, FileItem } from '../types';
import { api } from '../services/api';
import {
  Folder,
  FileCode,
  FileText,
  FileArchive,
  ArrowUp,
  RefreshCw,
  X,
  Save,
  Download,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Code2
} from 'lucide-react';

interface ServerFileManagerModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerFileManagerModal: React.FC<ServerFileManagerModalProps> = ({ server, onClose }) => {
  const [currentPath, setCurrentPath] = useState<string>(`/home/${server.username}`);
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editor states
  const [editingFilePath, setEditingFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const fetchFiles = async (targetPath: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerFiles(server.id, targetPath);
      setCurrentPath(res.current_path);
      setParentPath(res.parent_path || null);
      setFiles(res.files);
    } catch (err: any) {
      setError(err.message || 'Failed to list directory');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles(currentPath);
  }, [server.id]);

  const handleOpenFile = async (file: FileItem) => {
    if (file.is_dir) {
      fetchFiles(file.path);
      return;
    }

    setEditingFilePath(file.path);
    setIsLoadingFile(true);
    setSaveSuccessMsg(null);
    setError(null);

    try {
      const res = await api.readServerFile(server.id, file.path);
      setFileContent(res.content);
    } catch (err: any) {
      setError(err.message || 'Failed to read file content');
      setEditingFilePath(null);
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleSaveFile = async () => {
    if (!editingFilePath) return;
    setIsSaving(true);
    setSaveSuccessMsg(null);
    try {
      const res = await api.writeServerFile(server.id, editingFilePath, fileContent);
      setSaveSuccessMsg(res.message);
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (err: any) {
      alert(`Save failed: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (file: FileItem) => {
    if (file.is_dir) return <Folder className="w-4 h-4 text-amber-400" />;
    if (file.name.endsWith('.tar.gz') || file.name.endsWith('.zip')) {
      return <FileArchive className="w-4 h-4 text-rose-400" />;
    }
    if (
      file.name.endsWith('.py') ||
      file.name.endsWith('.js') ||
      file.name.endsWith('.ts') ||
      file.name.endsWith('.sh') ||
      file.name.endsWith('.json') ||
      file.name.endsWith('.yml') ||
      file.name.endsWith('.yaml')
    ) {
      return <FileCode className="w-4 h-4 text-cyan-400" />;
    }
    return <FileText className="w-4 h-4 text-slate-400" />;
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-6xl w-full h-[800px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-600/20 border border-teal-500/30 flex items-center justify-center text-teal-400">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Remote File Explorer & Code Editor (SFTP)</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.name} ({server.ip_address})
                </span>
              </div>
              <p className="text-xs text-slate-400">Navigate server directories, edit configuration files, and save directly over SSH</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchFiles(currentPath)}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh files"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-teal-400' : ''}`} />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Path bar & Back button */}
        <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono">
          {parentPath && (
            <button
              onClick={() => fetchFiles(parentPath)}
              className="p-1 rounded hover:bg-slate-800 text-teal-400 flex items-center gap-1 transition text-xs"
              title="Go to parent directory"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Up</span>
            </button>
          )}
          <span className="text-slate-500">Path:</span>
          <span className="text-slate-200 flex-1 truncate">{currentPath}</span>
        </div>

        {/* Main Content: Split Pane between File Browser and In-Browser Code Editor */}
        <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
          {/* File Explorer Table */}
          <div className="col-span-5 bg-slate-950/70 border border-slate-800 rounded-lg overflow-y-auto">
            {isLoading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                <RefreshCw className="w-6 h-6 animate-spin text-teal-400" />
                <span>Reading directory contents...</span>
              </div>
            ) : files.length === 0 ? (
              <div className="py-20 text-center text-slate-500 text-xs font-mono">Directory is empty.</div>
            ) : (
              <div className="divide-y divide-slate-800/60 text-xs">
                {files.map((file) => {
                  const isCurrent = editingFilePath === file.path;
                  return (
                    <button
                      key={file.path}
                      onClick={() => handleOpenFile(file)}
                      className={`w-full px-3 py-2 flex items-center justify-between text-left transition ${
                        isCurrent
                          ? 'bg-teal-600/20 text-teal-200'
                          : 'hover:bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
                        {getFileIcon(file)}
                        <span className="truncate font-mono">{file.name}</span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 font-mono text-[10px] text-slate-500">
                        <span>{file.is_dir ? 'DIR' : formatFileSize(file.size)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Code/Text Editor Pane */}
          <div className="col-span-7 bg-[#090d16] border border-slate-800 rounded-lg flex flex-col overflow-hidden">
            {editingFilePath ? (
              <>
                {/* Editor Header */}
                <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs select-none">
                  <div className="flex items-center gap-2 truncate">
                    <Code2 className="w-4 h-4 text-cyan-400" />
                    <span className="font-mono text-white truncate">{editingFilePath}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {saveSuccessMsg && (
                      <span className="text-emerald-400 text-[11px] flex items-center gap-1 font-mono">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Saved
                      </span>
                    )}
                    <a
                      href={`/api/servers/${server.id}/files/download?path=${encodeURIComponent(editingFilePath)}`}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 transition"
                      title="Download file"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </a>
                    <button
                      onClick={handleSaveFile}
                      disabled={isSaving}
                      className="px-3 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white font-medium text-xs flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {isSaving ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                      <span>{isSaving ? 'Saving...' : 'Save File'}</span>
                    </button>
                    <button
                      onClick={() => setEditingFilePath(null)}
                      className="p-1 rounded text-slate-400 hover:text-white"
                      title="Close editor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Editor Textarea */}
                {isLoadingFile ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
                    <RefreshCw className="w-5 h-5 animate-spin text-teal-400" />
                    <span>Loading file content...</span>
                  </div>
                ) : (
                  <textarea
                    value={fileContent}
                    onChange={(e) => setFileContent(e.target.value)}
                    className="flex-1 p-4 bg-[#090d16] text-slate-200 font-mono text-[11px] leading-relaxed resize-none focus:outline-none selection:bg-teal-500/30"
                    spellCheck={false}
                  />
                )}
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-600 text-xs font-mono p-6 text-center">
                <FileCode className="w-8 h-8 text-slate-700" />
                <span>Select a file from the explorer on the left to edit or inspect its content.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
