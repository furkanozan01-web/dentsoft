'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const NAV = [
  {
    href: '/',
    label: 'Ana Sayfa',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>,
  },
  {
    href: '/appointments',
    label: 'Randevular',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>,
  },
  {
    href: '/patients',
    label: 'Hastalar',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  },
  {
    href: '/finance',
    label: 'Finans',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>,
    gate: 'finans' as const,
  },
  {
    href: '/research',
    label: 'Araştırma',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>,
  },
  {
    href: '/social',
    label: 'Sosyal Medya',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" /></svg>,
  },
  {
    href: '/settings',
    label: 'Ayarlar',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>,
    gate: 'ayarlar' as const,
  },
]

interface SidebarProps {
  fullName: string
  role: string
  /** Finans linkini gösterip göstermeyeceği — role_permissions.finans_bilgi.can_view'dan hesaplanır. Verilmezse gösterilir. */
  canSeeFinans?: boolean
  /** Ayarlar linkini gösterip göstermeyeceği — ayarlar_* kaynaklarının herhangi birinde can_view varsa. Verilmezse gösterilir. */
  canSeeAyarlar?: boolean
}

export default function Sidebar({ fullName, role, canSeeFinans = true, canSeeAyarlar = true }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [moreOpen, setMoreOpen] = useState(false)
  // Masaüstü yan menü: daraltılabilir (tercih tarayıcıda hatırlanır)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem('sidebar-collapsed') === '1') queueMicrotask(() => setCollapsed(true))
    } catch {}
  }, [])
  const toggleCollapsed = () => {
    setCollapsed((v) => {
      try { localStorage.setItem('sidebar-collapsed', v ? '0' : '1') } catch {}
      return !v
    })
  }
  const gates: Record<'finans' | 'ayarlar', boolean> = { finans: canSeeFinans, ayarlar: canSeeAyarlar }
  const visibleNav = NAV.filter((item) => !item.gate || gates[item.gate])

  const handleSignOut = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toLocaleUpperCase("tr-TR")

  // Mobil alt çubuk: ilk 4 sayfa + "Menü" (kalanlar ve çıkış)
  const primary = visibleNav.slice(0, 4)
  const more = visibleNav.slice(4)
  const moreActive = more.some((item) => pathname === item.href)
  const tabBase = 'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold transition-colors [&>span>svg]:h-[22px] [&>span>svg]:w-[22px]'

  return (
    <>
    {/* ── Mobil üst çubuk ── */}
    <header className="fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between bg-[#0F2B3D] px-4 md:hidden">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2DD4BF]">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="#0F2B3D" aria-hidden="true"><path d="M12 2C8 2 5 5 5 8c0 2 .5 3.5 1 5 1 3 1.5 7 3 7s1.5-3 3-3 1.5 3 3 3 2-4 3-7c.5-1.5 1-3 1-5 0-3-3-6-7-6z" /></svg>
        </div>
        <span className="text-sm font-black text-white">DentSoft</span>
      </div>
      <button type="button" onClick={() => setMoreOpen(true)} className="flex items-center gap-2" aria-label="Hesap ve menü">
        <span className="max-w-[120px] truncate text-xs font-semibold text-white/70">{fullName}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2DD4BF] text-xs font-black text-[#0F2B3D]">{initials || 'DT'}</span>
      </button>
    </header>

    {/* ── Mobil alt gezinme ── */}
    <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgba(15,23,42,0.06)] md:hidden" aria-label="Alt menü">
      {primary.map(({ href, label, icon }) => {
        const active = pathname === href
        return (
          <Link key={href} href={href} className={`${tabBase} ${active ? 'text-[#0F766E]' : 'text-slate-400'}`}>
            <span className={`flex h-8 w-14 items-center justify-center rounded-full ${active ? 'bg-[#DDF8F4]' : ''}`}>{icon}</span>
            {label}
          </Link>
        )
      })}
      <button type="button" onClick={() => setMoreOpen(true)} className={`${tabBase} ${moreActive ? 'text-[#0F766E]' : 'text-slate-400'}`}>
        <span className={`flex h-8 w-14 items-center justify-center rounded-full ${moreActive ? 'bg-[#DDF8F4]' : ''}`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></svg>
        </span>
        Menü
      </button>
    </nav>

    {/* ── Mobil menü sayfası ── */}
    {moreOpen && (
      <div className="fixed inset-0 z-50 md:hidden">
        <button type="button" aria-label="Kapat" onClick={() => setMoreOpen(false)} className="absolute inset-0 bg-slate-950/50" />
        <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
          <div className="mb-3 flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2DD4BF] text-sm font-black text-[#0F2B3D]">{initials || 'DT'}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-[#0F2B3D]">{fullName}</p>
              <p className="text-xs font-semibold capitalize text-slate-400">{role}</p>
            </div>
          </div>
          <div className="space-y-1">
            {more.map(({ href, label, icon }) => (
              <Link key={href} href={href} onClick={() => setMoreOpen(false)} className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 text-sm font-bold ${pathname === href ? 'bg-[#DDF8F4] text-[#0F766E]' : 'text-[#0F2B3D] active:bg-slate-100'}`}>
                <span className="text-slate-400 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
                {label}
              </Link>
            ))}
            <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-bold text-red-600 active:bg-red-50">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
              Çıkış Yap
            </button>
          </div>
        </div>
      </div>
    )}

    <aside className={`hidden md:flex ${collapsed ? 'w-[68px]' : 'w-56'} bg-[#0F2B3D] flex-col h-screen sticky top-0 flex-shrink-0 transition-[width] duration-200`}>
      {/* Logo */}
      <div className={`border-b border-white/10 py-5 ${collapsed ? 'px-3' : 'px-4'}`}>
        <div className={`flex items-center gap-2.5 ${collapsed ? 'justify-center' : ''}`}>
          <div className="w-8 h-8 bg-[#2DD4BF] rounded-lg flex items-center justify-center flex-shrink-0">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="#0F2B3D" aria-hidden="true">
              <path d="M12 2C8 2 5 5 5 8c0 2 .5 3.5 1 5 1 3 1.5 7 3 7s1.5-3 3-3 1.5 3 3 3 2-4 3-7c.5-1.5 1-3 1-5 0-3-3-6-7-6z" />
            </svg>
          </div>
          {!collapsed && <span className="text-white font-bold text-sm">DentSoft</span>}
          {!collapsed && (
            <button type="button" onClick={toggleCollapsed} title="Menüyü daralt" aria-label="Menüyü daralt" className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
            </button>
          )}
        </div>
      </div>

      {collapsed && (
        <button type="button" onClick={toggleCollapsed} title="Menüyü aç" aria-label="Menüyü aç" className="mx-auto mt-3 flex h-8 w-8 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
        </button>
      )}

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto" aria-label="Ana menü">
        {visibleNav.map(({ href, label, icon }) => {
          const active = pathname === href
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${collapsed ? 'justify-center' : ''} ${
                active
                  ? 'bg-[#2DD4BF]/15 text-[#2DD4BF] font-medium'
                  : 'text-white/50 hover:text-white hover:bg-white/5'
              }`}
            >
              {icon}
              {!collapsed && label}
            </Link>
          )
        })}
      </nav>

      {/* User */}
      <div className="p-3 border-t border-white/10">
        <button
          onClick={handleSignOut}
          title={collapsed ? `${fullName} — çıkış` : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white/5 transition-colors text-left ${collapsed ? 'justify-center' : ''}`}
        >
          <div className="w-8 h-8 rounded-full bg-[#2DD4BF] flex items-center justify-center flex-shrink-0">
            <span className="text-[#0F2B3D] text-xs font-bold">{initials || 'DT'}</span>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">{fullName}</p>
              <p className="text-[11px] text-white/40 capitalize">{role}</p>
            </div>
          )}
        </button>
      </div>
    </aside>
    </>
  )
}
