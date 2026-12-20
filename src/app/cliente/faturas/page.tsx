'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { ehFaturaLoteCourier, itensLoteCourier, rotuloAwbsLote } from '@/lib/faturamentoLoteCourier'

async function registrarVisualizacaoFatura(
  faturaId?: string | null
) {
  const id = String(
    faturaId || ''
  ).trim()

  if (!id) return

  const { error } =
    await supabase.rpc(
      'registrar_visualizacao_fatura',
      {
        p_fatura_id: id,
      }
    )

  if (error) {
    console.log(
      'ERRO REGISTRAR VISUALIZACAO DA FATURA:',
      error
    )
  }
}

type FiltroArquivamento = 'ATIVAS' | 'ARQUIVADAS'

export default function FaturasClientePage() {
  const [faturas, setFaturas] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  const [usuarioId, setUsuarioId] = useState('')
  const [filtroArquivamento, setFiltroArquivamento] = useState<FiltroArquivamento>('ATIVAS')
  const [arquivoSelecionado, setArquivoSelecionado] = useState<Record<string, File | null>>({})
  const [enviando, setEnviando] = useState<Record<string, boolean>>({})
  const [arquivando, setArquivando] = useState<Record<string, boolean>>({})
  const [removendoComprovante, setRemovendoComprovante] = useState<Record<string, boolean>>({}) // HC_EXCLUSAO_SEGURA_V1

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

    setUsuarioId(user.id)
    carregarFaturas(user.id)
  }

  async function carregarFaturas(usuarioId: string) {
    setLoading(true)

    const { data: diretos } = await supabase
      .from('embarques')
      .select('id')
      .eq('usuario_id', usuarioId)

    const { data: vinculos } = await supabase
      .from('embarque_clientes')
      .select('embarque_id')
      .eq('cliente_id', usuarioId)

    const idsDiretos = (diretos || []).map((e) => e.id)
    const idsVinculados = (vinculos || []).map((v) => v.embarque_id)
    const ids = Array.from(new Set([...idsDiretos, ...idsVinculados]))

    const { data: vinculosFaturas, error: erroVinculosFaturas } = await supabase
      .from('fatura_clientes')
      .select('fatura_id')
      .eq('cliente_id', usuarioId)

    if (erroVinculosFaturas) {
      console.log('ERRO VÍNCULOS DE FATURAS:', erroVinculosFaturas)
    }

    const idsFaturasVinculadas = Array.from(
      new Set((vinculosFaturas || []).map((item: any) => item.fatura_id).filter(Boolean))
    )

    const filtroFaturas = [
      ids.length > 0 ? `embarque_id.in.(${ids.join(',')})` : '',
      `and(usuario_id.eq.${usuarioId},embarque_id.is.null)`,
      idsFaturasVinculadas.length > 0 ? `id.in.(${idsFaturasVinculadas.join(',')})` : '',
    ].filter(Boolean).join(',')

    const { data: arquivadasData, error: erroArquivadas } = await supabase
      .from('faturas_arquivadas_clientes')
      .select('fatura_id, arquivado_em')
      .eq('cliente_id', usuarioId)

    if (erroArquivadas) {
      console.log('ERRO FATURAS ARQUIVADAS:', erroArquivadas)
    }

    const mapaArquivadas = new Map(
      (arquivadasData || []).map((item: any) => [item.fatura_id, item.arquivado_em])
    )

    const { data, error } = await supabase
      .from('faturas')
      .select(`
        id,
        embarque_id,
        usuario_id,
        numero_fatura,
        valor_total,
        vencimento,
        dados_cliente_faturamento,
        itens_fatura,
        arquivo_pdf,
        recibo_pdf,
        recibo_nome,
        comprovante_pagamento,
        data_comprovante,
        status_pagamento,
        data_pagamento,
        valor_pago,
        observacao_pagamento,
        criado_em,
        visivel_cliente,
        tipo_fatura,
        fatura_complementar,
        embarques (
          id,
          awb,
          cliente_final,
          exportador,
          importador,
          transportadora,
          status_operacional
        )
      `)
      .or(filtroFaturas)
      .eq('visivel_cliente', true)
      .order('criado_em', { ascending: false })

    if (error) {
      console.log('ERRO FATURAS:', error)
    }

    const idsFaturas = ((data as any[]) || []).map((fatura) => fatura.id).filter(Boolean)
    const idsEmbarquesFaturas = ((data as any[]) || []).map((fatura) => fatura.embarque_id).filter(Boolean)

    let arquivosPorFatura = new Map<string, any[]>()
    let arquivosPorEmbarque = new Map<string, any[]>()

    const anexosExtras: any[] = []

    if (idsFaturas.length > 0) {
      const { data: arquivosPorIdFatura, error: erroPorIdFatura } = await supabase
        .from('fatura_arquivos')
        .select('id, fatura_id, embarque_id, tipo, nome, url, criado_em')
        .in('fatura_id', idsFaturas)
        .order('criado_em', { ascending: false })

      if (erroPorIdFatura) {
        console.log('ERRO ANEXOS POR FATURA:', erroPorIdFatura)
      }

      anexosExtras.push(...((arquivosPorIdFatura || []) as any[]))
    }

    if (idsEmbarquesFaturas.length > 0) {
      const { data: arquivosPorEmbarqueData, error: erroPorEmbarque } = await supabase
        .from('fatura_arquivos')
        .select('id, fatura_id, embarque_id, tipo, nome, url, criado_em')
        .in('embarque_id', idsEmbarquesFaturas)
        .order('criado_em', { ascending: false })

      if (erroPorEmbarque) {
        console.log('ERRO ANEXOS POR EMBARQUE:', erroPorEmbarque)
      }

      anexosExtras.push(...((arquivosPorEmbarqueData || []) as any[]))
    }

    const anexosUnicos = new Map<string, any>()

    for (const arquivo of anexosExtras) {
      if (!arquivo?.url) continue
      if (!arquivo?.url) continue

      anexosUnicos.set(arquivo.id || arquivo.url, arquivo)
    }

    for (const arquivo of Array.from(anexosUnicos.values())) {
      if (arquivo.fatura_id) {
        const lista = arquivosPorFatura.get(arquivo.fatura_id) || []
        lista.push(arquivo)
        arquivosPorFatura.set(arquivo.fatura_id, lista)
      }

      if (arquivo.embarque_id) {
        const lista = arquivosPorEmbarque.get(arquivo.embarque_id) || []
        lista.push(arquivo)
        arquivosPorEmbarque.set(arquivo.embarque_id, lista)
      }
    }

    const faturasComArquivamento = (data || []).map((fatura: any) => ({
      ...fatura,
      arquivada_cliente: mapaArquivadas.has(fatura.id),
      arquivado_em: mapaArquivadas.get(fatura.id) || null,
      arquivos_complementares: [
        ...(arquivosPorFatura.get(fatura.id) || []),
        ...(arquivosPorEmbarque.get(fatura.embarque_id) || []),
      ].filter((arquivo, index, lista) =>
        lista.findIndex((item) => (item.id || item.url) === (arquivo.id || arquivo.url)) === index
      ),
    }))

    setFaturas(agruparFaturasClientePorEmbarque(faturasComArquivamento))
    setLoading(false)
  }

  // HC_EXCLUSAO_SEGURA_V1: API verifica login, vinculo, status e documento corrente.
  async function removerComprovantePendente(fatura: any) {
    if (!fatura?.id || !usuarioId) return
    if (!confirm('Remover o comprovante enviado por engano? A fatura e os dados financeiros serão preservados.')) return
    setRemovendoComprovante((prev) => ({ ...prev, [fatura.id]: true }))
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Entre novamente no portal.')
      const resposta = await fetch('/api/comprovantes/remover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ fatura_id: fatura.id, comprovante_url: fatura.comprovante_pagamento }),
      })
      const resultado = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(resultado.error || 'Não foi possível remover o comprovante.')
      alert('Comprovante removido. Você pode enviar o documento correto.')
      await carregarFaturas(usuarioId)
    } catch (error: any) {
      alert(error?.message || 'Erro ao remover comprovante.')
    } finally {
      setRemovendoComprovante((prev) => ({ ...prev, [fatura.id]: false }))
    }
  }

  async function enviarComprovante(fatura: any) {
    const arquivo = arquivoSelecionado[fatura.id]

    if (!arquivo) {
      alert('Selecione o comprovante de pagamento.')
      return
    }

    const tiposPermitidos = ['application/pdf', 'image/jpeg', 'image/png']

    if (!tiposPermitidos.includes(arquivo.type)) {
      alert('Envie apenas PDF, JPG ou PNG.')
      return
    }

    setEnviando((prev) => ({ ...prev, [fatura.id]: true }))

    const extensao = arquivo.name.split('.').pop()
    const nomeArquivo = `comprovantes/${fatura.id}/${Date.now()}-${Math.random()
      .toString(36)
      .substring(2)}.${extensao}`

    const { error: uploadError } = await supabase.storage
      .from('documentos')
      .upload(nomeArquivo, arquivo, {
        cacheControl: '3600',
        upsert: true,
      })

    if (uploadError) {
      console.log('ERRO UPLOAD COMPROVANTE:', uploadError)
      alert('Erro ao enviar comprovante.')
      setEnviando((prev) => ({ ...prev, [fatura.id]: false }))
      return
    }

    const { data: publicUrl } = supabase.storage
      .from('documentos')
      .getPublicUrl(nomeArquivo)

    const { error: updateError } = await supabase
      .from('faturas')
      .update({
        comprovante_pagamento: publicUrl.publicUrl,
        data_comprovante: new Date().toISOString(),
        status_pagamento: 'COMPROVANTE ENVIADO',
        observacao_pagamento: null,
      })
      .eq('id', fatura.id)

    if (updateError) {
      console.log('ERRO SALVAR COMPROVANTE:', updateError)
      alert('Comprovante enviado, mas houve erro ao salvar na fatura.')
      setEnviando((prev) => ({ ...prev, [fatura.id]: false }))
      return
    }

    // HC_AUTO_COMPROVANTE_V1
    let mensagemComprovante =
      'Comprovante enviado com sucesso. A validação automática ficará pendente se a leitura não for conclusiva.'

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session?.access_token) {
        const respostaAnalise = await fetch('/api/comprovantes/analisar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ fatura_id: fatura.id }),
        })

        const analise = await respostaAnalise.json().catch(() => null)

        if (respostaAnalise.ok && analise?.status === 'APROVADO') {
          mensagemComprovante =
            analise?.mensagem ||
            'Comprovante validado e recibo emitido automaticamente.'
        } else if (
          respostaAnalise.ok &&
          analise?.status === 'JA_PROCESSADO'
        ) {
          mensagemComprovante =
            analise?.mensagem ||
            'O pagamento desta fatura já estava registrado.'
        } else if (
          respostaAnalise.ok &&
          analise?.status === 'REVISAO'
        ) {
          mensagemComprovante =
            `Comprovante enviado. Conferência manual necessária: ${analise?.mensagem || 'a leitura automática não foi conclusiva.'}`
        } else if (!respostaAnalise.ok) {
          console.warn('Validação automática indisponível:', analise)
        }
      }
    } catch (error) {
      console.warn(
        'Comprovante salvo, mas a validação automática não pôde ser concluída:',
        error
      )
    }

    alert(mensagemComprovante)
    setArquivoSelecionado((prev) => ({ ...prev, [fatura.id]: null }))
    await carregarFaturas(usuarioId)

    setEnviando((prev) => ({ ...prev, [fatura.id]: false }))
  }

  async function arquivarFatura(fatura: any) {
    if (!usuarioId) return

    const confirmar = confirm(
      'Deseja arquivar esta fatura? Ela sairá da lista principal, mas continuará disponível em Arquivadas.'
    )

    if (!confirmar) return

    setArquivando((prev) => ({ ...prev, [fatura.id]: true }))

    const { error } = await supabase
      .from('faturas_arquivadas_clientes')
      .upsert(
        {
          fatura_id: fatura.id,
          cliente_id: usuarioId,
        },
        { onConflict: 'fatura_id,cliente_id' }
      )

    if (error) {
      console.log('ERRO ARQUIVAR FATURA:', error)
      alert(`Erro ao arquivar fatura: ${error.message}`)
      setArquivando((prev) => ({ ...prev, [fatura.id]: false }))
      return
    }

    await carregarFaturas(usuarioId)
    setArquivando((prev) => ({ ...prev, [fatura.id]: false }))
  }

  async function restaurarFatura(fatura: any) {
    if (!usuarioId) return

    const confirmar = confirm('Deseja restaurar esta fatura para a lista principal?')
    if (!confirmar) return

    setArquivando((prev) => ({ ...prev, [fatura.id]: true }))

    const { error } = await supabase
      .from('faturas_arquivadas_clientes')
      .delete()
      .eq('fatura_id', fatura.id)
      .eq('cliente_id', usuarioId)

    if (error) {
      console.log('ERRO RESTAURAR FATURA:', error)
      alert(`Erro ao restaurar fatura: ${error.message}`)
      setArquivando((prev) => ({ ...prev, [fatura.id]: false }))
      return
    }

    await carregarFaturas(usuarioId)
    setArquivando((prev) => ({ ...prev, [fatura.id]: false }))
  }

  function dadosEmbarque(fatura: any) {
    if (ehFaturaLoteCourier(fatura)) return { awb: rotuloAwbsLote(fatura), cliente_final: fatura.dados_cliente_faturamento?.nome, transportadora: Array.from(new Set(itensLoteCourier(fatura).map(i => i.transportadora).filter(Boolean))).join(', ') }
    if (Array.isArray(fatura.embarques)) return fatura.embarques[0] || {}
    return fatura.embarques || {}
  }

  function dataBR(data?: string | null) {
    if (!data) return '-'
    return new Date(data).toLocaleDateString('pt-BR')
  }

  function dataHoraBR(data?: string | null) {
    if (!data) return '-'
    return new Date(data).toLocaleString('pt-BR')
  }

  function arquivosComplementaresDaFatura(fatura: any) {
    return (fatura?.arquivos_complementares || []).filter((arquivo: any) => arquivo?.url)
  }

  function nomeDocumentoFaturaCliente(documento: any) {
    const texto = String(
      String(documento?.tipo || '') + ' ' + String(documento?.nome || '') + ' ' + String(documento?.label || '')
    )
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    const ehBoleto = texto.includes('BOLETO')
    const ehComplementar = texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTOS')

    if (ehBoleto && ehComplementar) return 'Boleto complementar'
    if (ehComplementar) return 'Fatura complementar'
    if (ehBoleto) return 'Boleto'
    if (texto.includes('RECIBO')) return 'Recibo'
    if (texto.includes('COMPROVANTE')) return 'Comprovante'
    if (texto.includes('FATURA')) return 'Fatura'

    return documento?.nome || documento?.label || 'Documento'
  }

  function documentosDaFaturaCliente(fatura: any) {
    const documentos: any[] = []

    if (fatura?.arquivo_pdf) {
      documentos.push({
        id: String(fatura.id || '') + '-fatura-principal',
        label: 'Fatura',
        url: fatura.arquivo_pdf,
        tipo: 'FATURA',
      })
    }

    for (const arquivo of arquivosComplementaresDaFatura(fatura)) {
      if (!arquivo?.url) continue

      documentos.push({
        id: arquivo.id || arquivo.url,
        label: nomeDocumentoFaturaCliente(arquivo),
        url: arquivo.url,
        tipo: arquivo.tipo || arquivo.nome || 'ANEXO',
      })
    }

    if (fatura?.recibo_pdf) {
      documentos.push({
        id: String(fatura.id || '') + '-recibo',
        label: 'Recibo',
        url: fatura.recibo_pdf,
        tipo: 'RECIBO',
      })
    }

    if (fatura?.comprovante_pagamento) {
      documentos.push({
        id: String(fatura.id || '') + '-comprovante',
        label: 'Comprovante',
        url: fatura.comprovante_pagamento,
        tipo: 'COMPROVANTE',
      })
    }

    const mapa = new Map<string, any>()

    for (const documento of documentos) {
      if (!documento.url) continue
      mapa.set(documento.url, documento)
    }

    return Array.from(mapa.values())
  }

  function ehFaturaComplementarRegistro(fatura: any) {
    const texto = String(
      String(fatura?.tipo_fatura || '') + ' ' + String(fatura?.numero_fatura || '') + ' ' + String(fatura?.observacao_pagamento || '')
    )
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    return (
      fatura?.fatura_complementar === true ||
      texto.includes('COMPLEMENTAR') ||
      texto.includes('IMPOSTOS')
    )
  }

  function textoNormalizadoDocumento(documento: any) {
    return String(
      String(documento?.tipo || '') + ' ' + String(documento?.nome || '') + ' ' + String(documento?.label || '')
    )
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  }

  function ehCobrancaComplementarDocumento(documento: any) {
    const texto = textoNormalizadoDocumento(documento)
    const ehComplementar = texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTOS')
    const ehCobranca = texto.includes('BOLETO') || texto.includes('FATURA')
    const ehRecibo = texto.includes('RECIBO')
    const ehComprovante = texto.includes('COMPROVANTE')

    return ehComplementar && ehCobranca && !ehRecibo && !ehComprovante
  }

  function ehReciboDocumento(documento: any) {
    return textoNormalizadoDocumento(documento).includes('RECIBO')
  }

  function timestampValido(data?: string | null) {
    if (!data) return 0
    const valor = new Date(data).getTime()
    return Number.isFinite(valor) ? valor : 0
  }

  function agruparFaturasClientePorEmbarque(lista: any[]) {
    const grupos = new Map<string, any[]>()

    for (const fatura of lista || []) {
      const emb = dadosEmbarque(fatura)
      const chave = String(fatura?.embarque_id || emb?.id || emb?.awb || fatura?.id || '')

      if (!chave) continue

      const atual = grupos.get(chave) || []
      atual.push(fatura)
      grupos.set(chave, atual)
    }

    const resultado: any[] = []

    for (const [, grupo] of grupos) {
      const principal =
        grupo.find((fatura) => !ehFaturaComplementarRegistro(fatura)) ||
        grupo[0]

      const base = { ...principal }

      const todosArquivosExtras: any[] = []

      for (const fatura of grupo) {
        for (const arquivo of fatura?.arquivos_complementares || []) {
          if (arquivo?.url) todosArquivosExtras.push(arquivo)
        }

        if (fatura.id !== base.id && fatura.arquivo_pdf) {
          todosArquivosExtras.push({
            id: 'fatura-extra-' + fatura.id,
            fatura_id: fatura.id,
            embarque_id: fatura.embarque_id,
            tipo: ehFaturaComplementarRegistro(fatura)
              ? 'FATURA_COMPLEMENTAR_IMPOSTOS'
              : 'FATURA_EXTRA',
            nome: ehFaturaComplementarRegistro(fatura)
              ? 'Documentos complementares'
              : 'Fatura adicional',
            url: fatura.arquivo_pdf,
            criado_em: fatura.criado_em,
          })
        }
      }

      const faturaComRecibo = grupo.find((fatura) => fatura.recibo_pdf)
      const faturaComComprovante = grupo.find((fatura) => fatura.comprovante_pagamento)
      const faturasPagas = grupo.filter((fatura) => {
        const status = String(fatura.status_pagamento || '').toUpperCase()
        return status.includes('PAGO') || status.includes('CONFIRMADO')
      })

      base.recibo_pdf = faturaComRecibo?.recibo_pdf || base.recibo_pdf
      base.recibo_nome = faturaComRecibo?.recibo_nome || base.recibo_nome
      base.data_pagamento = faturaComRecibo?.data_pagamento || base.data_pagamento
      base.comprovante_pagamento = faturaComComprovante?.comprovante_pagamento || base.comprovante_pagamento
      base.data_comprovante = faturaComComprovante?.data_comprovante || base.data_comprovante

      const mapaArquivos = new Map<string, any>()

      for (const arquivo of todosArquivosExtras) {
        if (!arquivo?.url) continue
        mapaArquivos.set(arquivo.url, arquivo)
      }

      const arquivosUnicos = Array.from(mapaArquivos.values())
      const cobrancasComplementares = arquivosUnicos
        .filter((arquivo) => ehCobrancaComplementarDocumento(arquivo))
        .sort((a, b) => timestampValido(b?.criado_em) - timestampValido(a?.criado_em))

      const recibosAnexados = arquivosUnicos
        .filter((arquivo) => ehReciboDocumento(arquivo))
        .sort((a, b) => timestampValido(b?.criado_em) - timestampValido(a?.criado_em))

      const ultimoPagamentoEm = Math.max(
        ...grupo.map((fatura) => timestampValido(fatura?.data_pagamento)),
        ...recibosAnexados.map((arquivo) => timestampValido(arquivo?.criado_em)),
        0
      )

      const ultimaCobrancaComplementar = cobrancasComplementares[0] || null
      const ultimaCobrancaComplementarEm = timestampValido(ultimaCobrancaComplementar?.criado_em)
      const pagamentoReabertoPorComplementar =
        !!ultimaCobrancaComplementar &&
        ultimaCobrancaComplementarEm > 0 &&
        ultimaCobrancaComplementarEm > ultimoPagamentoEm

      if (pagamentoReabertoPorComplementar) {
        base.status_pagamento = 'AGUARDANDO PAGAMENTO'
        base.pagamento_reaberto_por_complementar = true
        base.documento_pendente_label = nomeDocumentoFaturaCliente(ultimaCobrancaComplementar)
        base.documento_pendente_criado_em = ultimaCobrancaComplementar.criado_em || null
      } else if (faturasPagas.length === grupo.length && grupo.length > 0) {
        base.status_pagamento = 'PAGAMENTO CONFIRMADO'
        base.pagamento_reaberto_por_complementar = false
      } else {
        const faturaPendente = grupo.find((fatura) => {
          const status = String(fatura.status_pagamento || '').toUpperCase()
          return !status.includes('PAGO') && !status.includes('CONFIRMADO')
        })

        base.status_pagamento =
          faturaPendente?.status_pagamento ||
          (faturasPagas.length > 0 ? 'AGUARDANDO PAGAMENTO' : base.status_pagamento)
        base.pagamento_reaberto_por_complementar = false
      }

      base.arquivos_complementares = arquivosUnicos
      base.faturas_agrupadas = grupo

      resultado.push(base)
    }

    return resultado
  }

  const faturasFiltradas = useMemo(() => {
    return faturas.filter((fatura) => {
      const emb = dadosEmbarque(fatura)

      if (filtroArquivamento === 'ATIVAS' && fatura.arquivada_cliente) return false
      if (filtroArquivamento === 'ARQUIVADAS' && !fatura.arquivada_cliente) return false

      const texto = `
        ${emb.awb || ''}
        ${fatura.numero_fatura || ''}
        ${emb.cliente_final || ''}
        ${emb.exportador || ''}
        ${emb.importador || ''}
        ${emb.transportadora || ''}
        ${emb.status_operacional || ''}
        ${fatura.status_pagamento || ''}
      `.toLowerCase()

      return texto.includes(busca.toLowerCase())
    })
  }, [faturas, busca, filtroArquivamento])

  const faturasAtivas = faturas.filter((f) => !f.arquivada_cliente)
  const faturasArquivadas = faturas.filter((f) => f.arquivada_cliente)

  const totalFaturas = faturasAtivas.length
  const totalRecibos = faturasAtivas.filter((f) => f.recibo_pdf).length
  const totalSemRecibo = faturasAtivas.filter((f) => !f.recibo_pdf).length
  const totalComprovantes = faturasAtivas.filter((f) => f.comprovante_pagamento).length
  const totalArquivadas = faturasArquivadas.length

  return (
    <main className="min-h-screen bg-[#020817] text-white px-4 py-6 md:px-6 lg:px-8">
      <div className="w-full max-w-none mx-auto">
        <div className="mb-8 flex flex-col lg:flex-row justify-between gap-6">
          <div>
            <p className="text-blue-400 font-bold mb-2">Documentos</p>
            <h1 className="text-5xl font-black mb-2">Faturas e recibos</h1>
            <p className="text-slate-400 text-lg">
              Consulte os PDFs liberados pela HC, envie comprovantes e arquive faturas já conferidas.
            </p>
          </div>

          <a
            href="/cliente"
            className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl text-white font-bold h-fit"
          >
            Voltar ao portal
          </a>
        </div>

        <section className="grid grid-cols-1 md:grid-cols-5 gap-5 mb-8">
          <Card titulo="Faturas ativas" valor={totalFaturas} detalhe="Na lista principal" icone="📄" />
          <Card titulo="Recibos disponíveis" valor={totalRecibos} detalhe="PDFs liberados" icone="🧾" />
          <Card titulo="Comprovantes enviados" valor={totalComprovantes} detalhe="Pagamentos informados" icone="📎" />
          <Card titulo="Aguardando recibo" valor={totalSemRecibo} detalhe="Documento ainda não anexado" icone="⏳" />
          <Card titulo="Arquivadas" valor={totalArquivadas} detalhe="Faturas ocultadas" icone="🗂️" />
        </section>

        <section className="border border-blue-900 rounded-3xl bg-[#071225] p-7">
          <div className="flex flex-col lg:flex-row justify-between gap-5 mb-7">
            <div>
              <h2 className="text-2xl font-black">Documentos de faturamento</h2>
              <p className="text-slate-400 text-sm">
                Baixe sua fatura, consulte o recibo, envie o comprovante e arquive documentos já tratados.
              </p>
            </div>

            <div className="flex flex-col md:flex-row gap-3 lg:min-w-[620px]">
              <div className="flex bg-[#020817] border border-blue-900 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setFiltroArquivamento('ATIVAS')}
                  className={`px-4 py-2 rounded-lg font-black text-sm ${
                    filtroArquivamento === 'ATIVAS'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Ativas ({totalFaturas})
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroArquivamento('ARQUIVADAS')}
                  className={`px-4 py-2 rounded-lg font-black text-sm ${
                    filtroArquivamento === 'ARQUIVADAS'
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Arquivadas ({totalArquivadas})
                </button>
              </div>

              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por AWB, cliente, transportadora..."
                className="flex-1"
              />
            </div>
          </div>

          {loading ? (
            <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
              Carregando documentos...
            </div>
          ) : faturasFiltradas.length === 0 ? (
            <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
              {filtroArquivamento === 'ATIVAS'
                ? 'Nenhuma fatura ativa disponível.'
                : 'Nenhuma fatura arquivada.'}
            </div>
          ) : (
            <div className="space-y-5">
              {faturasFiltradas.map((fatura) => {
                const embarque = dadosEmbarque(fatura)
                const jaEnviado = !!fatura.comprovante_pagamento
                const statusPagamentoOriginal = String(fatura.status_pagamento || '')
                  .trim()
                  .toUpperCase()
                const pagamentoReabertoPorComplementar =
                  fatura.pagamento_reaberto_por_complementar === true
                const pagamentoConfirmado =
                  !pagamentoReabertoPorComplementar &&
                  (statusPagamentoOriginal.includes('PAGO') ||
                    statusPagamentoOriginal.includes('CONFIRMADO'))
                const comprovanteEnviado =
                  statusPagamentoOriginal.includes('COMPROVANTE') &&
                  statusPagamentoOriginal.includes('ENVIADO')
                const statusPagamento = pagamentoConfirmado
                  ? 'PAGAMENTO CONFIRMADO'
                  : comprovanteEnviado
                    ? 'COMPROVANTE ENVIADO'
                    : statusPagamentoOriginal || 'AGUARDANDO PAGAMENTO'
                const pagamentoEmAberto = !pagamentoConfirmado
                const arquivada = !!fatura.arquivada_cliente

                return (
                  <article
                    key={fatura.id}
                    className="border border-blue-900 rounded-3xl bg-[#020817] p-6"
                  >
                    <div className="flex flex-col xl:flex-row justify-between gap-6">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-3 mb-4">
                          <h3 className="text-3xl font-black text-blue-400">
                            {ehFaturaLoteCourier(fatura) ? 'Fatura consolidada ' + (fatura.numero_fatura || '') : 'AWB ' + (embarque?.awb || '-')}
                          </h3>

                          <StatusDocumento
                            temRecibo={!!fatura.recibo_pdf}
                            pagamentoConfirmado={pagamentoConfirmado}
                          />
                          <StatusPagamento status={statusPagamento} />

                          {arquivada && (
                            <span className="bg-purple-600/20 text-purple-300 border border-purple-500 px-3 py-1 rounded-full text-xs font-black">
                              🗂️ Arquivada
                            </span>
                          )}
                        </div>

                        {pagamentoEmAberto && (
                          <div
                            className={`mb-5 rounded-2xl border p-4 ${
                              comprovanteEnviado
                                ? 'border-yellow-500 bg-yellow-500/10'
                                : 'border-red-500 bg-red-500/10'
                            }`}
                          >
                            <p
                              className={`text-base font-black ${
                                comprovanteEnviado ? 'text-yellow-300' : 'text-red-300'
                              }`}
                            >
                              {comprovanteEnviado
                                ? '⏳ COMPROVANTE ENVIADO — AGUARDANDO CONFIRMAÇÃO'
                                : '⚠️ PAGAMENTO EM ABERTO'}
                            </p>
                            <p className="mt-1 text-sm font-semibold text-slate-200">
                              {pagamentoReabertoPorComplementar
                                ? `Existe uma nova cobrança complementar ainda sem quitação. Documento pendente: ${fatura.documento_pendente_label || 'Documento complementar'}${fatura.documento_pendente_criado_em ? `, anexado em ${dataHoraBR(fatura.documento_pendente_criado_em)}` : ''}. O recibo disponível refere-se à cobrança anterior.`
                                : comprovanteEnviado
                                  ? 'O comprovante foi recebido e o pagamento ainda aguarda confirmação da HC.'
                                  : 'Esta fatura ainda não consta como paga. Confira os documentos abaixo e envie o comprovante após o pagamento.'}
                            </p>
                          </div>
                        )}

                        {ehFaturaLoteCourier(fatura) && <div className="mb-4 rounded-xl border border-blue-800 bg-blue-950/20 p-4"><div className="flex flex-wrap justify-between gap-2 font-bold"><span>{itensLoteCourier(fatura).length} AWBs • Vencimento {String(fatura.vencimento || '').slice(0,10).split('-').reverse().join('/')}</span><span className="text-emerald-300">{Number(fatura.valor_total || 0).toLocaleString('pt-BR', {style:'currency',currency:'BRL'})}</span></div><ul className="mt-3 space-y-1 text-sm">{itensLoteCourier(fatura).map(i => <li key={i.embarque_id} className="flex justify-between gap-3"><span>{i.awb}</span><span>{Number(i.valor_brl).toLocaleString('pt-BR', {style:'currency',currency:'BRL'})}</span></li>)}</ul></div>}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <Info label="Transportadora" valor={embarque?.transportadora || '-'} />
                          <Info label="Status embarque" valor={embarque?.status_operacional || '-'} />
                          <Info label="Fatura publicada em" valor={dataBR(fatura.criado_em)} />
                          <Info label="Cliente final" valor={embarque?.cliente_final || '-'} />
                          <Info label="Exportador" valor={embarque?.exportador || '-'} />
                          <Info label="Importador" valor={embarque?.importador || '-'} />
                          <Info label="Fatura PDF" valor={fatura.arquivo_pdf ? 'Disponível' : 'Indisponível'} />
                          <Info label="Recibo PDF" valor={fatura.recibo_pdf ? 'Disponível' : 'Aguardando anexo'} />
                          <Info label="Pagamento" valor={statusPagamento} />
                          <Info label="Comprovante enviado em" valor={dataHoraBR(fatura.data_comprovante)} />
                          <Info label="Observação HC" valor={fatura.observacao_pagamento || '-'} />
                          <Info label="Arquivada em" valor={dataHoraBR(fatura.arquivado_em)} />
                        </div>

                        
                                    {documentosDaFaturaCliente(fatura).length > 0 && (
                    <div data-documentos-fatura-cliente="true" className="rounded-2xl border border-blue-800 bg-[#071225] p-4">
                      <div className="mb-3">
                        <h3 className="text-lg font-black text-white">
                          Documentos disponíveis
                        </h3>
                        <p className="mt-1 text-sm text-slate-400">
                          Fatura, complementar, boleto, recibo e demais anexos liberados pela HC.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        {documentosDaFaturaCliente(fatura).map((documento: any, index: number) => (
                          <a
                            key={documento.id || documento.url || index}
                            href={documento.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => {
                              if (
                                String(
                                  documento.tipo || ''
                                ).toUpperCase() ===
                                'FATURA'
                              ) {
                                void registrarVisualizacaoFatura(
                                  fatura.id
                                )
                              }
                            }}
                            className="rounded-2xl bg-blue-600 px-5 py-3 text-sm font-black text-white hover:bg-blue-500"
                          >
                            Baixar {documento.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {!arquivada && (
                          
                  

<div className="mt-6 border border-blue-950 bg-[#071225] rounded-2xl p-5">
                            <h4 className="text-xl font-black mb-2">Comprovante de pagamento</h4>
                            <p className="text-slate-400 text-sm mb-4">
                              Envie aqui o comprovante referente a esta fatura. Formatos aceitos: PDF, JPG ou PNG.
                            </p>

                            {jaEnviado ? (
                              <div className="flex flex-col md:flex-row gap-3">
                                <a
                                  href={fatura.comprovante_pagamento}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="bg-purple-600 hover:bg-purple-500 px-5 py-3 rounded-xl text-white font-bold text-center"
                                >
                                  Ver comprovante enviado
                                </a>

                                {!pagamentoConfirmado && !fatura.recibo_pdf && !fatura.data_pagamento &&
                                  ['COMPROVANTE ENVIADO', 'COMPROVANTE REJEITADO'].includes(statusPagamentoOriginal) && (
                                  <button
                                    type="button"
                                    onClick={() => removerComprovantePendente(fatura)}
                                    disabled={!!removendoComprovante[fatura.id]}
                                    className="rounded-xl bg-red-700 px-5 py-3 font-bold text-white hover:bg-red-600 disabled:opacity-50"
                                  >
                                    {removendoComprovante[fatura.id] ? 'Removendo...' : 'Excluir comprovante incorreto'}
                                  </button>
                                )}
                                {statusPagamento === 'COMPROVANTE REJEITADO' && (
                                  <div className="flex flex-col md:flex-row gap-3 flex-1">
                                    <input
                                      type="file"
                                      accept=".pdf,.jpg,.jpeg,.png"
                                      onChange={(e) =>
                                        setArquivoSelecionado((prev) => ({
                                          ...prev,
                                          [fatura.id]: e.target.files?.[0] || null,
                                        }))
                                      }
                                      className="w-full"
                                    />

                                    <button
                                      onClick={() => enviarComprovante(fatura)}
                                      disabled={!!enviando[fatura.id]}
                                      className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-5 py-3 rounded-xl text-white font-bold"
                                    >
                                      {enviando[fatura.id] ? 'Enviando...' : 'Reenviar'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-col md:flex-row gap-3">
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png"
                                  onChange={(e) =>
                                    setArquivoSelecionado((prev) => ({
                                      ...prev,
                                      [fatura.id]: e.target.files?.[0] || null,
                                    }))
                                  }
                                  className="w-full"
                                />

                                <button
                                  onClick={() => enviarComprovante(fatura)}
                                  disabled={!!enviando[fatura.id]}
                                  className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-5 py-3 rounded-xl text-white font-bold"
                                >
                                  {enviando[fatura.id] ? 'Enviando...' : 'Enviar comprovante'}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-3 min-w-[220px]">
                        {fatura.arquivo_pdf ? (
                          <a
                            href={fatura.arquivo_pdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              void registrarVisualizacaoFatura(
                                fatura.id
                              )
                            }}
                            className="bg-blue-600 hover:bg-blue-500 px-5 py-3 rounded-xl text-white font-bold text-center"
                          >
                            Baixar fatura
                          </a>
                        ) : (
                          <span className="bg-slate-800 px-5 py-3 rounded-xl text-slate-400 font-bold text-center">
                            Fatura indisponível
                          </span>
                        )}

                        {fatura.recibo_pdf ? (
                          <a
                            href={fatura.recibo_pdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-green-600 hover:bg-green-500 px-5 py-3 rounded-xl text-white font-bold text-center"
                          >
                            Baixar recibo
                          </a>
                        ) : (
                          <span className="bg-slate-800 px-5 py-3 rounded-xl text-slate-400 font-bold text-center">
                            Recibo ainda não anexado
                          </span>
                        )}

                        {arquivada ? (
                          
<button
                            onClick={() => restaurarFatura(fatura)}
                            disabled={!!arquivando[fatura.id]}
                            className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 px-5 py-3 rounded-xl text-white font-bold text-center"
                          >
                            {arquivando[fatura.id] ? 'Restaurando...' : 'Restaurar'}
                          </button>
                        ) : (
                          <button
                            onClick={() => arquivarFatura(fatura)}
                            disabled={!!arquivando[fatura.id]}
                            className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 px-5 py-3 rounded-xl text-white font-bold text-center"
                          >
                            {arquivando[fatura.id] ? 'Arquivando...' : 'Arquivar'}
                          </button>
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
    </main>
  )
}

function Card({ titulo, valor, detalhe, icone }: any) {
  return (
    <div className="border border-blue-900 rounded-3xl bg-[#071225] p-6">
      <div className="flex justify-between items-start gap-4">
        <div>
          <p className="text-slate-300 font-bold">{titulo}</p>
          <h2 className="text-5xl font-black mt-4 text-white">{valor}</h2>
          <p className="text-slate-400 mt-2">{detalhe}</p>
        </div>

        <div className="text-4xl">{icone}</div>
      </div>
    </div>
  )
}

function Info({ label, valor }: any) {
  return (
    <div className="border border-blue-950 bg-[#071225] rounded-2xl p-4">
      <p className="text-slate-500 text-sm mb-2">{label}</p>
      <p className="font-bold break-words">{valor}</p>
    </div>
  )
}

function StatusDocumento({
  temRecibo,
  pagamentoConfirmado,
}: {
  temRecibo: boolean
  pagamentoConfirmado: boolean
}) {
  return temRecibo ? (
    <span
      className={`px-3 py-1 rounded-full text-xs font-black border ${
        pagamentoConfirmado
          ? 'bg-green-600/20 text-green-300 border-green-500'
          : 'bg-blue-600/20 text-blue-300 border-blue-500'
      }`}
    >
      🧾 Recibo disponível
    </span>
  ) : (
    <span className="bg-blue-600/20 text-blue-300 border border-blue-500 px-3 py-1 rounded-full text-xs font-black">
      📄 Fatura disponível
    </span>
  )
}

function StatusPagamento({ status }: { status: string }) {
  if (status === 'PAGAMENTO CONFIRMADO') {
    return (
      <span className="bg-green-600/20 text-green-300 border border-green-500 px-3 py-1 rounded-full text-xs font-black">
        ✅ Pagamento confirmado
      </span>
    )
  }

  if (status === 'PAGO') {
    return (
      <span className="bg-green-600/20 text-green-300 border border-green-500 px-3 py-1 rounded-full text-xs font-black">
        🟢 Pago
      </span>
    )
  }

  if (status === 'COMPROVANTE ENVIADO') {
    return (
      <span className="bg-yellow-600/20 text-yellow-300 border border-yellow-500 px-3 py-1 rounded-full text-xs font-black">
        🟡 Comprovante enviado
      </span>
    )
  }

  if (status === 'COMPROVANTE REJEITADO') {
    return (
      <span className="bg-red-600/20 text-red-300 border border-red-500 px-3 py-1 rounded-full text-xs font-black">
        🔴 Comprovante rejeitado
      </span>
    )
  }

  return (
    <span className="bg-slate-600/20 text-slate-300 border border-slate-500 px-3 py-1 rounded-full text-xs font-black">
      ⚪ Aguardando pagamento
    </span>
  )
}
