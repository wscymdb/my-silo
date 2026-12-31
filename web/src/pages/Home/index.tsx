import React, { useState, useEffect, useRef } from 'react';
import {
  Folder,
  ChevronRight,
  Upload,
  FolderPlus,
  FolderInput,
  FilePlus,
  Plus,
  LayoutGrid,
  List as ListIcon,
  Copy,
  Download,
  Trash2,
  ShieldCheck,
  Search,
  Lock,
  LogOut,
  SlidersHorizontal,
  Settings as SettingsIcon,
  ExternalLink,
  Pencil,
  X
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../providers/AppProvider';
import ItemActions from './components/ItemActions';
import MoveDialog from './components/MoveDialog';
import DeleteConfirmation from './components/DeleteConfirmation';
import ItemIcon from './components/ItemIcon';
import AudioPreview from './components/AudioPreview';
import VideoPreview from './components/VideoPreview';
import UploadDialog from './components/UploadDialog';
import { useUploads } from '../../providers/UploadProvider';
import { writeClipboard } from '../../lib/clipboard';
import { formatSize } from '../../lib/formatSize';

interface Breadcrumb {
  id: string;
  name: string;
}

interface Item {
  id: string;
  parent_id: string | null;
  name: string;
  is_dir: boolean;
  size_bytes: number;
  mime_type: string;
  stored_path: string;
  access_type: 'public' | 'ip_whitelist' | 'private';
  allowed_ips: string;
  created_at: string;
  updated_at: string;
}

function getMediaKind(item: Item): 'audio' | 'video' | null {
  if (item.is_dir) return null;
  if (item.mime_type.startsWith('audio/')) return 'audio';
  if (item.mime_type.startsWith('video/')) return 'video';
  if (/\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|aif|aiff)$/i.test(item.name)) return 'audio';
  if (/\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(item.name)) return 'video';
  return null;
}

export default function HomePage() {
  const { token, setToken, showToast } = useApp();
  const navigate = useNavigate();
  const { revision: uploadRevision } = useUploads();

  // 目录与导航状态
  const [searchParams, setSearchParams] = useSearchParams();
  const currentFolderId = searchParams.get('folder') || '';
  const currentFolderRef = useRef(currentFolderId);
  currentFolderRef.current = currentFolderId;
  const itemsAbort = useRef<AbortController>();
  const setCurrentFolderId = (folderId: string) => {
    const params = new URLSearchParams(searchParams);
    if (folderId) params.set('folder', folderId);
    else params.delete('folder');
    setSearchParams(params, { replace: true });
    setSelectedItemId(null);
    setSearchQuery('');
    setTooltip(null);
  };
  const textFileUrl = (id: string) => `/files/${id}${currentFolderId ? `?${new URLSearchParams({ folder: currentFolderId })}` : ''}`;
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [itemsFolderId, setItemsFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [batchSelection, setBatchSelection] = useState<{ folderId: string; ids: Set<string> } | null>(null);
  const [deletingBatch, setDeletingBatch] = useState(false);
  const batchInFlight = useRef(false);
  const [moveSelection, setMoveSelection] = useState<{ folderId: string; items: Item[] } | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    folderId: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);
  const batch = viewMode === 'list' && batchSelection?.folderId === currentFolderId ? batchSelection : null;
  const [previewImage, setPreviewImage] = useState<Item | null>(null);

  const [mediaPreview, setMediaPreview] = useState<{ item: Item; kind: 'audio' | 'video' } | null>(null);

  const openMediaPreview = (event: React.MouseEvent, item: Item, kind: 'audio' | 'video') => {
    event.stopPropagation();
    setMediaPreview({ item, kind });
  };

  const previewItemIcon = (item: Item, kind: ReturnType<typeof getMediaKind>) => {
    if (item.mime_type.startsWith('image/')) setPreviewImage(item);
    else if (kind) setMediaPreview({ item, kind });
  };

  // 文件名修改与超长 Tooltip 状态
  const isTextFile = (item: Item) => !item.is_dir && /\.(md|txt)$/i.test(item.name);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingText, setRenamingText] = useState<string>('');
  const renamingItemRef = useRef<string | null>(null);
  const [tooltip, setTooltip] = useState<{
    text: string;
    x: number;
    y: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  // 监听 ESC 键关闭大图查看器
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewImage) {
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage]);

  // 弹窗状态
  const [createKind, setCreateKind] = useState<'folder' | 'file' | null>(null);
  const [createName, setCreateName] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const createInFlight = useRef(false);
  const createDialog = useRef<HTMLDialogElement>(null);
  const [ipModalItem, setIpModalItem] = useState<Item | null>(null);
  const [ipAccessType, setIpAccessType] = useState<'public' | 'ip_whitelist' | 'private'>('public');
  const [ipAllowedStr, setIpAllowedStr] = useState<string>('');
  const [clientIP, setClientIP] = useState<string>('');

  // 拖拽上传状态
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [uploadDialog, setUploadDialog] = useState<{ files: File[]; folder: string; path: Breadcrumb[] } | null>(null);
  const uploadFiles = (files: FileList | File[] = []) => {
    if (uploadDialog || createKind || deleteConfirmation || moveSelection) return;
    setIsDragging(false);
    setUploadDialog({ files: Array.from(files), folder: currentFolderId, path: breadcrumbs });
  };

  useEffect(() => {
    const dialog = createDialog.current;
    if (!createKind || !dialog) return;
    dialog.showModal();
    dialog.querySelector('input')?.focus();
    return () => dialog.close();
  }, [createKind]);

  useEffect(() => {
    setBatchSelection(null);
    setDeleteConfirmation(null);
    setMoveSelection(null);
  }, [currentFolderId]);

  useEffect(() => {
    if (token) {
      fetchItems(currentFolderId);
    }
    return () => itemsAbort.current?.abort();
  }, [token, currentFolderId, uploadRevision]);

  const fetchItems = async (folderId: string) => {
    if (folderId !== currentFolderRef.current) return;
    itemsAbort.current?.abort();
    const controller = new AbortController();
    itemsAbort.current = controller;
    setLoading(true);
    try {
      const res = await fetch(`/api/items?parent_id=${encodeURIComponent(folderId)}`, {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) {
        setToken('');
        return;
      }
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (res.status === 404 && folderId) {
        setItems([]);
        setBreadcrumbs([]);
        setCurrentFolderId('');
        showToast('目录不存在或已删除，已返回全部文件');
        return;
      }
      if (!res.ok) throw new Error(data.error || '获取文件列表失败');
      const loadedItems: Item[] = data.items || [];
      setItems(loadedItems);
      setItemsFolderId(folderId);
      setBreadcrumbs(data.breadcrumbs || []);
      return loadedItems;
    } catch {
      if (!controller.signal.aborted) showToast('获取文件列表失败');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const handleLogout = () => {
    setToken('');
  };

  // 监听剪贴板粘贴直接上传
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!token || uploadDialog || createKind || deleteConfirmation || moveSelection) return;
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;
      const files: File[] = [];
      for (let i = 0; i < clipboardItems.length; i++) {
        if (clipboardItems[i].kind === 'file') {
          const file = clipboardItems[i].getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        uploadFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [token, currentFolderId, uploadDialog, createKind, deleteConfirmation, moveSelection]);

  const openCreate = (kind: 'folder' | 'file') => {
    setCreateName('');
    setCreateError('');
    setCreateKind(kind);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createKind || createInFlight.current) return;

    const isFile = createKind === 'file';
    const name = createName.trim();
    if (!name || (isFile && (/[\\/:*?"<>|\x00-\x1f]/.test(name) || name === '.' || name === '..'))) {
      setCreateError(isFile ? '请输入有效的文件名' : '请输入文件夹名称');
      return;
    }

    const filename = name.includes('.') ? name : `${name}.txt`;
    if (isFile && !/^.+\.(txt|md)$/i.test(filename)) {
      setCreateError('文件名须以 .txt 或 .md 结尾');
      return;
    }

    const folderId = currentFolderId;
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    let body: BodyInit;
    if (isFile) {
      const form = new FormData();
      form.append('files', new Blob([], { type: 'text/plain' }), filename);
      form.append('parent_id', folderId);
      body = form;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({ parent_id: folderId, name });
    }

    createInFlight.current = true;
    setCreating(true);
    setCreateError('');
    try {
      const res = await fetch(isFile ? '/api/items/upload' : '/api/items/folder', {
        method: 'POST',
        headers,
        body,
      });
      if (res.status === 401) {
        setToken('');
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || '创建失败');

      if (isFile) {
        const id = data?.uploaded?.[0]?.id;
        if (typeof id !== 'string' || !id) throw new Error('服务器未确认文件已创建');
        const params = new URLSearchParams({ mode: 'edit' });
        if (folderId) params.set('folder', folderId);
        setCreateKind(null);
        navigate(`/files/${encodeURIComponent(id)}?${params}`);
        return;
      }

      setCreateKind(null);
      void fetchItems(folderId);
      showToast('文件夹已创建');
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : '创建失败');
    } finally {
      createInFlight.current = false;
      setCreating(false);
    }
  };

  const deleteItem = (id: string) => fetch(`/api/items/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  const handleDelete = async (item: Item) => {
    try {
      const res = await deleteItem(item.id);
      if (res.ok) {
        showToast('已删除');
        if (selectedItemId === item.id) setSelectedItemId(null);
        fetchItems(currentFolderId);
      }
    } catch {
      showToast('删除请求异常');
    }
  };

  const confirmItemDeletion = (item: Item) => {
    setDeleteConfirmation({
      folderId: currentFolderId,
      description: `确定永久删除「${item.name}」吗？${item.is_dir ? '文件夹内的内容也会一并删除。' : ''}`,
      onConfirm: () => void handleDelete(item),
    });
  };

  const openIpModal = async (item: Item, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIpModalItem(item);
    setIpAccessType(item.access_type);
    setIpAllowedStr(item.allowed_ips || '');
    try {
      const res = await fetch('/api/ip/current');
      const data = await res.json();
      if (data.ip) setClientIP(data.ip);
    } catch {}
  };

  const saveIpSettings = async () => {
    if (!ipModalItem) return;
    try {
      const res = await fetch(`/api/items/${ipModalItem.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          access_type: ipAccessType,
          allowed_ips: ipAllowedStr
        })
      });
      if (res.ok) {
        showToast('权限策略已保存');
        setIpModalItem(null);
        fetchItems(currentFolderId);
      }
    } catch {
      showToast('保存策略出错');
    }
  };

  const handleStartRename = (item: Item, e: React.MouseEvent) => {
    e.stopPropagation();
    setTooltip(null);
    renamingItemRef.current = item.id;
    setRenamingId(item.id);
    setRenamingText(item.name);
  };

  const handleSaveRename = async (id: string) => {
    if (renamingItemRef.current !== id) return;
    renamingItemRef.current = null;
    const trimmed = renamingText.trim();
    setRenamingId(null);
    if (!trimmed) return;
    const currentItem = items.find(i => i.id === id);
    if (currentItem && currentItem.name === trimmed) {
      return;
    }
    try {
      const res = await fetch(`/api/items/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ name: trimmed })
      });
      if (res.ok) {
        showToast('已重命名');
        fetchItems(currentFolderId);
      } else {
        const err = await res.json();
        showToast(err.error || '重命名失败');
      }
    } catch {
      showToast('重命名请求异常');
    }
  };

  const showTooltip = (target: HTMLElement, text: string) => {
    const rect = target.getBoundingClientRect();
    const isNearTop = rect.top < 45;
    setTooltip({
      text,
      x: rect.left + Math.min(rect.width / 2, 140),
      y: isNearTop ? rect.bottom + 8 : rect.top - 6,
      placement: isNearTop ? 'bottom' : 'top',
    });
  };

  const handleMouseEnterFileName = (e: React.MouseEvent, text: string) => {
    const target = e.currentTarget as HTMLElement;
    if (target.scrollWidth > target.clientWidth || text.length > 20) showTooltip(target, text);
  };

  const handleMouseLeaveFileName = () => {
    setTooltip(null);
  };

  const copyLink = async (id: string, name: string, type: 'url' | 'markdown' | 'download', e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const origin = window.location.origin;
    let text = `${origin}/f/${id}`;
    if (type === 'markdown') {
      text = `![${name}](${origin}/f/${id})`;
    } else if (type === 'download') {
      text = `${origin}/d/${id}`;
    }
    setTooltip(null);
    try {
      await writeClipboard(text);
      showToast(type === 'markdown' ? 'Markdown 链接已复制' : '直链已复制');
    } catch {
      showToast('复制失败，请手动复制链接');
    }
  };

  const filteredItems = items.filter(it =>
    it.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const selectedBatchItems = batch ? filteredItems.filter(item => batch.ids.has(item.id)) : [];
  const allVisibleSelected = filteredItems.length > 0 && selectedBatchItems.length === filteredItems.length;

  const openMoveDialog = (targets: Item[]) => {
    if (!targets.length || batchInFlight.current || itemsFolderId !== currentFolderId) return;
    setMoveSelection({ folderId: currentFolderId, items: targets });
  };

  const setBatchChecked = (targets: Item[], checked: boolean) => {
    setBatchSelection(selection => {
      if (!selection || selection.folderId !== currentFolderId) return selection;
      const ids = new Set(selection.ids);
      for (const { id } of targets) {
        if (checked) ids.add(id);
        else ids.delete(id);
      }
      return { ...selection, ids };
    });
  };

  const handleBatchDelete = async () => {
    if (!batch || !selectedBatchItems.length || batchInFlight.current) return;
    const targets = selectedBatchItems;
    batchInFlight.current = true;
    setDeletingBatch(true);
    const deleted = new Set<string>();
    try {
      for (const { id } of targets) {
        try {
          const response = await deleteItem(id);
          if (response.status === 401) {
            setToken('');
            showToast('登录已失效，批量删除已停止');
            return;
          }
          if (response.ok || response.status === 404) deleted.add(id);
        } catch {
          // Continue so a failed request only affects its own item.
        }
      }
      const freshItems = await fetchItems(batch.folderId);
      if (freshItems) {
        const remaining = new Set(freshItems.map(item => item.id));
        for (const { id } of targets) {
          if (remaining.has(id)) deleted.delete(id);
          else deleted.add(id);
        }
      } else if (currentFolderRef.current === batch.folderId) {
        setItems(current => current.filter(item => !deleted.has(item.id)));
      }
      setBatchSelection(selection => {
        if (selection !== batch) return selection;
        const ids = new Set([...selection.ids].filter(id => !deleted.has(id)));
        return ids.size ? { ...selection, ids } : null;
      });
      const failed = targets.length - deleted.size;
      showToast(failed ? `已删除 ${deleted.size} 项，${failed} 项删除失败` : `已删除 ${deleted.size} 项`);
    } finally {
      batchInFlight.current = false;
      setDeletingBatch(false);
    }
  };

  const confirmBatchDeletion = () => {
    if (!batch || !selectedBatchItems.length || batchInFlight.current) return;
    const folderCount = selectedBatchItems.filter(item => item.is_dir).length;
    const folderWarning = folderCount ? `其中 ${folderCount} 个文件夹及其内容也会被删除。` : '';
    setDeleteConfirmation({
      folderId: batch.folderId,
      description: `确定永久删除选中的 ${selectedBatchItems.length} 项吗？${folderWarning}`,
      onConfirm: () => void handleBatchDelete(),
    });
  };

  // ==================== shadcn/ui 风格：纯正亮色全屏 ====================
  return (
    <div
      className="min-h-screen w-full bg-white flex flex-col font-sans text-zinc-950 selection:bg-zinc-900 selection:text-white"
      onDragOver={e => {
        e.preventDefault();
        if (uploadDialog || createKind || deleteConfirmation || moveSelection) return;
        setIsDragging(true);
      }}
      onDragLeave={e => {
        if (!e.relatedTarget) setIsDragging(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files) uploadFiles(e.dataTransfer.files);
      }}
    >
      {/* 拖拽全屏遮罩 */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-zinc-950/5 backdrop-blur-[2px] border-2 border-dashed border-zinc-950 m-4 rounded-lg flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-10 h-10 text-zinc-900 animate-pulse mb-2" />
          <p className="text-sm font-medium text-zinc-900">释放以添加到当前目录</p>
        </div>
      )}

      {/* 顶部通栏 Navbar (shadcn 规范高度 56px) */}
      <header className="h-14 border-b border-zinc-200/80 px-6 flex items-center justify-between gap-4 bg-white sticky top-0 z-20">
        {/* 左侧：面包屑路径导航 */}
        <div className="flex items-center gap-1.5 min-w-0">
          {/* shadcn 风格 Breadcrumb 面包屑 */}
          <nav className="flex items-center text-xs font-medium text-zinc-500 overflow-hidden">
            <button
              onClick={() => setCurrentFolderId('')}
              className={`hover:text-zinc-900 transition-colors shrink-0 ${
                currentFolderId === '' ? 'text-zinc-900 font-semibold' : ''
              }`}
            >
              全部文件
            </button>
            {breadcrumbs.map((bc, idx) => (
              <React.Fragment key={bc.id}>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 mx-1 shrink-0" />
                <button
                  onClick={() => setCurrentFolderId(bc.id)}
                  className={`hover:text-zinc-900 transition-colors truncate ${
                    idx === breadcrumbs.length - 1 ? 'text-zinc-900 font-semibold' : ''
                  }`}
                >
                  {bc.name}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>

        {/* 右侧：shadcn 规范按钮与控件 */}
        <div className="flex items-center gap-2 shrink-0">
          {/* shadcn 风格搜索 Input */}
          <div className="relative hidden sm:block">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="搜索项目..."
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                if (batch) setBatchSelection({ ...batch, ids: new Set() });
              }}
              disabled={deletingBatch}
              className="flex h-8 w-44 focus:w-60 rounded-md border border-zinc-200 bg-white pl-8 pr-3 text-xs shadow-2xs transition-all placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-950"
            />
          </div>

          <ItemActions trigger={{ label: '新建', icon: Plus }} actions={[
            { label: '新建文件夹', icon: FolderPlus, onSelect: () => openCreate('folder') },
            { label: '新建文件', icon: FilePlus, onSelect: () => openCreate('file') },
          ]} />

          {/* 上传文件 (Primary 黑底白字主按钮) */}
          <button
            onClick={() => uploadFiles()}
            className="inline-flex h-8 items-center justify-center rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-zinc-50 shadow-xs hover:bg-zinc-900/90 transition-colors gap-1.5 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            上传
          </button>

          <div className="h-4 w-px bg-zinc-200 mx-1" />

          {/* 视图切换 (shadcn Segmented Toggle) */}
          <div className="inline-flex h-8 items-center rounded-md border border-zinc-200 bg-zinc-50/50 p-0.5 text-zinc-500">
            <button
              onClick={() => setViewMode('list')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition-all ${
                viewMode === 'list'
                  ? 'bg-white text-zinc-950 shadow-2xs font-medium'
                  : 'hover:text-zinc-900'
              }`}
              title="列表视图"
            >
              <ListIcon className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setBatchSelection(null);
                setViewMode('grid');
              }}
              disabled={deletingBatch}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition-all ${
                viewMode === 'grid'
                  ? 'bg-white text-zinc-950 shadow-2xs font-medium'
                  : 'hover:text-zinc-900'
              }`}
              title="网格视图"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 设置导航 */}
          <button
            onClick={() => navigate('/settings')}
            title="系统公共配置"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
          >
            <SettingsIcon className="w-3.5 h-3.5" />
          </button>

          {/* 退出登录 (Ghost 按钮) */}
          <button
            onClick={handleLogout}
            title="退出登录"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* 主工作区 */}
      <main className="flex-1 w-full p-6 overflow-y-auto" onClick={() => setSelectedItemId(null)}>
        {loading ? (
          <div className="h-64 flex items-center justify-center text-xs text-zinc-400">
            正在读取...
          </div>
        ) : filteredItems.length === 0 && !batch ? (
          <div className="h-80 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-full border border-dashed border-zinc-300 flex items-center justify-center mb-3 text-zinc-400">
              <Folder className="w-5 h-5 stroke-1" />
            </div>
            <h4 className="text-sm font-medium text-zinc-900">当前目录为空</h4>
            <p className="text-xs text-zinc-500 mt-1">拖拽文件到此处，或按 ⌘V 直接粘贴截图上传</p>
          </div>
        ) : viewMode === 'list' ? (
          /* ================= shadcn/ui Table 表格规范 ================= */
          <div className="w-full rounded-md border border-zinc-200 overflow-hidden bg-white shadow-2xs">
            <table className="w-full caption-bottom text-xs text-left">
              <thead className="[&_tr]:border-b border-zinc-200 bg-zinc-50/40">
                <tr className="border-b transition-colors">
                  {batch && (
                    <th scope="col" className="w-10 pl-4 align-middle">
                      <input type="checkbox" aria-label="全选当前列表" checked={allVisibleSelected}
                        ref={input => { if (input) input.indeterminate = !allVisibleSelected && selectedBatchItems.length > 0; }}
                        disabled={deletingBatch || !filteredItems.length} onChange={event => setBatchChecked(filteredItems, event.target.checked)}
                        className="h-4 w-4 align-middle accent-zinc-900" />
                    </th>
                  )}
                  <th className="h-10 px-4 text-left align-middle font-medium text-zinc-500">名称</th>
                  <th className="h-10 px-4 text-left align-middle font-medium text-zinc-500">访问权限</th>
                  <th className="h-10 px-4 text-left align-middle font-medium text-zinc-500">大小</th>
                  <th className="h-10 px-4 text-left align-middle font-medium text-zinc-500">修改时间</th>
                  <th scope="col" className="h-10 px-4 text-right align-middle font-medium text-zinc-500">
                    <span className="sr-only">操作</span>
                    <div className="inline-flex items-center gap-2 whitespace-nowrap">
                      {batch ? (
                        <>
                          <span role="status">已选 {selectedBatchItems.length} 项</span>
                          <button type="button" disabled={deletingBatch || loading || !selectedBatchItems.length}
                            onClick={() => openMoveDialog(selectedBatchItems)}
                            className="h-7 rounded-md px-2 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40">
                            移动
                          </button>
                          <button type="button" disabled={deletingBatch || loading || !selectedBatchItems.length}
                            onClick={confirmBatchDeletion}
                            className="h-7 rounded-md px-2 text-red-600 hover:bg-red-50 disabled:opacity-40">
                            {deletingBatch ? '删除中…' : '删除'}
                          </button>
                          <button type="button" disabled={deletingBatch} onClick={() => setBatchSelection(null)}
                            className="h-7 rounded-md px-2 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40">
                            取消多选
                          </button>
                        </>
                      ) : (
                        <button type="button" disabled={loading || deletingBatch || itemsFolderId !== currentFolderId}
                          onClick={() => setBatchSelection({ folderId: currentFolderId, ids: new Set() })}
                          className="h-7 rounded-md px-2 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40">
                          多选
                        </button>
                      )}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0 divide-y divide-zinc-100">
                {batch && !filteredItems.length && (
                  <tr><td colSpan={6} className="h-24 text-center text-zinc-500">没有匹配的项目</td></tr>
                )}
                {filteredItems.map(item => {
                  const checked = batch?.ids.has(item.id) ?? false;
                  const isSelected = batch ? checked : selectedItemId === item.id;
                  const mediaKind = getMediaKind(item);
                  return (
                    <tr
                      key={item.id}
                      onClick={e => {
                        e.stopPropagation();
                        if (batch) {
                          if (!deletingBatch && e.detail <= 1) setBatchChecked([item], !checked);
                        } else {
                          setSelectedItemId(item.is_dir ? null : item.id);
                        }
                      }}
                      onDoubleClick={() => {
                        if (item.is_dir && !batch) setCurrentFolderId(item.id);
                      }}
                      className={`group cursor-pointer transition-colors ${item.is_dir ? 'select-none' : ''} ${
                        isSelected
                          ? 'bg-zinc-100/80'
                          : 'hover:bg-zinc-50/70'
                      }`}
                    >
                      {batch && (
                        <td className="w-10 pl-4 align-middle">
                          <input type="checkbox" aria-label={`选择 ${item.name}`} checked={checked} disabled={deletingBatch}
                            onClick={event => event.stopPropagation()}
                            onChange={event => setBatchChecked([item], event.target.checked)}
                            className="h-4 w-4 align-middle accent-zinc-900" />
                        </td>
                      )}
                      <td className="p-2.5 px-4 align-middle font-medium text-zinc-900 flex items-center gap-2.5">
                        <ItemIcon item={item} playable={!!mediaKind} view="list" onPreview={() => previewItemIcon(item, mediaKind)} />
                        {renamingId === item.id ? (
                          <input
                            type="text"
                            value={renamingText}
                            autoFocus
                            onClick={e => e.stopPropagation()}
                            onDoubleClick={e => e.stopPropagation()}
                            onChange={e => setRenamingText(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                handleSaveRename(item.id);
                              } else if (e.key === 'Escape') {
                                renamingItemRef.current = null;
                                setRenamingId(null);
                              }
                            }}
                            onBlur={() => handleSaveRename(item.id)}
                            className="h-7 w-64 rounded-md border border-zinc-950 bg-white px-2 text-xs font-medium text-zinc-900 shadow-2xs focus:outline-none focus:ring-1 focus:ring-zinc-950"
                          />
                        ) : (
                          <>
                            {mediaKind ? (
                              <button type="button" title="播放" onClick={event => openMediaPreview(event, item, mediaKind)}
                                className="min-w-0 truncate text-xs font-medium text-zinc-900 hover:underline underline-offset-2">{item.name}</button>
                            ) : isTextFile(item) ? (
                              <Link to={textFileUrl(item.id)} onClick={e => e.stopPropagation()}
                                className="truncate max-w-[240px] sm:max-w-md text-zinc-900 hover:underline underline-offset-2"
                                onMouseEnter={e => handleMouseEnterFileName(e, item.name)} onMouseLeave={handleMouseLeaveFileName}>
                                {item.name}
                              </Link>
                            ) : (
                              <span className={`truncate max-w-[240px] sm:max-w-md cursor-pointer ${item.is_dir ? 'select-none' : 'select-text'}`}
                                onMouseEnter={e => handleMouseEnterFileName(e, item.name)} onMouseLeave={handleMouseLeaveFileName}>
                                {item.name}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={e => handleStartRename(item, e)}
                              onDoubleClick={e => e.stopPropagation()}
                              title="重命名"
                              aria-label={`重命名 ${item.name}`}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                      <td className="p-3 px-4 align-middle">
                        {item.access_type === 'public' && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            公开
                          </span>
                        )}
                        {item.access_type === 'ip_whitelist' && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            IP 受限
                          </span>
                        )}
                        {item.access_type === 'private' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-500">
                            <Lock className="w-3 h-3 text-zinc-400" />
                            私有
                          </span>
                        )}
                      </td>
                      <td className="p-3 px-4 align-middle text-zinc-500 font-mono text-[11px]">
                        {item.is_dir ? '--' : formatSize(item.size_bytes)}
                      </td>
                      <td className="p-3 px-4 align-middle text-zinc-500 text-[11px]">
                        {new Date(item.updated_at || item.created_at).toLocaleString('zh-CN', {
                          year: 'numeric', month: '2-digit', day: '2-digit',
                          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
                        })}
                      </td>
                      <td className="p-3 px-4 align-middle text-right">
                        <div className="flex items-center justify-end gap-1">
                          {!item.is_dir && (
                            <button type="button" aria-label={`复制直链 ${item.name}`}
                              onClick={e => void copyLink(item.id, item.name, 'url', e)}
                              onDoubleClick={e => e.stopPropagation()}
                              onMouseEnter={e => showTooltip(e.currentTarget, '复制直链')}
                              onFocus={e => showTooltip(e.currentTarget, '复制直链')}
                              onMouseLeave={handleMouseLeaveFileName} onBlur={handleMouseLeaveFileName}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900">
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <ItemActions name={item.name} actions={[
                            ...(!item.is_dir ? [
                              { label: '下载', icon: Download, href: `/d/${item.id}`, download: true },
                            ] : []),
                            { label: '移动到…', icon: FolderInput, onSelect: () => openMoveDialog([item]) },
                            { label: '配置 IP 权限', icon: SlidersHorizontal, onSelect: () => openIpModal(item) },
                            { label: '删除', icon: Trash2, destructive: true, onSelect: () => confirmItemDeletion(item) },
                          ]} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* ================= shadcn/ui Card 网格视图 ================= */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {filteredItems.map(item => {
              const isSelected = selectedItemId === item.id;
              const mediaKind = getMediaKind(item);
              return (
                <div
                  key={item.id}
                  onClick={e => {
                    e.stopPropagation();
                    setSelectedItemId(item.is_dir ? null : item.id);
                  }}
                  onDoubleClick={() => {
                    if (item.is_dir) setCurrentFolderId(item.id);
                  }}
                  className={`group relative flex flex-col items-center p-3.5 rounded-lg border transition-all cursor-pointer select-none bg-white ${
                    isSelected
                      ? 'border-zinc-900 ring-1 ring-zinc-900 shadow-2xs'
                      : 'border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50/50 shadow-2xs'
                  }`}
                >
                  {!item.is_dir && (
                    <button type="button" aria-label={`复制直链 ${item.name}`}
                      onClick={e => void copyLink(item.id, item.name, 'url', e)}
                      onDoubleClick={e => e.stopPropagation()}
                      onMouseEnter={e => showTooltip(e.currentTarget, '复制直链')}
                      onFocus={e => showTooltip(e.currentTarget, '复制直链')}
                      onMouseLeave={handleMouseLeaveFileName} onBlur={handleMouseLeaveFileName}
                      className="absolute right-10 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <div className="absolute right-1.5 top-1.5">
                    <ItemActions name={item.name} actions={[
                      { label: '移动到…', icon: FolderInput, onSelect: () => openMoveDialog([item]) },
                    ]} />
                  </div>
                  <div
                    className="h-16 flex items-center justify-center mb-2"
                    onClick={e => {
                      if (mediaKind === 'video') {
                        openMediaPreview(e, item, mediaKind);
                      } else if (!item.is_dir && item.mime_type.startsWith('image/')) {
                        e.stopPropagation();
                        setPreviewImage(item);
                      }
                    }}
                  >
                    <ItemIcon item={item} playable={!!mediaKind} view="grid" onPreview={() => previewItemIcon(item, mediaKind)} />
                  </div>
                  <div className="w-full text-center">
                    {renamingId === item.id ? (
                      <input
                        type="text"
                        value={renamingText}
                        autoFocus
                        onClick={e => e.stopPropagation()}
                        onDoubleClick={e => e.stopPropagation()}
                        onChange={e => setRenamingText(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            handleSaveRename(item.id);
                          } else if (e.key === 'Escape') {
                            renamingItemRef.current = null;
                            setRenamingId(null);
                          }
                        }}
                        onBlur={() => handleSaveRename(item.id)}
                        className="h-6 w-full rounded border border-zinc-950 bg-white px-1.5 text-center text-xs font-medium text-zinc-900 shadow-2xs focus:outline-none focus:ring-1 focus:ring-zinc-950"
                      />
                    ) : (
                      <div className="flex h-8 min-w-0 items-center justify-center">
                        {mediaKind ? (
                          <button type="button" title="播放" onClick={event => openMediaPreview(event, item, mediaKind)}
                            className="min-w-0 truncate text-xs font-medium text-zinc-900 hover:underline underline-offset-2">{item.name}</button>
                        ) : isTextFile(item) ? (
                          <Link to={textFileUrl(item.id)} onClick={e => e.stopPropagation()}
                            className="min-w-0 truncate text-xs font-medium text-zinc-900 hover:underline underline-offset-2"
                            onMouseEnter={e => handleMouseEnterFileName(e, item.name)} onMouseLeave={handleMouseLeaveFileName}>
                            {item.name}
                          </Link>
                        ) : (
                          <span className={`text-xs font-medium text-zinc-900 truncate min-w-0 cursor-pointer ${item.is_dir ? 'select-none' : 'select-text'}`}
                            onMouseEnter={e => handleMouseEnterFileName(e, item.name)} onMouseLeave={handleMouseLeaveFileName}>
                            {item.name}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={e => handleStartRename(item, e)}
                          onDoubleClick={e => e.stopPropagation()}
                          title="重命名"
                          aria-label={`重命名 ${item.name}`}
                          className="absolute left-1.5 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <span className="text-[10px] text-zinc-400 font-mono block mt-0.5">
                      {item.is_dir ? 'DIR' : formatSize(item.size_bytes)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {moveSelection?.folderId === currentFolderId && (
        <MoveDialog items={moveSelection.items} sourceFolder={moveSelection.folderId}
          onClose={() => setMoveSelection(null)}
          onMoved={() => {
            const ids = new Set(moveSelection.items.map(item => item.id));
            setMoveSelection(null);
            if (currentFolderRef.current === moveSelection.folderId) {
              setItems(current => current.filter(item => !ids.has(item.id)));
              setBatchSelection(null);
              setSelectedItemId(null);
              void fetchItems(moveSelection.folderId);
            }
            showToast(`已移动 ${ids.size} 项`);
          }} />
      )}

      {deleteConfirmation?.folderId === currentFolderId && (
        <DeleteConfirmation
          description={deleteConfirmation.description}
          onCancel={() => setDeleteConfirmation(null)}
          onConfirm={() => {
            setDeleteConfirmation(null);
            deleteConfirmation.onConfirm();
          }}
        />
      )}

      {uploadDialog && <UploadDialog initialFolder={uploadDialog.folder} initialPath={uploadDialog.path} initialFiles={uploadDialog.files}
        onClose={() => setUploadDialog(null)} onDirectoryCreated={() => void fetchItems(currentFolderRef.current)} />}

      {createKind && (
        <dialog ref={createDialog} aria-labelledby="create-item-title"
          className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-lg border border-zinc-200 bg-white p-6 shadow-lg backdrop:bg-black/60"
          onCancel={event => {
            event.preventDefault();
            if (!creating) setCreateKind(null);
          }}>
          <h3 id="create-item-title" className="mb-4 text-base font-semibold leading-none tracking-tight text-zinc-900">
            {createKind === 'file' ? '新建文件' : '新建文件夹'}
          </h3>
          <form onSubmit={handleCreate}>
            <label htmlFor="create-item-name" className="mb-1.5 block text-xs font-medium">
              {createKind === 'file' ? '文件名' : '文件夹名称'}
            </label>
            <input
              id="create-item-name"
              type="text"
              disabled={creating}
              placeholder={createKind === 'file' ? '例如：笔记.md' : '例如：文档'}
              value={createName}
              onChange={e => { setCreateName(e.target.value); setCreateError(''); }}
              aria-invalid={!!createError}
              aria-describedby={createError ? 'create-item-error' : createKind === 'file' ? 'create-file-formats' : undefined}
              className={`flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-xs shadow-2xs transition-colors placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-1 ${createError ? 'border-red-400 focus-visible:ring-red-500' : 'border-zinc-200 focus-visible:ring-zinc-950'}`}
            />
            {createError && <p id="create-item-error" role="alert" className="mt-1.5 text-xs text-red-600">{createError}</p>}
            {createKind === 'file' && !createError && <p id="create-file-formats" className="mt-1.5 text-xs text-zinc-500">支持 .txt 和 .md，默认使用 .txt。</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => setCreateKind(null)}
                className="inline-flex h-8 items-center justify-center rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 shadow-2xs hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex h-8 items-center justify-center rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-zinc-50 shadow-xs hover:bg-zinc-900/90 transition-colors disabled:opacity-50"
              >
                {creating ? '创建中…' : '创建'}
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* shadcn 规范 Modal 弹窗：IP 与访问控制 */}
      {ipModalItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-lg animate-in fade-in-0 zoom-in-95">
            <div className="flex items-center gap-2 mb-1.5">
              <ShieldCheck className="w-4 h-4 text-zinc-900" />
              <h3 className="text-base font-semibold leading-none tracking-tight text-zinc-900">
                访问策略与 IP 限制
              </h3>
            </div>
            <p className="text-xs text-zinc-500 mb-4 truncate">
              当前目标: <span className="font-medium text-zinc-900">{ipModalItem.name}</span>
            </p>

            <div className="space-y-2 mb-4">
              <label
                className={`flex items-start gap-3 p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                  ipAccessType === 'public'
                    ? 'border-zinc-900 bg-zinc-50/60 text-zinc-950'
                    : 'border-zinc-200 hover:bg-zinc-50/50 text-zinc-700'
                }`}
              >
                <input
                  type="radio"
                  name="access"
                  value="public"
                  checked={ipAccessType === 'public'}
                  onChange={() => setIpAccessType('public')}
                  className="mt-0.5 accent-zinc-900"
                />
                <div>
                  <div className="font-medium">公开访问 (Public)</div>
                  <div className="text-zinc-500 text-[11px] mt-0.5">任何人均可通过直链直接访问或下载。</div>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                  ipAccessType === 'ip_whitelist'
                    ? 'border-zinc-900 bg-zinc-50/60 text-zinc-950'
                    : 'border-zinc-200 hover:bg-zinc-50/50 text-zinc-700'
                }`}
              >
                <input
                  type="radio"
                  name="access"
                  value="ip_whitelist"
                  checked={ipAccessType === 'ip_whitelist'}
                  onChange={() => setIpAccessType('ip_whitelist')}
                  className="mt-0.5 accent-zinc-900"
                />
                <div>
                  <div className="font-medium">IP 白名单限制 (IP Whitelist)</div>
                  <div className="text-zinc-500 text-[11px] mt-0.5">仅在列表中的指定 IP 或 CIDR 网段允许访问，其余直接阻断。</div>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-md border text-xs cursor-pointer transition-colors ${
                  ipAccessType === 'private'
                    ? 'border-zinc-900 bg-zinc-50/60 text-zinc-950'
                    : 'border-zinc-200 hover:bg-zinc-50/50 text-zinc-700'
                }`}
              >
                <input
                  type="radio"
                  name="access"
                  value="private"
                  checked={ipAccessType === 'private'}
                  onChange={() => setIpAccessType('private')}
                  className="mt-0.5 accent-zinc-900"
                />
                <div>
                  <div className="font-medium">仅管理员私有 (Private)</div>
                  <div className="text-zinc-500 text-[11px] mt-0.5">外部完全不可见，必须携带登录凭证。</div>
                </div>
              </label>
            </div>

            {/* IP 输入框 */}
            {ipAccessType === 'ip_whitelist' && (
              <div className="mb-4 p-3 bg-zinc-50 rounded-md border border-zinc-200">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-zinc-700">允许的 IP 列表</span>
                  {clientIP && (
                    <button
                      type="button"
                      onClick={() => {
                        const ips = ipAllowedStr ? ipAllowedStr.split(',').map(s => s.trim()) : [];
                        if (!ips.includes(clientIP)) {
                          ips.push(clientIP);
                          setIpAllowedStr(ips.join(', '));
                        }
                      }}
                      className="text-[11px] text-zinc-900 hover:underline font-medium"
                    >
                      + 填入当前客户端 IP ({clientIP})
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="例如: 123.45.67.89, 192.168.1.0/24"
                  value={ipAllowedStr}
                  onChange={e => setIpAllowedStr(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-mono shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-950"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIpModalItem(null)}
                className="inline-flex h-8 items-center justify-center rounded-md border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 shadow-2xs hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveIpSettings}
                className="inline-flex h-8 items-center justify-center rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-zinc-50 shadow-xs hover:bg-zinc-900/90 transition-colors"
              >
                保存设置
              </button>
            </div>
          </div>
        </div>
      )}

      {mediaPreview?.kind === 'audio' && <AudioPreview key={mediaPreview.item.id} item={mediaPreview.item} onClose={() => setMediaPreview(null)} />}
      {mediaPreview?.kind === 'video' && <VideoPreview key={mediaPreview.item.id} item={mediaPreview.item} onClose={() => setMediaPreview(null)}
        onCopy={() => void copyLink(mediaPreview.item.id, mediaPreview.item.name, 'url')} />}

      {/* shadcn 风格大图查看器 Lightbox Dialog */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-between p-4 sm:p-6 animate-in fade-in-0 select-none"
          onClick={() => setPreviewImage(null)}
        >
          {/* 顶栏控制条 */}
          <div
            className="w-full max-w-4xl flex items-center justify-between text-white text-xs px-2 py-1.5 bg-zinc-900/60 backdrop-blur-md rounded-lg border border-white/10"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 truncate">
              <span className="font-medium truncate max-w-xs sm:max-w-md">{previewImage.name}</span>
              <span className="text-zinc-400 font-mono text-[11px]">{formatSize(previewImage.size_bytes)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={e => copyLink(previewImage.id, previewImage.name, 'url', e)}
                className="inline-flex h-7 px-2 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors gap-1 text-[11px]"
                title="复制直链"
              >
                <Copy className="w-3 h-3" />
                <span>复制链接</span>
              </button>
              <button
                onClick={e => copyLink(previewImage.id, previewImage.name, 'markdown', e)}
                className="inline-flex h-7 px-2 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors text-[11px] font-mono font-bold"
                title="复制 Markdown 语法"
              >
                MD
              </button>
              <a
                href={`/f/${previewImage.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 px-2 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors gap-1 text-[11px]"
                title="新标签页打开原图"
              >
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                onClick={() => setPreviewImage(null)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors ml-1"
                title="关闭 (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 居中大图展示 */}
          <div
            className="flex-1 flex items-center justify-center max-w-full max-h-[82vh] overflow-hidden my-auto"
            onClick={e => e.stopPropagation()}
          >
            <img
              src={`/f/${previewImage.id}`}
              alt={previewImage.name}
              className="max-w-full max-h-[82vh] object-contain rounded-md shadow-2xl transition-transform"
            />
          </div>

          <div className="text-[11px] text-zinc-400">
            按 ESC 或点击背景空白区域退出
          </div>
        </div>
      )}

      {/* shadcn 风格浮动 Tooltip */}
      {tooltip && (
        <div role="tooltip"
          className={`fixed z-50 pointer-events-none px-2.5 py-1 text-xs text-zinc-50 bg-zinc-900 rounded-md shadow-md border border-zinc-800 -translate-x-1/2 ${
            tooltip.placement === 'top' ? '-translate-y-full mb-1.5' : 'mt-1.5'
          } transition-opacity duration-150 animate-in fade-in-0 zoom-in-95 max-w-xs sm:max-w-md break-all text-center`}
          style={{ top: `${tooltip.y}px`, left: `${tooltip.x}px` }}
        >
          {tooltip.text}
        </div>
      )}


    </div>
  );
}
