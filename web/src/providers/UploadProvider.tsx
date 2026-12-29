import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from './AppProvider';
import TransferPanel from './components/TransferPanel';

export interface UploadTask {
  id: number;
  name: string;
  size: number;
  status: 'queued' | 'uploading' | 'processing' | 'completed' | 'failed';
  progress?: number;
  message?: string;
}

interface PendingUpload {
  id: number;
  file: File;
  folderId: string;
}

interface UploadContextValue {
  revision: number;
  startUpload: (files: File[], folderId: string) => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

export function UploadProvider({ children }: { children: ReactNode }) {
  const { token, setToken, showToast } = useApp();
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [revision, setRevision] = useState(0);
  const pending = useRef<PendingUpload[]>([]);
  const activeRequest = useRef<XMLHttpRequest | null>(null);
  const nextId = useRef(0);
  const hasPendingTasks = tasks.some(task =>
    task.status === 'queued' || task.status === 'uploading' || task.status === 'processing'
  );

  const patch = (id: number, values: Partial<UploadTask>) => {
    setTasks(current => current.map(task => task.id === id ? { ...task, ...values } : task));
  };

  const stopAll = useCallback(() => {
    pending.current = [];
    const request = activeRequest.current;
    activeRequest.current = null;
    request?.abort();
  }, []);

  useEffect(() => () => stopAll(), [stopAll]);
  useEffect(() => {
    if (!token) {
      stopAll();
      setTasks([]);
    }
  }, [token, stopAll]);
  useEffect(() => {
    if (!hasPendingTasks) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasPendingTasks]);

  const uploadNext = () => {
    if (activeRequest.current) return;
    const next = pending.current.shift();
    if (!next) return;

    const { id, file, folderId } = next;
    const request = new XMLHttpRequest();
    activeRequest.current = request;
    patch(id, { status: 'uploading' });

    const finish = (status: 'completed' | 'failed', message?: string) => {
      if (activeRequest.current !== request) return;
      activeRequest.current = null;
      patch(id, { status, progress: undefined, message });
      if (status === 'completed') setRevision(current => current + 1);
      queueMicrotask(uploadNext);
    };

    request.upload.onprogress = event => {
      if (activeRequest.current === request && event.lengthComputable && event.total > 0) {
        patch(id, { progress: Math.min(100, Math.floor(event.loaded / event.total * 100)) });
      }
    };
    request.upload.onload = () => {
      if (activeRequest.current === request) patch(id, { status: 'processing', progress: undefined });
    };
    request.onload = () => {
      if (activeRequest.current !== request) return;
      if (request.status === 401) {
        stopAll();
        setToken('');
        showToast('登录已失效，请重新登录');
        return;
      }

      let data: { error?: string; uploaded?: unknown[] } | null = null;
      try {
        data = JSON.parse(request.responseText);
      } catch { /* Proxy responses may be plain text. */ }

      if (request.status >= 200 && request.status < 300) {
        if (Array.isArray(data?.uploaded) && data.uploaded.length === 1) finish('completed');
        else finish('failed', data?.error || '服务器未确认文件已保存');
        return;
      }
      finish('failed', data?.error || `上传失败（HTTP ${request.status}）`);
    };
    request.onerror = () => finish('failed', '上传失败，请检查网络后重试');
    request.onabort = () => finish('failed', '上传已中断');

    const form = new FormData();
    form.append('files', file);
    form.append('parent_id', folderId);
    form.append('access_type', 'public');
    try {
      request.open('POST', '/api/items/upload');
      request.setRequestHeader('Authorization', `Bearer ${token}`);
      request.send(form);
    } catch {
      finish('failed', '无法启动上传，请重试');
    }
  };

  const startUpload = (files: File[], folderId: string) => {
    if (!files.length || !token) return;
    const uploads = files.map(file => ({ id: ++nextId.current, file, folderId }));
    pending.current.push(...uploads);
    const newTasks = uploads.map(({ id, file }): UploadTask => ({
      id, name: file.name, size: file.size, status: 'queued',
    }));
    setTasks(current => [...newTasks, ...current]);
    uploadNext();
  };

  return (
    <UploadContext.Provider value={{ revision, startUpload }}>
      {children}
      {token && <TransferPanel tasks={tasks} />}
    </UploadContext.Provider>
  );
}

export function useUploads() {
  const context = useContext(UploadContext);
  if (!context) throw new Error('useUploads requires UploadProvider');
  return context;
}
