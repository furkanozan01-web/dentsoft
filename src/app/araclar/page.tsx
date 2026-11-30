import { redirect } from 'next/navigation'
import Sidebar from '../Sidebar'
import { createClient } from '@/lib/supabase/server'
import { getFinansNavPermission, canSeeAyarlarNav } from '@/lib/permissions'

export const metadata = { title: 'Araçlar - Ozanoğlu Poliklinik' }

const TOOLS = [
  {
    file: 'bono-robotu.html',
    title: 'Bono Robotu',
    text: 'Tutar, taksit sayısı ve aylık vade farkını girin; vade farkı bono tutarlarına yedirilir. Kefilli, imzaya hazır bonoları yazdırın.',
  },
  {
    file: 'evrak.html',
    title: 'Evrak',
    text: 'Hasta kayıt ve anamnez formu, tedavi dökümü, bono ve onam formlarını A4 olarak hazırlayın ve yazdırın.',
  },
]

export default async function AraclarPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role, clinic_id')
    .eq('id', user.id)
    .single()
  if (!profile?.clinic_id) redirect('/login')
  const [{ canView: canSeeFinans }, canSeeAyarlar] = await Promise.all([getFinansNavPermission(), canSeeAyarlarNav()])

  return (
    <div className="flex min-h-screen bg-[#F0F4F9]">
      <Sidebar fullName={profile.full_name ?? ''} role={profile.role ?? ''} canSeeFinans={canSeeFinans} canSeeAyarlar={canSeeAyarlar} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="px-4 pt-4 md:px-8 md:pt-7">
          <h1 className="text-xl font-black text-[#0F2B3D] md:text-2xl">Araçlar</h1>
          <p className="mt-1 text-sm font-medium text-slate-400">
            Bağımsız uygulamalar. İndirip çift tıklayınca tarayıcıda açılır; internet gerekmez ve bilgiler hiçbir yere gönderilmez.
          </p>
        </div>
        <div className="grid gap-4 px-3 py-4 md:grid-cols-2 md:px-8">
          {TOOLS.map((t) => (
            <section key={t.file} className="rounded-[20px] border border-slate-200/90 bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.05)] md:p-6">
              <h2 className="text-base font-black text-[#0F2B3D]">{t.title}</h2>
              <p className="mt-1.5 text-sm font-medium text-slate-500">{t.text}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`/araclar/${t.file}`}
                  download={t.file}
                  className="rounded-xl bg-[#2DD4BF] px-4 py-2.5 text-sm font-bold text-[#0F2B3D] hover:bg-[#26b8a5]"
                >
                  İndir
                </a>
                <a
                  href={`/araclar/${t.file}`}
                  target="_blank"
                  rel="noopener"
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
                >
                  Tarayıcıda aç
                </a>
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}
