import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  FamilyMember,
  FamilySectionGroup,
  WeddingProject,
} from '../types/wedding.ts';
import { getCreatorKey } from '../utils/creatorStorage.ts';
import {
  FAMILY_SECTION_PRESETS,
  RELATION_PRESETS,
  resolveFamilySections,
  type FamilySectionPreset,
} from '../utils/familySections.ts';
import type { EditorTab } from './ProjectEditorModal.tsx';

export { RELATION_PRESETS };

const MAX_FAMILY_SECTIONS = 15;

interface FamilySectionProps {
  project: WeddingProject;
  canEdit: boolean;
  authToken?: string | null;
  onOpenEditor: (tab?: EditorTab) => void;
  onProjectUpdated: (updated: WeddingProject) => void;
}

export const FamilySection: React.FC<FamilySectionProps> = ({
  project,
  canEdit,
  authToken,
  onOpenEditor,
  onProjectUpdated,
}) => {
  const sections = resolveFamilySections(project);
  const [selectedPartId, setSelectedPartId] = useState<string>(
    sections[0]?.id ?? 'var-paksh'
  );
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubtitle, setDraftSubtitle] = useState('');
  const [draftMembers, setDraftMembers] = useState<FamilyMember[]>([]);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setEditingPartId(null);
    setSaveError('');
    const resolved = resolveFamilySections(project);
    setSelectedPartId(resolved[0]?.id ?? 'var-paksh');
  }, [project.slug]);

  useEffect(() => {
    if (!sections.some((sec) => sec.id === selectedPartId) && sections[0]) {
      setSelectedPartId(sections[0].id);
    }
  }, [sections, selectedPartId]);

  const persistSections = async (nextSections: FamilySectionGroup[]) => {
    setSaveError('');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const creatorKey = getCreatorKey(project.slug);
    if (creatorKey) {
      headers['x-creator-key'] = creatorKey;
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await fetch(`/api/projects/${encodeURIComponent(project.slug)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ familySections: nextSections }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'परिवार विवरण सेव नहीं हो सका।');
    }
    onProjectUpdated(data.project);
    return data.project as WeddingProject;
  };

  const startInlineEdit = (sec: FamilySectionGroup) => {
    setSelectedPartId(sec.id);
    setEditingPartId(sec.id);
    setDraftTitle(sec.title);
    setDraftSubtitle(sec.subtitle ?? '');
    setDraftMembers(sec.members.map((m) => ({ ...m })));
    setSaveError('');
  };

  const handleSaveInlineEdit = async () => {
    if (!editingPartId) return;
    setSaving(true);
    try {
      const cleanedMembers = draftMembers.filter(
        (m) => m.relation.trim() || m.name.trim()
      );
      const nextSections = sections.map((sec) =>
        sec.id === editingPartId
          ? {
              ...sec,
              title: draftTitle.trim() || sec.title,
              subtitle: draftSubtitle.trim(),
              members: cleanedMembers,
            }
          : sec
      );
      await persistSections(nextSections);
      setEditingPartId(null);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'परिवार विवरण सेव करने में समस्या आई।'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddSection = async (preset?: FamilySectionPreset) => {
    if (sections.length >= MAX_FAMILY_SECTIONS || actionBusy || saving) return;
    setActionBusy(true);
    setSaveError('');

    const newId = `fam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newGroup: FamilySectionGroup = preset
      ? {
          id: newId,
          title: preset.title,
          subtitle: preset.subtitle,
          members: preset.defaultMembers.map((m) => ({ ...m })),
        }
      : {
          id: newId,
          title: `परिवार भाग ${sections.length + 1}`,
          subtitle: 'आत्मीय परिवारजन एवं शुभचिंतक',
          members: [{ relation: 'विनीत', name: 'परिवार का नाम' }],
        };

    try {
      await persistSections([...sections, newGroup]);
      setSelectedPartId(newId);
      setEditingPartId(newId);
      setDraftTitle(newGroup.title);
      setDraftSubtitle(newGroup.subtitle ?? '');
      setDraftMembers(newGroup.members.map((m) => ({ ...m })));
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'नया भाग जोड़ने में समस्या आई।'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (sections.length <= 1 || actionBusy || saving) return;
    setActionBusy(true);
    setSaveError('');
    try {
      const nextSections = sections.filter((s) => s.id !== sectionId);
      await persistSections(nextSections);
      if (editingPartId === sectionId) {
        setEditingPartId(null);
      }
      if (selectedPartId === sectionId && nextSections[0]) {
        setSelectedPartId(nextSections[0].id);
      }
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'भाग हटाने में समस्या आई।'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleMoveSection = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (
      targetIndex < 0 ||
      targetIndex >= sections.length ||
      actionBusy ||
      saving
    ) {
      return;
    }
    setActionBusy(true);
    setSaveError('');
    try {
      const nextSections = [...sections];
      const [moved] = nextSections.splice(index, 1);
      nextSections.splice(targetIndex, 0, moved);
      await persistSections(nextSections);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'क्रम बदलने में समस्या आई।'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const cardsGridClass =
    sections.length === 1
      ? 'grid grid-cols-1 max-w-xl gap-6 items-stretch'
      : sections.length === 2
        ? 'grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch'
        : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch';

  const selectorGridClass =
    sections.length <= 2
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
      : sections.length <= 4
        ? 'grid grid-cols-2 lg:grid-cols-4 gap-3'
        : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3';

  return (
    <section id="family" className="border-b border-[#D6B26C]/20 bg-[#0B152B] py-20">
      <div className="mx-auto max-w-[1380px] px-6 space-y-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.45 }}
              className="text-xs font-medium tracking-wide text-[#D6B26C]"
            >
              01. स्नेहिल परिवारजन एवं आत्मीय आमंत्रण
            </motion.p>
            <motion.h2
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FBE6B2] animate-headline-glow"
              style={{ textWrap: 'balance' }}
            >
              परिवारजन — {sections.length} आत्मीय पृष्ठ
            </motion.h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <p className="text-sm text-[#DCE2EE]/85 max-w-md">
              वर पक्ष, कन्या पक्ष, विनीत, स्वागत उत्सव या ननिहाल पक्ष — अपनी सुविधानुसार भाग कम या ज़्यादा करें और रिश्ते के अनुसार नाम एडिट करें।
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEditor('family')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3.5 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C] whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>पूरा परिवार एडिटर खोलें</span>
              </button>
            )}
          </div>
        </div>

        {/* Creator Quick Add Bar */}
        {canEdit && (
          <div className="rounded-xl border border-[#D6B26C]/30 bg-[#101E3A] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#FBE6B2]">
                  नया भाग जोड़ें या कम करें · वर्तमान कुल {sections.length} / {MAX_FAMILY_SECTIONS} भाग
                </p>
                <p className="text-xs text-[#9EB0CE]">
                  नीचे दिए किसी भी विकल्प पर क्लिक करें — नया भाग तुरंत जुड़ जाएगा और आप उसे सीधे एडिट कर सकेंगे।
                </p>
              </div>
              <button
                type="button"
                disabled={sections.length >= MAX_FAMILY_SECTIONS || actionBusy || saving}
                onClick={() => handleAddSection()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-3.5 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {actionBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>कस्टम भाग जोड़ें</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {FAMILY_SECTION_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  disabled={sections.length >= MAX_FAMILY_SECTIONS || actionBusy || saving}
                  onClick={() => handleAddSection(preset)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] px-3 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C] hover:bg-[#16274B] disabled:opacity-50"
                >
                  <Plus className="h-3 w-3 text-[#D6B26C]" />
                  <span>{preset.title}</span>
                </button>
              ))}
            </div>

            {saveError && !editingPartId && (
              <p className="text-xs text-red-300" role="alert">
                {saveError}
              </p>
            )}
          </div>
        )}

        {/* Dynamic Selector Strip */}
        <div className={selectorGridClass}>
          {sections.map((sec, idx) => {
            const isActive = selectedPartId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedPartId(sec.id)}
                className={`group text-left rounded-xl border p-4 transition-colors ${
                  isActive
                    ? 'border-[#D6B26C] bg-[#16274B]'
                    : 'border-[#D6B26C]/20 bg-[#101E3A] hover:border-[#D6B26C]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#D6B26C]">
                  <span>भाग {String(idx + 1).padStart(2, '0')}</span>
                  <span className="tabular-nums text-[#9EB0CE]">
                    {sec.members.length} सदस्य
                  </span>
                </div>
                <div className="mt-1.5 font-display text-xl sm:text-2xl font-semibold text-[#FBE6B2] group-hover:text-[#D6B26C] transition-colors line-clamp-1">
                  {sec.title}
                </div>
                {sec.subtitle && (
                  <p className="mt-1 text-xs text-[#9EB0CE] line-clamp-1">
                    {sec.subtitle}
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Family Cards (1 to 15 customizable parts) */}
        <div className={cardsGridClass}>
          {sections.map((sec, sIdx) => {
            const isActive = selectedPartId === sec.id;
            const isEditingThis = editingPartId === sec.id;

            return (
              <div
                key={sec.id}
                onClick={() => {
                  if (!isEditingThis) setSelectedPartId(sec.id);
                }}
                className={`flex flex-col justify-between rounded-2xl border bg-[#101E3A] p-7 sm:p-8 transition-colors ${
                  isActive || isEditingThis
                    ? 'border-[#D6B26C]'
                    : 'border-[#D6B26C]/25 hover:border-[#D6B26C]/50'
                }`}
              >
                <div className="space-y-5">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-[#D6B26C]/15 pb-4">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#D6B26C]">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          भाग {String(sIdx + 1).padStart(2, '0')} · {sec.members.length} सदस्य
                        </span>
                      </div>

                      {isEditingThis ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            placeholder="भाग का शीर्षक (जैसे: विनीत, ननिहाल पक्ष)"
                            className="w-full rounded-lg border border-[#D6B26C]/45 bg-[#0B152B] px-3 py-1.5 font-display text-xl font-semibold text-[#FBE6B2] focus:border-[#D6B26C] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={draftSubtitle}
                            onChange={(e) => setDraftSubtitle(e.target.value)}
                            placeholder="संक्षिप्त विवरण"
                            className="w-full rounded-lg border border-[#D6B26C]/25 bg-[#0B152B] px-3 py-1.5 text-xs text-[#DCE2EE] focus:border-[#D6B26C] focus:outline-none"
                          />
                        </div>
                      ) : (
                        <>
                          <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#FBE6B2]">
                            {sec.title}
                          </h3>
                          {sec.subtitle && (
                            <p className="text-xs text-[#9EB0CE]">{sec.subtitle}</p>
                          )}
                        </>
                      )}
                    </div>

                    {canEdit && !isEditingThis && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {sections.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={sIdx === 0 || actionBusy}
                              onClick={() => handleMoveSection(sIdx, -1)}
                              aria-label="बाएं / ऊपर ले जाएं"
                              title="क्रम आगे ले जाएं"
                              className="rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] p-1.5 text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2] disabled:opacity-35"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={sIdx === sections.length - 1 || actionBusy}
                              onClick={() => handleMoveSection(sIdx, 1)}
                              aria-label="दाएं / नीचे ले जाएं"
                              title="क्रम पीछे ले जाएं"
                              className="rounded-lg border border-[#D6B26C]/35 bg-[#0B152B] p-1.5 text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2] disabled:opacity-35"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => startInlineEdit(sec)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/45 bg-[#0B152B] px-2.5 py-1.5 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C] whitespace-nowrap"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>एडिट</span>
                        </button>

                        {sections.length > 1 && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleDeleteSection(sec.id)}
                            aria-label="यह भाग हटाएं"
                            title="यह भाग हटाएं"
                            className="rounded-lg border border-[#D6B26C]/30 bg-[#0B152B] p-1.5 text-[#9EB0CE] hover:border-red-400 hover:text-red-300 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Relation-Wise Members List or Editor */}
                  {isEditingThis ? (
                    <div className="space-y-3">
                      {draftMembers.map((member, idx) => {
                        const isPreset = RELATION_PRESETS.includes(member.relation);
                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-[#D6B26C]/25 bg-[#0B152B] p-3 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <select
                                value={isPreset ? member.relation : '__custom__'}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const next = [...draftMembers];
                                  next[idx] = {
                                    ...member,
                                    relation: val === '__custom__' ? '' : val,
                                  };
                                  setDraftMembers(next);
                                }}
                                aria-label="रिश्ता चुनें"
                                className="flex-1 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#FBE6B2] focus:border-[#D6B26C] focus:outline-none"
                              >
                                {RELATION_PRESETS.map((rel) => (
                                  <option key={rel} value={rel}>
                                    {rel}
                                  </option>
                                ))}
                                <option value="__custom__">अन्य (कस्टम लिखें)</option>
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  setDraftMembers((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                aria-label="सदस्य हटाएं"
                                className="rounded-lg p-1.5 text-[#9EB0CE] hover:bg-[#16274B] hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {!isPreset && (
                              <input
                                type="text"
                                value={member.relation}
                                onChange={(e) => {
                                  const next = [...draftMembers];
                                  next[idx] = { ...member, relation: e.target.value };
                                  setDraftMembers(next);
                                }}
                                placeholder="रिश्ते का नाम लिखें (जैसे: मौसा जी)"
                                className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-2.5 py-1.5 text-xs text-[#FBE6B2] focus:border-[#D6B26C] focus:outline-none"
                              />
                            )}

                            <input
                              type="text"
                              value={member.name}
                              onChange={(e) => {
                                const next = [...draftMembers];
                                next[idx] = { ...member, name: e.target.value };
                                setDraftMembers(next);
                              }}
                              placeholder="सदस्य का नाम लिखें"
                              className="w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3 py-1.5 text-sm text-[#F4F1EA] focus:border-[#D6B26C] focus:outline-none"
                            />
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() =>
                          setDraftMembers((prev) => [
                            ...prev,
                            { relation: 'चाचा जी', name: '' },
                          ])
                        }
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#D6B26C]/45 bg-[#0B152B] px-3 py-2 text-xs font-semibold text-[#D6B26C] hover:border-[#D6B26C]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>रिश्ते के साथ नया नाम जोड़ें</span>
                      </button>

                      {saveError && (
                        <p className="text-xs text-red-300" role="alert">
                          {saveError}
                        </p>
                      )}
                    </div>
                  ) : sec.members.length > 0 ? (
                    <ul className="divide-y divide-[#D6B26C]/15">
                      {sec.members.map((member, idx) => (
                        <li
                          key={`${member.relation}-${member.name}-${idx}`}
                          className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-0.5"
                        >
                          {member.relation && (
                            <span className="text-xs font-medium text-[#D6B26C]">
                              {member.relation}
                            </span>
                          )}
                          <span className="font-display text-lg sm:text-xl font-medium text-[#FBE6B2]">
                            {member.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#9EB0CE] py-4">
                      अभी इस भाग में कोई सदस्य नहीं जोड़ा गया है।
                    </p>
                  )}
                </div>

                {/* Inline Editor Save / Cancel Footer OR Part Footer */}
                {isEditingThis ? (
                  <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#D6B26C]/15 pt-4">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setEditingPartId(null);
                        setSaveError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6B26C]/35 px-3 py-1.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>रद्द करें</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveInlineEdit}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-1.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                    >
                      {saving ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>सेव...</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>सेव करें</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="mt-6 flex items-center justify-between border-t border-[#D6B26C]/15 pt-3.5 text-xs text-[#9EB0CE]">
                    <span>{project.venueCity}</span>
                    <span className="tabular-nums text-[#D6B26C]">
                      {sec.members.length} आत्मीय सदस्य
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
