import React, { useState } from 'react';
import { Camera, ExternalLink, Paperclip, Trash2 } from 'lucide-react';
import type { Attachment, AttachmentEntityType } from '../../shared/types';
import { api } from '../lib/api';

interface AttachmentSectionProps {
  entityType: AttachmentEntityType;
  entityId: number;
  attachments: Attachment[];
  onChange: () => void;
  compact?: boolean;
}

export function AttachmentSection({
  entityType,
  entityId,
  attachments,
  onChange,
  compact = false,
}: AttachmentSectionProps) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr(null);
    try {
      await api.uploadAttachment(entityType, entityId, file);
      onChange();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this receipt attachment?')) return;
    await api.deleteAttachment(id);
    onChange();
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {attachments.map((att) => (
          <div
            key={att.id}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 text-xs text-stone-700"
          >
            <Paperclip className="w-3.5 h-3.5 text-stone-500" />
            <a
              href={`/api/attachments/${att.id}`}
              target="_blank"
              rel="noreferrer"
              className="hover:underline font-medium max-w-[140px] truncate"
            >
              {att.filename}
            </a>
            <a
              href={`/api/attachments/${att.id}`}
              target="_blank"
              rel="noreferrer"
              className="text-stone-400 hover:text-stone-700"
              title="Open file"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => void handleDelete(att.id)}
              className="text-stone-400 hover:text-rose-600 cursor-pointer"
              title="Remove attachment"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}

        <label
          className={`inline-flex items-center gap-1.5 rounded-lg border border-dashed border-stone-300 text-xs text-stone-600 hover:bg-stone-50 cursor-pointer ${
            compact ? 'px-2 py-1' : 'px-3 py-1.5'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : '+ Receipt / PDF'}</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            capture="environment"
            disabled={uploading}
            onChange={(e) => void handleFile(e)}
            className="hidden"
          />
        </label>
      </div>
      {err && <div className="text-xs text-rose-600">{err}</div>}
    </div>
  );
}
