import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit3,
  Check,
  Copy,
  FileText,
  ArrowRight,
  Link2,
} from 'lucide-react';
import { WardChannel } from '../types';
import { DEFAULT_WARD_ID, isValidWardCodeInput } from '../utils/wardUtils';
import { AnimatedModal } from './AnimatedModal';

export interface ChannelSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  channels: WardChannel[];
  activeChannelId: string;
  personalScopeId?: string;
  onSelectChannel: (channelId: string) => void;
  onCreateChannel: (name: string, duplicateFromMaster: boolean, customCode?: string) => void;
  onJoinWardCode?: (wardCode: string) => Promise<{ ok: boolean; error?: string }>;
  onRenameChannel: (channelId: string, newName: string) => void;
  onDeleteChannel: (channelId: string) => void;
}

export const ChannelSelectorModal: React.FC<ChannelSelectorModalProps> = ({
  isOpen,
  onClose,
  channels,
  activeChannelId,
  personalScopeId = '',
  onSelectChannel,
  onCreateChannel,
  onJoinWardCode,
  onRenameChannel,
  onDeleteChannel,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newWardCode, setNewWardCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [duplicateOption, setDuplicateOption] = useState<boolean>(true);
  const [formError, setFormError] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState<WardChannel | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFormError('');
      setConfirmDeleteChannel(null);
      setEditingChannelId(null);
      setJoinCodeInput('');
      setNewWardCode('');
      setCopiedId(null);
    }
  }, [isOpen]);

  const handleSelectChannelImmediate = (channelId: string) => {
    if (editingChannelId === channelId) return;
    onSelectChannel(channelId);
    onClose();
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) {
      setFormError('กรุณาระบุรหัสห้องวอร์ดที่ต้องการเชื่อมต่อ');
      return;
    }
    if (!isValidWardCodeInput(code)) {
      setFormError('รหัสห้องวอร์ดต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)');
      return;
    }
    setFormError('');
    if (onJoinWardCode) {
      setJoinLoading(true);
      const res = await onJoinWardCode(code);
      setJoinLoading(false);
      if (res.ok) {
        setJoinCodeInput('');
        onClose();
      } else {
        setFormError(res.error || 'ไม่สามารถเชื่อมต่อรหัสห้องวอร์ดได้');
      }
    } else {
      onSelectChannel(code);
      onClose();
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) {
      setFormError('กรุณาระบุชื่อวอร์ด/หน่วยงาน');
      return;
    }
    const trimmedCode = newWardCode.trim().toUpperCase();
    if (trimmedCode && !isValidWardCodeInput(trimmedCode)) {
      setFormError('รหัสห้องวอร์ดต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)');
      return;
    }
    setFormError('');
    onCreateChannel(newChannelName.trim(), duplicateOption, trimmedCode || undefined);
    setNewChannelName('');
    setNewWardCode('');
    setIsAdding(false);
  };

  const handleRenameSubmit = (channelId: string) => {
    if (!editingName.trim()) {
      setFormError('กรุณาระบุชื่อวอร์ดใหม่');
      return;
    }
    setFormError('');
    onRenameChannel(channelId, editingName.trim());
    setEditingChannelId(null);
  };

  const handleCopyCode = async (e: React.MouseEvent, wardId: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(wardId);
      setCopiedId(wardId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[9999]"
      backdropClassName="items-center justify-center p-4 bg-black/40"
      panelClassName="bg-white dark:bg-[#181A20] rounded-2xl border border-slate-200 dark:border-white/10 shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh]"
    >
        {/* Minimal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            ห้องวอร์ด (Shared Ward)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{formError}</span>
              <button type="button" onClick={() => setFormError('')} className="cursor-pointer">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Join Form */}
          <form onSubmit={handleJoinSubmit} className="space-y-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Link2 size={13} />
              <span>เชื่อมต่อด้วยรหัสห้องวอร์ด</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="กรอกรหัสห้อง..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black/20 font-mono text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500 uppercase"
              />
              <button
                type="submit"
                disabled={joinLoading}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition"
              >
                {joinLoading ? 'กำลังเชื่อม...' : 'เชื่อมต่อ'}
              </button>
            </div>
          </form>

          {/* Delete Confirmation */}
          {confirmDeleteChannel && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 space-y-2.5">
              <p className="text-xs font-semibold text-rose-900 dark:text-rose-100">
                ยืนยันการลบวอร์ด &ldquo;{confirmDeleteChannel.name}&rdquo;?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteChannel(null)}
                  className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border text-xs font-medium cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteChannel(confirmDeleteChannel.id);
                    setConfirmDeleteChannel(null);
                  }}
                  className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  ลบวอร์ด
                </button>
              </div>
            </div>
          )}

          {/* Personal Workspace (Always available per UID) */}
          {personalScopeId && (
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                พื้นที่ส่วนตัวของบัญชีนี้
              </label>
              <div
                onClick={() => handleSelectChannelImmediate(personalScopeId)}
                className={`p-3 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                  activeChannelId === personalScopeId
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 text-blue-950 dark:text-blue-100'
                    : 'bg-slate-50 dark:bg-black/10 border-slate-200 dark:border-white/10 hover:border-slate-300 text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      activeChannelId === personalScopeId
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {activeChannelId === personalScopeId && <Check size={10} strokeWidth={3} />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs truncate">พื้นที่ส่วนตัว (Personal)</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      ข้อมูลส่วนตัวเฉพาะบัญชีนี้
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Ward List */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              ห้องวอร์ดที่เข้าร่วม ({channels.length})
            </label>

            {channels.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                ยังไม่มีห้องวอร์ดที่เข้าร่วม กรอกรหัสห้องด้านบนเพื่อเชื่อมต่อ
              </p>
            )}

            {channels.map((channel) => {
              const isActive = channel.id === activeChannelId;
              const isEditing = editingChannelId === channel.id;

              return (
                <div
                  key={channel.id}
                  onClick={() => handleSelectChannelImmediate(channel.id)}
                  className={`p-3 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                    isActive
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 text-blue-950 dark:text-blue-100'
                      : 'bg-slate-50 dark:bg-black/10 border-slate-200 dark:border-white/10 hover:border-slate-300 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isActive ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isActive && <Check size={10} strokeWidth={3} />}
                    </div>

                    {isEditing ? (
                      <div
                        className="flex items-center gap-2 flex-1 w-full"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-blue-500 bg-white dark:bg-black/40 text-xs font-semibold text-slate-900 dark:text-white outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSubmit(channel.id)}
                          className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          บันทึก
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingChannelId(null)}
                          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-xs truncate">{channel.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            รหัส: ••••••
                          </span>
                          <button
                            type="button"
                            onClick={(e) => void handleCopyCode(e, channel.id)}
                            className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            {copiedId === channel.id ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChannelId(channel.id);
                          setEditingName(channel.name);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition cursor-pointer"
                        title="เปลี่ยนชื่อ"
                      >
                        <Edit3 size={14} />
                      </button>
                      {!channel.isDefault && channel.id !== DEFAULT_WARD_ID && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteChannel(channel)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition cursor-pointer"
                          title="ลบวอร์ด"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add Ward Section */}
          {isAdding ? (
            <form onSubmit={handleCreateSubmit} className="p-3.5 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs text-slate-700 dark:text-slate-300">สร้างห้องวอร์ดใหม่</span>
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ยกเลิก
                </button>
              </div>

              <input
                type="text"
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="ชื่อวอร์ด เช่น ห้องผ่าตัด OR 2"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-xs font-semibold outline-none focus:border-blue-500"
                autoFocus
              />

              <input
                type="text"
                value={newWardCode}
                onChange={(e) => setNewWardCode(e.target.value.toUpperCase())}
                placeholder="รหัสห้อง (ไม่บังคับ เช่น OR-2)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 font-mono text-xs font-semibold outline-none focus:border-blue-500 uppercase"
              />

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">รูปแบบโครงสร้างตั้งต้น</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDuplicateOption(true)}
                    className={`p-2 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                      duplicateOption ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-1 mb-0.5">
                      <Copy size={12} />
                      <span>คัดลอกค่าเริ่มต้น</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateOption(false)}
                    className={`p-2 rounded-xl border text-left text-xs font-semibold cursor-pointer ${
                      !duplicateOption ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-1 mb-0.5">
                      <FileText size={12} />
                      <span>โครงสร้างว่าง</span>
                    </div>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>สร้างห้องวอร์ดนี้</span>
                <ArrowRight size={14} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsAdding(true)}
              className="w-full py-2.5 border border-dashed border-slate-300 dark:border-white/20 hover:border-blue-500 rounded-xl text-slate-600 dark:text-slate-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus size={15} />
              <span>สร้างห้องวอร์ดใหม่</span>
            </button>
          )}
        </div>
    </AnimatedModal>
  );
};
