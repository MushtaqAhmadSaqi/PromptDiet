import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Copy,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  ArrowUpRight,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  createTemplate,
  deleteTemplate,
  fetchTemplates,
  updateTemplate,
} from '../../services/apiClient';

const VALID_TYPES = new Set(['prompt', 'log', 'json']);

export default function TemplatesView({
  onLoadIntoWorkbench,
  onNotify,
  engineMode,
  health,
}) {
  const [localTemplates, setLocalTemplates] = useLocalStorage('promptdiet_templates', []);
  const [templates, setTemplates] = useState(localTemplates);
  const [storageScope, setStorageScope] = useState('local');
  const [selectedId, setSelectedId] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState('updated');

  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState('prompt');
  const [formTags, setFormTags] = useState('');
  const [formContent, setFormContent] = useState('');

  const [pendingDelete, setPendingDelete] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTemplates({}, controller.signal)
      .then((data) => {
        if (Array.isArray(data?.templates)) {
          setTemplates(data.templates);
          setLocalTemplates(data.templates);
          setStorageScope(health?.storage_mode === 'supabase' ? 'cloud' : 'backend-sqlite');
        }
      })
      .catch(() => {
        setTemplates(localTemplates);
        setStorageScope('browser-local');
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineMode]);

  const allTags = useMemo(() => {
    const set = new Set();
    templates.forEach((t) => (t.tags || []).forEach((tag) => set.add(tag)));
    return Array.from(set).sort();
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = templates.filter((t) => {
      if (typeFilter !== 'all' && t.content_type !== typeFilter) return false;
      if (tagFilter && !(t.tags || []).includes(tagFilter)) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q) ||
        (t.tags || []).some((tg) => tg.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'type') return a.content_type.localeCompare(b.content_type);
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });
  }, [templates, searchQuery, typeFilter, tagFilter, sortBy]);

  const selectedTemplate =
    filteredTemplates.find((t) => t.id === selectedId) || filteredTemplates[0] || null;

  const openCreateForm = () => {
    setEditingId(null);
    setFormName('');
    setFormType('prompt');
    setFormTags('');
    setFormContent('');
    setFormOpen(true);
  };

  const openEditForm = (tpl) => {
    setEditingId(tpl.id);
    setFormName(tpl.name);
    setFormType(tpl.content_type);
    setFormTags((tpl.tags || []).join(', '));
    setFormContent(tpl.content);
    setFormOpen(true);
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!formName.trim() || !formContent.trim()) return;
    const tags = formTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      name: formName.trim(),
      content: formContent,
      content_type: formType,
      tags,
    };

    if (editingId) {
      let updatedRecord = null;
      try {
        updatedRecord = await updateTemplate(editingId, payload);
      } catch {
        updatedRecord = {
          ...payload,
          id: editingId,
          created_at:
            templates.find((t) => t.id === editingId)?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }
      const next = templates.map((t) => (t.id === editingId ? updatedRecord : t));
      setTemplates(next);
      setLocalTemplates(next);
      setSelectedId(updatedRecord.id);
      onNotify?.({ title: 'Template Updated', message: `Updated "${payload.name}".`, type: 'success' });
    } else {
      let createdRecord = null;
      try {
        createdRecord = await createTemplate(payload);
      } catch {
        createdRecord = {
          ...payload,
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }
      const next = [createdRecord, ...templates];
      setTemplates(next);
      setLocalTemplates(next);
      setSelectedId(createdRecord.id);
      onNotify?.({ title: 'Template Created', message: `Created "${payload.name}".`, type: 'success' });
    }
    setFormOpen(false);
  };

  const handleDuplicate = async (tpl) => {
    const copyPayload = {
      name: `${tpl.name} (Copy)`.slice(0, 100),
      content: tpl.content,
      content_type: tpl.content_type,
      tags: tpl.tags || [],
    };
    let created = null;
    try {
      created = await createTemplate(copyPayload);
    } catch {
      created = {
        ...copyPayload,
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
    const next = [created, ...templates];
    setTemplates(next);
    setLocalTemplates(next);
    setSelectedId(created.id);
    onNotify?.({ title: 'Template Duplicated', message: `Created "${created.name}".`, type: 'info' });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteTemplate(pendingDelete.id);
    } catch {
      // keep local deletion
    }
    const next = templates.filter((t) => t.id !== pendingDelete.id);
    setTemplates(next);
    setLocalTemplates(next);
    if (selectedId === pendingDelete.id) setSelectedId(null);
    onNotify?.({ title: 'Template Deleted', message: `Deleted "${pendingDelete.name}".`, type: 'info' });
    setPendingDelete(null);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(templates, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'promptdiet-templates.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify?.({ title: 'Exported', message: `Exported ${templates.length} template(s).`, type: 'success' });
  };

  const handleImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512_000) {
      onNotify?.({ title: 'Import Rejected', message: 'Import file exceeds 500 KB limit.', type: 'error' });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        if (!Array.isArray(parsed)) {
          throw new Error('Expected a JSON array of template objects.');
        }
        const validItems = parsed.filter(
          (item) =>
            item &&
            typeof item.name === 'string' &&
            item.name.trim().length > 0 &&
            typeof item.content === 'string' &&
            item.content.length > 0
        );
        if (validItems.length === 0) {
          throw new Error('No valid templates with non-empty "name" and "content" found.');
        }

        const existingIds = new Set(templates.map((t) => t.id));
        const normalized = validItems.map((item) => ({
          id:
            item.id && !existingIds.has(item.id)
              ? String(item.id)
              : crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random()}`,
          name: item.name.trim().slice(0, 100),
          content: item.content,
          content_type: VALID_TYPES.has(item.content_type) ? item.content_type : 'prompt',
          tags: Array.isArray(item.tags) ? item.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20) : [],
          created_at: item.created_at || new Date().toISOString(),
          updated_at: item.updated_at || new Date().toISOString(),
        }));

        const merged = [...normalized, ...templates];
        setTemplates(merged);
        setLocalTemplates(merged);
        onNotify?.({ title: 'Import Complete', message: `Imported ${normalized.length} template(s).`, type: 'success' });
      } catch (err) {
        onNotify?.({ title: 'Import Failed', message: err.message, type: 'error' });
      }
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display font-semibold text-xl text-ink">Template Library</h1>
            <Badge tone="neutral">
              {storageScope === 'browser-local'
                ? 'Browser Local'
                : storageScope === 'cloud'
                ? 'Workspace Cloud Sync'
                : 'Local Backend SQLite'}
            </Badge>
          </div>
          <p className="text-xs text-ink-secondary mt-0.5">
            Save, tag, filter, preview, and reuse system prompts, MCP schemas, and build logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={openCreateForm}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Template</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExport} disabled={templates.length === 0}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </Button>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn bg-surface hover:bg-elevated border border-line text-xs font-medium text-ink cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import JSON</span>
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface border border-line rounded-panel p-3 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates by name, content, or tag..."
            aria-label="Search templates"
            className="w-full bg-canvas-alt border border-line rounded-btn pl-8 pr-3 py-1.5 text-xs text-ink placeholder-ink-muted"
          />
        </div>

        <select
          aria-label="Filter by content type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="bg-canvas-alt border border-line rounded-btn px-2.5 py-1.5 text-xs text-ink"
        >
          <option value="all">All types</option>
          <option value="prompt">Prompts</option>
          <option value="log">Build Logs</option>
          <option value="json">JSON / MCP</option>
        </select>

        {allTags.length > 0 && (
          <select
            aria-label="Filter by tag"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="bg-canvas-alt border border-line rounded-btn px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="">All tags</option>
            {allTags.map((tg) => (
              <option key={tg} value={tg}>
                #{tg}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Sort templates"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="bg-canvas-alt border border-line rounded-btn px-2.5 py-1.5 text-xs text-ink"
        >
          <option value="updated">Sort: Recently Updated</option>
          <option value="name">Sort: Name (A–Z)</option>
          <option value="type">Sort: Content Type</option>
        </select>
      </div>

      {/* Create / Edit Form Drawer */}
      {formOpen && (
        <form
          onSubmit={handleSaveForm}
          className="bg-surface border border-line rounded-card p-4 space-y-3 text-xs"
        >
          <div className="font-display font-semibold text-sm text-ink">
            {editingId ? 'Edit Template' : 'Create Template'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={100}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Template name"
              aria-label="Template name"
              className="bg-canvas-alt border border-line rounded-btn px-3 py-1.5 text-ink"
            />
            <select
              value={formType}
              onChange={(e) => setFormType(e.target.value)}
              aria-label="Template content type"
              className="bg-canvas-alt border border-line rounded-btn px-3 py-1.5 text-ink"
            >
              <option value="prompt">Prompt</option>
              <option value="log">Build Log</option>
              <option value="json">JSON / MCP</option>
            </select>
            <input
              type="text"
              value={formTags}
              onChange={(e) => setFormTags(e.target.value)}
              placeholder="Tags (comma-separated)"
              aria-label="Template tags"
              className="bg-canvas-alt border border-line rounded-btn px-3 py-1.5 text-ink"
            />
          </div>
          <textarea
            required
            rows={6}
            value={formContent}
            onChange={(e) => setFormContent(e.target.value)}
            placeholder="Paste template content..."
            aria-label="Template content"
            className="w-full bg-canvas-alt border border-line rounded-btn p-3 font-mono text-xs text-ink"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {editingId ? 'Save Changes' : 'Create Template'}
            </Button>
          </div>
        </form>
      )}

      {/* List + Preview Split */}
      {filteredTemplates.length === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-card p-10 text-center space-y-2">
          <Bookmark className="w-6 h-6 text-ink-muted mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-ink">No matching templates</p>
          <p className="text-xs text-ink-muted">
            Create a template above or save any payload directly from the Workbench.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {filteredTemplates.map((tpl) => {
              const active = selectedTemplate?.id === tpl.id;
              return (
                <div
                  key={tpl.id}
                  onClick={() => setSelectedId(tpl.id)}
                  className={`p-3.5 rounded-panel border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                      : 'bg-surface border-line hover:bg-canvas-alt'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-xs text-ink truncate">{tpl.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <Badge tone="neutral">{tpl.content_type}</Badge>
                        {(tpl.tags || []).map((tag) => (
                          <span key={tag} className="text-[10px] font-mono text-ink-muted">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedTemplate && (
            <div className="lg:col-span-7 bg-surface border border-line rounded-panel flex flex-col overflow-hidden">
              <div className="px-4 py-3 bg-canvas-alt border-b border-line flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display font-semibold text-sm text-ink truncate">
                    {selectedTemplate.name}
                  </h2>
                  <p className="text-[11px] text-ink-muted font-mono">
                    {selectedTemplate.content.split('\n').length} lines ·{' '}
                    {selectedTemplate.content.length} chars
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="primary"
                    size="xs"
                    onClick={() => onLoadIntoWorkbench(selectedTemplate)}
                  >
                    <span>Load in Workbench</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => openEditForm(selectedTemplate)}>
                    <Edit3 className="w-3 h-3" aria-hidden="true" />
                    <span>Edit</span>
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => handleDuplicate(selectedTemplate)}>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Duplicate</span>
                  </Button>
                  <Button
                    variant="danger"
                    size="xs"
                    onClick={() => setPendingDelete(selectedTemplate)}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Delete</span>
                  </Button>
                </div>
              </div>

              <pre className="p-4 font-mono text-xs leading-relaxed text-ink-secondary overflow-auto max-h-[460px] whitespace-pre-wrap break-words">
                {selectedTemplate.content}
              </pre>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title="Delete Template"
        message={`Are you sure you want to delete "${pendingDelete?.name}"? This cannot be undone.`}
        confirmLabel="Delete Template"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
