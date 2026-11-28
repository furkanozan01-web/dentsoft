'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react'
import { toast } from 'sonner'
import { useConfirm } from '@/components/ConfirmModal'
import { localDateValue, parseToKurus } from '@/lib/format'
import { usePersistedPreference } from '@/lib/hooks/usePersistedPreference'
import { addTreatment, cancelTreatment, updateTreatmentFee } from './actions'
import {
  getAllPlansForPatient,
  addPlanItem,
  removePlanItem,
  copyPlanItems,
  reorderPlanItem,
  applyPlanDiscount,
  copyPlanItemsToTreatments,
} from './treatment-plan-actions'
import { FDI } from './constants'
import ToothChart, { classifyTreatment, classifyDiagnosis } from './ToothChart'
import { treatmentFlags, checkTreatmentCompatibility, type ToothFlags } from './toothFlags'
import TreatmentStatementPrint, { printTreatmentStatement } from './TreatmentStatementPrint'
import type {
  ClinicInfo,
  DoctorOption,
  Patient,
  TariffCategoryOption,
  TariffOption,
  TariffProfile,
  Transaction,
  Treatment,
  TreatmentPlan,
  TreatmentPlanItem,
} from './types'
import { ActivePlanTab, isUpperTooth, parseTab, DIAGNOSIS_ITEMS, PLANLAMA_COLORS, FAZ_COLORS } from './oralShared'
import { PlanItemsCard, PlanTabBtn } from './OralPlanParts'
import { TreatmentHistoryCard } from './OralTreatmentHistoryCard'
import { IconAlertTriangle, IconSearch } from '@/components/icons'

// ─── Ana bileşen ──────────────────────────────────────────────────────────────
function OralTab({
  patient,
  treatments,
  transactions,
  clinic,
  loading,
  doctors,
  tariffs,
  tariffProfiles,
  tariffCategories,
  onChanged,
}: {
  patient: Patient
  treatments: Treatment[]
  transactions: Transaction[]
  clinic: ClinicInfo | null
  loading: boolean
  doctors: DoctorOption[]
  tariffs: TariffOption[]
  tariffProfiles: TariffProfile[]
  tariffCategories: TariffCategoryOption[]
  onChanged: () => void
}) {
  const confirm = useConfirm()
  const [pending, startTransition] = useTransition()
  const clickLock = useRef(false)

  // ── Paylaşılan sağ panel state'i ──
  const defaultProfileId = useMemo(
    () => tariffProfiles.find((p) => p.is_default)?.id ?? tariffProfiles[0]?.id ?? null,
    [tariffProfiles]
  )
  const [persistedDoctorId, setPersistedDoctorId] = usePersistedPreference<number | null>('dentsoft:last-doctor-id', doctors[0]?.id ?? null)
  const doctorId = persistedDoctorId !== null && doctors.some((d) => d.id === persistedDoctorId) ? persistedDoctorId : doctors[0]?.id ?? null
  const setDoctorId = setPersistedDoctorId
  const [persistedProfileId, setPersistedProfileId] = usePersistedPreference<number | null>('dentsoft:last-tariff-profile-id', defaultProfileId)
  const selectedProfileId = persistedProfileId !== null && tariffProfiles.some((p) => p.id === persistedProfileId) ? persistedProfileId : defaultProfileId
  const setSelectedProfileId = setPersistedProfileId
  const [treatmentDate, setTreatmentDate] = useState<string>(() =>
    localDateValue()
  )
  const [selectedTariffItem, setSelectedTariffItem] = useState<TariffOption | null>(null)
  // Telefonda sağ panel (işlem/tanı listesi) alttan açılan panel olarak gösterilir
  const [panelOpen, setPanelOpen] = useState(false)
  const [selectedDiagItem, setSelectedDiagItem] = useState<typeof DIAGNOSIS_ITEMS[number] | null>(null)
  const [selectedTreatmentIds, setSelectedTreatmentIds] = useState<Set<number>>(new Set())
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState<string>('all')
  const categoryBarRef = useRef<HTMLDivElement>(null)
  const [showMilk, setShowMilk] = useState(false)
  const [editingFee, setEditingFee] = useState<{ id: number; val: string } | null>(null)
  // Toplu diş seçimi (porselen/zirkonyum gibi diş başına kron işlemleri): seçili işleme bağlıdır
  const [bulkSel, setBulkSel] = useState<{ tariffId: number; teeth: number[] }>({ tariffId: 0, teeth: [] })

  // ── Plan state'i ──
  const [activePlanTab, setActivePlanTab] = useState<ActivePlanTab>('tedavi')
  const [plans, setPlans] = useState<TreatmentPlan[]>([])
  const [loadingPlans, setLoadingPlans] = useState(false)

  // ── Kopyalama state'i ──
  const [selectedItemIds, setSelectedItemIds] = useState<Set<number>>(new Set())
  const [copyModal, setCopyModal] = useState<{
    targetPlanType: TreatmentPlan['plan_type']
    targetPlanNumber: number
    includeFee: boolean
    includeDiscount: boolean
  } | null>(null)
  const [copyPending, startCopyTransition] = useTransition()

  const loadPlans = useCallback(async () => {
    setLoadingPlans(true)
    const res = await getAllPlansForPatient(patient.id)
    if (res.data) setPlans(res.data)
    setLoadingPlans(false)
  }, [patient.id])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadPlans(), 0)
    return () => window.clearTimeout(timeoutId)
  }, [loadPlans])

  // ── Görünür sekme numaraları ──
  const planningTabNums = useMemo(() => {
    const nums: number[] = [1]
    for (let n = 2; n <= 10; n++) {
      const prev = plans.find((p) => p.plan_type === 'planlama' && p.plan_number === n - 1)
      if (prev && prev.items.length > 0) nums.push(n)
      else break
    }
    return nums
  }, [plans])

  const fazTabNums = useMemo(() => {
    const nums: number[] = [1]
    for (let n = 2; n <= 10; n++) {
      const prev = plans.find((p) => p.plan_type === 'faz' && p.plan_number === n - 1)
      if (prev && prev.items.length > 0) nums.push(n)
      else break
    }
    return nums
  }, [plans])

  // ── Aktif plan ──
  const parsedTab = useMemo(() => parseTab(activePlanTab), [activePlanTab])

  const currentPlan = useMemo(
    () =>
      plans.find(
        (p) =>
          p.plan_type === parsedTab.kind &&
          (parsedTab.kind === 'diyagnoz' ? true : p.plan_number === parsedTab.num)
      ) ?? null,
    [plans, parsedTab]
  )

  // ── Çekilen dişler (2E) ──
  // ── Mevcut tedaviler için diş sembolleri ──
  const toothStates = useMemo(() => {
    const m = new Map<number, ToothFlags>()
    for (const t of treatments) {
      if (!t.tooth) continue
      const next = treatmentFlags(t.tariff?.visual_schema, t.treatment_name)
      if (next.fullArch) {
        // Tüm çene porselen/zirkonyum: tek işlem, çenedeki tüm dişlere kron çizilir
        const jaw = isUpperTooth(t.tooth) ? FDI.upperPermanent : FDI.lowerPermanent
        for (const tooth of jaw) m.set(tooth, { ...(m.get(tooth) ?? {}), crown: true, crownMaterial: next.crownMaterial })
      } else if (next.totalProsthesis || next.removableProsthesis) {
        // Protez tek dişe değil tüm çeneye aittir: tam protezde tüm dişler, parsiyelde eksik dişler protezle çizilir
        const jaw = isUpperTooth(t.tooth) ? FDI.upperPermanent : FDI.lowerPermanent
        const key = next.totalProsthesis ? 'totalProsthesis' : 'removableProsthesis'
        for (const tooth of jaw) m.set(tooth, { ...(m.get(tooth) ?? {}), [key]: true })
      } else m.set(t.tooth, { ...(m.get(t.tooth) ?? {}), ...next })
    }
    return m
  }, [treatments])

  // ── Diyagnoz plan kalemleri diş sembolleri (tüm sekmeler için hesaplanır) ──
  const diagToothStates = useMemo(() => {
    const diagPlan = plans.find((p) => p.plan_type === 'diyagnoz')
    if (!diagPlan) return new Map<number, ToothFlags>()
    const m = new Map<number, ToothFlags>()
    for (const item of diagPlan.items) {
      if (!item.tooth_no) continue
      const key = classifyDiagnosis(item.treatment_name)
      if (!key) continue
      const cur = m.get(item.tooth_no) ?? {}
      ;(cur as Record<string, boolean>)[key] = true
      m.set(item.tooth_no, cur as ToothFlags)
    }
    return m
  }, [plans])

  // ── Çekilen / eksik dişler (tedavi + diyagnoz) ──
  const extractedTeeth = useMemo(() => {
    const set = new Set<number>()
    for (const t of treatments) {
      if (!t.tooth) continue
      const n = t.treatment_name.toLowerCase()
      if (n.includes('çekim') || n.includes('cekim') || t.tariff?.visual_schema?.split('+').includes('extraction')) set.add(t.tooth)
    }
    // Diyagnoz: çekilmiş diş
    diagToothStates.forEach((flags, tooth) => {
      if (flags.extracted) set.add(tooth)
    })
    // Diyagnoz: kret → tüm çene dişleri gizle
    let hasUpperKret = false
    let hasLowerKret = false
    diagToothStates.forEach((flags, tooth) => {
      if (!flags.kret) return
      if (isUpperTooth(tooth)) hasUpperKret = true
      else hasLowerKret = true
    })
    if (hasUpperKret) {
      ;[...FDI.upperPermanent, ...FDI.upperPrimary].forEach((t) => set.add(t))
    }
    if (hasLowerKret) {
      ;[...FDI.lowerPermanent, ...FDI.lowerPrimary].forEach((t) => set.add(t))
    }
    return set
  }, [treatments, diagToothStates])

  // ── Planlama/Faz plan kalemleri diş sembolleri ──
  const planToothStates = useMemo(() => {
    if ((parsedTab.kind !== 'planlama' && parsedTab.kind !== 'faz') || !currentPlan) {
      return new Map<number, ToothFlags>()
    }
    const m = new Map<number, ToothFlags>()
    for (const item of currentPlan.items) {
      if (!item.tooth_no) continue
      const kind = classifyTreatment(item.treatment_name)
      if (!kind) continue
      const cur = m.get(item.tooth_no) ?? {}
      ;(cur as Record<string, boolean>)[kind] = true
      m.set(item.tooth_no, cur as ToothFlags)
    }
    return m
  }, [currentPlan, parsedTab])

  // ── Şemada gösterilecek nihai semboller (diyagnoz sembolleri her sekmede görünür) ──
  const baseDisplayStates = useMemo(() => {
    let base: Map<number, ToothFlags>
    if (parsedTab.kind === 'diyagnoz') {
      base = diagToothStates
    } else if (parsedTab.kind === 'planlama' || parsedTab.kind === 'faz') {
      const merged = new Map(toothStates)
      planToothStates.forEach((flags, tooth) => {
        const cur = merged.get(tooth) ?? {}
        merged.set(tooth, { ...cur, ...flags })
      })
      base = merged
    } else {
      base = toothStates
    }
    // Diyagnoz sembollerini diğer sekmelere de bindirme
    if (parsedTab.kind !== 'diyagnoz' && diagToothStates.size > 0) {
      const final = new Map(base)
      diagToothStates.forEach((flags, tooth) => {
        const cur = final.get(tooth) ?? {}
        final.set(tooth, { ...cur, ...flags })
      })
      return final
    }
    return base
  }, [parsedTab, diagToothStates, planToothStates, toothStates])

  // Çekilmiş dişe yapılan porselen/zirkonyum = köprü gövdesi (pontik); bağlantı çizgisi çizilmez
  const displayStates = useMemo(() => {
    const isPontic = (tooth: number) => {
      const f = baseDisplayStates.get(tooth)
      return !!f && !!f.crown && !f.implant && extractedTeeth.has(tooth)
    }
    const pontics = [...baseDisplayStates.keys()].filter(isPontic)
    if (pontics.length === 0) return baseDisplayStates
    const out = new Map(baseDisplayStates)
    for (const p of pontics) out.set(p, { ...(out.get(p) ?? {}), pontic: true })
    return out
  }, [baseDisplayStates, extractedTeeth])

  // ── Tarife filtresi ──
  // Kapalı kategorilerdeki işlemler listede görünmez; kategori sırası Ayarlar > Tarife > Kategoriler'den gelir
  const profileCategoryRows = useMemo(
    () => tariffCategories.filter((c) => selectedProfileId === null || c.profile_id === selectedProfileId),
    [tariffCategories, selectedProfileId]
  )
  const profileTariffs = useMemo(
    () => {
      const closed = new Set(profileCategoryRows.filter((c) => !c.is_active).map((c) => c.name))
      return tariffs.filter(
        (t) =>
          (selectedProfileId === null || t.profile_id === selectedProfileId || t.profile_id === null) &&
          t.is_active !== false &&
          !(t.category && closed.has(t.category))
      )
    },
    [tariffs, selectedProfileId, profileCategoryRows]
  )
  const categories = useMemo(() => {
    const used = new Set(profileTariffs.map((t) => t.category ?? 'Diğer'))
    const ordered = profileCategoryRows.filter((c) => c.is_active && used.has(c.name)).map((c) => c.name)
    const rest = [...used].filter((n) => !ordered.includes(n)).sort((a, b) => a.localeCompare(b, 'tr'))
    return [...ordered, ...rest]
  }, [profileTariffs, profileCategoryRows])
  const filteredTariffs = profileTariffs.filter((t) => {
    const matchCat = activeCat === 'all' || (t.category ?? 'Diğer') === activeCat
    const matchSearch = !search || t.treatment_name.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchSearch
  })

  // ── Toplu seçim (Tedavi sekmesi, diş başına kron/porselen/zirkonyum işlemleri) ──
  const isBulkItem = useMemo(() => {
    if (parsedTab.kind !== 'tedavi' || !selectedTariffItem) return false
    const f = treatmentFlags(selectedTariffItem.visual_schema, selectedTariffItem.treatment_name)
    return !!f.crown && !f.fullArch && !f.totalProsthesis && !f.removableProsthesis
  }, [parsedTab, selectedTariffItem])
  const bulkTeeth = useMemo(
    () => (isBulkItem && selectedTariffItem && bulkSel.tariffId === selectedTariffItem.id ? bulkSel.teeth : []),
    [isBulkItem, selectedTariffItem, bulkSel]
  )
  const bulkMarked = useMemo(() => new Set(bulkTeeth), [bulkTeeth])

  const handleBulkSave = async () => {
    if (!selectedTariffItem || bulkTeeth.length === 0 || clickLock.current) return
    const teeth = [...bulkTeeth].sort((a, b) => a - b)
    const dups = teeth.filter((n) =>
      treatments.some((t) => t.tooth === n && t.status !== 'cancelled' && t.treatment_name === selectedTariffItem.treatment_name)
    )
    if (dups.length > 0) {
      const ok = await confirm({
        title: 'Aynı işlem zaten var',
        message: `${dups.join(', ')} numaralı dişlere "${selectedTariffItem.treatment_name}" daha önce eklenmiş. Yine de eklensin mi?`,
        confirmText: 'Evet, ekle',
      })
      if (!ok) return
    }
    const item = selectedTariffItem
    startTransition(async () => {
      const failed: number[] = []
      let firstError = ''
      for (const tooth of teeth) {
        const res = await addTreatment({ patientId: patient.id, tariffId: item.id, tooth, doctorId, treatmentDate })
        if (res.error) { failed.push(tooth); if (!firstError) firstError = res.error }
      }
      if (failed.length > 0) {
        toast.error(`${teeth.length - failed.length} diş eklendi; eklenemeyenler: ${failed.join(', ')} — ${firstError}`)
        setBulkSel({ tariffId: item.id, teeth: failed })
      } else {
        toast.success(`${item.treatment_name} ${teeth.join(',')} eklendi`)
        setBulkSel({ tariffId: 0, teeth: [] })
      }
      onChanged()
    })
  }

  // ── Diş tıklama ──
  const handleToothClick = async (toothNum: number) => {
    // Toplu seçimde art arda tıklama serbest (kayıt "Kaydet" ile yapılır)
    if (isBulkItem) { await runToothClick(toothNum); return }
    // Çift tıklama / hızlı art arda tıklama aynı işlemi iki kez kaydetmesin
    if (clickLock.current) return
    clickLock.current = true
    try {
      await runToothClick(toothNum)
    } finally {
      setTimeout(() => { clickLock.current = false }, 600)
    }
  }

  const runToothClick = async (toothNum: number) => {
    if (parsedTab.kind === 'diyagnoz') {
      if (!selectedDiagItem) {
        toast.error('Önce sağ panelden bir tanı türü seçin')
        return
      }
      startTransition(async () => {
        const res = await addPlanItem(patient.id, 'diyagnoz', 1, {
          toothNo: toothNum,
          treatmentName: selectedDiagItem.name,
          tariffItemId: null,
          fee: 0,
        })
        if (res.error) toast.error(res.error)
        else { toast.success('Tanı eklendi'); void loadPlans() }
      })
      return
    }

    if (!selectedTariffItem) {
      toast.error('Önce sağ panelden bir işlem seçin')
      return
    }
    if (parsedTab.kind === 'tedavi') {
      const incoming = treatmentFlags(selectedTariffItem.visual_schema, selectedTariffItem.treatment_name)
      const compat = checkTreatmentCompatibility(toothStates.get(toothNum) ?? {}, incoming)
      if (!compat.ok) {
        toast.error(compat.error)
        return
      }
      // Toplu seçim: dişi listeye ekle/çıkar, kayıt "Kaydet" ile yapılır
      if (isBulkItem) {
        setBulkSel((prev) => {
          const cur = prev.tariffId === selectedTariffItem.id ? prev.teeth : []
          return { tariffId: selectedTariffItem.id, teeth: cur.includes(toothNum) ? cur.filter((x) => x !== toothNum) : [...cur, toothNum] }
        })
        return
      }
      const duplicate = treatments.some(
        (t) => t.tooth === toothNum && t.status !== 'cancelled' && t.treatment_name === selectedTariffItem.treatment_name
      )
      if (duplicate) {
        const ok = await confirm({
          title: 'Aynı işlem zaten var',
          message: `${toothNum} numaralı dişe "${selectedTariffItem.treatment_name}" daha önce eklenmiş. Yine de bir kez daha eklensin mi?`,
          confirmText: 'Evet, ekle',
        })
        if (!ok) return
      }
      startTransition(async () => {
        const res = await addTreatment({
          patientId: patient.id,
          tariffId: selectedTariffItem.id,
          tooth: toothNum,
          doctorId,
          treatmentDate,
        })
        if (res.error) toast.error(res.error)
        else { toast.success('Tedavi eklendi'); onChanged() }
      })
    } else {
      // Mantıksal bağlantı: gerçek tedaviler + tanıdaki çekim + bu plandaki önceki kalemler (çekim → implant → kron akışı serbest; çekilmişe kanal, implanta implant yok)
      const existing: ToothFlags = { ...(toothStates.get(toothNum) ?? {}) }
      if (diagToothStates.get(toothNum)?.extracted) existing.extracted = true
      for (const it of currentPlan?.items ?? []) {
        if (it.tooth_no !== toothNum) continue
        const tf = tariffs.find((x) => x.id === it.tariff_item_id)
        Object.assign(existing, treatmentFlags(tf?.visual_schema, it.treatment_name))
      }
      const incomingPlan = treatmentFlags(selectedTariffItem.visual_schema, selectedTariffItem.treatment_name)
      const planCompat = checkTreatmentCompatibility(existing, incomingPlan)
      if (!planCompat.ok) {
        toast.error(planCompat.error)
        return
      }
      startTransition(async () => {
        const res = await addPlanItem(
          patient.id,
          parsedTab.kind as TreatmentPlan['plan_type'],
          parsedTab.num,
          {
            toothNo: toothNum,
            treatmentName: selectedTariffItem.treatment_name,
            tariffItemId: selectedTariffItem.id,
            fee: selectedTariffItem.price,
            doctorId,
          }
        )
        if (res.error) toast.error(res.error)
        else { toast.success('Plana eklendi'); void loadPlans() }
      })
    }
  }

  // ── Toplu tedavi silme ──
  const handleBulkDeleteTreatments = async () => {
    const count = selectedTreatmentIds.size
    const ok = await confirm({
      title: 'Toplu Silme',
      message: `${count} tedavi iptal edilecek. Emin misiniz?`,
      confirmText: 'Evet, Sil',
    })
    if (!ok) return
    startTransition(async () => {
      const results = await Promise.all(
        [...selectedTreatmentIds].map(async (id) => ({ id, result: await cancelTreatment(id) }))
      )
      const failed = results.filter((item) => item.result.error)
      setSelectedTreatmentIds(new Set(failed.map((item) => item.id)))
      if (failed.length > 0) {
        toast.error(`${count - failed.length} tedavi silindi, ${failed.length} tedavi silinemedi`)
      } else {
        toast.success(`${count} tedavi silindi`)
      }
      onChanged()
    })
  }

  // ── Tedavi sil (Tedavi sekmesi) ──
  const handleCancelTreatment = async (ts: Treatment[], skipConfirm = false) => {
    const first = ts[0]
    const label = ts.length > 1
      ? `${first.treatment_name} ${ts.map((x) => x.tooth).filter((x) => x != null).sort((a, b) => (a as number) - (b as number)).join(',')}`
      : first.treatment_name
    const ok = skipConfirm ? true : await confirm({
      title: 'Tedaviyi Sil',
      message: `"${label}" tedavisi planından çıkarılacak. Emin misiniz?`,
      confirmText: 'Evet, Sil',
    })
    if (!ok) return
    startTransition(async () => {
      const results = await Promise.all(ts.map((x) => cancelTreatment(x.id)))
      const err = results.find((r) => r.error)
      if (err) toast.error(err.error ?? 'Silinemedi')
      else toast.success('Tedavi silindi')
      onChanged()
    })
  }

  const handleSaveFee = (t: Treatment, ids: number[]) => {
    if (!editingFee) return
    const feeKurus = parseToKurus(editingFee.val)
    if (feeKurus < 0) return
    startTransition(async () => {
      const results = await Promise.all(ids.map((id) => updateTreatmentFee(id, feeKurus)))
      const err = results.find((r) => r.error)
      if (err) toast.error(err.error ?? 'Güncellenemedi')
      else { toast.success('Ücret güncellendi'); setEditingFee(null); onChanged() }
    })
  }

  // ── Plan kalemi sil ──
  const handleRemovePlanItem = async (itemId: number, name: string) => {
    const ok = await confirm({
      title: 'Kalemi Sil',
      message: `"${name}" plandan çıkarılacak. Emin misiniz?`,
      confirmText: 'Sil',
    })
    if (!ok) return
    startTransition(async () => {
      const res = await removePlanItem(itemId)
      if (res.error) toast.error(res.error)
      else { toast.success('Kalem silindi'); void loadPlans() }
    })
  }

  // ── Sıralama (Faz) ──
  const handleReorder = (item: TreatmentPlanItem, dir: 'up' | 'down', allItems: TreatmentPlanItem[]) => {
    const idx = allItems.findIndex((x) => x.id === item.id)
    if (dir === 'up' && idx === 0) return
    if (dir === 'down' && idx === allItems.length - 1) return
    const swapWith = allItems[dir === 'up' ? idx - 1 : idx + 1]
    startTransition(async () => {
      await Promise.all([
        reorderPlanItem(item.id, swapWith.order_index),
        reorderPlanItem(swapWith.id, item.order_index),
      ])
      void loadPlans()
    })
  }

  // ── Kopyalama ──
  const handleCopyConfirm = () => {
    if (!copyModal) return
    startCopyTransition(async () => {
      const res = await copyPlanItems(
        Array.from(selectedItemIds),
        patient.id,
        copyModal.targetPlanType,
        copyModal.targetPlanNumber,
        { includeFee: copyModal.includeFee, includeDiscount: copyModal.includeDiscount }
      )
      if (res.error) toast.error(res.error)
      else {
        toast.success('Kalemler kopyalandı')
        setCopyModal(null)
        setSelectedItemIds(new Set())
        void loadPlans()
      }
    })
  }

  // ── Plan: indirim ──
  const handleApplyDiscount = (type: 'percent' | 'fixed', value: number) => {
    if (!currentPlan) return
    startTransition(async () => {
      const res = await applyPlanDiscount(currentPlan.id, { type, value })
      if (res.error) toast.error(res.error)
      else { toast.success(value === 0 ? 'İndirim kaldırıldı' : 'İndirim uygulandı'); void loadPlans() }
    })
  }

  // ── Plan → Tedavi aktarımı ──
  const [transferModal, setTransferModal] = useState<{ date: string } | null>(null)
  const [transferPending, startTransferTransition] = useTransition()
  const handleTransferConfirm = () => {
    if (!transferModal) return
    startTransferTransition(async () => {
      const res = await copyPlanItemsToTreatments(Array.from(selectedItemIds), { treatmentDate: transferModal.date, fallbackDoctorId: doctorId })
      if (res.error) { toast.error(res.error); return }
      toast.success(`${res.added} kalem Tedavi sekmesine aktarıldı`)
      if (res.errors && res.errors.length > 0) toast.warning(`Aktarılamayanlar: ${res.errors.join(' | ')}`, { duration: 9000 })
      setTransferModal(null)
      setSelectedItemIds(new Set())
      onChanged()
    })
  }

  const handleProfileChange = (id: number | null) => {
    setSelectedProfileId(id)
    setActiveCat('all')
    setSelectedTariffItem(null)
  }

  const handleTabChange = (tab: ActivePlanTab) => {
    setActivePlanTab(tab)
    setSelectedItemIds(new Set())
    setSelectedTreatmentIds(new Set())
    setSelectedTariffItem(null)
    setSelectedDiagItem(null)
  }

  // ── Kopyalama hedef seçenekleri ──
  const copyTargets = useMemo(() => {
    const targets: { label: string; type: TreatmentPlan['plan_type']; num: number }[] = []
    planningTabNums.forEach((n) => {
      if (parsedTab.kind === 'planlama' && parsedTab.num === n) return
      targets.push({ label: `Planlama ${n}`, type: 'planlama', num: n })
    })
    // Sonraki boş planlama da hedef olabilir
    const maxPlanlama = Math.max(...planningTabNums)
    if (!(parsedTab.kind === 'planlama' && parsedTab.num === maxPlanlama + 1)) {
      targets.push({ label: `Planlama ${maxPlanlama + 1} (yeni)`, type: 'planlama', num: maxPlanlama + 1 })
    }
    fazTabNums.forEach((n) => {
      if (parsedTab.kind === 'faz' && parsedTab.num === n) return
      targets.push({ label: `Faz ${n}`, type: 'faz', num: n })
    })
    const maxFaz = Math.max(...fazTabNums)
    if (!(parsedTab.kind === 'faz' && parsedTab.num === maxFaz + 1)) {
      targets.push({ label: `Faz ${maxFaz + 1} (yeni)`, type: 'faz', num: maxFaz + 1 })
    }
    if (parsedTab.kind !== 'tedavi') {
      // Tedavi hedefi yok (treatments ayrı tablo, direkt ekleme değil)
    }
    return targets
  }, [planningTabNums, fazTabNums, parsedTab])

  return (
    <div className="space-y-4">
      {/* ─── Plan sekme çubuğu ─── */}
      <div className="flex flex-wrap gap-0.5 rounded-[18px] border border-slate-200/90 bg-white px-2 py-2 md:flex-nowrap md:overflow-x-auto md:px-4 shadow-[0_4px_12px_rgba(15,23,42,0.04)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <PlanTabBtn active={activePlanTab === 'diyagnoz'} onClick={() => handleTabChange('diyagnoz')} color="#374151">
          Diyagnoz
        </PlanTabBtn>
        {planningTabNums.map((n) => (
          <PlanTabBtn
            key={`planlama_${n}`}
            active={activePlanTab === `planlama_${n}`}
            onClick={() => handleTabChange(`planlama_${n}`)}
            color={PLANLAMA_COLORS[(n - 1) % PLANLAMA_COLORS.length]}
          >
            Planlama {n}
          </PlanTabBtn>
        ))}
        {fazTabNums.map((n) => (
          <PlanTabBtn
            key={`faz_${n}`}
            active={activePlanTab === `faz_${n}`}
            onClick={() => handleTabChange(`faz_${n}`)}
            color={FAZ_COLORS[(n - 1) % FAZ_COLORS.length]}
          >
            Faz {n}
          </PlanTabBtn>
        ))}
        <PlanTabBtn active={activePlanTab === 'tedavi'} onClick={() => handleTabChange('tedavi')} color="#8A6A1F">
          Tedavi
        </PlanTabBtn>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ─── Sol panel ─── */}
        <div className="space-y-5">
          {/* Diş şeması kartı */}
          <div className="overflow-hidden rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-6 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
            <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-black text-[#111113]">FDI Diş Şeması</h2>
                <p className="mt-0.5 text-xs font-medium text-slate-400">
                  {parsedTab.kind === 'tedavi'
                    ? 'Gerçek tedaviler'
                    : parsedTab.kind === 'diyagnoz'
                    ? 'Diyagnoz işaretlemeleri'
                    : parsedTab.kind === 'planlama'
                    ? `Planlama ${parsedTab.num} dişleri`
                    : `Faz ${parsedTab.num} dişleri`}
                </p>
              </div>
              <div className="flex rounded-xl border border-[#E7ECF2] bg-slate-50 p-1 text-xs">
                <button
                  onClick={() => setShowMilk(false)}
                  className={`rounded-lg px-3 py-1.5 font-bold transition-colors ${!showMilk ? 'bg-[#1A1A1D] text-white shadow-sm' : 'text-slate-500 hover:bg-[#FAF3DF] hover:text-[#8A6A1F]'}`}
                >
                  Daimi
                </button>
                <button
                  onClick={() => setShowMilk(true)}
                  className={`rounded-lg px-3 py-1.5 font-bold transition-colors ${showMilk ? 'bg-[#1A1A1D] text-white shadow-sm' : 'text-slate-500 hover:bg-[#FAF3DF] hover:text-[#8A6A1F]'}`}
                >
                  Süt
                </button>
              </div>
            </div>

            {parsedTab.kind === 'diyagnoz' ? (
              selectedDiagItem ? (
                <div className="mb-3 flex items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold" style={{ borderColor: selectedDiagItem.color + '80', backgroundColor: selectedDiagItem.color + '14', color: selectedDiagItem.color }}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedDiagItem.color }} />
                  <span className="flex-1">Seçili tanı: <strong>{selectedDiagItem.name}</strong> — dişe tıklayarak ekleyin</span>
                  <button onClick={() => setSelectedDiagItem(null)} className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors hover:bg-black/10">İptal</button>
                </div>
              ) : (
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7E6] px-3 py-2.5 text-xs font-semibold text-[#B45309]">
                  <IconAlertTriangle />
                  Bir tanı türü seçin, ardından dişe tıklayın
                </div>
              )
            ) : selectedTariffItem ? (
              <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46]">
                <span className="flex-1">
                  Seçili işlem: <strong>{selectedTariffItem.treatment_name}</strong>{' '}
                  — ₺{(selectedTariffItem.price / 100).toLocaleString('tr-TR')}
                  {' '}{isBulkItem ? "— birden fazla diş seçip Kaydet'e basın" : '— dişe tıklayarak ekleyin'}
                </span>
                {isBulkItem && bulkTeeth.length > 0 && (
                  <>
                    <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-black text-[#065F46]">
                      {[...bulkTeeth].sort((x, y) => x - y).join(',')} · {bulkTeeth.length} × ₺{(selectedTariffItem.price / 100).toLocaleString('tr-TR')} = ₺{((selectedTariffItem.price * bulkTeeth.length) / 100).toLocaleString('tr-TR')}
                    </span>
                    <button
                      onClick={() => setBulkSel({ tariffId: 0, teeth: [] })}
                      disabled={pending}
                      className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold text-[#065F46] transition-colors hover:bg-[#D1FAE5] disabled:opacity-40"
                    >
                      Temizle
                    </button>
                    <button
                      onClick={handleBulkSave}
                      disabled={pending}
                      className="shrink-0 rounded-full bg-[#8A6A1F] px-4 py-1.5 text-[11px] font-black text-white transition-colors hover:bg-[#0B5F59] disabled:opacity-40"
                    >
                      Kaydet
                    </button>
                  </>
                )}
                <button
                  onClick={() => setSelectedTariffItem(null)}
                  className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold text-[#065F46] transition-colors hover:bg-[#D1FAE5]"
                >
                  İptal
                </button>
              </div>
            ) : (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7E6] px-3 py-2.5 text-xs font-semibold text-[#B45309]">
                <IconAlertTriangle />
                Bir işlem seçin, ardından dişe tıklayın
              </div>
            )}

            {!showMilk ? (
              <ToothChart
                upperTeeth={FDI.upperPermanent}
                lowerTeeth={FDI.lowerPermanent}
                selected={null}
                states={displayStates}
                hiddenTeeth={extractedTeeth}
                markedTeeth={bulkMarked}
                markerColor={bulkMarked.size > 0 ? '#8A6A1F' : undefined}
                onSelect={handleToothClick}
              />
            ) : (
              <ToothChart
                upperTeeth={FDI.upperPrimary}
                lowerTeeth={FDI.lowerPrimary}
                selected={null}
                states={displayStates}
                hiddenTeeth={extractedTeeth}
                markedTeeth={bulkMarked}
                markerColor={bulkMarked.size > 0 ? '#8A6A1F' : undefined}
                onSelect={handleToothClick}
              />
            )}
          </div>

          {/* Plan kalemi listesi (Diyagnoz / Planlama / Faz) */}
          {parsedTab.kind !== 'tedavi' && (
            <PlanItemsCard
              parsedTab={parsedTab}
              currentPlan={currentPlan}
              loadingPlans={loadingPlans}
              pending={pending}
              selectedItemIds={selectedItemIds}
              onToggleItem={(id) =>
                 setSelectedItemIds((prev) => {
                   const next = new Set(prev)
                   if (next.has(id)) next.delete(id)
                   else next.add(id)
                   return next
                 })
              }
              onRemoveItem={handleRemovePlanItem}
              onReorder={handleReorder}
              copyTargets={copyTargets}
              onOpenCopyModal={(type, num) =>
                setCopyModal({ targetPlanType: type, targetPlanNumber: num, includeFee: true, includeDiscount: true })
              }
              doctors={doctors}
              patientName={`${patient.name} ${patient.surname}`}
              clinicName={clinic?.clinic_name ?? 'Klinik'}
              onSelectAll={(ids) =>
                setSelectedItemIds((prev) => (ids.length > 0 && ids.every((id) => prev.has(id)) ? new Set() : new Set(ids)))
              }
              onApplyDiscount={handleApplyDiscount}
              onTransfer={() => setTransferModal({ date: treatmentDate })}
            />
          )}

          {/* Tedavi geçmişi tablosu (Tedavi sekmesi) */}
          {parsedTab.kind === 'tedavi' && (
            <TreatmentHistoryCard
              patientId={patient.id}
              treatments={treatments}
              loading={loading}
              pending={pending}
              editingFee={editingFee}
              selectedTreatmentIds={selectedTreatmentIds}
              onChanged={onChanged}
              onEditFee={setEditingFee}
              onSaveFee={handleSaveFee}
              onCancel={handleCancelTreatment}
              onToggleTreatment={(id) =>
                 setSelectedTreatmentIds((prev) => {
                   const next = new Set(prev)
                   if (next.has(id)) next.delete(id)
                   else next.add(id)
                   return next
                 })
              }
              onSelectAllTreatments={(ids) =>
                setSelectedTreatmentIds((prev) => {
                  const allSelected = ids.length > 0 && ids.every((id) => prev.has(id))
                  if (allSelected) return new Set([...prev].filter((id) => !ids.includes(id)))
                  return new Set([...prev, ...ids])
                })
              }
              onClearSelection={() => setSelectedTreatmentIds(new Set())}
              onBulkDelete={handleBulkDeleteTreatments}
              onPrint={() => {
                if (!printTreatmentStatement(patient.id)) toast.error('Yazdırma alanı hazırlanamadı')
              }}
            />
          )}
        </div>

        {/* ─── Sağ panel (paylaşılan) ─── */}
        {/* Telefon: alttaki çubuk + alttan açılan panel */}
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-20 z-30 flex items-center justify-between gap-2 rounded-2xl bg-[#1A1A1D] px-4 py-3 text-left text-sm font-bold text-white shadow-[0_10px_28px_rgba(15,35,54,0.35)] md:hidden"
        >
          <span className="min-w-0 truncate">
            {parsedTab.kind === 'diyagnoz'
              ? (selectedDiagItem ? selectedDiagItem.name : 'Tanı seç')
              : (selectedTariffItem ? selectedTariffItem.treatment_name : 'İşlem seç')}
          </span>
          <span className="shrink-0 text-xs text-[#C9A24D]">▲ Aç</span>
        </button>
        {panelOpen && <div className="fixed inset-0 z-[44] bg-black/40 md:hidden" onClick={() => setPanelOpen(false)} />}
        <div className={`${panelOpen ? 'fixed inset-x-0 bottom-0 z-[45] max-h-[78vh] overflow-y-auto rounded-t-3xl bg-[#F0F4F9] p-3 pb-6 shadow-[0_-12px_40px_rgba(15,23,42,0.25)]' : 'hidden'} space-y-4 md:static md:z-auto md:block md:max-h-none md:overflow-visible md:rounded-none md:bg-transparent md:p-0 md:shadow-none`}>
          <div className="sticky top-0 z-10 -mx-3 -mt-3 mb-1 flex items-center justify-between bg-[#F0F4F9] px-4 py-3 md:hidden">
            <span className="text-sm font-black text-[#111113]">{parsedTab.kind === 'diyagnoz' ? 'Tanı seç' : 'İşlem seç'}</span>
            <button type="button" onClick={() => setPanelOpen(false)} className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm">Kapat</button>
          </div>
          {/* Hekim & Tarife & Tarih kartı — diyagnozda gizli */}
          {parsedTab.kind !== 'diyagnoz' && <div className="rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-5 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F6EBCB] text-[#8A6A1F]">
                <IconUserRound />
              </span>
              <div>
                <h3 className="text-sm font-black text-[#111113]">Hekim & Tarife</h3>
                <p className="text-xs font-medium text-slate-400">Eklenecek işlemin detayları</p>
              </div>
            </div>
            <div className="space-y-3">
              {doctors.length > 0 && (
                <div>
                  <span className="mb-1.5 block text-[11px] font-black uppercase tracking-wide text-slate-400">Hekim</span>
                  <select
                    value={doctorId ?? ''}
                    onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : null)}
                    className="h-10 w-full rounded-[12px] border border-[#E7ECF2] bg-white px-3 text-sm font-semibold text-[#111113] outline-none transition focus:border-[#C9A24D] focus:shadow-[0_0_0_4px_rgba(201,162,77,0.12)]"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>Dt. {d.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {tariffProfiles.length > 0 && (
                <div>
                  <span className="mb-1.5 block text-[11px] font-black uppercase tracking-wide text-slate-400">Tarife</span>
                  <select
                    value={selectedProfileId ?? ''}
                    onChange={(e) => handleProfileChange(e.target.value ? Number(e.target.value) : null)}
                    className="h-10 w-full rounded-[12px] border border-[#E7ECF2] bg-white px-3 text-sm font-semibold text-[#111113] outline-none transition focus:border-[#C9A24D] focus:shadow-[0_0_0_4px_rgba(201,162,77,0.12)]"
                  >
                    {tariffProfiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}{p.is_default ? ' (Varsayılan)' : ''}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <span className="mb-1.5 block text-[11px] font-black uppercase tracking-wide text-slate-400">İşlem Tarihi</span>
                <input
                  type="date"
                  value={treatmentDate}
                  onChange={(e) => setTreatmentDate(e.target.value)}
                  className="h-10 w-full rounded-[12px] border border-[#E7ECF2] bg-white px-3 text-sm font-semibold text-[#111113] outline-none transition focus:border-[#C9A24D] focus:shadow-[0_0_0_4px_rgba(201,162,77,0.12)]"
                />
              </div>
            </div>
          </div>}

          {/* İşlemler / Tanı kartı */}
          <div className="rounded-[24px] border border-slate-200/90 bg-white p-4 md:p-5 shadow-[0_12px_32px_rgba(15,23,42,0.05)]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#111113]">
                  {parsedTab.kind === 'diyagnoz' ? 'Tanı Türleri' : 'İşlemler'}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-slate-400">
                  {parsedTab.kind === 'diyagnoz' ? 'Tanıyı seçin, ardından dişe tıklayın' : 'İşlemi seçin, ardından dişe tıklayın'}
                </p>
              </div>
              {parsedTab.kind === 'planlama' && (
                <button
                  onClick={() => toast.info('AI ile Faz dağılımı yakında aktif olacak')}
                  className="shrink-0 rounded-xl border border-[#C9A24D] px-3 py-1.5 text-[11px] font-black text-[#8A6A1F] transition-colors hover:bg-[#FBF4E2]"
                >
                  ✦ AI ile Fazlara Böl
                </button>
              )}
            </div>
            {parsedTab.kind === 'diyagnoz' ? (
              <div className="space-y-1.5">
                {DIAGNOSIS_ITEMS.map((item) => (
                  <button
                    key={item.key}
                    onClick={() => { setSelectedDiagItem((prev) => prev?.key === item.key ? null : item); setPanelOpen(false) }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-colors ${
                      selectedDiagItem?.key === item.key
                        ? 'border font-bold'
                        : 'font-semibold text-[#111113] hover:bg-[#FAF3DF]'
                    }`}
                    style={selectedDiagItem?.key === item.key ? { borderColor: item.color, backgroundColor: item.color + '18', color: item.color } : {}}
                  >
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            ) : tariffs.length === 0 ? (
              <p className="text-xs font-medium text-gray-400">Tarife yok. Ayarlar → Tarife&apos;den ekleyin.</p>
            ) : (
              <>
                <div className="mb-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => categoryBarRef.current?.scrollBy({ left: -220, behavior: 'smooth' })}
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md border md:flex border-[#E7ECF2] bg-white text-lg font-black text-slate-500 transition hover:border-[#C9A24D] hover:text-[#8A6A1F]"
                    title="Önceki branşlar"
                    aria-label="Önceki branşlar"
                  >
                    ‹
                  </button>
                  <div ref={categoryBarRef} className="flex min-w-0 flex-1 flex-wrap gap-1.5 pb-2 md:flex-nowrap md:overflow-x-auto [scrollbar-color:#94A3B8_#E2E8F0] [scrollbar-width:thin]">
                    <button
                      onClick={() => setActiveCat('all')}
                      className={`shrink-0 rounded-md px-3 py-1.5 text-[11px] font-bold transition-colors ${activeCat === 'all' ? 'bg-[#8A6A1F] text-white' : 'bg-[#F1F5F9] text-slate-500 hover:bg-[#FAF3DF] hover:text-[#8A6A1F]'}`}
                    >
                      Tümü
                    </button>
                    {categories.map((branch) => (
                      <button
                        key={branch}
                        onClick={() => setActiveCat(branch)}
                        className={`shrink-0 rounded-md px-3 py-1.5 text-[11px] font-bold transition-colors ${activeCat === branch ? 'bg-[#8A6A1F] text-white' : 'bg-[#F1F5F9] text-slate-500 hover:bg-[#FAF3DF] hover:text-[#8A6A1F]'}`}
                      >
                        {branch}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => categoryBarRef.current?.scrollBy({ left: 220, behavior: 'smooth' })}
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-md border md:flex border-[#E7ECF2] bg-white text-lg font-black text-slate-500 transition hover:border-[#C9A24D] hover:text-[#8A6A1F]"
                    title="Sonraki branşlar"
                    aria-label="Sonraki branşlar"
                  >
                    ›
                  </button>
                </div>
                <div className="relative mb-3">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><IconSearch /></span>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="İşlem ara..."
                    className="h-11 w-full rounded-[14px] border border-[#E7ECF2] bg-white pl-11 pr-3 text-sm font-medium text-[#111113] outline-none transition placeholder:text-slate-400 focus:border-[#C9A24D] focus:shadow-[0_0_0_4px_rgba(201,162,77,0.12)]"
                  />
                </div>
                <div className="max-h-[400px] space-y-1.5 overflow-y-auto pr-1 [scrollbar-color:#CBD5E1_transparent] [scrollbar-width:thin]">
                  {filteredTariffs.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { setSelectedTariffItem((cur) => (cur?.id === t.id ? null : t)); setPanelOpen(false) }}
                      disabled={pending}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left text-sm transition-colors disabled:opacity-55 ${selectedTariffItem?.id === t.id ? 'border border-[#C9A24D] bg-[#FBF4E2]' : 'hover:bg-[#FAF3DF]'}`}
                    >
                      <span className="font-bold text-[#111113]">{t.treatment_name}</span>
                      <span className="shrink-0 text-xs font-black text-[#8A6A1F]">
                        ₺{(t.price / 100).toLocaleString('tr-TR')}
                      </span>
                    </button>
                  ))}
                  {filteredTariffs.length === 0 && (
                    <p className="py-3 text-center text-xs font-medium text-gray-400">Sonuç yok.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ─── Kopyalama modalı ─── */}
      {copyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-[24px] bg-white p-4 md:p-6 shadow-2xl">
            <h3 className="mb-1 text-base font-black text-[#111113]">Kalemleri Kopyala</h3>
            <p className="mb-4 text-xs font-medium text-slate-500">
              {selectedItemIds.size} kalem → {copyModal.targetPlanType === 'planlama' ? 'Planlama' : 'Faz'} {copyModal.targetPlanNumber}
            </p>
            <label className="mb-3 flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={copyModal.includeFee}
                onChange={(e) => setCopyModal((c) => c && { ...c, includeFee: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-[#C9A24D] accent-[#C9A24D]"
              />
              <span className="text-sm font-semibold text-[#111113]">Fiyatı da kopyala</span>
            </label>
            <label className="mb-5 flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={copyModal.includeDiscount}
                onChange={(e) => setCopyModal((c) => c && { ...c, includeDiscount: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-[#C9A24D] accent-[#C9A24D]"
              />
              <span className="text-sm font-semibold text-[#111113]">İndirim oranını da kopyala</span>
            </label>
            <div className="flex gap-3">
              <button
                onClick={() => setCopyModal(null)}
                className="flex-1 h-11 rounded-[14px] border border-[#E7ECF2] text-sm font-black text-slate-500 transition hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                onClick={handleCopyConfirm}
                disabled={copyPending}
                className="flex-1 h-11 rounded-[14px] bg-[#1A1A1D] text-sm font-black text-white transition hover:bg-[#111113] disabled:opacity-50"
              >
                {copyPending ? 'Kopyalanıyor...' : 'Kopyala'}
              </button>
            </div>
          </div>
        </div>
      )}

      {transferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-[24px] bg-white p-4 md:p-6 shadow-2xl">
            <h3 className="mb-1 text-base font-black text-[#111113]">Tedaviye Aktar</h3>
            <p className="mb-4 text-xs font-medium text-slate-500">
              {selectedItemIds.size} kalem, Tedavi sekmesine yapılmış işlem olarak eklenecek. Kalemin hekimi varsa o, yoksa sağ paneldeki hekim yazılır; ücret indirimli tutardır.
            </p>
            <label className="mb-5 block">
              <span className="mb-1.5 block text-[11px] font-black uppercase tracking-wide text-slate-400">İşlem Tarihi</span>
              <input
                type="date"
                value={transferModal.date}
                onChange={(e) => setTransferModal({ date: e.target.value })}
                className="h-10 w-full rounded-[12px] border border-[#E7ECF2] bg-white px-3 text-sm font-semibold text-[#111113] outline-none focus:border-[#C9A24D]"
              />
            </label>
            <div className="flex gap-3">
              <button onClick={() => setTransferModal(null)} className="h-11 flex-1 rounded-[14px] border border-[#E7ECF2] text-sm font-black text-slate-500 transition hover:bg-slate-50">İptal</button>
              <button onClick={handleTransferConfirm} disabled={transferPending} className="h-11 flex-1 rounded-[14px] bg-[#8A6A1F] text-sm font-black text-white transition hover:bg-[#0B5F59] disabled:opacity-50">{transferPending ? 'Aktarılıyor...' : 'Aktar'}</button>
            </div>
          </div>
        </div>
      )}

      <TreatmentStatementPrint
        patient={patient}
        treatments={treatments}
        transactions={transactions}
        clinic={clinic}
      />
    </div>
  )
}
// ─── İkonlar ──────────────────────────────────────────────────────────────────
function IconUserRound() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 21a8 8 0 0 0-16 0" /><circle cx="12" cy="7" r="4" /></svg>
}
export default OralTab
