'use client'
import { fetchAutenticado } from '@/lib/fetchAutenticado'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'
import EmissorCotacaoHC from '@/components/EmissorCotacaoHC'

export default function DetalheCotacaoAdminPage() {
  const params = useParams()
  const [cotacao, setCotacao] = useState<any>(null)
  const [documentosCliente, setDocumentosCliente] = useState<any[]>([])
  const [uploading, setUploading] = useState(false)
  const [salvandoRef, setSalvandoRef] = useState(false)
  const [referenciaHC, setReferenciaHC] = useState('')
  const [emailEnviado, setEmailEnviado] = useState(false)
  const [enviandoEmail, setEnviandoEmail] = useState(false)
  const [convertendo, setConvertendo] = useState(false)
  const [embarqueVinculado, setEmbarqueVinculado] = useState<any>(null)
  const [erroEmbarqueVinculado, setErroEmbarqueVinculado] = useState('')
  const [vinculoEmbarqueAusente, setVinculoEmbarqueAusente] = useState(false) // HC_RECONVERSAO_COTACAO_V1
  const [modoEdicao, setModoEdicao] = useState(false) // HC_COTACAO_360_V2
  const [salvandoCotacao, setSalvandoCotacao] = useState(false)
  const [formEdicao, setFormEdicao] = useState<any>({})
  // HC_REVISOES_COTACOES_V1
  const [versoesHC, setVersoesHC] = useState<any[]>([])
  const [alteracoesClienteHC, setAlteracoesClienteHC] = useState<any[]>([])
  const [restaurandoVersaoHC, setRestaurandoVersaoHC] = useState<number | null>(null)


  useEffect(() => {
    carregar()
  }, [])

  async function carregar() {
    const { data } = await supabase
      .from('cotacoes')
      .select('*')
      .eq('id', params.id)
      .single()

    setCotacao(data)
    // Historico independente, sem sobrescrever a cotacao atual.
    const [resVersoes, resAlteracoes] = await Promise.all([
      supabase.from('hc_cotacao_versoes').select('id,numero,origem,versao_origem,pdf_url,pdf_nome,criado_em,snapshot').eq('cotacao_id',params.id).order('numero',{ascending:false}),
      supabase.from('hc_cotacao_alteracoes_cliente').select('id,alterados,criado_em,visualizada_em').eq('cotacao_id',params.id).order('criado_em',{ascending:false}),
    ])
    if (resVersoes.error) console.warn('Historico de versoes:',resVersoes.error.message)
    if (resAlteracoes.error) console.warn('Historico de alteracoes:',resAlteracoes.error.message)
    setVersoesHC(resVersoes.data || [])
    setAlteracoesClienteHC(resAlteracoes.data || [])
    setReferenciaHC(data?.referencia_hc || '')
    setFormEdicao({
      solicitante_email: data?.solicitante_email || '',
      referencia_cliente: data?.referencia_cliente || '',
      cliente_final: data?.cliente_final || '',
      exportador: data?.exportador || '',
      importador: data?.importador || '',
      servico: data?.servico || data?.tipo_operacao || '',
      transportadoras_consulta: Array.isArray(data?.transportadoras_consulta)
        ? data.transportadoras_consulta.join(', ')
        : (data?.transportadoras_consulta || ''),
      origem: data?.origem || '',
      destino: data?.destino || '',
      peso_real: data?.peso_real ?? data?.peso ?? '',
      peso_taxado: data?.peso_taxado ?? data?.peso ?? '',
      dimensoes: data?.dimensoes || '',
      moeda: data?.moeda || '',
      valor_mercadoria: data?.valor_mercadoria ?? '',
      descricao_mercadoria: data?.descricao_mercadoria || '',
      observacoes: data?.observacoes || '',
      volumes: Array.isArray(data?.volumes)
        ? data.volumes.map((v: any) => ({ ...v }))
        : [],
    })
    setEmbarqueVinculado(null)
    setErroEmbarqueVinculado('')
    setVinculoEmbarqueAusente(false)

    if (data?.embarque_id) {
      const { data: embarqueAtual, error: erroEmbarque } = await supabase
        .from('embarques')
        .select('id, awb, transportadora, servico, referencia_hc, referencia_cliente')
        .eq('id', data.embarque_id)
        .maybeSingle()

      if (erroEmbarque) {
        console.error('Erro ao carregar embarque vinculado à cotação:', erroEmbarque)
        setErroEmbarqueVinculado(
          'Não foi possível consultar o embarque vinculado. Tente atualizar a página.'
        )
      } else if (!embarqueAtual) {
        setVinculoEmbarqueAusente(true)
        setErroEmbarqueVinculado(
          'Esta cotação possui um ID de embarque salvo, mas esse embarque não foi localizado.'
        )
      } else {
        setEmbarqueVinculado(embarqueAtual)
      }
    }

    const { data: docs, error: erroDocs } = await supabase
      .from('cotacao_documentos')
      .select('*')
      .eq('cotacao_id', params.id)
      .order('criado_em', { ascending: false })

    if (erroDocs) {
      console.log(erroDocs)
      setDocumentosCliente([])
      return
    }

    setDocumentosCliente(docs || [])
  }

  async function restaurarVersaoHC(numero: number) {
    if (!cotacao?.id || restaurandoVersaoHC !== null) return
    if (!confirm(`Restaurar a versao ${String(numero).padStart(3,'0')} como uma NOVA revisao? Todas as versoes e PDFs anteriores continuarao preservados.`)) return
    setRestaurandoVersaoHC(numero)
    try {
      const {data,error} = await supabase.rpc('hc_admin_restaurar_versao_cotacao', {p_cotacao_id:cotacao.id,p_numero:numero})
      if (error) throw error
      await carregar()
      alert(`Versao restaurada. Nova revisao ${String(data).padStart(3,'0')} criada, sem apagar o historico.`)
    } catch (error: any) { alert('Erro ao restaurar revisao: ' + (error?.message || String(error))) }
    finally { setRestaurandoVersaoHC(null) }
  }

  function resumoAlteracaoHC(valor: any) {
    if (valor === null || valor === undefined) return '-'
    if (typeof valor === 'object') return JSON.stringify(valor)
    return String(valor)
  }

  function alterarCampoEdicao(campo: string, valor: any) {
    setFormEdicao((atual: any) => ({ ...atual, [campo]: valor }))
  }

  function alterarVolumeEdicao(index: number, campo: string, valor: any) {
    setFormEdicao((atual: any) => ({
      ...atual,
      volumes: (atual.volumes || []).map((volume: any, i: number) =>
        i === index ? { ...volume, [campo]: valor } : volume
      ),
    }))
  }

  function adicionarVolumeEdicao() {
    setFormEdicao((atual: any) => ({
      ...atual,
      volumes: [
        ...(atual.volumes || []),
        {
          quantidade: '1',
          comprimento_cm: '',
          largura_cm: '',
          altura_cm: '',
          peso_kg: '',
        },
      ],
    }))
  }

  function removerVolumeEdicao(index: number) {
    setFormEdicao((atual: any) => ({
      ...atual,
      volumes: (atual.volumes || []).filter((_: any, i: number) => i !== index),
    }))
  }

  async function salvarEdicaoCompleta() {
    if (!cotacao?.id || salvandoCotacao) return

    const transportadoras = String(formEdicao.transportadoras_consulta || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    const dadosAtuais = dadosEmissorObjeto()
    const dadosFormAtuais =
      dadosAtuais?.form && typeof dadosAtuais.form === 'object'
        ? dadosAtuais.form
        : {}

    const atualizacao: any = {
      solicitante_email: formEdicao.solicitante_email || null,
      referencia_cliente: formEdicao.referencia_cliente || null,
      cliente_final: formEdicao.cliente_final || null,
      exportador: formEdicao.exportador || null,
      importador: formEdicao.importador || null,
      servico: formEdicao.servico || null,
      tipo_operacao: formEdicao.servico || null,
      transportadoras_consulta: transportadoras,
      origem: formEdicao.origem || null,
      destino: formEdicao.destino || null,
      peso_real: formEdicao.peso_real === '' ? null : formEdicao.peso_real,
      peso_taxado: formEdicao.peso_taxado === '' ? null : formEdicao.peso_taxado,
      dimensoes: formEdicao.dimensoes || null,
      moeda: formEdicao.moeda || null,
      valor_mercadoria:
        formEdicao.valor_mercadoria === '' ? null : formEdicao.valor_mercadoria,
      descricao_mercadoria: formEdicao.descricao_mercadoria || null,
      observacoes: formEdicao.observacoes || null,
      volumes: Array.isArray(formEdicao.volumes) ? formEdicao.volumes : [],
      dados_emissor: {
        ...dadosAtuais,
        form: {
          ...dadosFormAtuais,
          empresa_solicitante:
            formEdicao.cliente_final || dadosFormAtuais.empresa_solicitante || '',
          exportador: formEdicao.exportador || '',
          importador: formEdicao.importador || '',
          servico: formEdicao.servico || '',
          origem: formEdicao.origem || '',
          destino: formEdicao.destino || '',
          peso_real: formEdicao.peso_real ?? '',
          peso_taxado: formEdicao.peso_taxado ?? '',
          moeda: formEdicao.moeda || '',
          valor_mercadoria: formEdicao.valor_mercadoria ?? '',
          observacoes: formEdicao.observacoes || '',
        },
      },
    }

    const confirmar = confirm(
      'Salvar todas as alterações desta cotação?\n\n' +
      'PDFs, anexos, status e vínculo com embarque não serão apagados.'
    )

    if (!confirmar) return

    setSalvandoCotacao(true)

    const { error } = await supabase
      .from('cotacoes')
      .update(atualizacao)
      .eq('id', cotacao.id)

    setSalvandoCotacao(false)

    if (error) {
      console.error('Erro ao salvar Cotação 360:', error)
      alert('Erro ao salvar alterações: ' + error.message)
      return
    }

    setModoEdicao(false)
    await carregar()
    alert('Cotação atualizada com sucesso.')
  }

  function servicoCotacao() {
    return cotacao?.servico || cotacao?.tipo_operacao || '-'
  }

  function awbEmbarqueVinculado() {
    const valor = String(embarqueVinculado?.awb || '').trim()

    if (valor.toUpperCase().startsWith('AGUARDANDO AWB')) {
      return 'AGUARDANDO AWB'
    }

    return valor || '-'
  }

  function transportadorasTexto() {
    const valor = cotacao?.transportadoras_consulta

    if (Array.isArray(valor)) return valor.join(', ')

    if (typeof valor === 'string') {
      try {
        const lista = JSON.parse(valor)
        if (Array.isArray(lista)) return lista.join(', ')
      } catch {}
      return valor
    }

    return '-'
  }

  function pesoRealCotacao() {
    return cotacao?.peso_real || cotacao?.peso || null
  }

  function pesoTaxadoCotacao() {
    return cotacao?.peso_taxado || cotacao?.peso || null
  }

  function numero(valor: any) {
    if (valor === null || valor === undefined || valor === '') return null

    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null

    const texto = String(valor).trim()

    if (texto.includes(',') && texto.includes('.')) {
      const convertido = Number(
        texto.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
      )
      return Number.isFinite(convertido) ? convertido : null
    }

    const convertido = Number(
      texto.includes(',')
        ? texto.replace(',', '.').replace(/[^0-9.-]/g, '')
        : texto.replace(/[^0-9.-]/g, '')
    )

    return Number.isFinite(convertido) ? convertido : null
  }

  function normalizarTexto(valor: any) {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
  }

  function dadosEmissorObjeto() {
    const dados = cotacao?.dados_emissor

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

  function transportadoraSelecionadaCotacao() {
    const dadosEmissor: any = dadosEmissorObjeto()
    const transportadoraForm = String(dadosEmissor?.form?.transportadora || '').trim()

    if (transportadoraForm) return transportadoraForm

    const valor = cotacao?.transportadoras_consulta

    if (Array.isArray(valor)) {
      return String(valor.find((item) => String(item || '').trim()) || '').trim() || 'AGENTE DE CARGA'
    }

    if (typeof valor === 'string') {
      try {
        const lista = JSON.parse(valor)
        if (Array.isArray(lista)) {
          return String(lista.find((item) => String(item || '').trim()) || '').trim() || 'AGENTE DE CARGA'
        }
      } catch {}

      const primeira = valor
        .split(',')
        .map((item) => item.trim())
        .find(Boolean)

      return primeira || 'AGENTE DE CARGA'
    }

    return 'AGENTE DE CARGA'
  }

  function empresaSolicitanteCotacao() {
    const dadosEmissor: any = dadosEmissorObjeto()
    return (
      cotacao?.cliente_final ||
      cotacao?.empresa_solicitante ||
      dadosEmissor?.form?.empresa_solicitante ||
      null
    )
  }

  function exportadorCotacao() {
    if (cotacao?.exportador) return cotacao.exportador

    const operacao = normalizarTexto(
      cotacao?.servico || cotacao?.tipo_operacao || dadosEmissorObjeto()?.form?.servico
    )

    return operacao.includes('EXPORT') ? empresaSolicitanteCotacao() : null
  }

  function importadorCotacao() {
    if (cotacao?.importador) return cotacao.importador

    const operacao = normalizarTexto(
      cotacao?.servico || cotacao?.tipo_operacao || dadosEmissorObjeto()?.form?.servico
    )

    return operacao.includes('IMPORT') ? empresaSolicitanteCotacao() : null
  }

  function arredondarValorFinanceiro(valor: number) {
    return Math.round((valor + Number.EPSILON) * 100) / 100
  }

  function servicoFinanceiroCanonico(nome: any) {
    const base = normalizarTexto(nome)

    if (
      base === 'FRETE' ||
      base === 'FRETE INTERNACIONAL' ||
      base === 'INTERNATIONAL FREIGHT'
    ) {
      return { chave: 'FRETE', nome: 'FRETE' }
    }

    if (
      base === 'DELIVERY DOC FEE' ||
      base === 'DELIVERY FEE DOC' ||
      base === 'DELIVER FEE DOC'
    ) {
      return { chave: 'DELIVERY_FEE_DOC', nome: 'DELIVER FEE DOC' }
    }

    if (base === 'INSURANCE' || base.includes('SEGURO')) {
      return { chave: 'SEGURO', nome: 'SEGURO' }
    }

    return { chave: base, nome: base }
  }

  function dadosFinanceirosCotacao() {
    const dadosEmissor: any = dadosEmissorObjeto()
    const formEmissor =
      dadosEmissor?.form && typeof dadosEmissor.form === 'object'
        ? dadosEmissor.form
        : {}

    const itensEnvioComValor = Array.isArray(dadosEmissor?.itensEnvio)
      ? dadosEmissor.itensEnvio.filter(
          (item: any) =>
            String(item?.descricao || item?.servico || item?.nome || '').trim() &&
            (numero(item?.valor) || 0) !== 0
        )
      : []

    const itensAgenteComValor = Array.isArray(dadosEmissor?.itensAgente)
      ? dadosEmissor.itensAgente.filter(
          (item: any) =>
            item?.usar !== false &&
            String(item?.servico || item?.descricao || item?.nome || '').trim() &&
            (numero(item?.valor) || 0) !== 0
        )
      : []

    const modeloEmissor = normalizarTexto(dadosEmissor?.modelo)
    const ehAgente = modeloEmissor.includes('AGENTE')
    const itensOriginais: any[] =
      ehAgente && itensAgenteComValor.length > 0
        ? itensAgenteComValor
        : itensEnvioComValor.length > 0
          ? itensEnvioComValor
          : itensAgenteComValor

    const itensMapeados = itensOriginais
      .map((item: any) => {
        const nomeOriginal = String(item?.descricao || item?.servico || item?.nome || '').trim()
        const valor = arredondarValorFinanceiro(numero(item?.valor) || 0)
        const moeda = String(
          item?.moeda || formEmissor?.moeda || cotacao?.moeda || 'USD'
        )
          .trim()
          .toUpperCase()

        if (ehAgente) {
          return { nome: nomeOriginal, valor, moeda }
        }

        const canonico = servicoFinanceiroCanonico(nomeOriginal)
        return {
          chave: `${canonico.chave}|${moeda}`,
          nome: canonico.nome,
          valor,
          moeda,
        }
      })
      .filter((item: any) => item.nome && item.valor !== 0)

    // Nas cotações DHL/FedEx antigas podem coexistir os campos legados
    // (FRETE / DELIVERY FEE DOC) e os novos itens da proposta
    // (Frete Internacional / Delivery doc fee). São o mesmo serviço e
    // não podem ser somados duas vezes na conversão para embarque.
    const itens = ehAgente
      ? itensMapeados
      : Array.from(
          itensMapeados.reduce<Map<string, any>>((mapa, item: any) => {
            if (!mapa.has(item.chave)) mapa.set(item.chave, item)
            return mapa
          }, new Map()).values()
        )

    const seguro = arredondarValorFinanceiro(numero(dadosEmissor?.valores?.seguro) || 0)

    const moedaSeguroExistente = itens.find(
      (item: any) =>
        servicoFinanceiroCanonico(item.nome).chave === 'SEGURO' &&
        item.moeda
    )?.moeda

    const moedaFreteReferencia = itens.find(
      (item: any) =>
        servicoFinanceiroCanonico(item.nome).chave === 'FRETE' &&
        item.moeda
    )?.moeda

    const moedaSeguro = String(
      moedaSeguroExistente ||
      moedaFreteReferencia ||
      formEmissor?.moeda ||
      cotacao?.moeda ||
      'USD'
    )
      .trim()
      .toUpperCase()

    if (seguro > 0) {
      if (ehAgente) {
        if (!itens.some((item: any) => normalizarTexto(item.nome).includes('SEGURO'))) {
          itens.push({ nome: 'SEGURO', valor: seguro, moeda: moedaSeguro })
        }
      } else {
        const indiceSeguro = itens.findIndex(
          (item: any) => servicoFinanceiroCanonico(item.nome).chave === 'SEGURO'
        )

        if (indiceSeguro >= 0) {
          itens[indiceSeguro] = {
            ...itens[indiceSeguro],
            nome: 'SEGURO',
            valor: seguro,
            moeda: moedaSeguro,
          }
        } else {
          itens.push({
            chave: `SEGURO|${moedaSeguro}`,
            nome: 'SEGURO',
            valor: seguro,
            moeda: moedaSeguro,
          })
        }
      }
    }

    const moedas = Array.from(
      new Set(itens.map((item: any) => item.moeda).filter(Boolean))
    )

    const totaisPorMoeda = itens.reduce<Record<string, number>>((acc, item: any) => {
      acc[item.moeda] = arredondarValorFinanceiro(
        (acc[item.moeda] || 0) + Number(item.valor || 0)
      )
      return acc
    }, {})

    const totalInformado = arredondarValorFinanceiro(
      numero(dadosEmissor?.valores?.total) || 0
    )

    const moedaDoTotalInformado = moedas.find((moedaAtual: any) =>
      Math.abs(
        Number(totaisPorMoeda[moedaAtual] || 0) - totalInformado
      ) < 0.01
    )

    const moedaFretePrincipal = itens.find(
      (item: any) =>
        servicoFinanceiroCanonico(item.nome).chave === 'FRETE' &&
        item.moeda
    )?.moeda

    const moedaPrincipal = String(
      moedas.length === 1
        ? moedas[0]
        : moedaDoTotalInformado ||
          moedaFretePrincipal ||
          moedas[0] ||
          formEmissor?.moeda ||
          cotacao?.moeda ||
          'USD'
    ).toUpperCase()

    const totalUnico = arredondarValorFinanceiro(
      Number(totaisPorMoeda[moedaPrincipal] || 0) ||
        totalInformado ||
        0
    )

    const servicosFinanceiros = itens.map((item: any) => ({
      nome: normalizarTexto(item.nome),
      valor: String(arredondarValorFinanceiro(Number(item.valor || 0))),
      moeda: String(item.moeda || moedaPrincipal || 'USD').toUpperCase(),
    }))

    const resumoMoedas = Object.entries(totaisPorMoeda)
      .map(([moeda, total]) =>
        `${moeda} ${Number(total).toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      )
      .join(' • ')

    return {
      servicosFinanceiros,
      total: totalUnico,
      moeda: moedaPrincipal,
      resumoMoedas,
    }
  }

  async function salvarReferenciaHC() {
    if (!cotacao) return

    setSalvandoRef(true)

    const { error } = await supabase
      .from('cotacoes')
      .update({ referencia_hc: referenciaHC || null })
      .eq('id', cotacao.id)

    setSalvandoRef(false)

    if (error) {
      alert('Erro ao salvar Referência HC')
      console.log(error)
      return
    }

    alert('Referência HC salva com sucesso')
    carregar()
  }

  async function enviarEmailCotacao(cotacaoAtualizada: any) {
    if (!cotacaoAtualizada?.solicitante_email) {
      alert('E-mail do solicitante não encontrado.')
      return false
    }

    try {
      setEnviandoEmail(true)

      const response = await fetchAutenticado('/api/enviar-email-cotacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cotacaoAtualizada.solicitante_email,
          nome: cotacaoAtualizada.importador || cotacaoAtualizada.exportador || cotacaoAtualizada.cliente_final,
          referencia_hc: cotacaoAtualizada.referencia_hc,
          link: `${window.location.origin}/cliente/minhas-cotacoes`,
        }),
      })

      const resultado = await response.json().catch(() => null)

      if (!response.ok) {
        console.error(resultado)
        alert('A cotação foi disponibilizada, mas houve erro ao enviar o e-mail.')
        return false
      }

      setEmailEnviado(true)
      return true
    } catch (err) {
      console.error(err)
      alert('A cotação foi disponibilizada, mas houve erro ao enviar o e-mail.')
      return false
    } finally {
      setEnviandoEmail(false)
    }
  }

  async function atualizarStatus(status: string) {
    setEmailEnviado(false)

    const { data, error } = await supabase
      .from('cotacoes')
      .update({
        status,
        referencia_hc: referenciaHC || cotacao?.referencia_hc || null,
      })
      .eq('id', params.id)
      .select()
      .single()

    if (error) {
      alert('Erro ao atualizar status')
      return
    }

    if (status === 'COTAÇÃO DISPONÍVEL') {
      await enviarEmailCotacao(data)
    }

    carregar()
  }

  async function anexarPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !cotacao) return

    if (file.type !== 'application/pdf') {
      alert('Envie apenas arquivo PDF')
      return
    }

    setEmailEnviado(false)
    setUploading(true)

    const nomeLimpo = file.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .replace(/_+/g, '_')

    const nomeArquivo = `${cotacao.id}-${Date.now()}-${nomeLimpo}`

    const { error } = await supabase.storage
      .from('cotacoes')
      .upload(nomeArquivo, file, {
        upsert: true,
        contentType: 'application/pdf',
      })

    if (error) {
      console.log(error)
      alert(JSON.stringify(error))
      setUploading(false)
      return
    }

    const { data } = supabase.storage
      .from('cotacoes')
      .getPublicUrl(nomeArquivo)

    const { data: cotacaoAtualizada, error: erroUpdate } = await supabase
      .from('cotacoes')
      .update({
        pdf_cotacao_url: data.publicUrl,
        pdf_nome: file.name,
        referencia_hc: referenciaHC || cotacao.referencia_hc || null,
        status: 'COTAÇÃO DISPONÍVEL',
      })
      .eq('id', cotacao.id)
      .select()
      .single()

    setUploading(false)

    if (erroUpdate) {
      console.log(erroUpdate)
      alert('PDF enviado, mas houve erro ao atualizar a cotação.')
      return
    }

    await enviarEmailCotacao(cotacaoAtualizada)
    await carregar()
  }

  async function converterEmEmbarque() {
    if (!cotacao) return

    let reconversaoVinculoExcluido = false

    if (cotacao.embarque_id) {
      if (embarqueVinculado) {
        alert('Esta cotação já foi convertida em embarque.')
        window.location.href = `/admin/embarques/${embarqueVinculado.id}`
        return
      }

      if (!vinculoEmbarqueAusente) {
        alert(
          'Não foi possível confirmar se o embarque vinculado ainda existe.\n\n' +
            'Atualize a página e tente novamente. O vínculo não será alterado enquanto a consulta estiver indisponível.'
        )
        return
      }

      const confirmarReconversao = confirm(
        'O embarque anteriormente vinculado a esta cotação foi excluído.\n\n' +
          'Deseja remover somente o vínculo antigo e criar um novo embarque a partir desta cotação?\n\n' +
          'Nenhum vínculo será procurado por AWB ou referência. O novo embarque será criado com AWB AGUARDANDO AWB.'
      )

      if (!confirmarReconversao) return

      const statusLiberado =
        String(cotacao.status || '').trim().toUpperCase() === 'CONVERTIDA EM EMBARQUE'
          ? 'APROVADA'
          : cotacao.status

      const { data: cotacaoLiberada, error: erroLiberarCotacao } = await supabase
        .from('cotacoes')
        .update({
          embarque_id: null,
          status: statusLiberado,
        })
        .eq('id', cotacao.id)
        .eq('embarque_id', cotacao.embarque_id)
        .select('id')
        .maybeSingle()

      if (erroLiberarCotacao || !cotacaoLiberada) {
        console.error('Erro ao liberar vínculo antigo da cotação:', erroLiberarCotacao)
        alert(
          'Não foi possível remover o vínculo antigo da cotação. Atualize a página antes de tentar novamente. Nenhum novo embarque foi criado.'
        )
        return
      }

      setCotacao({
        ...cotacao,
        embarque_id: null,
        status: statusLiberado,
      })
      setEmbarqueVinculado(null)
      setErroEmbarqueVinculado('')
      setVinculoEmbarqueAusente(false)
      reconversaoVinculoExcluido = true
    }

    if (!reconversaoVinculoExcluido) {
      const confirmar = confirm(
        'Converter esta cotação em embarque?\n\nO embarque será criado com AWB AGUARDANDO AWB. Os valores, serviços, documentos e vínculo do cliente serão levados da cotação.'
      )

      if (!confirmar) return
    }

    setConvertendo(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        alert('Admin não identificado. Faça login novamente.')
        return
      }

      const { data: perfilAdmin } = await supabase
        .from('perfis')
        .select('nome, email')
        .eq('id', user.id)
        .single()

      const dadosEmissor: any = dadosEmissorObjeto()
      const formEmissor =
        dadosEmissor?.form && typeof dadosEmissor.form === 'object'
          ? dadosEmissor.form
          : {}

      const servico = cotacao.servico || cotacao.tipo_operacao || formEmissor.servico || null
      const operacao = normalizarTexto(servico)
      const empresaSolicitante =
        cotacao.cliente_final ||
        cotacao.empresa_solicitante ||
        formEmissor.empresa_solicitante ||
        null

      const ehImportacao = operacao.includes('IMPORT')
      const ehExportacao = operacao.includes('EXPORT')

      const exportador =
        cotacao.exportador ||
        (ehExportacao ? empresaSolicitante : null)

      const importador =
        cotacao.importador ||
        (ehImportacao ? empresaSolicitante : null)

      const pesoReal =
        numero(cotacao.peso_real) ??
        numero(dadosEmissor?.resumo?.pesoReal) ??
        numero(dadosEmissor?.resumo?.pesoBruto) ??
        numero(cotacao.peso)

      const pesoTaxado =
        numero(cotacao.peso_taxado) ??
        numero(dadosEmissor?.resumo?.pesoTaxado) ??
        numero(cotacao.peso)

      const financeiroCotacao = dadosFinanceirosCotacao()
      const transportadoraSelecionada = transportadoraSelecionadaCotacao()

      let clienteVinculadoId = cotacao.usuario_id || null
      let empresaClienteId: string | null = null

      if (clienteVinculadoId) {
        const { data: perfilCliente } = await supabase
          .from('perfis')
          .select('id, empresa_id')
          .eq('id', clienteVinculadoId)
          .maybeSingle()

        empresaClienteId = perfilCliente?.empresa_id || null
      } else if (cotacao.solicitante_email) {
        const { data: perfilCliente } = await supabase
          .from('perfis')
          .select('id, empresa_id')
          .ilike('email', String(cotacao.solicitante_email).trim())
          .eq('tipo_acesso', 'cliente')
          .maybeSingle()

        clienteVinculadoId = perfilCliente?.id || null
        empresaClienteId = perfilCliente?.empresa_id || null
      }

      const observacoesConversao = [
        'Embarque criado a partir da cotação.',
        `Serviço: ${servico || '-'}`,
        `Transportadora da cotação: ${transportadoraSelecionada || '-'}`,
        `Transportadoras consultadas: ${transportadorasTexto()}`,
        `Valor mercadoria: ${cotacao.moeda || formEmissor.moeda || ''} ${cotacao.valor_mercadoria || formEmissor.valor_mercadoria || '-'}`,
        financeiroCotacao.resumoMoedas
          ? `Total da cotação: ${financeiroCotacao.resumoMoedas}`
          : '',
        `Descrição: ${cotacao.descricao_mercadoria || formEmissor.descricao_mercadoria || '-'}`,
        `Observações do cliente: ${cotacao.observacoes || formEmissor.observacoes || '-'}`,
      ]
        .filter(Boolean)
        .join('\n')

      const { data: novoEmbarque, error } = await supabase
        .from('embarques')
        .insert([
          {
            usuario_id: clienteVinculadoId,
            empresa_id: empresaClienteId,
            cliente_final: empresaSolicitante || importador || exportador || null,

            criado_por_admin_id: user.id,
            criado_por_admin_nome: perfilAdmin?.nome || user.email || null,
            criado_por_admin_email: perfilAdmin?.email || user.email || null,

            responsavel_id: user.id,
            responsavel_nome: perfilAdmin?.nome || user.email || null,
            responsavel_email: perfilAdmin?.email || user.email || null,

            exportador,
            importador,
            referencia_cliente: cotacao.referencia_cliente || null,
            referencia_hc: referenciaHC || cotacao.referencia_hc || null,

            awb: `AGUARDANDO AWB:${cotacao.id}`,
            transportadora: transportadoraSelecionada,
            servico,
            origem: cotacao.origem || formEmissor.origem || null,
            destino: cotacao.destino || formEmissor.destino || null,

            peso_real: pesoReal,
            peso_taxado: pesoTaxado,

            valor_cobrado_cliente:
              financeiroCotacao.total > 0 ? financeiroCotacao.total : null,
            moeda_cobranca: financeiroCotacao.moeda || 'USD',
            taxa_conversao: null,
            spread_percentual: null,
            servicos_financeiros: financeiroCotacao.servicosFinanceiros,

            status_operacional: 'Aguardando AWB',
            data_envio: null,
            data_prevista: null,
            ultima_atualizacao: new Date().toISOString(),
            observacoes: observacoesConversao,
          },
        ])
        .select()
        .single()

      if (error) {
        console.log(error)
        alert(error.message)
        return
      }

      if (clienteVinculadoId) {
        const { error: erroVinculo } = await supabase
          .from('embarque_clientes')
          .upsert(
            [
              {
                embarque_id: novoEmbarque.id,
                cliente_id: clienteVinculadoId,
              },
            ],
            { onConflict: 'embarque_id,cliente_id' }
          )

        if (erroVinculo) {
          console.error('Embarque criado, mas houve erro ao vincular cliente:', erroVinculo)
        }
      }

      for (const doc of documentosCliente) {
        const { error: erroDocumento } = await supabase.from('documentos_embarques').insert([
          {
            embarque_id: novoEmbarque.id,
            nome: doc.nome,
            url: doc.url,
            caminho: doc.caminho || null,
          },
        ])

        if (erroDocumento) {
          console.error('Erro ao copiar documento da cotação:', erroDocumento)
        }
      }

      const pdfCotacaoUrl =
        cotacao.pdf_cotacao_url || cotacao.arquivo_resposta_url || null

      if (pdfCotacaoUrl) {
        const { error: erroPdf } = await supabase.from('documentos_embarques').insert([
          {
            embarque_id: novoEmbarque.id,
            nome: cotacao.pdf_nome
              ? `Cotação aprovada - ${cotacao.pdf_nome}`
              : 'Cotação aprovada - PDF',
            url: pdfCotacaoUrl,
            caminho: null,
          },
        ])

        if (erroPdf) {
          console.error('Erro ao vincular PDF da cotação ao embarque:', erroPdf)
        }
      }

      const { error: erroCotacao } = await supabase
        .from('cotacoes')
        .update({
          status: 'CONVERTIDA EM EMBARQUE',
          embarque_id: novoEmbarque.id,
          referencia_hc: referenciaHC || cotacao.referencia_hc || null,
        })
        .eq('id', cotacao.id)

      if (erroCotacao) {
        console.error('Embarque criado, mas houve erro ao atualizar a cotação:', erroCotacao)
      }

      await supabase.from('timeline_embarques').insert([
        {
          embarque_id: novoEmbarque.id,
          status: 'CRIADO POR COTAÇÃO',
          descricao:
            financeiroCotacao.total > 0
              ? `Embarque criado automaticamente a partir da cotação aprovada com ${financeiroCotacao.servicosFinanceiros.length} serviço(s) e total ${financeiroCotacao.moeda} ${financeiroCotacao.total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
              : 'Embarque criado automaticamente a partir de uma cotação aprovada.',
        },
      ])

      // HC_CRIADO_COTACAO_PRESERVA_STATUS_V1: o gatilho da timeline copia o nome do evento para o status;
      // o evento é só histórico, o embarque continua "Aguardando AWB".
      await supabase
        .from('embarques')
        .update({ status_operacional: 'Aguardando AWB' })
        .eq('id', novoEmbarque.id)
        .eq('status_operacional', 'CRIADO POR COTAÇÃO')

      alert(
        'Embarque criado com sucesso.\n\nAgora informe o AWB. Ao salvar o número real, o portal tentará atualizar o rastreio imediatamente.'
      )
      window.location.href = `/admin/embarques/${novoEmbarque.id}`
    } catch (erro: any) {
      console.error('Erro ao converter cotação em embarque:', erro)
      alert(erro?.message || 'Erro ao converter cotação em embarque.')
    } finally {
      setConvertendo(false)
    }
  }

  function formatarTamanho(bytes?: number) {
    if (!bytes) return '-'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  }

  if (!cotacao) {
    return <main className="p-10 text-white">Carregando cotação...</main>
  }

  return (
    <main className="w-full max-w-none p-8 text-white">
      <div className="mb-8 flex flex-col lg:flex-row justify-between gap-5">
        <div>
          <p className="text-blue-400 font-black mb-2">Comercial</p>
          <h1 className="text-5xl font-black mb-2">Cotação 360</h1>
          <p className="text-slate-400 text-lg">
            Visão completa, edição, documentos, proposta e conversão em embarque.
          </p>
        </div>

        <a
          href="/admin/cotacoes"
          className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold h-fit"
        >
          Voltar para fila
        </a>
      </div>

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Resumo</h2>

        <div className="form-grid">
          <div>
            <strong className="text-slate-400">Solicitante</strong>
            <p>{cotacao.solicitante_email || '-'}</p>
          </div>

          <div>
            <strong className="text-slate-400">Referência cliente</strong>
            <p>{cotacao.referencia_cliente || '-'}</p>
          </div>

          <div>
            <strong className="text-slate-400">Status</strong>
            <p>{cotacao.status}</p>
          </div>

          <div>
            <strong className="text-slate-400">Arquivo resposta HC</strong>
            <p>{cotacao.pdf_nome || 'Nenhum PDF anexado'}</p>
          </div>
        </div>
      </section>

      {/* HC_REVISOES_COTACOES_V1 */}
      <section className="card mb-8 border border-indigo-500/60">
        <h2 className="text-2xl font-black mb-2">Histórico e revisões da cotação</h2>
        <p className="text-sm text-slate-400 mb-5">Cada PDF publicado permanece salvo como uma versão. A restauração cria outra versão sem apagar as anteriores.</p>
        {alteracoesClienteHC.length > 0 && (
          <div className="mb-5 rounded-2xl border border-amber-500/50 bg-amber-950/20 p-4">
            <h3 className="font-black text-amber-300 mb-3">Alterações enviadas pelo cliente</h3>
            {alteracoesClienteHC.map((alteracao:any) => (
              <details key={alteracao.id} className="mb-2 rounded-lg border border-amber-900/60 p-3">
                <summary className="cursor-pointer font-bold">{new Date(alteracao.criado_em).toLocaleString('pt-BR')} • {Object.keys(alteracao.alterados || {}).length} campo(s) modificado(s)</summary>
                <div className="overflow-x-auto mt-3"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Campo</th><th className="p-2">Antes</th><th className="p-2">Depois</th></tr></thead><tbody>
                  {Object.entries(alteracao.alterados || {}).map(([campo,mudanca]:any) => (
                    <tr key={campo} className="border-t border-slate-700"><td className="p-2 font-bold">{campo}</td><td className="p-2 break-all">{resumoAlteracaoHC(mudanca.antes)}</td><td className="p-2 break-all text-amber-200">{resumoAlteracaoHC(mudanca.depois)}</td></tr>
                  ))}
                </tbody></table></div>
              </details>
            ))}
          </div>
        )}
        {versoesHC.length === 0 ? <p className="text-slate-400">Nenhuma versão de PDF registrada ainda.</p> : (
          <div className="flex flex-col gap-3">
            {versoesHC.map((v:any) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-900 bg-[#020817] p-4">
                <div><p className="font-black">Versão {String(v.numero).padStart(3,'0')} {v.origem==='RESTAURADA' ? `(restaurada da ${String(v.versao_origem).padStart(3,'0')})` : ''}</p>
                <p className="text-xs text-slate-400">{new Date(v.criado_em).toLocaleString('pt-BR')} • {v.pdf_nome || 'PDF sem nome'}</p></div>
                <div className="flex flex-wrap gap-2">
                  {v.pdf_url && <a href={v.pdf_url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-slate-700 px-4 py-2 font-bold">Abrir PDF</a>}
                  <button disabled={restaurandoVersaoHC!==null || !!cotacao?.embarque_id} onClick={()=>restaurarVersaoHC(v.numero)}
                    className="rounded-lg bg-indigo-600 px-4 py-2 font-bold disabled:opacity-40">{restaurandoVersaoHC===v.numero ? 'Restaurando...' : 'Recuperar versão'}</button>
                </div>
              </div>
            ))}
          </div>
        )}
        {cotacao?.embarque_id && <p className="mt-3 text-amber-300 text-sm">Restauração bloqueada enquanto houver embarque vinculado.</p>}
      </section>

      {/* HC_COTACAO_CLIENTE_EMISSOR_INTEGRADO_V1 */}
      <section className="mb-8 rounded-3xl border border-blue-500/60 bg-blue-950/30 p-5 shadow-[0_0_28px_rgba(37,99,235,0.08)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-400">Emissor comercial completo</p>
            <h2 className="mt-1 text-xl font-black">Preencher valores e gerar proposta HC</h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-300">
              Continue esta solicitação no mesmo emissor das cotações manuais. Os dados do cliente,
              volumes, documentos e a referência HC são preservados.
            </p>
          </div>
          <a
            href={`/admin/cotacoes/nova?editar=${encodeURIComponent(String(cotacao.id))}`}
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-blue-400 bg-blue-600 px-5 py-3 font-black text-white shadow-lg shadow-blue-950/50 hover:bg-blue-500"
          >
            ✎ Abrir no emissor completo
          </a>
        </div>
        {cotacao.embarque_id ? (
          <p className="mt-3 text-xs font-bold text-amber-300">
            Atenção: esta cotação já está vinculada a um embarque. Confirme os valores antes de alterar a proposta.
          </p>
        ) : null}
      </section>

      <section className="card mb-8 border border-blue-800/70">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
          <div>
            <p className="text-blue-400 font-black">Cotação 360</p>
            <h2 className="text-2xl font-black">Editar dados da cotação</h2>
            <p className="text-sm text-slate-400 mt-1">
              Altere os dados comerciais e operacionais sem perder PDFs, anexos, status ou vínculo com embarque.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModoEdicao((valor) => !valor)}
            className="rounded-xl bg-blue-600 px-5 py-3 font-black hover:bg-blue-500"
          >
            {modoEdicao ? 'Fechar edição' : '✏️ Editar cotação'}
          </button>
        </div>

        {modoEdicao ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[
                ['solicitante_email', 'E-mail solicitante'],
                ['referencia_cliente', 'Referência cliente'],
                ['cliente_final', 'Cliente / empresa'],
                ['exportador', 'Exportador'],
                ['importador', 'Importador'],
                ['servico', 'Serviço'],
                ['transportadoras_consulta', 'Transportadoras (separadas por vírgula)'],
                ['origem', 'Origem'],
                ['destino', 'Destino'],
                ['peso_real', 'Peso real'],
                ['peso_taxado', 'Peso taxado'],
                ['dimensoes', 'Dimensões'],
                ['moeda', 'Moeda'],
                ['valor_mercadoria', 'Valor da mercadoria'],
              ].map(([campo, titulo]) => (
                <label key={campo} className="block">
                  <span className="mb-2 block text-sm font-bold text-slate-400">
                    {titulo}
                  </span>
                  <input
                    value={formEdicao[campo] ?? ''}
                    onChange={(e) => alterarCampoEdicao(campo, e.target.value)}
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-400">
                  Descrição da mercadoria
                </span>
                <textarea
                  className="min-h-32 w-full rounded-xl border border-slate-700 bg-[#020817] p-4"
                  value={formEdicao.descricao_mercadoria ?? ''}
                  onChange={(e) =>
                    alterarCampoEdicao('descricao_mercadoria', e.target.value)
                  }
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-400">
                  Observações
                </span>
                <textarea
                  className="min-h-32 w-full rounded-xl border border-slate-700 bg-[#020817] p-4"
                  value={formEdicao.observacoes ?? ''}
                  onChange={(e) => alterarCampoEdicao('observacoes', e.target.value)}
                />
              </label>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-xl font-black">Volumes</h3>
                <button
                  type="button"
                  onClick={adicionarVolumeEdicao}
                  className="rounded-xl bg-slate-700 px-4 py-2 font-black hover:bg-slate-600"
                >
                  + Adicionar volume
                </button>
              </div>

              <div className="space-y-3">
                {(formEdicao.volumes || []).map((volume: any, index: number) => (
                  <div
                    key={index}
                    className="grid grid-cols-2 md:grid-cols-6 gap-3 rounded-2xl border border-slate-800 bg-[#020817] p-4"
                  >
                    {[
                      ['quantidade', 'Qtd'],
                      ['comprimento_cm', 'Comp. cm'],
                      ['largura_cm', 'Larg. cm'],
                      ['altura_cm', 'Alt. cm'],
                      ['peso_kg', 'Peso kg'],
                    ].map(([campo, titulo]) => (
                      <label key={campo}>
                        <span className="mb-1 block text-xs font-bold text-slate-500">
                          {titulo}
                        </span>
                        <input
                          value={volume[campo] ?? ''}
                          onChange={(e) =>
                            alterarVolumeEdicao(index, campo, e.target.value)
                          }
                        />
                      </label>
                    ))}

                    <button
                      type="button"
                      onClick={() => removerVolumeEdicao(index)}
                      className="self-end rounded-xl bg-red-800 px-3 py-3 font-black hover:bg-red-700"
                    >
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-slate-800 pt-5">
              <button
                type="button"
                onClick={salvarEdicaoCompleta}
                disabled={salvandoCotacao}
                className="rounded-xl bg-green-700 px-6 py-3 font-black hover:bg-green-600 disabled:opacity-60"
              >
                {salvandoCotacao ? 'Salvando...' : '💾 Salvar alterações'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setModoEdicao(false)
                  carregar()
                }}
                disabled={salvandoCotacao}
                className="rounded-xl bg-slate-700 px-6 py-3 font-black hover:bg-slate-600 disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Modo de edição fechado. Os dados atuais permanecem protegidos contra alterações acidentais.
          </p>
        )}
      </section>

      {cotacao.embarque_id ? (
        <section className="card mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div>
              <p className="text-cyan-400 font-bold mb-1">Vínculo do embarque</p>
              <h2 className="text-2xl font-black">Embarque convertido</h2>
              <p className="mt-1 text-sm text-slate-400">
                AWB e transportadora abaixo são lidos do embarque atual pelo ID estável salvo na cotação.
              </p>
            </div>

            {embarqueVinculado ? (
              <a
                href={`/admin/embarques/${embarqueVinculado.id}`}
                className="rounded-xl bg-cyan-700 px-5 py-3 font-black text-white hover:bg-cyan-600"
              >
                Abrir embarque
              </a>
            ) : null}
          </div>

          {embarqueVinculado ? (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-cyan-800 bg-cyan-950/20 p-4">
                <p className="text-xs font-black uppercase text-slate-500">AWB atual</p>
                <p className="mt-2 text-xl font-black text-cyan-300">
                  {awbEmbarqueVinculado()}
                </p>
              </div>

              <div className="rounded-2xl border border-cyan-800 bg-cyan-950/20 p-4">
                <p className="text-xs font-black uppercase text-slate-500">
                  Transportadora atual
                </p>
                <p className="mt-2 text-xl font-black text-white">
                  {embarqueVinculado.transportadora || '-'}
                </p>
              </div>

              <div className="rounded-2xl border border-cyan-800 bg-cyan-950/20 p-4">
                <p className="text-xs font-black uppercase text-slate-500">Serviço atual</p>
                <p className="mt-2 text-xl font-black text-white">
                  {embarqueVinculado.servico || '-'}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-red-700 bg-red-950/30 p-5">
              <p className="font-black text-red-300">⚠ Vínculo de embarque não encontrado</p>
              <p className="mt-2 text-sm font-semibold text-red-100/80">
                {erroEmbarqueVinculado ||
                  'O embarque vinculado não foi localizado no cadastro atual.'}
              </p>
              <p className="mt-3 break-all text-xs font-bold text-slate-400">
                ID salvo na cotação: {String(cotacao.embarque_id)}
              </p>
              <p className="mt-2 text-xs font-semibold text-slate-500">
                Nenhum vínculo será alterado automaticamente por AWB, transportadora ou referência.
              </p>

              {vinculoEmbarqueAusente ? (
                <button
                  type="button"
                  onClick={converterEmEmbarque}
                  disabled={convertendo}
                  className="mt-4 rounded-xl bg-green-700 px-5 py-3 font-black text-white hover:bg-green-600 disabled:opacity-60"
                >
                  {convertendo
                    ? 'Reconectando...'
                    : '🚚 Remover vínculo antigo e converter novamente'}
                </button>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Dados da operação</h2>

        <div className="form-grid">
          <Info titulo="Exportador" valor={exportadorCotacao() || '-'} />
          <Info titulo="Importador" valor={importadorCotacao() || '-'} />
          <Info titulo="Serviço" valor={servicoCotacao()} />
          <Info titulo="Transportadoras consultadas" valor={transportadorasTexto()} />
          <Info titulo="Origem" valor={cotacao.origem || '-'} />
          <Info titulo="Destino" valor={cotacao.destino || '-'} />
          <Info titulo="Peso real" valor={pesoRealCotacao() ? `${pesoRealCotacao()} kg` : '-'} />
          <Info titulo="Peso taxado" valor={pesoTaxadoCotacao() ? `${pesoTaxadoCotacao()} kg` : '-'} />
          <Info titulo="Dimensões gerais" valor={cotacao.dimensoes || '-'} />
          <Info titulo="Valor da mercadoria" valor={`${cotacao.moeda || ''} ${cotacao.valor_mercadoria || '-'}`} />
        </div>
      </section>

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">
          Documentos enviados pelo cliente
        </h2>

        {documentosCliente.length === 0 ? (
          <p className="text-slate-400">
            Nenhum documento enviado pelo cliente.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {documentosCliente.map((doc) => (
              <div
                key={doc.id}
                className="border border-blue-900 rounded-2xl p-5 bg-[#071225]"
              >
                <p className="font-black text-white mb-2">
                  📎 {doc.nome || 'Documento'}
                </p>

                <p className="text-slate-400 text-sm mb-4">
                  {formatarTamanho(doc.tamanho)}
                </p>

                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-green-600 hover:bg-green-500 px-4 py-2 rounded-xl text-white font-bold inline-block"
                >
                  Abrir documento
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Referência HC</h2>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-end">
          <div>
            <label className="block text-slate-400 font-bold mb-2">
              Número de referência da cotação
            </label>

            <input
              type="text"
              value={referenciaHC}
              onChange={(e) => setReferenciaHC(e.target.value)}
              placeholder="Ex: HC-2026-0001"
            />
          </div>

          <button
            onClick={salvarReferenciaHC}
            disabled={salvandoRef}
            className="bg-blue-600 hover:bg-blue-500 px-6 py-4 rounded-2xl font-bold disabled:opacity-60"
          >
            {salvandoRef ? 'Salvando...' : 'Salvar referência'}
          </button>
        </div>
      </section>

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Mercadoria</h2>

        <p className="text-slate-300 leading-8">
          {cotacao.descricao_mercadoria || 'Sem descrição informada.'}
        </p>

        <h3 className="text-xl font-black mt-8 mb-3">Observações</h3>

        <p className="text-slate-300 leading-8">
          {cotacao.observacoes || 'Sem observações.'}
        </p>
      </section>

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Volumes</h2>

        {!cotacao.volumes || cotacao.volumes.length === 0 ? (
          <p className="text-slate-400">Nenhum volume informado.</p>
        ) : (
          <div className="overflow-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Qtd</th>
                  <th>Comprimento</th>
                  <th>Largura</th>
                  <th>Altura</th>
                  <th>Peso</th>
                </tr>
              </thead>

              <tbody>
                {cotacao.volumes.map((volume: any, index: number) => (
                  <tr key={index}>
                    <td>{volume.quantidade}</td>
                    <td>{volume.comprimento_cm} cm</td>
                    <td>{volume.largura_cm} cm</td>
                    <td>{volume.altura_cm} cm</td>
                    <td>{volume.peso_kg} kg</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <EmissorCotacaoHC
        cotacao={cotacao}
        referenciaHC={referenciaHC || cotacao?.referencia_hc || ''}
        onPdfSalvo={carregar}
        enviarEmailCotacao={enviarEmailCotacao}
      />

      <section className="card mb-8">
        <h2 className="text-2xl font-black mb-6">Resposta da cotação</h2>

        <div className="flex gap-4 flex-wrap items-center">
          <label className="btn-primary cursor-pointer">
            {uploading ? 'Enviando PDF...' : 'Anexar PDF da cotação'}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={anexarPdf}
            />
          </label>

          {cotacao.pdf_cotacao_url && (
            <a
              href={cotacao.pdf_cotacao_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              Abrir PDF anexado
            </a>
          )}

          {/* HC_COTACAO_360_DISPONIBILIZACAO_V1 */}
          {![
            'COTAÇÃO DISPONÍVEL',
            'APROVADA',
            'AUTORIZADA',
            'RECUSADA',
            'SEM RETORNO',
            'COTAÇÃO PERDIDA',
            'CONVERTIDA EM EMBARQUE',
          ].includes(String(cotacao?.status || '').trim().toUpperCase()) ? (
            <button
              onClick={() => atualizarStatus('COTAÇÃO DISPONÍVEL')}
              disabled={enviandoEmail}
              className="bg-emerald-600 hover:bg-emerald-500 px-5 py-3 rounded-xl font-bold disabled:opacity-60"
            >
              {enviandoEmail
                ? 'Enviando e-mail...'
                : 'Disponibilizar cotação e notificar cliente'}
            </button>
          ) : String(cotacao?.status || '').trim().toUpperCase() ===
            'COTAÇÃO DISPONÍVEL' ? (
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/30 px-5 py-3">
              <p className="font-black text-emerald-300">
                ✅ Cotação já disponível ao cliente
              </p>

              {dadosEmissorObjeto()?.cotacao_disponivel_em ? (
                <p className="mt-1 text-sm text-slate-400">
                  Disponibilizada em{' '}
                  {new Date(
                    dadosEmissorObjeto().cotacao_disponivel_em
                  ).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              ) : (
                <p className="mt-1 text-sm text-slate-500">
                  Data de disponibilização não registrada.
                </p>
              )}
            </div>
          ) : null}
        </div>

        {emailEnviado && (
          <div className="mt-4 bg-blue-900/30 border border-blue-500 rounded-xl p-4">
            <p className="text-blue-400 font-bold">
              E-mail enviado com sucesso
            </p>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="text-2xl font-black mb-6">Ações</h2>

        <div className="flex gap-4 flex-wrap">
          <button onClick={() => atualizarStatus('EM ANÁLISE')}>
            Marcar em análise
          </button>

          <button
            onClick={() => atualizarStatus('AGUARDANDO TRANSPORTADORA')}
            className="bg-purple-600 hover:bg-purple-500"
          >
            Aguardando transportadora
          </button>

          {cotacao.status === 'COTAÇÃO DISPONÍVEL' && (
            <button
              onClick={() => atualizarStatus('APROVADA')}
              className="bg-green-700 hover:bg-green-600"
            >
              Aprovar cotação
            </button>
          )}

          <button
            onClick={() => atualizarStatus('RECUSADA')}
            className="bg-red-600 hover:bg-red-500"
          >
            Recusar
          </button>

          {(cotacao.status === 'APROVADA' || cotacao.status === 'AUTORIZADA') && (
            <button
              onClick={converterEmEmbarque}
              disabled={convertendo}
              className="bg-green-700 hover:bg-green-600 disabled:opacity-60"
            >
              {convertendo ? 'Convertendo...' : '🚚 Converter em embarque'}
            </button>
          )}
        </div>
      </section>
    </main>
  )
}

function Info({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div>
      <strong className="text-slate-400">{titulo}</strong>
      <p>{valor || '-'}</p>
    </div>
  )
}
