'use server'

import { revalidatePath } from 'next/cache'
import { getCtx, requireAdmin, type R } from './actionsShared'

// ---- Tarife kategorileri (profil bazında: yeni aç, yeniden adlandır, kapat/aç) ----

function cleanName(raw: string) {
  return raw.replace(/\s+/g, ' ').trim()
}

export async function addTariffCategory(profileId: number, rawName: string): Promise<R> {
  const ctx = await getCtx()
  if (!ctx) return { error: 'Yetkisiz erişim' }
  const adminErr = requireAdmin(ctx)
  if (adminErr) return adminErr
  const { supabase, clinicId } = ctx
  const name = cleanName(rawName)
  if (!Number.isInteger(profileId) || profileId <= 0) return { error: 'Geçersiz tarife' }
  if (!name || name.length > 80) return { error: 'Kategori adı 1-80 karakter olmalı' }

  const { data: profile } = await supabase.from('tariff_profiles').select('id').eq('id', profileId).eq('clinic_id', clinicId).single()
  if (!profile) return { error: 'Tarife bulunamadı' }

  const { data: existing } = await supabase.from('tariff_categories').select('name, sort_order').eq('profile_id', profileId).eq('clinic_id', clinicId)
  if ((existing ?? []).some((c) => c.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) {
    return { error: 'Bu isimde bir kategori zaten var' }
  }
  const nextOrder = Math.max(0, ...(existing ?? []).map((c) => c.sort_order ?? 0)) + 1
  const { error } = await supabase.from('tariff_categories').insert({ clinic_id: clinicId, profile_id: profileId, name, sort_order: nextOrder, is_active: true })
  if (error) return { error: error.message }
  revalidatePath('/settings')
  revalidatePath('/patients')
  return { success: true }
}

export async function renameTariffCategory(categoryId: number, rawName: string): Promise<R> {
  const ctx = await getCtx()
  if (!ctx) return { error: 'Yetkisiz erişim' }
  const adminErr = requireAdmin(ctx)
  if (adminErr) return adminErr
  const { supabase, clinicId } = ctx
  const name = cleanName(rawName)
  if (!name || name.length > 80) return { error: 'Kategori adı 1-80 karakter olmalı' }

  const { data: cat } = await supabase.from('tariff_categories').select('id, name, profile_id').eq('id', categoryId).eq('clinic_id', clinicId).single()
  if (!cat) return { error: 'Kategori bulunamadı' }
  if (cat.name === name) return { success: true }

  const { data: dup } = await supabase.from('tariff_categories').select('id').eq('profile_id', cat.profile_id).eq('clinic_id', clinicId).eq('name', name).maybeSingle()
  if (dup) return { error: 'Bu isimde bir kategori zaten var' }

  const { error } = await supabase.from('tariff_categories').update({ name }).eq('id', categoryId).eq('clinic_id', clinicId)
  if (error) return { error: error.message }
  // Bu kategorideki tarife kalemleri yeni adı alır
  const { error: moveErr } = await supabase.from('tariffs').update({ category: name }).eq('profile_id', cat.profile_id).eq('clinic_id', clinicId).eq('category', cat.name)
  if (moveErr) return { error: moveErr.message }
  revalidatePath('/settings')
  revalidatePath('/patients')
  return { success: true }
}

export async function toggleTariffCategoryActive(categoryId: number): Promise<R> {
  const ctx = await getCtx()
  if (!ctx) return { error: 'Yetkisiz erişim' }
  const adminErr = requireAdmin(ctx)
  if (adminErr) return adminErr
  const { supabase, clinicId } = ctx

  const { data: cat } = await supabase.from('tariff_categories').select('is_active').eq('id', categoryId).eq('clinic_id', clinicId).single()
  if (!cat) return { error: 'Kategori bulunamadı' }
  const { error } = await supabase.from('tariff_categories').update({ is_active: !cat.is_active }).eq('id', categoryId).eq('clinic_id', clinicId)
  if (error) return { error: error.message }
  revalidatePath('/settings')
  revalidatePath('/patients')
  return { success: true }
}

/** Kategoriyi sıralamada bir yukarı/aşağı taşır */
export async function moveTariffCategory(categoryId: number, direction: 'up' | 'down'): Promise<R> {
  const ctx = await getCtx()
  if (!ctx) return { error: 'Yetkisiz erişim' }
  const adminErr = requireAdmin(ctx)
  if (adminErr) return adminErr
  const { supabase, clinicId } = ctx

  const { data: cat } = await supabase.from('tariff_categories').select('id, profile_id').eq('id', categoryId).eq('clinic_id', clinicId).single()
  if (!cat) return { error: 'Kategori bulunamadı' }
  const { data: all } = await supabase.from('tariff_categories').select('id, sort_order').eq('profile_id', cat.profile_id).eq('clinic_id', clinicId).order('sort_order').order('id')
  const list = all ?? []
  const idx = list.findIndex((c) => c.id === categoryId)
  const swap = direction === 'up' ? idx - 1 : idx + 1
  if (idx < 0 || swap < 0 || swap >= list.length) return { success: true }
  const next = [...list]
  ;[next[idx], next[swap]] = [next[swap], next[idx]]
  for (let i = 0; i < next.length; i++) {
    const { error } = await supabase.from('tariff_categories').update({ sort_order: i + 1 }).eq('id', next[i].id).eq('clinic_id', clinicId)
    if (error) return { error: error.message }
  }
  revalidatePath('/settings')
  revalidatePath('/patients')
  return { success: true }
}

/** Tarife kalemini başka bir kategoriye taşır */
export async function setTariffItemCategory(itemId: number, category: string): Promise<R> {
  const ctx = await getCtx()
  if (!ctx) return { error: 'Yetkisiz erişim' }
  const adminErr = requireAdmin(ctx)
  if (adminErr) return adminErr
  const { supabase, clinicId } = ctx
  const name = cleanName(category)
  if (!name) return { error: 'Kategori seçin' }

  const { data: item } = await supabase.from('tariffs').select('id, profile_id').eq('id', itemId).eq('clinic_id', clinicId).single()
  if (!item || !item.profile_id) return { error: 'Kalem bulunamadı' }
  const { data: cat } = await supabase.from('tariff_categories').select('id').eq('profile_id', item.profile_id).eq('clinic_id', clinicId).eq('name', name).maybeSingle()
  if (!cat) return { error: 'Kategori bulunamadı' }

  const { error } = await supabase.from('tariffs').update({ category: name }).eq('id', itemId).eq('clinic_id', clinicId)
  if (error) return { error: error.message }
  revalidatePath('/settings')
  revalidatePath('/patients')
  return { success: true }
}
