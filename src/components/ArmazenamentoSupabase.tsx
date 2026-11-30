'use client'

// HC_ARMAZENAMENTO_SUPABASE_V1: card do Dashboard com o uso do Storage e do banco do Supabase.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

type Uso = {
  fonte: 'sql' | 'listagem'
  parcial: boolean
  gerado_em: string
  storage: { bytes: number; limite_bytes: number; buckets: { bucket: string; arquivos: number; bytes: number }[] }
  banco: { bytes: number; limite_bytes: number } | null
}

const CORES = ['#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#64748b']

function tamanho(bytes: number) {
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' GB'
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB'
  return (bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' KB'
}

function corPercentual(p: number) {
  if (p >= 90) return 'text-red-400'
  if (p >= 70) return 'text-amber-300'
  return 'text-emerald-300'
}

function Barra({ titulo, usado, limite, partes }: {
  titulo: string
  usado: number
  limite: number
  partes?: { nome: string; bytes: number; cor: string }[]
}) {
  const percentual = limite > 0 ? (usado / limite) * 100 : 0
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-bold text-slate-200">{titulo}</span>
        <span className="text-slate-400">
          {tamanho(usado)} de {tamanho(limite)} ·{' '}
          <b className={corPercentual(percentual)}>{percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</b>
          {' '}· livre {tamanho(Math.max(0, limite - usado))}
        </span>
      </div>
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-800">
        {partes && partes.length > 0 ? (
          partes.map((parte) => (
            <div
              key={parte.nome}
              title={`${parte.nome}: ${tamanho(parte.bytes)}`}
              style={{ width: `${Math.min(100, limite > 0 ? (parte.bytes / limite) * 100 : 0)}%`, background: parte.cor }}
            />
          ))
        ) : (
          <div style={{ width: `${Math.min(100, percentual)}%`, background: percentual >= 90 ? '#ef4444' : percentual >= 70 ? '#f59e0b' : '#10b981' }} />
        )}
      </div>
    </div>
  )
}

export default function ArmazenamentoSupabase() {
  const [uso, setUso] = useState<Uso | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  async function carregar() {
    setCarregando(true)
    setErro('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada.')
      const resposta = await fetch('/api/admin/armazenamento', {
        headers: { Authorization: 'Bearer ' + session.access_token },
        cache: 'no-store',
      })
      const dados = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(dados.error || 'Falha ao consultar o armazenamento.')
      setUso(dados)
    } catch (e: any) {
      setErro(e?.message || 'Falha ao consultar o armazenamento.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
  }, [])

  const partes = (uso?.storage.buckets || []).map((b, i) => ({ nome: b.bucket, bytes: b.bytes, cor: CORES[i % CORES.length] }))

  return (
    <section className="mb-4 rounded-xl border border-slate-800 bg-[#071225] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-black">Armazenamento Supabase</h2>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          {uso && <span>Atualizado {new Date(uso.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
          <button
            type="button"
            onClick={() => void carregar()}
            disabled={carregando}
            className="rounded-lg px-3 py-1 text-xs font-bold disabled:opacity-60"
          >
            {carregando ? 'Calculando...' : 'Atualizar'}
          </button>
        </div>
      </div>

      {erro && <p className="text-sm font-bold text-red-400">{erro}</p>}
      {!uso && !erro && <p className="text-sm text-slate-500">Calculando uso...</p>}

      {uso && (
        <div className="space-y-4">
          <Barra titulo="Arquivos (Storage)" usado={uso.storage.bytes} limite={uso.storage.limite_bytes} partes={partes} />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {uso.storage.buckets.map((b, i) => (
              <div key={b.bucket} className="flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-xs">
                <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: CORES[i % CORES.length] }} />
                <span className="font-bold text-slate-200">{b.bucket}</span>
                <span className="ml-auto text-slate-400">{tamanho(b.bytes)} · {b.arquivos.toLocaleString('pt-BR')} arq.</span>
              </div>
            ))}
          </div>

          {uso.banco ? (
            <Barra titulo="Banco de dados" usado={uso.banco.bytes} limite={uso.banco.limite_bytes} />
          ) : (
            <p className="text-xs text-slate-500">
              Tamanho do banco indisponível: rode no Supabase o SQL da função <code>hc_uso_armazenamento</code> para ver o banco e deixar a contagem mais rápida.
            </p>
          )}

          {uso.parcial && (
            <p className="text-xs font-bold text-amber-300">Contagem parcial (muitos arquivos). Instale a função SQL para o valor exato.</p>
          )}
          <p className="text-[11px] text-slate-500">
            Capacidade conforme o plano configurado (SUPABASE_LIMITE_STORAGE_GB / SUPABASE_LIMITE_DB_GB na Vercel). Verde até 70%, amarelo até 90%, vermelho acima.
          </p>
        </div>
      )}
    </section>
  )
}
