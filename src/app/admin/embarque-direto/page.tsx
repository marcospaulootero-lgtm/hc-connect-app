'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'

export default function AdminEmbarqueDiretoPage() {
  const router = useRouter() // HC_TRES_CORRECOES_V1_CONVERSAO
  const [solicitacoes, setSolicitacoes] = useState<any[]>([])
  const [documentos, setDocumentos] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')
  const [statusFiltro, setStatusFiltro] = useState('TODOS')
  const [arquivamentoFiltro, setArquivamentoFiltro] = useState('ATIVAS')
  const [convertendo, setConvertendo] = useState<string | number | null>(null)
  const [removendo, setRemovendo] = useState<string | number | null>(null)
  const [restaurando, setRestaurando] = useState<string | number | null>(null)
  const [vinculandoExistente, setVinculandoExistente] = useState<string | number | null>(null)

  useEffect(() => {
    carregar()
  }, [])

  async function carregar() {
    setLoading(true)

    const { data: solicitacoesData, error } = await supabase
      .from('embarque_direto')
      .select('*')
      .order('id', { ascending: false })

    if (error) {
      console.log(error)
      alert('Erro ao carregar solicitações: ' + error.message)
      setLoading(false)
      return
    }

    const ids = (solicitacoesData || []).map((s) => s.id)

    let docs: any[] = []

    if (ids.length > 0) {
      const { data: docsData } = await supabase
        .from('embarque_direto_documentos')
        .select('*')
        .in('embarque_direto_id', ids)

      docs = docsData || []
    }

    setSolicitacoes(solicitacoesData || [])
    setDocumentos(docs)
    setLoading(false)
  }

  function docsDaSolicitacao(id: string | number) {
    return documentos.filter((doc) => String(doc.embarque_direto_id) === String(id))
  }

  function dataBR(data?: string | null) {
    if (!data) return '-'
    return new Date(data).toLocaleString('pt-BR')
  }

  function arquivada(item: any) {
    return !!item.arquivado_admin || String(item.status || '').toUpperCase() === 'EXCLUIDO'
  }

  function statusVisual(item: any) {
    if (String(item.status || '').toUpperCase() === 'EXCLUIDO') return 'ARQUIVADO'
    return item.status || 'AGUARDANDO ANÁLISE'
  }

  const filtradas = useMemo(() => {
    return solicitacoes.filter((item) => {
      const itemArquivado = arquivada(item)

      const texto = `
        ${item.cliente_final || ''}
        ${item.solicitante_email || ''}
        ${item.tipo_operacao || ''}
        ${item.origem || ''}
        ${item.destino || ''}
        ${item.transportadora || ''}
        ${item.awb || ''}
        ${item.status || ''}
      `.toLowerCase()

      const passaBusca = texto.includes(busca.toLowerCase())
      const passaStatus =
        statusFiltro === 'TODOS' ||
        (statusFiltro === 'ARQUIVADO'
          ? itemArquivado
          : String(item.status || '') === statusFiltro)

      const passaArquivamento =
        arquivamentoFiltro === 'TODAS' ||
        (arquivamentoFiltro === 'ARQUIVADAS' ? itemArquivado : !itemArquivado)

      return passaBusca && passaStatus && passaArquivamento
    })
  }, [solicitacoes, busca, statusFiltro, arquivamentoFiltro])

  const solicitacoesAtivas = solicitacoes.filter((s) => !arquivada(s))
  const solicitacoesArquivadas = solicitacoes.filter((s) => arquivada(s))

  const aguardando = solicitacoesAtivas.filter((s) => s.status === 'AGUARDANDO ANÁLISE' || !s.status).length
  const emAnalise = solicitacoesAtivas.filter((s) => s.status === 'EM ANÁLISE').length
  const convertidas = solicitacoesAtivas.filter((s) => s.status === 'CONVERTIDO EM EMBARQUE').length
  const recusadas = solicitacoesAtivas.filter((s) => s.status === 'RECUSADO').length
  const arquivadas = solicitacoesArquivadas.length

  async function atualizarStatus(id: string | number, status: string) {
    const { error } = await supabase
      .from('embarque_direto')
      .update({ status })
      .eq('id', id)

    if (error) {
      alert(error.message)
      return
    }

    carregar()
  }

  async function atualizarEmbarqueDiretoSeguro(id: string | number, payload: any) {
    const executarUpdate = async (dados: any) => {
      return await supabase
        .from('embarque_direto')
        .update(dados)
        .eq('id', id)
    }

    let dadosAtualizacao = payload
    let { error } = await executarUpdate(dadosAtualizacao)

    if (
      error &&
      (
        String(error.message || '').includes('arquivado_admin_por') ||
        String(error.message || '').includes('schema cache')
      )
    ) {
      const { arquivado_admin_por, ...payloadSemPor } = payload
      dadosAtualizacao = payloadSemPor

      const tentativa = await executarUpdate(payloadSemPor)
      error = tentativa.error
    }

    if (error) {
      throw new Error(error.message)
    }

    const { data: atualizado, error: erroBusca } = await supabase
      .from('embarque_direto')
      .select('id, status, embarque_id, criado_em, convertido_em, arquivado_admin, arquivado_admin_em, arquivado_admin_por, usuario_id, solicitante_email')
      .eq('id', id)
      .maybeSingle()

    if (erroBusca) {
      console.warn('Atualizou, mas não conseguiu confirmar a solicitação:', erroBusca)
      return {
        id,
        ...dadosAtualizacao,
      }
    }

    return atualizado || {
      id,
      ...dadosAtualizacao,
    }
  }

  async function removerDaLista(item: any) {
    const confirmar = confirm(
      `Arquivar esta solicitação da lista principal?\n\n` +
        `Cliente: ${item.cliente_final || '-'}\n` +
        `Solicitante: ${item.solicitante_email || '-'}\n` +
        `AWB/Referência: ${item.awb || '-'}\n\n` +
        `Ela ficará arquivada e poderá ser restaurada pelo filtro "Arquivadas".`
    )

    if (!confirmar) return

    setRemovendo(item.id)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const atualizado = await atualizarEmbarqueDiretoSeguro(item.id, {
        arquivado_admin: true,
        arquivado_admin_em: new Date().toISOString(),
        arquivado_admin_por: user?.id || null,
      })

      if (!atualizado?.arquivado_admin) {
        throw new Error('O banco não confirmou o arquivamento da solicitação.')
      }

      alert('Solicitação arquivada com sucesso.')

      setBusca('')
      setStatusFiltro('TODOS')
      setArquivamentoFiltro('ATIVAS')

      await carregar()
    } catch (error: any) {
      alert('Erro ao arquivar solicitação: ' + (error?.message || error))
    } finally {
      setRemovendo(null)
    }
  }

  async function restaurarDaLista(item: any) {
    const confirmar = confirm(
      `Restaurar esta solicitação para a lista principal?\n\n` +
        `Cliente: ${item.cliente_final || '-'}\n` +
        `AWB/Referência: ${item.awb || '-'}`
    )

    if (!confirmar) return

    setRestaurando(item.id)

    try {
      const payload: any = {
        arquivado_admin: false,
        arquivado_admin_em: null,
        arquivado_admin_por: null,
      }

      if (String(item.status || '').toUpperCase() === 'EXCLUIDO') {
        payload.status = 'AGUARDANDO ANÁLISE'
      }

      await atualizarEmbarqueDiretoSeguro(item.id, payload)

      alert('Solicitação restaurada com sucesso.')
      setArquivamentoFiltro('ATIVAS')
      setStatusFiltro('TODOS')

      await carregar()
    } catch (error: any) {
      alert('Erro ao restaurar solicitação: ' + (error?.message || error))
    } finally {
      setRestaurando(null)
    }
  }

  function normalizarAwbOpcional(valor: any) {
    const texto = String(valor || '').trim()
    const normalizado = texto.toUpperCase()

    if (
      !texto ||
      texto === '-' ||
      normalizado === 'N/A' ||
      normalizado === 'NA' ||
      normalizado === 'SEM AWB' ||
      normalizado === 'SEM-AWB' ||
      normalizado === 'AGUARDANDO AWB'
    ) {
      return null
    }

    return texto
  }

  function normalizarPeso(valor: any) {
    if (!valor) return null

    const numero = Number(String(valor).replace(',', '.'))

    if (!Number.isFinite(numero)) return null

    return numero
  }

async function buscarClienteDaSolicitacao(item: any) {
    if (item?.usuario_id) {
      return {
        id: item.usuario_id,
        empresa_id: item.empresa_id || null,
      }
    }

    const email = String(item?.solicitante_email || '').trim()

    if (!email) return null

    const { data, error } = await supabase
      .from('perfis')
      .select('id, nome, email, empresa_id')
      .ilike('email', email)
      .limit(1)

    if (error) {
      console.warn('Não foi possível buscar cliente pelo e-mail da solicitação:', error)
      return null
    }

    return data?.[0] || null
  }

  async function vincularEmbarqueAoClienteDaSolicitacao(embarqueId: string, item: any) {
    if (!embarqueId) return null

    const cliente = await buscarClienteDaSolicitacao(item)

    if (!cliente?.id) {
      console.warn('Solicitação sem usuario_id e sem perfil encontrado pelo e-mail. O status será atualizado, mas o vínculo do cliente não foi alterado.')
      return null
    }

    const { data: vinculoExistente, error: erroBuscaVinculo } = await supabase
      .from('embarque_clientes')
      .select('id')
      .eq('embarque_id', embarqueId)
      .eq('cliente_id', cliente.id)
      .limit(1)

    if (erroBuscaVinculo) {
      throw new Error('Erro ao verificar vínculo do cliente: ' + erroBuscaVinculo.message)
    }

    if (!vinculoExistente || vinculoExistente.length === 0) {
      const { error: erroVinculo } = await supabase
        .from('embarque_clientes')
        .insert([
          {
            embarque_id: embarqueId,
            cliente_id: cliente.id,
          },
        ])

      if (erroVinculo) {
        throw new Error('Erro ao liberar embarque para o cliente: ' + erroVinculo.message)
      }
    }

    const payloadEmbarque: any = {
      usuario_id: cliente.id,
      ultima_atualizacao: new Date().toISOString(),
    }

    if (cliente.empresa_id || item?.empresa_id) {
      payloadEmbarque.empresa_id = cliente.empresa_id || item.empresa_id
    }

    const { error: erroEmbarque } = await supabase
      .from('embarques')
      .update(payloadEmbarque)
      .eq('id', embarqueId)

    if (erroEmbarque) {
      throw new Error('Vínculo criado, mas houve erro ao atualizar o embarque para o cliente: ' + erroEmbarque.message)
    }

    return cliente
  }

  // HC_EMBARQUE_DIRETO_REFERENCIA_V1
  // Referencia interna independente do AWB e da cotacao (sem alterar o rastreio).
  function gerarReferenciaHCDireta() {
    const agora = new Date()
    const partes = [
      agora.getFullYear(),
      String(agora.getMonth() + 1).padStart(2, '0'),
      String(agora.getDate()).padStart(2, '0'),
    ].join('')
    const horario = [
      String(agora.getHours()).padStart(2, '0'),
      String(agora.getMinutes()).padStart(2, '0'),
      String(agora.getSeconds()).padStart(2, '0'),
    ].join('')
    // Sufixo aleatorio para evitar colisoes mesmo em criacoes simultaneas.
    const sufixo = crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()
    return `HC${partes}-${horario}-${sufixo}`
  }

  // So regulariza embarques criados por este fluxo; nao modifica referencias existentes.
  async function regularizarReferenciaDireta(item: any) {
    if (!item?.embarque_id) {
      alert('Esta solicitacao ainda nao possui embarque vinculado.')
      return
    }
    if (convertendo !== null) return
    setConvertendo(item.id)
    try {
      const { data: embarque, error: erroBusca } = await supabase
        .from('embarques')
        .select('id, awb, referencia_hc, observacoes')
        .eq('id', item.embarque_id)
        .single()
      if (erroBusca || !embarque) throw new Error(erroBusca?.message || 'Embarque nao encontrado.')

      const atual = String(embarque.referencia_hc || '').trim()
      if (atual) {
        alert('O embarque ja possui referencia HC: ' + atual + '. Nenhuma alteracao foi feita.')
        return
      }
      if (!String(embarque.observacoes || '').includes('Solicitação criada via Embarque Direto.')) {
        alert('Este embarque nao foi identificado como criado por conversao direta. Nao sera alterado automaticamente.')
        return
      }
      const novaReferencia = gerarReferenciaHCDireta()
      if (!confirm(
        'Criar referencia HC para o embarque direto ja existente?\n\n' +
        'AWB: ' + (embarque.awb || '-') + '\n' +
        'Nova referencia: ' + novaReferencia + '\n\n' +
        'AWB, cotacoes, documentos e rastreamento permanecerao inalterados.'
      )) return

      // Evita sobrescrever referencia preenchida por outra sessao apos a leitura.
      const filtro = supabase.from('embarques')
        .update({ referencia_hc: novaReferencia })
        .eq('id', embarque.id)
      const { data: atualizado, error: erroUpdate } = await (
        embarque.referencia_hc === null
          ? filtro.is('referencia_hc', null)
          : filtro.eq('referencia_hc', '')
      ).select('id, referencia_hc')
      if (erroUpdate) throw new Error(erroUpdate.message)
      if (!atualizado || atualizado.length !== 1) {
        throw new Error('O registro foi alterado por outra sessao ou nao foi autorizado. Confira o embarque antes de tentar novamente.')
      }
      alert('Referencia HC gerada: ' + novaReferencia)
      await carregar()
    } catch (erro: any) {
      console.error(erro)
      alert('Erro ao regularizar referencia HC: ' + (erro?.message || 'erro desconhecido'))
    } finally {
      setConvertendo(null)
    }
  }

  async function converterEmEmbarque(item: any) {
    if (convertendo !== null) return
    const confirmar = confirm(
      'Converter a solicitação de ' + (item.cliente_final || item.solicitante_email || '-') +
      ' em embarque?\n\nApós a conversão confirmada, a solicitação será arquivada automaticamente e você será direcionado à edição do AWB.\n\nOs documentos e a referência HC serão preservados.'
    )
    if (!confirmar) return

    setConvertendo(item.id)
    try {
      // Recupera vínculo já existente sem duplicar embarque.
      let novoEmbarque: any = null
      if (item.embarque_id) {
        const { data, error } = await supabase.from('embarques')
          .select('id, awb, referencia_hc').eq('id', item.embarque_id).maybeSingle()
        if (error || !data) throw new Error(error?.message || 'O embarque vinculado não foi encontrado.')
        novoEmbarque = data
      } else {
        // Identificador estável para recuperar tentativas parcialmente concluídas.
        const marcador = 'ID da solicitacao direta: ' + String(item.id) + ' [v1]'
        const { data: anteriores, error: erroAnteriores } = await supabase.from('embarques')
          .select('id, awb, referencia_hc')
          .ilike('observacoes', '%' + marcador + '%')
          .limit(2)
        if (erroAnteriores) throw new Error('Erro ao verificar conversões anteriores: ' + erroAnteriores.message)
        if ((anteriores || []).length > 1) throw new Error('Foram encontrados vários embarques desta solicitação. Corrija os vínculos antes de continuar.')
        novoEmbarque = anteriores?.[0] || null

        if (!novoEmbarque) {
          const awbNormalizado = normalizarAwbOpcional(item.awb)
          if (awbNormalizado) {
            const { data: existente, error: erroBuscaAwb } = await supabase.from('embarques')
              .select('id, awb, referencia_hc').eq('awb', awbNormalizado).maybeSingle()
            if (erroBuscaAwb) throw new Error('Erro ao verificar AWB existente: ' + erroBuscaAwb.message)
            if (existente) throw new Error('Este AWB já existe. Use "Vincular a embarque existente" para evitar duplicidade.')
          }

          const peso = normalizarPeso(item.peso)
          const { data: criado, error: erroCriacao } = await supabase.from('embarques').insert([{
            usuario_id: item.usuario_id || null,
            cliente_final: item.cliente_final || null,
            exportador: item.tipo_operacao === 'Exportação' ? item.cliente_final : null,
            importador: item.tipo_operacao === 'Importação' ? item.cliente_final : null,
            awb: awbNormalizado,
            referencia_hc: gerarReferenciaHCDireta(),
            transportadora: item.transportadora || null,
            servico: item.tipo_operacao || null,
            origem: item.origem || null,
            destino: item.destino || null,
            peso_real: peso,
            peso_taxado: peso,
            status_operacional: 'Aguardando coleta',
            observacoes: [
              'Solicitação criada via Embarque Direto.',
              marcador,
              '',
              'Solicitante: ' + (item.solicitante_email || '-'),
              'Volumes: ' + (item.volumes || '-'),
              'Descrição da mercadoria: ' + (item.descricao_mercadoria || '-'),
              'Instruções: ' + (item.instrucoes || '-'),
            ].join('\n').trim(),
          }]).select('id, awb, referencia_hc').single()
          if (erroCriacao || !criado) throw new Error(erroCriacao?.message || 'Falha ao criar embarque.')
          novoEmbarque = criado
        }
      }

      // Operação retomável: não copia documentos duplicados em uma segunda tentativa.
      await vincularEmbarqueAoClienteDaSolicitacao(novoEmbarque.id, item)
      const docs = docsDaSolicitacao(item.id)
      for (const doc of docs) {
        if (!doc.url) continue
        const { data: jaVinculados, error: erroBuscaDoc } = await supabase.from('documentos_embarques')
          .select('id').eq('embarque_id', novoEmbarque.id).eq('url', doc.url).limit(1)
        if (erroBuscaDoc) throw new Error('Não foi possível conferir os documentos: ' + erroBuscaDoc.message)
        if (jaVinculados?.length) continue
        const { error: erroDoc } = await supabase.from('documentos_embarques').insert([{
          embarque_id: novoEmbarque.id,
          nome: doc.nome,
          url: doc.url,
          caminho: doc.caminho || null,
        }])
        if (erroDoc) throw new Error('Embarque criado, mas faltou vincular um documento: ' + erroDoc.message)
      }

      const { data: { user } } = await supabase.auth.getUser()
      const convertidoEm = new Date().toISOString()
      await atualizarEmbarqueDiretoSeguro(item.id, {
        status: 'CONVERTIDO EM EMBARQUE',
        embarque_id: novoEmbarque.id,
        convertido_em: item.convertido_em || convertidoEm,
        arquivado_admin: true,
        arquivado_admin_em: convertidoEm,
        arquivado_admin_por: user?.id || null,
      })

      // Confirma persistência real antes de navegar para fora da lista.
      const { data: atualizado, error: erroConfirmacao } = await supabase.from('embarque_direto')
        .select('embarque_id, arquivado_admin').eq('id', item.id).maybeSingle()
      if (erroConfirmacao || !atualizado?.arquivado_admin || String(atualizado.embarque_id) !== String(novoEmbarque.id)) {
        throw new Error('O embarque foi criado, mas o arquivamento não foi confirmado. Tente Converter novamente para retomar com segurança.')
      }

      setSolicitacoes((atual) => atual.map((s) =>
        String(s.id) === String(item.id) ? { ...s, status: 'CONVERTIDO EM EMBARQUE', embarque_id: novoEmbarque.id, arquivado_admin: true } : s
      ))
      // HC_RASTREIO_AO_INFORMAR_AWB_V1: embarque convertido com AWB real já consulta o rastreio.
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.access_token && novoEmbarque?.awb && !/^AGUARDANDO/i.test(String(novoEmbarque.awb))) {
          await fetch('/api/rastreio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
            body: JSON.stringify({ embarque_id: novoEmbarque.id }),
          })
        }
      } catch (erroRastreio) {
        console.warn('Rastreio imediato após conversão não executado:', erroRastreio)
      }
      router.push('/admin/embarques/' + encodeURIComponent(novoEmbarque.id) + '?editar=1')
    } catch (error: any) {
      console.error('Falha ao converter embarque direto:', error)
      alert('Erro ao converter a solicitação: ' + (error?.message || 'erro desconhecido'))
      await carregar()
    } finally {
      setConvertendo(null)
    }
  }

  async function buscarEmbarqueExistentePorTermo(termoBusca: string) {
    const termo = String(termoBusca || '').trim()

    if (!termo) return null

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

    if (uuidRegex.test(termo)) {
      const { data, error } = await supabase
        .from('embarques')
        .select('id, awb, referencia_hc, cliente_final, transportadora')
        .eq('id', termo)
        .maybeSingle()

      if (error) throw new Error(error.message)
      if (data) return data
    }

    const { data: porAwb, error: erroAwb } = await supabase
      .from('embarques')
      .select('id, awb, referencia_hc, cliente_final, transportadora')
      .eq('awb', termo)
      .limit(2)

    if (erroAwb) throw new Error(erroAwb.message)

    if ((porAwb || []).length === 1) return porAwb[0]

    const { data: porReferencia, error: erroReferencia } = await supabase
      .from('embarques')
      .select('id, awb, referencia_hc, cliente_final, transportadora')
      .ilike('referencia_hc', '%' + termo + '%')
      .limit(5)

    if (erroReferencia) throw new Error(erroReferencia.message)

    if ((porReferencia || []).length === 1) return porReferencia[0]

    const encontrados = [...(porAwb || []), ...(porReferencia || [])]

    if (encontrados.length > 1) {
      alert(
        'Encontrei mais de um embarque possível. Use o ID exato ou o AWB exato.\n\n' +
          encontrados
            .slice(0, 5)
            .map((e) => 'AWB: ' + (e.awb || '-') + ' | Ref HC: ' + (e.referencia_hc || '-') + ' | Cliente: ' + (e.cliente_final || '-'))
            .join('\n')
      )
      return null
    }

    return null
  }

  async function vincularAEmbarqueExistente(item: any, arquivarDepois = false) {
    let embarque: any = null

    if (item.embarque_id) {
      const { data, error } = await supabase
        .from('embarques')
        .select('id, awb, referencia_hc, cliente_final, transportadora')
        .eq('id', item.embarque_id)
        .maybeSingle()

      if (error) {
        alert('Erro ao buscar embarque já vinculado: ' + error.message)
        return
      }

      embarque = data
    }

    if (!embarque) {
      const termo = prompt(
        'Informe o AWB, referência HC ou ID do embarque já criado para vincular a esta solicitação:'
      )

      if (!termo) return

      setVinculandoExistente(item.id)

      try {
        embarque = await buscarEmbarqueExistentePorTermo(termo)
      } catch (error: any) {
        setVinculandoExistente(null)
        alert('Erro ao buscar embarque existente: ' + (error?.message || 'erro desconhecido'))
        return
      }
    } else {
      setVinculandoExistente(item.id)
    }

    try {
      if (!embarque) {
        alert('Não encontrei nenhum embarque com esse AWB, referência HC ou ID.')
        return
      }

      const confirmar = confirm(
        'Vincular esta solicitação ao embarque existente e marcar como CONVERTIDO EM EMBARQUE?\n\n' +
          'AWB: ' + (embarque.awb || '-') + '\n' +
          'Referência HC: ' + (embarque.referencia_hc || '-') + '\n' +
          'Cliente: ' + (embarque.cliente_final || '-') +
          (arquivarDepois ? '\n\nDepois de vincular, a solicitação será arquivada.' : '')
      )

      if (!confirmar) return

      await vincularEmbarqueAoClienteDaSolicitacao(embarque.id, item)

      const {
        data: { user },
      } = await supabase.auth.getUser()

      const convertidoEm = new Date().toISOString()

      const payload: any = {
        status: 'CONVERTIDO EM EMBARQUE',
        embarque_id: embarque.id,
        convertido_em: convertidoEm,
      }

      if (arquivarDepois) {
        payload.arquivado_admin = true
        payload.arquivado_admin_em = convertidoEm
        payload.arquivado_admin_por = user?.id || null
      }

      await atualizarEmbarqueDiretoSeguro(item.id, payload)

      setSolicitacoes((atual) =>
        atual.map((solicitacao) =>
          String(solicitacao.id) === String(item.id)
            ? {
                ...solicitacao,
                ...payload,
              }
            : solicitacao
        )
      )

      alert(
        arquivarDepois
          ? 'Solicitação vinculada ao embarque existente, convertida e arquivada com sucesso.'
          : 'Solicitação vinculada ao embarque existente e convertida com sucesso.'
      )

      await carregar()
      if (arquivarDepois) router.push('/admin/embarques/' + encodeURIComponent(embarque.id) + '?editar=1')
    } catch (error: any) {
      console.log(error)
      alert('Erro ao vincular embarque existente: ' + (error?.message || 'erro desconhecido'))
    } finally {
      setVinculandoExistente(null)
    }
  }

  async function marcarComoConvertida(item: any) {
    if (!item.embarque_id) {
      alert('Para concluir e arquivar, primeiro vincule a solicitação ao embarque existente.')
      return
    }
    const confirmar = confirm(
      'Marcar esta solicitação como CONVERTIDO EM EMBARQUE?\n\n' +
        'Use apenas quando o embarque já existe. Após confirmar, a solicitação será arquivada e você abrirá a edição do AWB.'
    )

    if (!confirmar) return

    setVinculandoExistente(item.id)

    try {
      const payload: any = {
        status: 'CONVERTIDO EM EMBARQUE',
        convertido_em: new Date().toISOString(),
        arquivado_admin: true,
        arquivado_admin_em: new Date().toISOString(),
      }

      if (item.embarque_id) {
        payload.embarque_id = item.embarque_id
      }

      await atualizarEmbarqueDiretoSeguro(item.id, payload)

      setSolicitacoes((atual) =>
        atual.map((solicitacao) =>
          String(solicitacao.id) === String(item.id)
            ? {
                ...solicitacao,
                ...payload,
              }
            : solicitacao
        )
      )

      alert('Solicitação marcada como convertida e arquivada com sucesso.')
      await carregar()
      router.push('/admin/embarques/' + encodeURIComponent(item.embarque_id) + '?editar=1')
    } catch (error: any) {
      console.log(error)
      alert('Erro ao marcar como convertida: ' + (error?.message || 'erro desconhecido'))
    } finally {
      setVinculandoExistente(null)
    }
  }

  function aplicarFiltroArquivadas() {
    setArquivamentoFiltro('ARQUIVADAS')
    setStatusFiltro('TODOS')
  }

  return (
    <main className="w-full max-w-none p-8 text-white">
      <div className="mb-8 flex flex-col xl:flex-row justify-between gap-6">
        <div>
          <p className="text-blue-400 font-bold mb-2">Operação</p>
          <h1 className="text-5xl font-black mb-2">Embarque Direto</h1>
          <p className="text-slate-400 text-lg">
            Solicitações enviadas pelos clientes para abertura de embarques sem cotação.
          </p>
        </div>

        <button
          onClick={carregar}
          className="bg-blue-600 hover:bg-blue-500 px-6 py-4 rounded-2xl font-bold h-fit"
        >
          Atualizar
        </button>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-5 gap-5 mb-8">
        <Card titulo="Aguardando" valor={aguardando} detalhe="Novas solicitações" icone="🟡" />
        <Card titulo="Em análise" valor={emAnalise} detalhe="Em tratamento" icone="🔎" />
        <Card titulo="Convertidas" valor={convertidas} detalhe="Viraram embarque" icone="✅" />
        <Card titulo="Recusadas" valor={recusadas} detalhe="Não seguiram" icone="❌" />
        <Card
          titulo="Arquivadas"
          valor={arquivadas}
          detalhe="Removidas da lista"
          icone="🗄️"
          onClick={aplicarFiltroArquivadas}
        />
      </section>

      <section className="border border-blue-900 rounded-3xl bg-[#071225] p-7">
        <div className="flex flex-col xl:flex-row justify-between gap-5 mb-7">
          <div>
            <h2 className="text-2xl font-black">Solicitações recebidas</h2>
            <p className="text-slate-400 text-sm">
              Analise os dados, veja os anexos e converta em embarque quando necessário.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 w-full xl:max-w-[880px]">
            <select
              value={arquivamentoFiltro}
              onChange={(e) => setArquivamentoFiltro(e.target.value)}
            >
              <option value="ATIVAS">Lista: ativas</option>
              <option value="ARQUIVADAS">Lista: arquivadas</option>
              <option value="TODAS">Lista: todas</option>
            </select>

            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value)}
            >
              <option value="TODOS">Todos os status</option>
              <option value="AGUARDANDO ANÁLISE">Aguardando análise</option>
              <option value="EM ANÁLISE">Em análise</option>
              <option value="CONVERTIDO EM EMBARQUE">Convertido em embarque</option>
              <option value="RECUSADO">Recusado</option>
              <option value="ARQUIVADO">Arquivado</option>
            </select>

            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por cliente, e-mail, origem, destino..."
              className="min-w-[320px]"
            />
          </div>
        </div>

        {loading ? (
          <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
            Carregando solicitações...
          </div>
        ) : filtradas.length === 0 ? (
          <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
            Nenhuma solicitação encontrada.
          </div>
        ) : (
          <div className="space-y-6">
            {filtradas.map((item) => {
              const docs = docsDaSolicitacao(item.id)
              const itemArquivado = arquivada(item)

              return (
                <article
                  key={item.id}
                  className={
                    itemArquivado
                      ? 'border border-slate-700 bg-[#020817] rounded-3xl p-6 opacity-80'
                      : 'border border-blue-900 bg-[#020817] rounded-3xl p-6'
                  }
                >
                  <div className="flex flex-col xl:flex-row justify-between gap-6">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-3 mb-4">
                        <h3 className="text-2xl font-black text-blue-400">
                          {item.cliente_final || 'Cliente não informado'}
                        </h3>

                        <Status status={statusVisual(item)} />

                        {itemArquivado && (
                          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-slate-500 bg-slate-700/20 text-slate-300 text-xs font-black">
                            🗄️ Arquivada
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-5">
                        <Info label="Solicitante" valor={item.solicitante_email} />
                        <Info label="Operação" valor={item.tipo_operacao} />
                        <Info label="Origem" valor={item.origem} />
                        <Info label="Destino" valor={item.destino} />
                        <Info label="Transportadora" valor={item.transportadora} />
                        <Info label="AWB / Referência" valor={item.awb} />
                        <Info label="Peso" valor={item.peso} />
                        <Info label="Volumes" valor={item.volumes} />
                        <Info label="Solicitação enviada em" valor={dataBR(item.criado_em)} />
                        {String(item.status || '').toUpperCase() === 'CONVERTIDO EM EMBARQUE' && (
                          <Info label="Convertido em embarque em" valor={item.convertido_em ? dataBR(item.convertido_em) : 'Não registrado historicamente'} />
                        )}
                        {itemArquivado && <Info label="Arquivado em" valor={dataBR(item.arquivado_admin_em)} />}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                        <TextoBox titulo="Mercadoria" texto={item.descricao_mercadoria} />
                        <TextoBox titulo="Instruções" texto={item.instrucoes} />
                      </div>

                      <div className="border border-blue-900 rounded-2xl p-5 bg-[#071225]">
                        <h4 className="font-black mb-3">Documentos anexados</h4>

                        {docs.length === 0 ? (
                          <p className="text-slate-500">Nenhum documento anexado.</p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {docs.map((doc) => (
                              <a
                                key={doc.id}
                                href={doc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="border border-blue-900 rounded-xl p-3 hover:border-green-500 transition"
                              >
                                <p className="font-bold break-all">📎 {doc.nome}</p>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="xl:w-[260px] flex flex-col gap-3">
                      {/* HC_EMBARQUE_DIRETO_REFERENCIA_V1: disponivel tambem para solicitacoes arquivadas */}
                      {item.embarque_id && String(item.status || '').toUpperCase() === 'CONVERTIDO EM EMBARQUE' && (
                        <button
                          type="button"
                          onClick={() => regularizarReferenciaDireta(item)}
                          disabled={convertendo === item.id}
                          className="bg-cyan-700 hover:bg-cyan-600 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                        >
                          {convertendo === item.id ? 'Verificando...' : 'Verificar / gerar Ref. HC'}
                        </button>
                      )}
                      {itemArquivado ? (
                        <button
                          onClick={() => restaurarDaLista(item)}
                          disabled={restaurando === item.id}
                          className="bg-green-600 hover:bg-green-500 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                        >
                          {restaurando === item.id ? 'Restaurando...' : 'Restaurar para lista'}
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => atualizarStatus(item.id, 'EM ANÁLISE')}
                            className="bg-blue-600 hover:bg-blue-500 px-5 py-3 rounded-xl font-bold"
                          >
                            Marcar em análise
                          </button>

                          <button
                            onClick={() => converterEmEmbarque(item)}
                            disabled={convertendo === item.id}
                            className="bg-green-600 hover:bg-green-500 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                          >
                            {convertendo === item.id ? 'Convertendo...' : item.embarque_id ? 'Abrir embarque e arquivar' : 'Converter em embarque'}
                          </button>

                          <button
                            onClick={() => vincularAEmbarqueExistente(item, true)}
                            disabled={vinculandoExistente === item.id || convertendo === item.id}
                            className="bg-purple-700 hover:bg-purple-600 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                          >
                            {vinculandoExistente === item.id ? 'Vinculando...' : 'Vincular a embarque existente'}
                          </button>

                          <button
                            onClick={() => marcarComoConvertida(item)}
                            disabled={vinculandoExistente === item.id || convertendo === item.id}
                            className="bg-yellow-600 hover:bg-yellow-500 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                          >
                            Marcar como convertida
                          </button>

                          <button
                            onClick={() => atualizarStatus(item.id, 'RECUSADO')}
                            className="bg-red-600 hover:bg-red-500 px-5 py-3 rounded-xl font-bold"
                          >
                            Recusar
                          </button>

                          <button
                            onClick={() => removerDaLista(item)}
                            disabled={removendo === item.id}
                            className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
                          >
                            {removendo === item.id ? 'Arquivando...' : 'Arquivar solicitação'}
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
    </main>
  )
}

function Card({ titulo, valor, detalhe, icone, onClick }: any) {
  const conteudo = (
    <div className="flex justify-between items-start gap-4">
      <div>
        <p className="text-slate-300 font-bold">{titulo}</p>
        <h2 className="text-5xl font-black mt-4 text-white">{valor}</h2>
        <p className="text-slate-400 mt-2">{detalhe}</p>
      </div>

      <div className="text-4xl">{icone}</div>
    </div>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="text-left w-full border border-blue-900 rounded-3xl bg-[#071225] p-6 hover:border-blue-400 hover:bg-blue-600/10 transition"
      >
        {conteudo}
      </button>
    )
  }

  return (
    <div className="border border-blue-900 rounded-3xl bg-[#071225] p-6">
      {conteudo}
    </div>
  )
}

function Info({ label, valor }: any) {
  return (
    <div className="border border-blue-900 bg-[#071225] rounded-2xl p-4">
      <p className="text-slate-500 text-sm mb-1">{label}</p>
      <p className="font-bold break-words">{valor || '-'}</p>
    </div>
  )
}

function TextoBox({ titulo, texto }: any) {
  return (
    <div className="border border-blue-900 bg-[#071225] rounded-2xl p-4">
      <p className="text-slate-500 text-sm mb-2">{titulo}</p>
      <p className="text-slate-300 whitespace-pre-wrap">{texto || '-'}</p>
    </div>
  )
}

function Status({ status }: any) {
  const s = String(status || '').toUpperCase()

  let classe = 'bg-yellow-500/20 text-yellow-300 border-yellow-500'
  let icone = '🟡'

  if (s === 'EM ANÁLISE') {
    classe = 'bg-blue-600/20 text-blue-300 border-blue-500'
    icone = '🔎'
  } else if (s === 'CONVERTIDO EM EMBARQUE') {
    classe = 'bg-green-600/20 text-green-300 border-green-500'
    icone = '✅'
  } else if (s === 'RECUSADO') {
    classe = 'bg-red-600/20 text-red-300 border-red-500'
    icone = '❌'
  } else if (s === 'ARQUIVADO' || s === 'EXCLUIDO') {
    classe = 'bg-slate-700/30 text-slate-300 border-slate-500'
    icone = '🗄️'
  }

  return (
    <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-black ${classe}`}>
      <span>{icone}</span>
      {status || 'AGUARDANDO ANÁLISE'}
    </span>
  )
}
