// HC_ARMAZENAMENTO_SUPABASE_V1 — uso do Storage (por bucket) e do banco, só para administradores.
// Caminho rápido: função SQL public.hc_uso_armazenamento() (service_role).
// Sem a função: soma os arquivos listando o Storage (mais lento e sem o tamanho do banco).
import { NextRequest, NextResponse } from 'next/server'
import { createClient, SupabaseClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const GB = 1024 * 1024 * 1024
// Limites do plano (Free: 1 GB de arquivos e 0,5 GB de banco; Pro: 100 GB e 8 GB).
// Ajuste na Vercel com SUPABASE_LIMITE_STORAGE_GB e SUPABASE_LIMITE_DB_GB.
const LIMITE_STORAGE_GB = Number(process.env.SUPABASE_LIMITE_STORAGE_GB || 1)
const LIMITE_DB_GB = Number(process.env.SUPABASE_LIMITE_DB_GB || 0.5)
const MAX_OBJETOS_LISTAGEM = 50000

function cliente(key: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url || !key) throw new Error('Supabase não configurado.')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

type UsoBucket = { bucket: string; arquivos: number; bytes: number }

async function usoPorListagem(admin: SupabaseClient): Promise<{ buckets: UsoBucket[]; parcial: boolean }> {
  const { data: buckets, error } = await admin.storage.listBuckets()
  if (error) throw new Error('Não foi possível listar os buckets: ' + error.message)
  const inicio = Date.now()
  let total = 0
  let parcial = false
  const resultado: UsoBucket[] = []

  for (const bucket of buckets || []) {
    const uso: UsoBucket = { bucket: bucket.name, arquivos: 0, bytes: 0 }
    const pastas = ['']
    while (pastas.length > 0) {
      if (total >= MAX_OBJETOS_LISTAGEM || Date.now() - inicio > 45000) { parcial = true; break }
      const pasta = pastas.shift() as string
      for (let offset = 0; ; offset += 1000) {
        const { data: itens, error: erroLista } = await admin.storage.from(bucket.name).list(pasta, { limit: 1000, offset })
        if (erroLista || !itens || itens.length === 0) break
        for (const item of itens) {
          const caminho = pasta ? pasta + '/' + item.name : item.name
          if (!item.id) { pastas.push(caminho); continue } // pasta
          uso.arquivos += 1
          uso.bytes += Number((item.metadata as any)?.size || 0)
          total += 1
        }
        if (itens.length < 1000) break
      }
    }
    resultado.push(uso)
    if (parcial) break
  }
  return { buckets: resultado.sort((a, b) => b.bytes - a.bytes), parcial }
}

export async function GET(req: NextRequest) {
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Faça login novamente.' }, { status: 401 })
    const auth = cliente(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '')
    const { data: { user }, error: erroAuth } = await auth.auth.getUser(token)
    if (erroAuth || !user) return NextResponse.json({ error: 'Sessão inválida.' }, { status: 401 })

    const admin = cliente(process.env.SUPABASE_SERVICE_ROLE_KEY || '')
    const { data: perfil, error: erroPerfil } = await admin.from('perfis')
      .select('tipo_acesso, ativo').eq('id', user.id).maybeSingle()
    if (erroPerfil || String(perfil?.tipo_acesso || '').trim().toUpperCase() !== 'ADMIN' || perfil?.ativo === false) {
      return NextResponse.json({ error: 'Apenas administradores.' }, { status: 403 })
    }

    let buckets: UsoBucket[] = []
    let dbBytes: number | null = null
    let fonte: 'sql' | 'listagem' = 'sql'
    let parcial = false

    const { data: rpc, error: erroRpc } = await admin.rpc('hc_uso_armazenamento')
    if (!erroRpc && rpc) {
      const dados: any = typeof rpc === 'string' ? JSON.parse(rpc) : rpc
      dbBytes = Number(dados?.db_bytes || 0)
      buckets = (dados?.buckets || []).map((b: any) => ({
        bucket: String(b.bucket), arquivos: Number(b.arquivos || 0), bytes: Number(b.bytes || 0),
      }))
    } else {
      fonte = 'listagem'
      const lista = await usoPorListagem(admin)
      buckets = lista.buckets
      parcial = lista.parcial
    }

    const storageBytes = buckets.reduce((soma, b) => soma + b.bytes, 0)
    return NextResponse.json({
      fonte,
      parcial,
      gerado_em: new Date().toISOString(),
      storage: { bytes: storageBytes, limite_bytes: LIMITE_STORAGE_GB * GB, buckets },
      banco: dbBytes === null ? null : { bytes: dbBytes, limite_bytes: LIMITE_DB_GB * GB },
    })
  } catch (error: any) {
    console.error('HC_ARMAZENAMENTO_SUPABASE_V1:', error)
    return NextResponse.json({ error: error?.message || 'Falha ao calcular o armazenamento.' }, { status: 500 })
  }
}
