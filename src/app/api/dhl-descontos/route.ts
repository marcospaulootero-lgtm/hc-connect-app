import { NextResponse } from 'next/server'
import { exigirAdmin } from '@/lib/authServidor'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function percentual(valor: string | undefined): number | null {
  if (!valor?.trim()) return null
  const n = Number(valor.trim().replace(',', '.'))
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : null
}
export async function GET(req: Request) {
  const auth = await exigirAdmin(req)
  if (auth instanceof NextResponse) return auth
  // Variáveis exclusivamente do servidor. Nunca usar NEXT_PUBLIC para condições negociadas.
  const ano = new URL(req.url).searchParams.get('ano')
  if (ano !== '2026' && ano !== '2027') {
    return NextResponse.json({ error: 'Ano tarifário inválido.' }, { status: 400 })
  }
  const imp = percentual(ano === '2026' ? process.env.DHL_DESCONTO_IMP_2026 : process.env.DHL_DESCONTO_IMP_2027)
  const exp = percentual(ano === '2026' ? process.env.DHL_DESCONTO_EXP_2026 : process.env.DHL_DESCONTO_EXP_2027)
  return NextResponse.json({ ano, imp, exp }, { headers: { 'Cache-Control': 'private, no-store' } })
}
