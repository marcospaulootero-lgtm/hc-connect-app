'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

export default function MinhasCotacoesPage() {
  const [usuario, setUsuario] = useState<any>(null)
  const [cotacoes, setCotacoes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('TODOS')
  const [filtroHistorico, setFiltroHistorico] = useState<'ATIVAS' | 'ARQUIVADAS' | 'EXCLUIDAS'>('ATIVAS') // HC_COTACOES_LIXEIRA_V1
  const [posicoesFila, setPosicoesFila] = useState<Record<string, { posicao: number; total: number }>>({})
  // HC_REVISOES_COTACOES_V1
  const [editandoCotacao, setEditandoCotacao] = useState<any>(null)
  const [camposRevisao, setCamposRevisao] = useState<Record<string, any>>({})
  const [volumesRevisao, setVolumesRevisao] = useState<any[]>([])
  const [salvandoRevisao, setSalvandoRevisao] = useState(false)


  useEffect(() => {
    carregarUsuario()
  }, [])

  async function carregarUsuario() {
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      window.location.replace('/')
      return
    }

    const { data: perfil, error } = await supabase
      .from('perfis')
      .select('*')
      .eq('id', user.id)
      .single()

    if (error || !perfil) {
      window.location.replace('/')
      return
    }

    if (perfil.tipo_acesso === 'admin') {
      window.location.href = '/admin'
      return
    }

    const usuarioLogado = {
      ...perfil,
      id: user.id,
      email: user.email,
    }

    setUsuario(usuarioLogado)
    carregarCotacoes(user.id)
  }

  async function carregarCotacoes(usuarioId: string) {
    setLoading(true)

    const { data, error } = await supabase
      .from('cotacoes')
      .select('*')
      .eq('usuario_id', usuarioId)
      .order('criado_em', { ascending: false })

    if (error) {
      console.log(error)
      setLoading(false)
      return
    }

    // HC_COTACAO_RASCUNHO_V1: rascunho do admin nunca aparece para o cliente.
    const lista = (data || []).filter((item: any) => String(item?.status || '').toUpperCase() !== 'RASCUNHO')
    setCotacoes(lista)

    const { data: filaData, error: filaError } = await supabase.rpc(
      'get_minhas_posicoes_fila_cotacoes'
    )

    if (filaError) {
      console.warn('Não foi possível carregar as posições da fila:', filaError)
      setPosicoesFila({})
    } else {
      setPosicoesFila(
        Object.fromEntries(
          (filaData || []).map((item: any) => [
            String(item.cotacao_id),
            {
              posicao: Number(item.posicao || 0),
              total: Number(item.total || 0),
            },
          ])
        )
      )
    }

    setLoading(false)
  }

  function corStatus(status: string) {
    if (status === 'AGUARDANDO ANÁLISE') return 'bg-yellow-400 text-black'
    if (status === 'EM ANÁLISE') return 'bg-blue-600 text-white'
    if (status === 'AGUARDANDO TRANSPORTADORA') return 'bg-purple-600 text-white'
    if (status === 'COTAÇÃO DISPONÍVEL') return 'bg-emerald-600 text-white'
    if (status === 'APROVADA') return 'bg-green-700 text-white'
    if (status === 'AUTORIZADA') return 'bg-green-700 text-white'
    if (status === 'RECUSADA') return 'bg-red-600 text-white'
    if (status === 'SEM RETORNO') return 'bg-orange-700 text-white'
    if (status === 'COTAÇÃO PERDIDA') return 'bg-rose-800 text-white'
    if (status === 'CONVERTIDA EM EMBARQUE') return 'bg-slate-700 text-white'

    return 'bg-slate-600 text-white'
  }

  function dataHoraBR(data?: string | null) {
    if (!data) return '-'
    return new Date(data).toLocaleString('pt-BR')
  }

  function dadosEmissorObjeto(item: any) {
    const dados = item?.dados_emissor

    if (dados && typeof dados === 'object' && !Array.isArray(dados)) {
      return dados
    }

    if (typeof dados === 'string') {
      try {
        const convertido = JSON.parse(dados)
        if (convertido && typeof convertido === 'object' && !Array.isArray(convertido)) {
          return convertido
        }
      } catch {}
    }

    return {}
  }

  function cotacaoArquivadaCliente(item: any) {
    return dadosEmissorObjeto(item)?.arquivada_cliente === true
  }

  function cotacaoExcluida(item: any) {
    return dadosEmissorObjeto(item)?.excluida === true
  }

  function transportadorasTexto(item: any) {
    if (Array.isArray(item.transportadoras_consulta)) {
      return item.transportadoras_consulta.join(', ')
    }

    if (typeof item.transportadoras_consulta === 'string') {
      try {
        const lista = JSON.parse(item.transportadoras_consulta)
        if (Array.isArray(lista)) return lista.join(', ')
      } catch {}
      return item.transportadoras_consulta
    }

    return '-'
  }

  // HC_REVISOES_COTACOES_V1: somente campos operacionais, sem valores de frete ou PDF.
  function iniciarRevisaoCliente(item: any) {
    const campos = ['referencia_cliente','exportador','importador','origem','destino','peso_real','peso_taxado','dimensoes','moeda','valor_mercadoria','descricao_mercadoria','observacoes']
    setCamposRevisao(Object.fromEntries(campos.map((campo) => [campo, String(item[campo] ?? '')])))
    setCamposRevisao((anterior) => ({...anterior, transportadoras_consulta: Array.isArray(item.transportadoras_consulta) ? item.transportadoras_consulta.join(', ') : String(item.transportadoras_consulta || '')}))
    setVolumesRevisao(Array.isArray(item.volumes) ? item.volumes.map((v: any) => ({...v})) : [])
    setEditandoCotacao(item)
  }

  async function enviarRevisaoCliente() {
    if (!editandoCotacao?.id || !usuario?.id || salvandoRevisao) return
    if (!confirm('Enviar os dados alterados para nova analise da HC? O PDF anterior ficara preservado no historico.')) return
    setSalvandoRevisao(true)
    try {
      const payload: Record<string, any> = {...camposRevisao,
        transportadoras_consulta: String(camposRevisao.transportadoras_consulta || '').split(',').map((n) => n.trim()).filter(Boolean),
        volumes: volumesRevisao,
      }
      for (const campo of ['peso_real','peso_taxado','valor_mercadoria']) {
        const valor = String(payload[campo] || '').trim()
        payload[campo] = valor ? Number(valor.replace(',', '.')) : null
        if (payload[campo] !== null && !Number.isFinite(payload[campo])) throw new Error('Valor invalido: ' + campo)
      }
      const {error} = await supabase.rpc('hc_cliente_revisar_cotacao', {
        p_cotacao_id: editandoCotacao.id, p_alteracoes: payload,
      })
      if (error) throw error
      setEditandoCotacao(null)
      await carregarCotacoes(usuario.id)
      alert('Alteracoes enviadas. A HC recebera a solicitacao para revisar a mesma cotacao.')
    } catch (error: any) {
      alert('Erro ao enviar alteracao: ' + (error?.message || String(error)))
    } finally { setSalvandoRevisao(false) }
  }

  async function atualizarStatusCotacao(id: string, status: string) {
    const confirmar = confirm(
      status === 'APROVADA'
        ? 'Confirmar aprovação desta cotação?'
        : 'Confirmar recusa desta cotação?'
    )

    if (!confirmar) return

    const { error } = await supabase
      .from('cotacoes')
      .update({
        status,
        autorizada: status === 'APROVADA',
        data_autorizacao:
          status === 'APROVADA'
            ? new Date().toISOString()
            : null,
      })
      .eq('id', id)

    if (error) {
      alert('Erro ao atualizar cotação')
      console.log(error)
      return
    }

    alert(
      status === 'APROVADA'
        ? 'Cotação aprovada com sucesso'
        : 'Cotação recusada'
    )

    carregarCotacoes(usuario.id)
  }

  async function alterarArquivamentoCliente(item: any, arquivar: boolean) {
    if (!usuario?.id) return

    const confirmar = confirm(
      arquivar
        ? 'Arquivar esta cotação? Ela continuará salva e poderá ser restaurada.'
        : 'Restaurar esta cotação para as ativas?'
    )
    if (!confirmar) return

    const dadosAtuais = dadosEmissorObjeto(item)

    const { error } = await supabase
      .from('cotacoes')
      .update({
        dados_emissor: {
          ...dadosAtuais,
          arquivada_cliente: arquivar,
          arquivada_cliente_em: arquivar ? new Date().toISOString() : null,
          arquivada_cliente_por: arquivar ? usuario.id : null,
        },
      })
      .eq('id', item.id)
      .eq('usuario_id', usuario.id)

    if (error) {
      alert('Erro ao alterar arquivamento')
      console.log(error)
      return
    }

    await carregarCotacoes(usuario.id)
  }

  async function excluirCotacao(item: any) {
    if (!usuario?.id) return

    const confirmar = confirm(
      'Mover esta cotação para Excluídas?\n\nEla continuará salva e poderá ser restaurada.'
    )
    if (!confirmar) return

    const dadosAtuais = dadosEmissorObjeto(item)

    const { error } = await supabase
      .from('cotacoes')
      .update({
        dados_emissor: {
          ...dadosAtuais,
          excluida: true,
          excluida_em: new Date().toISOString(),
          excluida_por: usuario.id,
          excluida_origem: 'CLIENTE',
        },
      })
      .eq('id', item.id)
      .eq('usuario_id', usuario.id)

    if (error) {
      alert('Erro ao excluir cotação')
      console.log(error)
      return
    }

    alert('Cotação movida para Excluídas')
    await carregarCotacoes(usuario.id)
  }

  async function restaurarCotacaoExcluida(item: any) {
    if (!usuario?.id) return

    const confirmar = confirm('Restaurar esta cotação?')
    if (!confirmar) return

    const dadosAtuais = dadosEmissorObjeto(item)

    const { error } = await supabase
      .from('cotacoes')
      .update({
        dados_emissor: {
          ...dadosAtuais,
          excluida: false,
          excluida_em: null,
          excluida_por: null,
          excluida_origem: null,
        },
      })
      .eq('id', item.id)
      .eq('usuario_id', usuario.id)

    if (error) {
      alert('Erro ao restaurar cotação')
      console.log(error)
      return
    }

    alert('Cotação restaurada')
    await carregarCotacoes(usuario.id)
  }

  const cotacoesFiltradas = useMemo(() => {
    return cotacoes.filter((item) => {
      const arquivada = cotacaoArquivadaCliente(item)
      const excluida = cotacaoExcluida(item)
      const texto = `
        ${item.exportador || ''}
        ${item.importador || ''}
        ${item.referencia_cliente || ''}
        ${item.cliente_final || ''}
        ${item.servico || ''}
        ${item.tipo_operacao || ''}
        ${item.origem || ''}
        ${item.destino || ''}
        ${item.status || ''}
      `.toLowerCase()

      const passaBusca = texto.includes(busca.toLowerCase())
      const passaStatus = filtroStatus === 'TODOS' || item.status === filtroStatus
      const passaHistorico =
        filtroHistorico === 'EXCLUIDAS'
          ? excluida
          : filtroHistorico === 'ARQUIVADAS'
            ? !excluida && arquivada
            : !excluida && !arquivada

      return passaBusca && passaStatus && passaHistorico
    })
  }, [cotacoes, busca, filtroStatus, filtroHistorico])

  const cotacoesAtivasCliente = cotacoes.filter(
    (c) => !cotacaoExcluida(c) && !cotacaoArquivadaCliente(c)
  )
  const totalArquivadas = cotacoes.filter(
    (c) => !cotacaoExcluida(c) && cotacaoArquivadaCliente(c)
  ).length
  const totalExcluidas = cotacoes.filter((c) => cotacaoExcluida(c)).length

  const totalAguardando = cotacoesAtivasCliente.filter((c) => c.status === 'AGUARDANDO ANÁLISE').length
  const totalAnalise = cotacoesAtivasCliente.filter((c) => c.status === 'EM ANÁLISE').length
  const totalDisponiveis = cotacoesAtivasCliente.filter((c) => c.status === 'COTAÇÃO DISPONÍVEL').length
  const totalAprovadas = cotacoesAtivasCliente.filter((c) => c.status === 'APROVADA' || c.status === 'AUTORIZADA').length
  const totalRecusadas = cotacoesAtivasCliente.filter((c) => c.status === 'RECUSADA').length

  return (
    <main className="min-h-screen bg-[#020817] text-white px-4 py-6 md:px-6 lg:px-8">
      <div className="w-full max-w-none mx-auto">
        <div className="mb-10 flex flex-col lg:flex-row justify-between items-start gap-6">
          <div>
            <h1 className="text-5xl font-black mb-2">
              Minhas cotações
            </h1>

            <p className="text-slate-400 text-lg">
              Acompanhe suas solicitações enviadas, respostas da HC e aprove ou recuse as cotações disponíveis.
            </p>
          </div>

          <div className="flex gap-3 flex-wrap">
            <a
              href="/cliente/cotacoes"
              className="bg-blue-600 hover:bg-blue-500 px-5 py-3 rounded-xl text-white font-bold"
            >
              Solicitar nova cotação
            </a>

            <a
              href="/cliente"
              className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl text-white font-bold"
            >
              Voltar ao portal
            </a>
          </div>
        </div>

        <section className="grid grid-cols-1 md:grid-cols-4 xl:grid-cols-8 gap-5 mb-8">
          <Card titulo="Ativas" valor={cotacoesAtivasCliente.length} detalhe="Solicitações" icone="📨" />
          <Card titulo="Aguardando" valor={totalAguardando} detalhe="Nova análise" icone="⏳" />
          <Card titulo="Em análise" valor={totalAnalise} detalhe="Em tratamento" icone="🔎" />
          <Card titulo="Disponíveis" valor={totalDisponiveis} detalhe="Resposta enviada" icone="📄" />
          <Card titulo="Aprovadas" valor={totalAprovadas} detalhe="Autorizadas" icone="✅" />
          <Card titulo="Recusadas" valor={totalRecusadas} detalhe="Não aprovadas" icone="❌" />
          <Card titulo="Arquivadas" valor={totalArquivadas} detalhe="Histórico organizado" icone="🗂️" />
          <Card titulo="Excluídas" valor={totalExcluidas} detalhe="Podem ser restauradas" icone="🗑️" />
        </section>

        <section className="card mb-8">
          <div className="flex flex-col lg:flex-row justify-between gap-5 mb-5">
            <div>
              <h2 className="text-2xl font-black">Filtros</h2>
              <p className="text-slate-400 text-sm">
                Busque por exportador, importador, referência, serviço, rota ou status.
              </p>
            </div>

            <button
              onClick={() => {
                setBusca('')
                setFiltroStatus('TODOS')
                setFiltroHistorico('ATIVAS')
              }}
              className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold h-fit"
            >
              Limpar filtros
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar cotação..."
            />

            <select value={filtroHistorico} onChange={(e) => setFiltroHistorico(e.target.value as 'ATIVAS' | 'ARQUIVADAS' | 'EXCLUIDAS')}>
              <option value="ATIVAS">Ativas</option>
              <option value="ARQUIVADAS">Arquivadas</option>
              <option value="EXCLUIDAS">Excluídas</option>
            </select>

            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
              <option value="TODOS">Todos os status</option>
              <option value="AGUARDANDO ANÁLISE">Aguardando análise</option>
              <option value="EM ANÁLISE">Em análise</option>
              <option value="AGUARDANDO TRANSPORTADORA">Aguardando transportadora</option>
              <option value="COTAÇÃO DISPONÍVEL">Cotação disponível</option>
              <option value="APROVADA">Aprovada</option>
              <option value="AUTORIZADA">Autorizada</option>
              <option value="RECUSADA">Recusada</option>
              <option value="SEM RETORNO">Sem retorno</option>
              <option value="COTAÇÃO PERDIDA">Cotação perdida</option>
              <option value="CONVERTIDA EM EMBARQUE">Convertida em embarque</option>
            </select>

            <div className="border border-blue-900 rounded-2xl bg-[#020817] px-5 py-3 text-slate-300 font-bold flex items-center">
              {cotacoesFiltradas.length} cotação(ões) encontrada(s)
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="text-2xl font-black mb-6">
            Acompanhamento das cotações
          </h2>

          {loading ? (
            <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
              Carregando cotações...
            </div>
          ) : cotacoesFiltradas.length === 0 ? (
            <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
              Nenhuma cotação encontrada.
            </div>
          ) : (
            <div className="space-y-5">
              {cotacoesFiltradas.map((item) => {
                const fila = posicoesFila[String(item.id)]
                const dadosGestao = dadosEmissorObjeto(item)
                const arquivadaCliente = cotacaoArquivadaCliente(item)
                const excluida = cotacaoExcluida(item)

                return (
                <article
                  key={item.id}
                  className="border border-blue-900 rounded-3xl p-6 bg-[#020817]"
                >
                  <div className="flex flex-col xl:flex-row justify-between gap-6">
                    <div className="flex-1">
                      <div className="flex flex-wrap gap-3 items-center mb-4">
                        <span className="bg-slate-800 px-3 py-2 rounded-xl text-sm font-black text-slate-300">
                          Solicitação
                        </span>

                        {fila && fila.posicao > 0 ? (
                          <span
                            className="rounded-xl border border-yellow-500/60 bg-yellow-500/15 px-3 py-2 text-sm font-black text-yellow-300"
                            title="Posição atual desta cotação na fila geral de espera"
                          >
                            Fila: #{fila.posicao} de {fila.total}
                          </span>
                        ) : null}

                        <span className={`px-3 py-2 rounded-xl text-xs font-black ${corStatus(item.status)}`}>
                          {item.status || 'AGUARDANDO ANÁLISE'}
                        </span>

                        {excluida ? (
                          <span className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-black text-red-300">
                            Excluída {dadosGestao.excluida_origem === 'ADMIN' ? 'pela HC' : 'por você'}
                            {dadosGestao.excluida_em ? ` • ${dataHoraBR(dadosGestao.excluida_em)}` : ''}
                          </span>
                        ) : arquivadaCliente ? (
                          <span className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-black text-amber-300">
                            Arquivada
                          </span>
                        ) : null}

                        <span className="text-slate-500 text-sm">
                          Enviada em {dataHoraBR(item.criado_em)}
                        </span>
                      </div>

                      <h3 className="text-2xl font-black text-blue-400 mb-4">
                        {item.servico || item.tipo_operacao || '-'}
                      </h3>

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <Info label="Exportador" valor={item.exportador || item.cliente_final || '-'} />
                        <Info label="Importador" valor={item.importador || '-'} />
                        <Info label="Referência" valor={item.referencia_cliente || '-'} />
                        <Info label="Transportadoras" valor={transportadorasTexto(item)} />
                        <Info label="Origem" valor={item.origem || '-'} />
                        <Info label="Destino" valor={item.destino || '-'} />
                        <Info label="Peso real" valor={item.peso_real ? `${item.peso_real} kg` : `${item.peso || '-'} kg`} />
                        <Info label="Peso taxado" valor={item.peso_taxado ? `${item.peso_taxado} kg` : `${item.peso || '-'} kg`} />
                        <Info label="Valor mercadoria" valor={`${item.moeda || ''} ${item.valor_mercadoria || '-'}`} />
                        <Info label="Referência HC" valor={item.referencia_hc || '-'} />
                      </div>

                      {item.observacoes && (
                        <div className="mt-5 border border-blue-900 rounded-2xl p-5 bg-[#071225]">
                          <p className="text-slate-400 font-bold mb-2">Observações</p>
                          <p className="text-slate-300 leading-7">{item.observacoes}</p>
                        </div>
                      )}
                    </div>

                    <div className="xl:w-[240px] flex flex-col gap-3">
                      {!arquivadaCliente && !excluida && !item.embarque_id && !['APROVADA','AUTORIZADA','CONVERTIDA EM EMBARQUE'].includes(String(item.status || '').toUpperCase()) && (
                        <button onClick={() => iniciarRevisaoCliente(item)} className="bg-indigo-600 hover:bg-indigo-500 px-5 py-3 rounded-xl font-bold">
                          ✎ Solicitar alteração
                        </button>
                      )}
                      {item.pdf_cotacao_url && item.status === 'COTAÇÃO DISPONÍVEL' ? (
                        <a
                          href={item.pdf_cotacao_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-green-600 hover:bg-green-500 px-5 py-3 rounded-xl text-white font-bold text-center"
                        >
                          Abrir PDF
                        </a>
                      ) : (
                        <span className="bg-slate-800 px-5 py-3 rounded-xl text-slate-400 font-bold text-center">
                          PDF indisponível
                        </span>
                      )}

                      {excluida ? (
                        <button
                          onClick={() => restaurarCotacaoExcluida(item)}
                          className="bg-emerald-700 hover:bg-emerald-600"
                        >
                          Restaurar
                        </button>
                      ) : (
                        <>
                          {!arquivadaCliente && item.status === 'COTAÇÃO DISPONÍVEL' && (
                            <>
                              <button
                                onClick={() => atualizarStatusCotacao(item.id, 'APROVADA')}
                                className="bg-green-700 hover:bg-green-600"
                              >
                                Aprovar
                              </button>

                              <button
                                onClick={() => atualizarStatusCotacao(item.id, 'RECUSADA')}
                                className="bg-red-600 hover:bg-red-500"
                              >
                                Recusar
                              </button>
                            </>
                          )}

                          <button
                            onClick={() => alterarArquivamentoCliente(item, !arquivadaCliente)}
                            className="bg-amber-700 hover:bg-amber-600"
                          >
                            {arquivadaCliente ? 'Restaurar arquivo' : 'Arquivar'}
                          </button>

                          <button
                            onClick={() => excluirCotacao(item)}
                            className="bg-red-800 hover:bg-red-700"
                          >
                            Mover para excluídas
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
      {editandoCotacao && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/80 px-4 py-8">
          <div className="mx-auto max-w-5xl rounded-3xl border border-blue-500 bg-[#071225] p-6 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div><h2 className="text-2xl font-black">Alterar cotação existente</h2>
                <p className="text-slate-400 text-sm">{editandoCotacao.referencia_hc || 'Cotação'} • A HC receberá as diferenças. Preços e PDFs anteriores serão preservados.</p></div>
              <button onClick={() => setEditandoCotacao(null)} disabled={salvandoRevisao} className="bg-slate-700 px-4 py-2 rounded-lg">Fechar</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {([
                ['referencia_cliente','Referência do cliente'], ['exportador','Exportador'],['importador','Importador'],
                ['origem','Origem'],['destino','Destino'],['peso_real','Peso real (kg)'],['peso_taxado','Peso taxado (kg)'],
                ['dimensoes','Dimensões'],['moeda','Moeda da mercadoria'],['valor_mercadoria','Valor da mercadoria'],
                ['descricao_mercadoria','Descrição da mercadoria'],['transportadoras_consulta','Transportadoras (separadas por vírgula)'],
                ['observacoes','Observações'],
              ] as [string,string][]).map(([campo,rotulo]) => (
                <label key={campo} className="flex flex-col gap-1 text-sm font-semibold text-slate-300">
                  {rotulo}
                  <input value={camposRevisao[campo] ?? ''} onChange={(e) => setCamposRevisao((v) => ({...v,[campo]:e.target.value}))}
                    className="rounded-lg border border-blue-900 bg-[#020817] p-3 text-white" />
                </label>
              ))}
            </div>
            <h3 className="font-black mt-6 mb-2">Volumes</h3>
            {volumesRevisao.map((v: any,index: number) => (
              <div key={index} className="flex flex-wrap gap-2 mb-2 items-end">
                {(['quantidade','comprimento_cm','largura_cm','altura_cm','peso_kg'] as const).map((campo) => (
                  <label key={campo} className="flex-1 min-w-[100px] text-xs text-slate-300">{campo.replace('_cm',' (cm)').replace('peso_kg','Peso (kg)')}
                    <input className="block w-full mt-1 rounded-lg border border-blue-900 bg-[#020817] p-2 text-white"
                      value={v[campo] ?? ''} onChange={(e) => setVolumesRevisao((lista) => lista.map((x,i) => i===index?{...x,[campo]:e.target.value}:x))} />
                  </label>
                ))}
                <button onClick={() => setVolumesRevisao((lista) => lista.filter((_,i)=>i!==index))} className="bg-red-900 rounded-lg px-3 py-2">Remover</button>
              </div>
            ))}
            <button onClick={() => setVolumesRevisao((v)=>[...v,{quantidade:'1',comprimento_cm:'',largura_cm:'',altura_cm:'',peso_kg:''}])}
              className="bg-slate-700 rounded-lg px-4 py-2 mt-2">+ Volume</button>
            <div className="mt-6 flex justify-end gap-3">
              <button disabled={salvandoRevisao} onClick={() => setEditandoCotacao(null)} className="bg-slate-700 rounded-xl px-6 py-3">Cancelar</button>
              <button disabled={salvandoRevisao} onClick={enviarRevisaoCliente} className="bg-blue-600 rounded-xl px-6 py-3 font-black disabled:opacity-60">
                {salvandoRevisao ? 'Enviando...' : 'Enviar alteração à HC'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function Card({ titulo, valor, detalhe, icone }: any) {
  return (
    <div className="border border-blue-900 rounded-3xl bg-[#071225] p-5">
      <div className="flex justify-between items-start gap-4">
        <div>
          <p className="text-slate-300 font-bold">{titulo}</p>
          <h2 className="text-4xl font-black mt-4 text-white">{valor}</h2>
          <p className="text-slate-400 mt-2 text-sm">{detalhe}</p>
        </div>

        <div className="text-3xl">{icone}</div>
      </div>
    </div>
  )
}

function Info({ label, valor }: any) {
  return (
    <div className="border border-blue-900 bg-[#071225] rounded-2xl p-4">
      <p className="text-slate-500 text-sm mb-2">{label}</p>
      <p className="font-bold break-words">{valor || '-'}</p>
    </div>
  )
}
