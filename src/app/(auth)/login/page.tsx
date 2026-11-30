import type { Metadata } from 'next'
import LoginForm from './LoginForm'
import BrandMark from '../../BrandMark'

export const metadata: Metadata = { title: 'Giriş Yap — Ozanoğlu Poliklinik' }

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#F0F4F9] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0F2B3D]">
            <BrandMark height={44} />
          </div>
          <h1 className="text-2xl font-bold text-[#0F2B3D]">Ozanoğlu Poliklinik</h1>
          <p className="text-sm text-gray-400 mt-1">Dt. Furkan Ozancı</p>
        </div>

        <LoginForm />
      </div>
    </div>
  )
}
