'use client'

import { cleanMoney, kurusToInput } from '@/lib/format'

import { useState, useEffect, useMemo, useActionState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ConfirmModal'
import {
  deleteTariffItem,
  importTdb2024,
  importTufanbeyli,
  syncTdbProfile,
  copyTariffProfile,
  deleteTariffProfile,
  renameTariffProfile,
  setDefaultProfile,
  toggleTariffItemActive,
  updateTariffItemPrice,
  updateTariffItemDuration,
  updateTariffItemDetails,
  addTariffItemToProfile,
  addTariffCategory,
  renameTariffCategory,
  toggleTariffCategoryActive,
  moveTariffCategory,
  setTariffItemCategory,
} from './actions'
import type { TariffProfile } from './actions'
import { fmtPrice } from './helpers'
import DefaultCostCard from './DefaultCostCard'
import TdbExcelImport,{ TDB_OFFICIAL_URL } from './TdbExcelImport'
import { usePersistedPreference } from '@/lib/hooks/usePersistedPreference'
import { BulkPriceModal, PriceHistoryModal, TariffCards, TreatmentVisual, VISUAL_SCHEMAS, inferTariffVisual } from './TariffEnhancements'
import { SummaryLine, SettingsIconBox, UserStatCard, IconClipboard, IconCheckCircle, IconPlus, IconInfo, IconCalendar } from './SettingsSharedUI'
import type { Branch, Tariff, TariffCategory, TariffPriceHistory, R } from './types'

export default function TarifeTab({
  tariffProfiles,
  tariffs,
  categories,
  defaultCostBps,
  canManage,
  onChanged,
  branches,
  history,
}: {
  tariffProfiles: TariffProfile[]
  tariffs: Tariff[]
  categories: TariffCategory[]
  defaultCostBps: number
  canManage: boolean
  onChanged: () => void
  branches: Branch[]
  history: TariffPriceHistory[]
}) {
  const defaultTariffProfileId = tariffProfiles.find((p) => p.is_default)?.id ?? tariffProfiles[0]?.id ?? null
  const [persistedProfileId, setPersistedProfileId] = usePersistedPreference<number | null>(
    'dentsoft:last-tariff-profile-id',
    defaultTariffProfileId
  )
  const activeProfileId =
    persistedProfileId !== null && tariffProfiles.some((p) => p.id === persistedProfileId)
      ? persistedProfileId
      : defaultTariffProfileId
  const setActiveProfileId = setPersistedProfileId
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'passive'>('all')
  const [editingPrice, setEditingPrice] = useState<{ id: number; val: string } | null>(null)
  const [editingDuration, setEditingDuration] = useState<{ id: number; val: string } | null>(null)
  const [showCopy, setShowCopy] = useState(false)
  const [copyName, setCopyName] = useState('')
  const [showRename, setShowRename] = useState(false)
  const [renameName, setRenameName] = useState('')
  const [showAddItem, setShowAddItem] = useState<string | null>(null) // category name
  const [showAddProfile, setShowAddProfile] = useState(false)
  const [showTdbFile, setShowTdbFile] = useState(false)
  const [viewMode, setViewMode] = useState<'list' | 'cards'>('list')
  const [showBulk, setShowBulk] = useState(false)
  const [historyItem, setHistoryItem] = useState<Tariff | null>(null)
  const [editingItem, setEditingItem] = useState<Tariff | null>(null)
  const [transition, startTransition] = useTransition()
  const confirm = useConfirm()

  const [importState, importAction, importPending] = useActionState(importTdb2024, null as R)
  const [tufanState, tufanAction, tufanPending] = useActionState(importTufanbeyli, null as R)
  const [syncState, syncAction, syncPending] = useActionState(syncTdbProfile, null as R)
  const [copyState, copyAction, copyPending] = useActionState(copyTariffProfile, null as R)
  const [delProfileState, delProfileAction, delProfilePending] = useActionState(deleteTariffProfile, null as R)
  const [renameState, renameAction, renamePending] = useActionState(renameTariffProfile, null as R)
  const [defaultState, defaultAction, defaultPending] = useActionState(setDefaultProfile, null as R)
  const [addItemState, addItemAction, addItemPending] = useActionState(addTariffItemToProfile, null as R)

  useEffect(() => {
    if ((importState as R)?.success) onChanged()
  }, [importState, onChanged])
  useEffect(() => {
    if ((tufanState as R)?.success) onChanged()
  }, [tufanState, onChanged])
  useEffect(() => {
    if ((syncState as R)?.success) onChanged()
  }, [syncState, onChanged])
  useEffect(() => {
    if ((copyState as R)?.success) {
      queueMicrotask(() => {
        setShowCopy(false)
        setCopyName('')
        onChanged()
      })
    }
  }, [copyState, onChanged])
  useEffect(() => {
    if ((delProfileState as R)?.success) {
      queueMicrotask(() => {
        setActiveProfileId(tariffProfiles[0]?.id ?? null)
        onChanged()
      })
    }
  }, [delProfileState, tariffProfiles, onChanged, setActiveProfileId])
  useEffect(() => {
    if ((renameState as R)?.success) {
      queueMicrotask(() => {
        setShowRename(false)
        onChanged()
      })
    }
  }, [renameState, onChanged])
  useEffect(() => {
    if ((defaultState as R)?.success) onChanged()
  }, [defaultState, onChanged])
  useEffect(() => {
    if ((addItemState as R)?.success) {
      queueMicrotask(() => {
        setShowAddItem(null)
        onChanged()
      })
    }
  }, [addItemState, onChanged])

  const activeProfile = tariffProfiles.find((p) => p.id === activeProfileId) ?? null

  const profileItems = useMemo(
    () => tariffs.filter((t) => t.profile_id === activeProfileId),
    [tariffs, activeProfileId],
  )

  const filtered = useMemo(() => {
    let items = profileItems
    if (filterStatus === 'active') items = items.filter((t) => t.is_active)
    if (filterStatus === 'passive') items = items.filter((t) => !t.is_active)
    if (search.trim()) {
      const q = search.toLowerCase()
      items = items.filter(
        (t) =>
          t.treatment_name.toLowerCase().includes(q) ||
          (t.treatment_code?.toLowerCase().includes(q) ?? false),
      )
    }
    return items
  }, [profileItems, filterStatus, search])

  const profileCategories = useMemo(
    () => categories.filter((c) => c.profile_id === activeProfileId).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [categories, activeProfileId],
  )
  const inactiveCategoryNames = useMemo(() => new Set(profileCategories.filter((c) => !c.is_active).map((c) => c.name)), [profileCategories])

  const grouped = useMemo(() => {
    const map = new Map<string, Tariff[]>()
    // Tanımlı kategoriler sırayla (boş olanlar dahil; arama/filtre varken yalnız eşleşenler)
    if (!search.trim() && filterStatus === 'all') {
      for (const c of profileCategories) map.set(c.name, [])
    }
    for (const t of filtered) {
      const cat = t.category ?? 'Diğer'
      if (!map.has(cat)) map.set(cat, [])
      map.get(cat)!.push(t)
    }
    return map
  }, [filtered, profileCategories, search, filterStatus])

  const handleToggle = (itemId: number) => {
    startTransition(async () => {
      const res = await toggleTariffItemActive(itemId)
      if (res?.error) toast.error(res.error)
      else onChanged()
    })
  }

  const handlePriceSave = (item: Tariff) => {
    if (!editingPrice) return
    const raw = cleanMoney(editingPrice.val)
    const priceKurus = Math.round(parseFloat(raw || '0') * 100)
    if (priceKurus < 0) return
    startTransition(async () => {
      const res = await updateTariffItemPrice(item.id, priceKurus)
      if (res?.error) toast.error(res.error)
      else { setEditingPrice(null); onChanged() }
    })
  }

  const handleDurationSave = (item: Tariff) => {
    if (!editingDuration) return
    const mins = parseInt(editingDuration.val, 10)
    const val = isNaN(mins) || mins <= 0 ? null : mins
    startTransition(async () => {
      const res = await updateTariffItemDuration(item.id, val)
      if (res?.error) toast.error(res.error)
      else { setEditingDuration(null); onChanged() }
    })
  }

  const handleDeleteItem = async (item: Tariff) => {
    const ok = await confirm({ title: 'Kalemi Sil', message: `"${item.treatment_name}" tarifeden kaldırılacak. Emin misiniz?`, confirmText: 'Evet, Sil' })
    if (!ok) return
    const fd = new FormData()
    fd.set('id', String(item.id))
    startTransition(async () => {
      const res = await deleteTariffItem(null, fd)
      if (res?.error) toast.error(res.error)
      else { toast.success('Kalem silindi'); onChanged() }
    })
  }

  const activeCount = profileItems.filter((t) => t.is_active).length
  const latestUpdate = activeProfile?.last_synced_at
    ? new Date(activeProfile.last_synced_at).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })
    : 'Henüz yok'
  const categoryStats = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of profileItems) {
      const key = item.category ?? 'Diğer'
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [profileItems])

  return (
    <div className="space-y-6">
      <DefaultCostCard defaultCostBps={defaultCostBps} canManage={canManage} onChanged={onChanged} />
      {/* Profil sekmeleri */}
      <div className="flex items-center gap-3 flex-wrap">
        {tariffProfiles.map((p) => (
          <button
            key={p.id}
            onClick={() => setActiveProfileId(p.id)}
            className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-black transition ${
              p.id === activeProfileId
                ? 'border-[#1A1A1D] bg-[linear-gradient(135deg,#1A1A1D,#A8832F)] text-white shadow-[0_10px_24px_rgba(26,26,29,0.14)]'
                : 'border-[#E7ECF2] bg-white text-slate-500 hover:border-[#D9B968] hover:text-[#1A1A1D]'
            }`}
          >
            {p.source === 'tdb' && (
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
            )}
            {p.name}
            {p.is_default && (
              <span className="text-[10px] bg-[#C9A24D]/20 text-[#111113] px-1.5 py-0.5 rounded-md">Varsayılan</span>
            )}
          </button>
        ))}
        <button
          onClick={() => setShowAddProfile(true)}
          className="flex items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-400 transition hover:border-[#D9B968] hover:text-[#8A6A1F]"
        >
          <IconPlus />
          Tarife Ekle
        </button>
      </div>

      {activeProfile && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <UserStatCard title="Toplam Tedavi" value={profileItems.length} tone="blue" icon={<IconClipboard />} />
          <UserStatCard title="Aktif Tedavi" value={activeCount} tone="green" icon={<IconCheckCircle />} />
          <TariffDateCard title="Son Güncelleme" value={latestUpdate} icon={<IconCalendar />} />
        </div>
      )}

      {/* Profil yoksa boş durum */}
      {tariffProfiles.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 py-16 text-center space-y-4">
          <p className="text-sm text-gray-400">Henüz tarife profili yok.</p>
          <div className="flex justify-center gap-3">
            <form action={importAction}>
              <button type="submit" disabled={importPending} className="px-4 py-2 bg-[#C9A24D] text-[#111113] text-sm font-semibold rounded-xl hover:bg-[#26b8a5] transition-colors disabled:opacity-60">
                {importPending ? 'Aktarılıyor…' : 'TDB 2026 Tarifesini İçe Aktar'}
              </button>
            </form>
            <form action={tufanAction}>
              <button type="submit" disabled={tufanPending} className="px-4 py-2 border border-gray-200 text-[#111113] text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-60">
                {tufanPending ? 'Aktarılıyor…' : 'Tufanbeyli Tarifesini İçe Aktar'}
              </button>
            </form>
          </div>
          <div className="flex justify-center gap-4 text-sm">
            <button type="button" onClick={() => setShowTdbFile(true)} className="font-semibold text-[#9A7A2A] hover:underline">TDB tarifesini dosyadan yükle</button>
            <a href={TDB_OFFICIAL_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#9A7A2A] hover:underline">Resmî TDB tarifesi ↗</a>
          </div>
          {(importState as R)?.error && <p className="text-sm text-red-600">{(importState as R)!.error}</p>}
          {(tufanState as R)?.error && <p className="text-sm text-red-600">{(tufanState as R)!.error}</p>}
        </div>
      )}

      {/* Aktif profil içeriği */}
      {activeProfile && (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
            <div className="space-y-6">
          {/* Profil başlığı + aksiyonlar */}
          <div className="rounded-[24px] border border-slate-200/90 bg-white px-4 py-4 md:px-6 md:py-5 shadow-[0_12px_32px_rgba(15,23,42,0.05)] flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black text-[#1A1A1D]">{activeProfile.name}</span>
                  {activeProfile.source === 'tdb' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 bg-blue-50 text-blue-600 rounded-full">TDB {activeProfile.tdb_year}</span>
                  )}
                  {activeProfile.source === 'custom' && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded-full">Özel Tarife</span>
                  )}
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  {profileItems.length} tedavi · {activeCount} aktif
                  {activeProfile.last_synced_at && (
                    <> · Son güncelleme: {new Date(activeProfile.last_synced_at).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' })}</>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
              {/* TDB ise yenile butonu */}
              {activeProfile.source === 'tdb' && (
                <form action={syncAction}>
                  <input type="hidden" name="profile_id" value={activeProfile.id} />
                  <button type="submit" disabled={syncPending}
                    onClick={(e) => { if (!window.confirm('TDB tarifesi yenilenecek. Mevcut fiyatlar ve aktif/pasif durumları sıfırlanacak. Devam edilsin mi?')) e.preventDefault() }}
                    className="flex items-center gap-1.5 px-3 py-1.5 border border-blue-200 text-blue-600 text-xs font-semibold rounded-xl hover:bg-blue-50 transition-colors disabled:opacity-60"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                    {syncPending ? 'Yenileniyor…' : 'TDB\'yi Yenile'}
                  </button>
                </form>
              )}
              {/* Kopyala */}
              <button onClick={() => { setCopyName(`${activeProfile.name} Kopyası`); setShowCopy(true) }}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 text-[#111113] text-xs font-medium rounded-xl hover:bg-gray-50 transition-colors">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Kopyala
              </button>
              {/* Yeniden adlandır */}
              <button onClick={() => { setRenameName(activeProfile.name); setShowRename(true) }}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 text-[#111113] text-xs font-medium rounded-xl hover:bg-gray-50 transition-colors">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                Yeniden Adlandır
              </button>
              {/* Varsayılan yap */}
              {!activeProfile.is_default && (
                <form action={defaultAction}>
                  <input type="hidden" name="profile_id" value={activeProfile.id} />
                  <button type="submit" disabled={defaultPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 text-[#111113] text-xs font-medium rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-60">
                    Varsayılan Yap
                  </button>
                </form>
              )}
              {/* Sil */}
              <form action={delProfileAction}>
                <input type="hidden" name="profile_id" value={activeProfile.id} />
                <button type="submit" disabled={delProfilePending}
                  onClick={(e) => { if (!window.confirm(`"${activeProfile.name}" tarifesi tüm kalemleriyle silinecek. Emin misiniz?`)) e.preventDefault() }}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-red-100 text-red-500 text-xs font-medium rounded-xl hover:bg-red-50 transition-colors disabled:opacity-60">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                  Sil
                </button>
              </form>
            </div>
          </div>

          {/* Filtre ve arama */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><IconSearch /></span>
              <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tedavi adı veya kod ara…"
              className="h-12 w-full rounded-2xl border border-[#E7ECF2] bg-white pl-10 pr-4 text-sm font-semibold text-[#1A1A1D] outline-none transition focus:border-[#D9B968] focus:ring-4 focus:ring-[#D9B968]/15"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
              className="h-12 rounded-2xl border border-[#E7ECF2] bg-white px-4 text-sm font-bold text-[#1A1A1D] outline-none transition focus:border-[#D9B968] focus:ring-4 focus:ring-[#D9B968]/15"
            >
              <option value="all">Tümü ({profileItems.length})</option>
              <option value="active">Aktif ({activeCount})</option>
              <option value="passive">Pasif ({profileItems.length - activeCount})</option>
            </select>
            <div className="flex h-12 items-center rounded-2xl border border-[#E7ECF2] bg-white p-1">
              <button onClick={() => setViewMode('list')} className={`h-9 rounded-xl px-3 text-xs font-black ${viewMode === 'list' ? 'bg-[#1A1A1D] text-white' : 'text-slate-400'}`}>Liste</button>
              <button onClick={() => setViewMode('cards')} className={`h-9 rounded-xl px-3 text-xs font-black ${viewMode === 'cards' ? 'bg-[#1A1A1D] text-white' : 'text-slate-400'}`}>Kartlar</button>
            </div>
            <button onClick={() => setShowBulk(true)} className="h-12 rounded-2xl bg-[#A8832F] px-5 text-sm font-black text-white shadow-sm hover:bg-[#178F84]">Toplu Fiyat Değiştir</button>
          </div>

          {canManage && activeProfile && (
            <CategoryManager
              profileId={activeProfile.id}
              categories={profileCategories}
              counts={Object.fromEntries(profileCategories.map((c) => [c.name, profileItems.filter((t) => t.category === c.name).length]))}
              onChanged={onChanged}
            />
          )}

          {viewMode === 'cards' && <TariffCards items={filtered} branches={branches} onHistory={setHistoryItem} onEdit={setEditingItem} />}

          {/* Tarife grupları */}
          {grouped.size === 0 && (
            <div className="rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-6 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
              <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[20px] border border-dashed border-slate-300 bg-[#FAFBFC] px-8 text-center">
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#8A6A1F] shadow-[0_10px_24px_rgba(15,23,42,0.06)]"><IconClipboard /></span>
                <h3 className="text-sm font-black text-[#1A1A1D]">{search ? 'Arama sonucu yok.' : 'Bu tarifede henüz tedavi yok.'}</h3>
                <p className="mt-1 max-w-md text-xs font-semibold leading-5 text-slate-400">Tedavi ekleyerek bu tarife için ücret listesini oluşturmaya başlayabilirsiniz.</p>
              </div>
            </div>
          )}

          {viewMode === 'list' && [...grouped.entries()].map(([category, items]) => (
            <div key={category} className="overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
              <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 bg-gray-50/60">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-[#111113] uppercase tracking-wide">{category}</h3>
                  {inactiveCategoryNames.has(category) && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-black text-red-600">Kapalı</span>}
                  <span className="text-xs text-gray-400 bg-white border border-gray-100 px-2 py-0.5 rounded-full">{items.length}</span>
                </div>
                <button
                  onClick={() => setShowAddItem(showAddItem === category ? null : category)}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#C9A24D] border border-[#C9A24D]/40 rounded-lg hover:bg-[#C9A24D]/10 transition-colors"
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Tedavi Ekle
                </button>
              </div>

              {showAddItem === category && <AddTreatmentModal profileId={activeProfile.id} category={category} action={addItemAction} pending={addItemPending} error={(addItemState as R)?.error} onClose={() => setShowAddItem(null)} />}

              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="w-10 px-4 py-2.5" />
                    <th className="text-left px-4 py-2.5 text-[10px] text-gray-400 font-semibold uppercase tracking-wide">Tedavi</th>
                    <th className="text-left px-3 py-2.5 text-[10px] text-gray-400 font-semibold uppercase tracking-wide hidden md:table-cell">Kod</th>
                    <th className="text-right px-3 py-2.5 text-[10px] text-gray-400 font-semibold uppercase tracking-wide hidden lg:table-cell">Süre</th>
                    <th className="text-right px-4 py-2.5 text-[10px] text-gray-400 font-semibold uppercase tracking-wide">Ücret (KDV dahil)</th>
                    <th className="w-10 px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((t) => (
                    <tr key={t.id} className={`border-b border-gray-50 last:border-0 transition-colors ${t.is_active ? '' : 'opacity-50'}`}>
                      {/* Aktif/pasif toggle */}
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleToggle(t.id)}
                          disabled={transition}
                          title={t.is_active ? 'Pasif yap' : 'Aktif yap'}
                          className={`relative h-6 w-10 flex-shrink-0 rounded-full transition-colors ${t.is_active ? 'bg-emerald-500' : 'bg-red-500'} disabled:cursor-not-allowed`}
                        >
                          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${t.is_active ? 'translate-x-4' : 'translate-x-0'}`} />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-[#111113] text-sm"><div className="flex items-center gap-3"><TreatmentVisual schema={inferTariffVisual(t)} className="h-11 w-14 flex-none rounded-xl"/><div><p className="font-bold">{t.treatment_name}</p><p className="mt-0.5 text-[10px] font-semibold text-slate-400">{t.application_region || 'Bölge belirtilmedi'} · KDV %{t.vat_rate} {t.vat_included ? 'dahil' : 'hariç'}</p></div></div></td>
                      <td className="px-3 py-3 text-xs text-gray-400 hidden md:table-cell font-mono">{t.treatment_code ?? '—'}</td>
                      {/* Süre — tıklanınca input */}
                      <td className="px-3 py-3 text-right hidden lg:table-cell">
                        {editingDuration?.id === t.id ? (
                          <div className="flex items-center justify-end gap-1">
                            <input
                              autoFocus
                              type="number"
                              min={1}
                              step={5}
                              value={editingDuration.val}
                              onChange={(e) => setEditingDuration({ id: t.id, val: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleDurationSave(t)
                                if (e.key === 'Escape') setEditingDuration(null)
                              }}
                              onBlur={() => handleDurationSave(t)}
                              className="w-16 px-2 py-1 text-sm text-right border border-[#C9A24D] rounded-lg focus:outline-none"
                            />
                            <span className="text-xs text-gray-400">dk</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingDuration({ id: t.id, val: String(t.duration_minutes ?? '') })}
                            className="text-xs text-gray-400 hover:text-[#C9A24D] transition-colors cursor-pointer group"
                            title="Süre düzenle"
                          >
                            {t.duration_minutes ? `${t.duration_minutes} dk` : '—'}
                            <span className="ml-1 opacity-0 group-hover:opacity-100 text-[10px] text-[#C9A24D]">✎</span>
                          </button>
                        )}
                      </td>
                      {/* Fiyat — tıklanınca input */}
                      <td className="px-4 py-3 text-right">
                        {editingPrice?.id === t.id ? (
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-xs text-gray-400">{t.currency}</span>
                            <input
                              autoFocus
                              value={editingPrice.val}
                              onChange={(e) => setEditingPrice({ id: t.id, val: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handlePriceSave(t)
                                if (e.key === 'Escape') setEditingPrice(null)
                              }}
                              onBlur={() => handlePriceSave(t)}
                              className="w-24 px-2 py-1 text-sm text-right border border-[#C9A24D] rounded-lg focus:outline-none"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingPrice({ id: t.id, val: kurusToInput(t.price) })}
                            className="font-semibold text-[#111113] hover:text-[#C9A24D] transition-colors cursor-pointer group"
                            title="Fiyatı düzenle"
                          >
                            {fmtPrice(t.price, t.currency)}
                            <span className="ml-1 opacity-0 group-hover:opacity-100 text-[10px] text-[#C9A24D]">✎</span>
                          </button>
                        )}
                        {(t.cost ?? 0) > 0 && <p className="mt-0.5 text-[10px] font-semibold text-slate-400">Masraf {fmtPrice(t.cost ?? 0, t.currency)}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <button type="button" onClick={() => setEditingItem(t)} className="mb-1 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-[#E8F8F5] hover:text-[#138B7E]" title="Tedaviyi düzenle">✎</button>
                        <button type="button" onClick={() => setHistoryItem(t)} className="mb-1 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#138B7E]" title="Fiyat geçmişi">↻</button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(t)}
                          disabled={transition}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-red-300 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-40"
                          title="Sil"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
            </div>
            <aside className="space-y-6">
              <section className="rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-6 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
                <div className="mb-5 flex items-start gap-3">
                  <SettingsIconBox><IconClipboard /></SettingsIconBox>
                  <div>
                    <h3 className="text-base font-black text-[#1A1A1D]">Tarife Özeti</h3>
                    <p className="mt-1 text-xs font-semibold text-slate-400">Seçili tarifenin kısa durumu</p>
                  </div>
                </div>
                <SummaryLine label="Tarife türü" value={activeProfile.source === 'tdb' ? `TDB ${activeProfile.tdb_year ?? ''}` : 'Özel Tarife'} />
                <SummaryLine label="Varsayılan" value={activeProfile.is_default ? 'Evet' : 'Hayır'} />
                <SummaryLine label="Tedavi sayısı" value={String(profileItems.length)} />
                <SummaryLine label="Aktif tedavi" value={String(activeCount)} />
                <SummaryLine label="Son güncelleme" value={latestUpdate} />
              </section>

              <section className="rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-6 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
                <h3 className="text-base font-black text-[#1A1A1D]">Kategori Dağılımı</h3>
                <div className="mt-4 space-y-3">
                  {categoryStats.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-300 bg-[#FAFBFC] px-4 py-6 text-center text-xs font-semibold text-slate-400">Henüz kategori verisi yok.</p>
                  ) : categoryStats.slice(0, 6).map(([name, count]) => (
                    <div key={name}>
                      <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-500"><span>{name}</span><span>{count}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#E7ECF2]"><div className="h-full rounded-full bg-[#D9B968]" style={{ width: `${Math.max(8, Math.round((count / Math.max(profileItems.length, 1)) * 100))}%` }} /></div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-[24px] border border-[#E7ECF2] bg-[#F8FAFC] p-5">
                <div className="flex items-start gap-3 text-slate-600">
                  <IconInfo />
                  <div className="space-y-2 text-xs font-semibold leading-5">
                    <p>TDB tarifesini kopyalayarak özel tarife oluşturabilirsiniz.</p>
                    <p>Varsayılan tarife randevu ve tedavi ekleme ekranlarında kullanılır.</p>
                    <p>Pasif tedaviler işlem listesinde görünmez.</p>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}

      {showTdbFile && <TdbExcelImport onClose={() => setShowTdbFile(false)} onDone={() => { setShowTdbFile(false); onChanged() }} />}

      {/* Yeni tarife ekleme modal (TDB + Tufanbeyli import veya boş) */}
      {showAddProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowAddProfile(false)} aria-hidden="true" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111113]">Tarife Ekle</h2>
            {(importState as R)?.error && <p className="text-sm text-red-600">{(importState as R)!.error}</p>}
            {(tufanState as R)?.error && <p className="text-sm text-red-600">{(tufanState as R)!.error}</p>}
            <div className="space-y-2">
              <form action={importAction}>
                <button type="submit" disabled={importPending}
                  className="w-full px-4 py-3 flex items-center gap-3 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-60 text-left">
                  <span className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-blue-600">TDB</span>
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#111113]">TDB 2026 Tarifesi</p>
                    <p className="text-xs text-gray-400">8 kategori, 294 işlem — Resmî asgari ücret tarifesi</p>
                  </div>
                </button>
              </form>
              <button type="button" onClick={() => { setShowAddProfile(false); setShowTdbFile(true) }}
                className="w-full px-4 py-3 flex items-center gap-3 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors text-left">
                <span className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
                  <span className="text-[10px] font-bold text-amber-600">XLS</span>
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#111113]">TDB Tarifesini Dosyadan Yükle</p>
                  <p className="text-xs text-gray-400">TDB’den indirdiğiniz Excel / CSV dosyası</p>
                </div>
              </button>
              <a href={TDB_OFFICIAL_URL} target="_blank" rel="noopener noreferrer"
                className="block px-1 text-xs font-semibold text-[#9A7A2A] hover:underline">
                Resmî TDB tarifesini TDB sitesinden indir ↗
              </a>
              <form action={tufanAction}>
                <button type="submit" disabled={tufanPending}
                  className="w-full px-4 py-3 flex items-center gap-3 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors disabled:opacity-60 text-left">
                  <span className="w-8 h-8 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
                    <span className="text-[10px] font-bold text-emerald-600">TFN</span>
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#111113]">Tufanbeyli Tarifesi</p>
                    <p className="text-xs text-gray-400">49 işlem — Klinik özel tarife</p>
                  </div>
                </button>
              </form>
            </div>
            <button type="button" onClick={() => setShowAddProfile(false)}
              className="w-full px-4 py-2 text-sm text-gray-400 hover:text-gray-600 transition-colors">
              İptal
            </button>
          </div>
        </div>
      )}

      {/* Kopyala modal */}
      {showCopy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowCopy(false)} aria-hidden="true" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111113]">Tarifeyi Kopyala</h2>
            <p className="text-sm text-gray-500">Tüm tedaviler yeni bir tarife olarak kopyalanır.</p>
            <form action={copyAction} className="space-y-3">
              <input type="hidden" name="source_id" value={activeProfile?.id} />
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Yeni Tarife Adı</label>
                <input
                  name="new_name"
                  value={copyName}
                  onChange={(e) => setCopyName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C9A24D]/30"
                />
              </div>
              {(copyState as R)?.error && <p className="text-sm text-red-600">{(copyState as R)!.error}</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowCopy(false)}
                  className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-600 text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors">
                  İptal
                </button>
                <button type="submit" disabled={copyPending}
                  className="flex-1 px-4 py-2.5 bg-[#C9A24D] text-[#111113] text-sm font-semibold rounded-xl hover:bg-[#26b8a5] transition-colors disabled:opacity-60">
                  {copyPending ? 'Kopyalanıyor…' : 'Kopyala'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Yeniden adlandır modal */}
      {showRename && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowRename(false)} aria-hidden="true" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111113]">Yeniden Adlandır</h2>
            <form action={renameAction} className="space-y-3">
              <input type="hidden" name="profile_id" value={activeProfile?.id} />
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Tarife Adı</label>
                <input
                  name="name"
                  value={renameName}
                  onChange={(e) => setRenameName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C9A24D]/30"
                />
              </div>
              {(renameState as R)?.error && <p className="text-sm text-red-600">{(renameState as R)!.error}</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowRename(false)}
                  className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-600 text-sm font-medium rounded-xl hover:bg-gray-50 transition-colors">
                  İptal
                </button>
                <button type="submit" disabled={renamePending}
                  className="flex-1 px-4 py-2.5 bg-[#C9A24D] text-[#111113] text-sm font-semibold rounded-xl hover:bg-[#26b8a5] transition-colors disabled:opacity-60">
                  {renamePending ? 'Kaydediliyor…' : 'Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showBulk && activeProfile && <BulkPriceModal profileId={activeProfile.id} items={profileItems} branches={branches} onClose={() => setShowBulk(false)} onChanged={onChanged} />}
      {historyItem && <PriceHistoryModal item={historyItem} history={history} onClose={() => setHistoryItem(null)} />}
      {editingItem && <TreatmentEditModal item={editingItem} categories={categories.filter((c) => c.profile_id === editingItem.profile_id)} onClose={() => setEditingItem(null)} onSaved={() => { setEditingItem(null); onChanged() }} />}
    </div>
  )
}


function IconSearch() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
}

function TreatmentEditModal({ item, categories, onClose, onSaved }: { item: Tariff; categories: TariffCategory[]; onClose: () => void; onSaved: () => void }) {
  const [category, setCategory] = useState(item.category ?? '')
  const [name, setName] = useState(item.treatment_name)
  const [price, setPrice] = useState(kurusToInput(item.price))
  const [cost, setCost] = useState(item.cost ? kurusToInput(item.cost) : '')
  const [schemas, setSchemas] = useState<string[]>((item.visual_schema || inferTariffVisual(item)).split('+').filter(Boolean))
  const [pending, start] = useTransition()
  const save = () => {
    const normalized = Number(cleanMoney(price))
    if (!name.trim()) { toast.error('Tedavi adı zorunludur'); return }
    if (!Number.isFinite(normalized) || normalized < 0) { toast.error('Geçerli bir fiyat girin'); return }
    const costNormalized = Number(cleanMoney(cost) || '0')
    if (!Number.isFinite(costNormalized) || costNormalized < 0) { toast.error('Geçerli bir masraf girin'); return }
    start(async () => {
      if (category && category !== (item.category ?? '')) {
        const moved = await setTariffItemCategory(item.id, category)
        if (moved?.error) { toast.error(moved.error); return }
      }
      const result = await updateTariffItemDetails(item.id, { name, price: Math.round(normalized * 100), cost: Math.round(costNormalized * 100), visualSchema: schemas.join('+') })
      if (result?.error) { toast.error(result.error); return }
      toast.success('Tedavi güncellendi')
      onSaved()
    })
  }
  const field = 'mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-[#1A1A1D] outline-none focus:border-[#D9B968]'
  const toggleSchema = (id: string) => setSchemas((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const schemaValue = schemas.join('+')
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4"><button aria-label="Kapat" onClick={onClose} className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm" /><section className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[26px] bg-white shadow-2xl"><header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-4 md:px-6 md:py-5"><div><h2 className="text-lg font-black text-[#1A1A1D]">Tedaviyi Düzenle</h2><p className="mt-1 text-xs font-semibold text-slate-400">İsim, fiyat ve Oral görünümünde kullanılacak tedavi sembolleri</p></div><button onClick={onClose} className="h-9 w-9 rounded-xl bg-slate-100 font-black">×</button></header><div className="p-6"><div className="grid gap-4 md:grid-cols-2"><label className="block text-xs font-black text-slate-500">Tedavi adı<input value={name} onChange={(e) => setName(e.target.value)} className={field} /></label><label className="block text-xs font-black text-slate-500">Fiyat ({item.currency})<input data-money value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className={field} /></label><label className="block text-xs font-black text-slate-500">Masraf ({item.currency}) <span className="font-semibold text-slate-400">lab, malzeme</span><input data-money value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" placeholder="0" className={field} /></label></div><label className="mt-4 block text-xs font-black text-slate-500">Kategori<select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>{!categories.some((c) => c.name === category) && <option value={category}>{category || 'Kategorisiz'}</option>}{categories.map((c) => <option key={c.id} value={c.name}>{c.name}{c.is_active ? '' : ' (kapalı)'}</option>)}</select></label><div className="mt-6"><p className="text-xs font-black text-slate-500">Hazır tedavi sembolleri</p><p className="mt-1 text-[11px] font-semibold text-slate-400">Birden fazla sembol seçilebilir. Örneğin implant + kuron aynı dişte üst üste gösterilir.</p><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">{VISUAL_SCHEMAS.map(([id, label]) => { const selected = schemas.includes(id); return <button key={id} type="button" onClick={() => toggleSchema(id)} className={`overflow-hidden rounded-2xl border-2 text-left transition ${selected ? 'border-[#A8832F] bg-[#E8F8F5] shadow-md' : 'border-slate-200 bg-white hover:border-slate-300'}`}><TreatmentVisual schema={id} className="h-24 w-full" /><span className={`block px-3 py-2 text-center text-[11px] font-black ${selected ? 'text-[#8A6A1F]' : 'text-slate-600'}`}>{label}</span></button> })}</div></div><div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-[10px] font-black uppercase tracking-wide text-slate-400">Birleşik ön izleme</p><div className="mt-3 flex items-center gap-4"><TreatmentVisual schema={schemaValue} className="h-28 w-36 rounded-2xl border border-slate-200 bg-white" /><div><p className="font-black text-[#1A1A1D]">{name || 'Tedavi adı'}</p><p className="mt-1 text-xs font-semibold text-slate-400">{schemas.map((id) => VISUAL_SCHEMAS.find(([key]) => key === id)?.[1]).filter(Boolean).join(' + ') || 'Sembol seçilmedi'}</p></div></div></div></div><footer className="sticky bottom-0 flex gap-3 border-t border-slate-100 bg-white px-4 py-4 md:px-6 md:py-5"><button onClick={onClose} className="h-11 flex-1 rounded-xl border border-slate-200 font-black text-slate-500">İptal</button><button onClick={save} disabled={pending || !schemas.length} className="h-11 flex-1 rounded-xl bg-[#1A1A1D] font-black text-white disabled:opacity-50">{pending ? 'Kaydediliyor…' : 'Kaydet'}</button></footer></section></div>
}

function AddTreatmentModal({ profileId, category, action, pending, error, onClose }: { profileId: number; category: string; action: (payload: FormData) => void; pending: boolean; error?: string; onClose: () => void }) {
  const [schemas, setSchemas] = useState<string[]>(['exam'])
  const toggle = (id: string) => setSchemas((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const schemaValue = schemas.join('+')
  const field = 'mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[#D9B968]'
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4"><button type="button" aria-label="Kapat" onClick={onClose} className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"/><form action={action} className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] bg-white shadow-2xl"><input type="hidden" name="profile_id" value={profileId}/><input type="hidden" name="category" value={category}/><input type="hidden" name="visual_schema" value={schemaValue}/><header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4"><div><h2 className="font-black text-[#1A1A1D]">Tedavi Ekle</h2><p className="mt-1 text-xs font-semibold text-slate-400">{category}</p></div><button type="button" onClick={onClose} className="h-8 w-8 rounded-lg bg-slate-100">×</button></header><div className="grid gap-5 p-5 md:grid-cols-[1fr_150px]"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-black text-slate-500 sm:col-span-2">Tedavi adı<input name="treatment_name" required className={field}/></label><label className="text-xs font-black text-slate-500">Kod<input name="treatment_code" className={field}/></label><label className="text-xs font-black text-slate-500">Fiyat<input data-money name="price" required inputMode="decimal" className={field}/></label><label className="text-xs font-black text-slate-500">Masraf (lab, malzeme)<input data-money name="cost" inputMode="decimal" placeholder="0" className={field}/></label><label className="text-xs font-black text-slate-500">Para birimi<select name="currency" className={field}><option>TRY</option><option>EUR</option><option>USD</option></select></label><label className="text-xs font-black text-slate-500">Uygulama bölgesi<input name="application_region" placeholder="Tek diş" className={field}/></label></div><div><p className="mb-2 text-[10px] font-black uppercase text-slate-400">Ön izleme</p><TreatmentVisual schema={schemaValue} className="h-32 w-full rounded-2xl border border-slate-200"/></div></div><div className="border-t border-slate-100 px-5 py-4"><p className="text-xs font-black text-slate-500">Tedavi sembolleri</p><p className="mt-1 text-[10px] font-semibold text-slate-400">Birden fazla seçilebilir.</p><div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">{VISUAL_SCHEMAS.map(([id,label])=>{const selected=schemas.includes(id);return <button key={id} type="button" onClick={()=>toggle(id)} className={`overflow-hidden rounded-xl border-2 ${selected?'border-[#A8832F] bg-[#E8F8F5]':'border-slate-200'}`}><TreatmentVisual schema={id} className="h-14 w-full"/><span className="block truncate px-1 py-1.5 text-[9px] font-black text-slate-600">{label}</span></button>})}</div></div>{error&&<p className="mx-5 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-600">{error}</p>}<footer className="sticky bottom-0 flex gap-3 border-t border-slate-100 bg-white px-5 py-4"><button type="button" onClick={onClose} className="h-10 flex-1 rounded-xl border border-slate-200 font-black text-slate-500">İptal</button><button type="submit" disabled={pending||!schemas.length} className="h-10 flex-1 rounded-xl bg-[#1A1A1D] font-black text-white disabled:opacity-50">{pending?'Ekleniyor…':'Tedaviyi Ekle'}</button></footer></form></div>
}

function CategoryManager({ profileId, categories, counts, onChanged }: { profileId: number; categories: TariffCategory[]; counts: Record<string, number>; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<{ id: number; val: string } | null>(null)
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<R>, okMsg?: string) => start(async () => {
    const res = await fn()
    if (res?.error) toast.error(res.error)
    else { if (okMsg) toast.success(okMsg); onChanged() }
  })
  return (
    <div className="rounded-[24px] border border-slate-200/90 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between px-5 py-4 text-left">
        <span>
          <span className="block text-sm font-black text-[#111113]">Kategoriler</span>
          <span className="block text-xs font-medium text-slate-400">{categories.filter((c) => c.is_active).length} açık · {categories.filter((c) => !c.is_active).length} kapalı — yeni kategori aç, adı değiştir, kapat</span>
        </span>
        <span className="text-xs font-black text-[#8A6A1F]">{open ? 'Gizle' : 'Düzenle'}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-100 px-5 py-4">
          {categories.map((c, i) => (
            <div key={c.id} className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${c.is_active ? 'border-[#E7ECF2] bg-white' : 'border-red-100 bg-red-50/40'}`}>
              {editing?.id === c.id ? (
                <input
                  autoFocus
                  value={editing.val}
                  onChange={(e) => setEditing({ id: c.id, val: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditing(null)
                    if (e.key === 'Enter') { const v = editing.val; setEditing(null); run(() => renameTariffCategory(c.id, v), 'Kategori adı güncellendi') }
                  }}
                  onBlur={() => setEditing(null)}
                  className="h-9 min-w-[200px] flex-1 rounded-lg border border-[#C9A24D] px-3 text-sm font-bold outline-none"
                />
              ) : (
                <button type="button" onClick={() => setEditing({ id: c.id, val: c.name })} title="Adı değiştirmek için tıklayın" className="min-w-[200px] flex-1 text-left text-sm font-bold text-[#111113] hover:text-[#8A6A1F]">
                  {c.name} <span className="ml-1 text-xs font-semibold text-slate-400">({counts[c.name] ?? 0} işlem)</span>
                </button>
              )}
              <button type="button" disabled={pending || i === 0} onClick={() => run(() => moveTariffCategory(c.id, 'up'))} className="h-8 w-8 rounded-lg border border-slate-200 text-xs font-black text-slate-500 hover:bg-slate-50 disabled:opacity-30" title="Yukarı">↑</button>
              <button type="button" disabled={pending || i === categories.length - 1} onClick={() => run(() => moveTariffCategory(c.id, 'down'))} className="h-8 w-8 rounded-lg border border-slate-200 text-xs font-black text-slate-500 hover:bg-slate-50 disabled:opacity-30" title="Aşağı">↓</button>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => toggleTariffCategoryActive(c.id), c.is_active ? 'Kategori kapatıldı' : 'Kategori açıldı')}
                className={`h-8 rounded-lg px-3 text-[11px] font-black disabled:opacity-40 ${c.is_active ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50' : 'bg-emerald-500 text-white hover:bg-emerald-600'}`}
              >
                {c.is_active ? 'Kapat' : 'Aç'}
              </button>
            </div>
          ))}
          {categories.length === 0 && <p className="text-xs font-semibold text-slate-400">Bu tarifede henüz kategori yok.</p>}
          <form
            className="flex gap-2 pt-1"
            onSubmit={(e) => { e.preventDefault(); const v = newName; setNewName(''); run(() => addTariffCategory(profileId, v), 'Kategori eklendi') }}
          >
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Yeni kategori adı" className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[#D9B968]" />
            <button type="submit" disabled={pending || !newName.trim()} className="h-10 rounded-xl bg-[#8A6A1F] px-4 text-xs font-black text-white hover:bg-[#0B5F59] disabled:opacity-40">Kategori Aç</button>
          </form>
          <p className="text-[11px] font-medium text-slate-400">Kapalı kategori, hasta Oral sekmesindeki işlem listesinde görünmez; işlemler silinmez, tekrar açılabilir.</p>
        </div>
      )}
    </div>
  )
}

function TariffDateCard({ title, value, icon }: { title: string; value: string; icon: ReactNode }) {
  return (
    <div className="rounded-[20px] border border-[#E7ECF2] bg-white p-4 md:p-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
      <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">{icon}</span>
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">{title}</p>
      <p className="mt-2 text-sm font-black text-[#1A1A1D]">{value}</p>
    </div>
  )
}
