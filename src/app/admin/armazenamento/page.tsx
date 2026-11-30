'use client'

// HC_ARMAZENAMENTO_SUPABASE_V2: aba própria "Controle de armazenamento" (saiu do Dashboard).
import ArmazenamentoSupabase from '@/components/ArmazenamentoSupabase'

export default function ArmazenamentoPage() {
  return (
    <main className="hc-dash min-h-screen bg-[#020817] p-5 text-white">
      <p className="text-xs font-black uppercase tracking-wider text-blue-400">Administração</p>
      <h1 className="mb-1 text-3xl font-black">Controle de armazenamento</h1>
      <p className="mb-5 text-sm text-slate-400">
        Uso dos arquivos (Storage) por bucket e do banco de dados do Supabase, comparado com a capacidade do plano.
      </p>
      <ArmazenamentoSupabase />
    </main>
  )
}
