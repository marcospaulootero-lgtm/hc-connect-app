'use client'
import { fetchAutenticado } from '@/lib/fetchAutenticado'

import Link from 'next/link'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { STATUS_ITEM_CANCELADO_NA_FATURA, itemCanceladoNaFatura } from '@/lib/itemFaturaTransportadora'
import { formatarEntradaValorBR, numeroValorBR } from '@/lib/valorContabil'

type FaturaTransportadora = {
  id: string
  transportadora: string
  conta: string | null
  numero_fatura: string | null
  emissao: string | null
  vencimento: string | null
  data_pagamento: string | null
  utilizado_para: string | null
  dias_restantes: string | null
  status_recebimento_fatura: string | null
  status_contestacao: string | null
  diferenca_fatura: number | null
  situacao: string | null
  total: number | null
  valor_contestado: number | null
  pago_ajustado: number | null
  saldo: number | null
  moeda: string | null
  arquivo_pdf: string | null
  observacoes: string | null
  arquivada: boolean | null
  criado_em: string | null
  atualizado_em: string | null
}

type ItemFaturaConciliacao = {
  id: string
  fatura_transportadora_id: string
  awb: string | null
  valor_compra: number | null
  financeiro_embarque_id: string | null
  status_lancamento?: string | null
  observacao?: string | null
  tipo_lancamento?: string | null
}

type ProcessoFinanceiroConciliacao = {
  id: string
  awb: string | null
  cliente: string | null
  valor_cobranca: number | null
  recebimento: string | null
}

type EmbarqueSemFinanceiro = {
  id: string
  status: string | null
  arquivado: boolean
  clientes: string[]
  faturas: { numero: string | null; status: string | null }[]
}

type StatusConciliacao =
  | 'SEM_CONCILIACAO'
  | 'AGUARDANDO_RECEBIMENTO'
  | 'COBERTURA_INSUFICIENTE'
  | 'PRONTA_PARA_PAGAR'
  | 'PAGA_COM_PENDENCIA'
  | 'PAGA_COBERTA'
  | 'PAGA_ABAIXO_CUSTO' // HC_PAGA_ABAIXO_CUSTO_V1
  | 'PAGA_SEM_CONFERENCIA'

type ItemConciliado = {
  item: ItemFaturaConciliacao
  processo: ProcessoFinanceiroConciliacao | null
  recebido: boolean
  valorCliente: number // HC_CONCILIACAO_IMPOSTO_CLIENTE_V1: frete (valor_cobranca) ou, em fatura de imposto, o imposto cobrado do cliente
  impostoNaoFaturado?: boolean
}

// HC_CONCILIACAO_IMPOSTO_CLIENTE_V1: imposto cobrado do cliente no processo (fatura complementar/itens de imposto).
type ImpostoClienteAwb = {
  faturado: boolean
  pago: boolean
  soAnexo: boolean
  valor: number
  faturas: string[]
}

type ResumoConciliacao = {
  status: StatusConciliacao
  itens: ItemConciliado[]
  cancelados: ItemFaturaConciliacao[]
  contestados: ItemFaturaConciliacao[] // HC_CONTESTAR_AWB_SEM_PROCESSO_V1
  totalItens: number
  recebidos: number
  pendentes: number
  naoLocalizados: number
  valorRecebido: number
  valorPendente: number
  cobertura: number
  todosRecebidos: boolean
  coberturaSuficiente: boolean
  liberadaPagamento: boolean
}

type ItemImportacaoPdf = {
  awb: string
  referencia: string | null
  data_envio: string | null
  valor_compra: number
  processo_encontrado?: boolean
  financeiro_id?: string | null
  valor_compra_atual?: number | null
  cliente?: string | null
}

type PreviewImportacaoPdf = {
  transportadora: string
  conta: string | null
  numero_fatura: string
  emissao: string | null
  vencimento: string | null
  valor_total: number
  itens: ItemImportacaoPdf[]
}

type FormState = {
  transportadora: string
  conta: string
  numero_fatura: string
  emissao: string
  vencimento: string
  data_pagamento: string
  utilizado_para: string
  situacao: string
  total: string
  valor_contestado: string
  pago_ajustado: string
  saldo: string
  moeda: string
  observacoes: string
}

const formVazio: FormState = {
  transportadora: 'DHL',
  conta: '',
  numero_fatura: '',
  emissao: '',
  vencimento: '',
  data_pagamento: '',
  utilizado_para: '',
  situacao: 'EM ABERTO',
  total: '',
  valor_contestado: '',
  pago_ajustado: '',
  saldo: '',
  moeda: 'BRL',
  observacoes: '',
}

const STORAGE_BUCKET = 'faturas'
const TRANSPORTADORAS_PADRAO = ['DHL', 'FedEx', 'KPM', 'CLIPPER', 'UPS'] // HC_TRANSPORTADORAS_CADASTRO_V1

function normalizarNomeTransportadora(nome: string) {
  const limpo = String(nome || '').trim().replace(/\s+/g, ' ')
  if (limpo.toUpperCase() === 'FEDEX' || limpo.toUpperCase() === 'FED EX') return 'FedEx'
  return limpo.toUpperCase()
}


export default function FaturasTransportadorasPage() {
  const [faturas, setFaturas] = useState<FaturaTransportadora[]>([])
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [importando, setImportando] = useState(false)
  const [arquivoPdfImportacao, setArquivoPdfImportacao] = useState<File | null>(null)
  const [previewPdf, setPreviewPdf] = useState<PreviewImportacaoPdf | null>(null)
  const [importandoPdf, setImportandoPdf] = useState(false)
  const [confirmandoPdf, setConfirmandoPdf] = useState(false)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [editandoId, setEditandoId] = useState<string | null>(null)

  const [form, setForm] = useState<FormState>(formVazio)

  // HC_TRES_CORRECOES_V1_FINANCEIRO: contestacao nao equivale a credito aprovado.
  // O saldo contabil permanece sem abatimento; a previsao considera a contestacao.
  const totalEdicao = numeroValorBR(form.total)
  const contestadoEdicao = numeroValorBR(form.valor_contestado)
  const pagoEdicao = numeroValorBR(form.pago_ajustado)
  const saldoContabilEdicao = (form.data_pagamento || form.situacao === 'FATURA CANCELADA')
    ? 0
    : Math.max(0, Math.round((totalEdicao - pagoEdicao) * 100) / 100)
  const saldoPrevistoEdicao = (form.data_pagamento || form.situacao === 'FATURA CANCELADA')
    ? 0
    : Math.max(0, Math.round((totalEdicao - pagoEdicao - contestadoEdicao) * 100) / 100)
  const [transportadorasCadastradas, setTransportadorasCadastradas] = useState<string[]>(TRANSPORTADORAS_PADRAO)
  const [exibirCadastroTransportadora, setExibirCadastroTransportadora] = useState(false)
  const [novaTransportadora, setNovaTransportadora] = useState('')
  const [salvandoNovaTransportadora, setSalvandoNovaTransportadora] = useState(false)
  const [erroCadastroTransportadora, setErroCadastroTransportadora] = useState('')

  const [busca, setBusca] = useState('')
  const [filtroTransportadoras, setFiltroTransportadoras] = useState<string[]>([])
  const [filtroSituacoes, setFiltroSituacoes] = useState<string[]>([])
  const [filtroArquivadas, setFiltroArquivadas] = useState('ATIVAS')
  const [filtroPrazo, setFiltroPrazo] = useState('')
  const [filtroDashboard, setFiltroDashboard] = useState('')
  const [ultimaAlteracao, setUltimaAlteracao] = useState('')
  const [selecionadas, setSelecionadas] = useState<string[]>([])
  // HC_PAGAR_LOTE_TRANSP_V1
  const [pagamentoLoteData, setPagamentoLoteData] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [pagamentoLoteBanco, setPagamentoLoteBanco] = useState('')
  const [pagandoLote, setPagandoLote] = useState(false)
  // HC_RESOLVER_CONTESTACAO_AWB_V1
  const [resolucaoContestacao, setResolucaoContestacao] = useState<{
    item: ItemFaturaConciliacao
    fatura: FaturaTransportadora
    aceita: boolean
    abatimento: string
    vencimento: string
    atualizarProcesso: boolean
  } | null>(null)
  const [salvandoResolucao, setSalvandoResolucao] = useState(false)
  const [itensConciliacao, setItensConciliacao] = useState<ItemFaturaConciliacao[]>([])
  const [financeirosConciliacao, setFinanceirosConciliacao] = useState<ProcessoFinanceiroConciliacao[]>([])
  const [filtroConciliacao, setFiltroConciliacao] = useState('TODAS')
  const [faturaConciliacaoAberta, setFaturaConciliacaoAberta] = useState<string | null>(null)

  useEffect(() => {
    const salvo = localStorage.getItem('hc_faturas_transportadoras_filtros')

    if (salvo) {
      try {
        const dados = JSON.parse(salvo)
        setBusca(dados.busca || '')

        const transportadorasSalvas = Array.isArray(dados.filtroTransportadoras)
          ? dados.filtroTransportadoras
          : dados.filtroTransportadora && dados.filtroTransportadora !== 'TODAS'
            ? [dados.filtroTransportadora]
            : []

        const situacoesSalvas = Array.isArray(dados.filtroSituacoes)
          ? dados.filtroSituacoes
          : dados.filtroSituacao && dados.filtroSituacao !== 'TODAS'
            ? [dados.filtroSituacao]
            : []

        setFiltroTransportadoras(transportadorasSalvas)
        setFiltroSituacoes(situacoesSalvas)
        setFiltroArquivadas(dados.filtroArquivadas || 'ATIVAS')
        setFiltroPrazo(dados.filtroPrazo || '')
        setFiltroConciliacao(dados.filtroConciliacao || 'TODAS')
        setUltimaAlteracao(dados.ultimaAlteracao || '')
      } catch (error) {
        console.log('Erro ao carregar filtros salvos:', error)
      }
    }

    aplicarFiltrosDaDashboard()
    carregar()
    carregarTransportadorasCadastradas()
  }, [])

  useEffect(() => {
    const dados = {
      busca,
      filtroTransportadoras,
      filtroSituacoes,
      filtroArquivadas,
      filtroPrazo,
      filtroConciliacao,
      ultimaAlteracao: new Date().toLocaleString('pt-BR'),
    }

    localStorage.setItem('hc_faturas_transportadoras_filtros', JSON.stringify(dados))
    setUltimaAlteracao(dados.ultimaAlteracao)
  }, [busca, filtroTransportadoras, filtroSituacoes, filtroArquivadas, filtroPrazo, filtroConciliacao])


  function aplicarFiltrosDaDashboard() {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams(window.location.search)
    const origemDashboard = params.get('origem') === 'dashboard' || params.get('dash') === '1'
    const origemFinanceiro = params.get('origem') === 'financeiro'

    if (!origemDashboard && !origemFinanceiro) return

    const buscaUrl = params.get('busca') || ''
    const transportadoraUrl = params.get('transportadora') || ''
    const situacaoUrl = params.get('situacao') || ''
    const arquivadasUrl = params.get('arquivadas') || ''
    const prazoUrl = params.get('prazo') || ''
    const conciliacaoUrl = params.get('conciliacao') || ''
    const faturaIdUrl = params.get('fatura_id') || ''
    const abrirDetalhe = params.get('abrir') === '1'

    setBusca(buscaUrl)
    setFiltroTransportadoras(transportadoraUrl ? [transportadoraUrl] : [])
    setFiltroSituacoes(situacaoUrl ? [situacaoUrl] : [])
    setFiltroArquivadas(arquivadasUrl || 'ATIVAS')
    setFiltroPrazo(prazoUrl)
    setFiltroConciliacao(conciliacaoUrl || 'TODAS')

    if (origemFinanceiro && abrirDetalhe && faturaIdUrl) {
      setFaturaConciliacaoAberta(faturaIdUrl)
    }

    const partes = [
      situacaoUrl ? `situação ${situacaoUrl}` : '',
      prazoUrl ? `prazo ${nomeFiltroPrazo(prazoUrl)}` : '',
      transportadoraUrl ? `transportadora ${transportadoraUrl}` : '',
      conciliacaoUrl ? `conciliação ${textoStatusConciliacao(conciliacaoUrl as StatusConciliacao)}` : '',
      buscaUrl ? `busca ${buscaUrl}` : '',
    ].filter(Boolean)

    setFiltroDashboard(
      origemFinanceiro
        ? `Financeiro: ${buscaUrl || 'fatura selecionada'}`
        : partes.length
          ? `Dashboard: ${partes.join(' • ')}`
          : 'Dashboard: faturas filtradas'
    )
  }

  function nomeFiltroPrazo(valor: string) {
    const nomes: Record<string, string> = {
      HOJE: 'vence hoje',
      AMANHA: 'vence amanhã',
      PROXIMOS_7_DIAS: 'próximos 7 dias',
      VENCIDAS: 'vencidas',
      SEM_DATA: 'sem vencimento',
    }

    return nomes[valor] || valor
  }

  function diasAteVencimento(item: FaturaTransportadora) {
    const vencimento = String(item.vencimento || '').slice(0, 10)
    if (!vencimento) return null

    const hoje = new Date(`${hojeISO()}T00:00:00`)
    const dataVencimento = new Date(`${vencimento}T00:00:00`)

    return Math.ceil((dataVencimento.getTime() - hoje.getTime()) / 86400000)
  }

  function passaFiltroPrazo(item: FaturaTransportadora) {
    if (!filtroPrazo) return true

    const vencimento = String(item.vencimento || '').slice(0, 10)
    const dias = diasAteVencimento(item)
    const status = situacaoAutomatica(item)

    if (filtroPrazo === 'SEM_DATA') return !vencimento

    if (dias === null) return false

    if (filtroPrazo === 'VENCIDAS') {
      return status === 'VENCIDA'
    }

    const podeVencer =
      status !== 'PAGA' &&
      status !== 'VENCIDA' &&
      status !== 'CONTESTADA' &&
      status !== 'FATURA CANCELADA'

    if (!podeVencer) return false

    if (filtroPrazo === 'HOJE') return dias === 0
    if (filtroPrazo === 'AMANHA') return dias === 1

    if (filtroPrazo === 'PROXIMOS_7_DIAS') {
      return dias >= 0 && dias <= 7
    }

    return true
  }

  function escolherArquivoPdfDhl() {
    return new Promise<File | null>((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'application/pdf'

      input.onchange = () => {
        resolve(input.files?.[0] || null)
      }

      input.click()
    })
  }

  function dinheiroPdfDhl(valor: any) {
    const numeroValor = Number(valor || 0)
    return numeroValor.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    })
  }

  async function importarPdfDhlSeparado() {
    const arquivo = await escolherArquivoPdfDhl()
    if (!arquivo) return

    try {
      setImportandoPdf(true)

      const formData = new FormData()
      formData.append('arquivo', arquivo)
      formData.append('file', arquivo)
      formData.append('pdf', arquivo)

      const resposta = await fetchAutenticado('/api/faturas-transportadoras/importar-pdf-dhl', {
        method: 'POST',
        body: formData,
      })

      const dados = await resposta.json().catch(() => ({}))

      if (!resposta.ok) {
        throw new Error(dados?.error || 'Erro ao importar PDF DHL.')
      }

      const itens = Array.isArray(dados?.itens)
        ? dados.itens
        : Array.isArray(dados?.resultado?.itens)
          ? dados.resultado.itens
          : Array.isArray(dados?.preview?.itens)
            ? dados.preview.itens
            : []

      const linhasItens = itens.slice(0, 12).map((item: any) => {
        return '• ' + (item.awb || '-') + ' - ' + dinheiroPdfDhl(item.valor_compra)
      })

      const linhasAlerta = [
        'Transportadora: ' + (dados?.transportadora || 'DHL'),
        'Fatura: ' + (dados?.numero_fatura || dados?.fatura || '-'),
        'Total da fatura: ' + dinheiroPdfDhl(dados?.valor_total || dados?.total_fatura),
        'AWBs encontrados no PDF: ' + (dados?.awbs_encontrados ?? itens.length),
        '',
        dados?.mensagem || 'PDF DHL importado.',
        '',
        'Itens salvos: ' + (dados?.itens_salvos ?? itens.length),
        'Custos lançados nos processos: ' + (dados?.custos_lancados ?? 0),
        'Aguardando criação do processo: ' + (dados?.aguardando_processo ?? 0),
        'Processos que já tinham custo: ' + (dados?.ja_tinham_custo ?? 0),
      ]

      if (linhasItens.length > 0) {
        linhasAlerta.push('')
        linhasAlerta.push('AWBs lidos:')
        linhasAlerta.push(...linhasItens)
      }

      alert(linhasAlerta.join('\n'))

      setArquivoPdfImportacao(null)
      setPreviewPdf(null)
      await carregar()
    } catch (error: any) {
      alert('Erro ao importar PDF DHL: ' + (error?.message || 'Erro desconhecido.'))
    } finally {
      setImportandoPdf(false)
    }
  }
  async function carregarItensConciliacao() {
    const resultado: ItemFaturaConciliacao[] = []
    const tamanhoPagina = 1000

    for (let inicio = 0; ; inicio += tamanhoPagina) {
      const { data, error } = await supabase
        .from('faturas_transportadoras_itens')
        .select('id, fatura_transportadora_id, awb, valor_compra, financeiro_embarque_id, status_lancamento, observacao, tipo_lancamento')
        .range(inicio, inicio + tamanhoPagina - 1)

      if (error) throw new Error('Erro ao carregar AWBs das faturas: ' + error.message)

      const pagina = (data as ItemFaturaConciliacao[]) || []
      resultado.push(...pagina)
      if (pagina.length < tamanhoPagina) break
    }

    return resultado
  }

  async function carregarFinanceirosConciliacao() {
    const resultado: ProcessoFinanceiroConciliacao[] = []
    const tamanhoPagina = 1000

    for (let inicio = 0; ; inicio += tamanhoPagina) {
      const { data, error } = await supabase
        .from('financeiro_embarques')
        .select('id, awb, cliente, valor_cobranca, recebimento')
        .range(inicio, inicio + tamanhoPagina - 1)

      if (error) throw new Error('Erro ao carregar recebimentos dos clientes: ' + error.message)

      const pagina = (data as ProcessoFinanceiroConciliacao[]) || []
      resultado.push(...pagina)
      if (pagina.length < tamanhoPagina) break
    }

    return resultado
  }

  const opcoesTransportadoras = Array.from(new Set([
    ...TRANSPORTADORAS_PADRAO,
    ...transportadorasCadastradas,
    ...faturas.map((fatura) => String(fatura.transportadora || '').trim()),
    form.transportadora,
  ].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'))

  async function carregarTransportadorasCadastradas() {
    const { data, error } = await supabase
      .from('hc_transportadoras_cadastro')
      .select('nome, ativo')
      .eq('ativo', true)
      .order('nome')

    if (error) {
      console.error('Não foi possível carregar o cadastro de transportadoras:', error)
      // HC_ERRO_TRANSPORTADORAS_DETALHE_V1: mostra o motivo real; DHL/FedEx/UPS padrão continuam disponíveis.
      setErroCadastroTransportadora(
        'Lista extra de transportadoras indisponível (' + (error.message || 'erro no Supabase') +
        '). DHL, FedEx e as padrão continuam funcionando; rode o SQL hc_transportadoras_cadastro para liberar o cadastro de novas.'
      )
      return
    }

    setErroCadastroTransportadora('')
    setTransportadorasCadastradas((data || []).map((item: any) => String(item.nome || '')).filter(Boolean))
  }

  async function salvarNovaTransportadora() {
    const nome = normalizarNomeTransportadora(novaTransportadora)

    if (!nome || nome.length < 2 || nome.length > 80) {
      setErroCadastroTransportadora('Informe um nome entre 2 e 80 caracteres.')
      return
    }

    const existente = opcoesTransportadoras.find(
      (item) => normalizarNomeTransportadora(item) === nome
    )
    if (existente) {
      setForm((atual) => ({ ...atual, transportadora: existente }))
      setErroCadastroTransportadora('Transportadora já cadastrada. Ela foi selecionada.')
      setNovaTransportadora('')
      setExibirCadastroTransportadora(false)
      return
    }

    setSalvandoNovaTransportadora(true)
    setErroCadastroTransportadora('')

    const { error } = await supabase
      .from('hc_transportadoras_cadastro')
      .insert([{ nome }])

    setSalvandoNovaTransportadora(false)

    if (error) {
      setErroCadastroTransportadora(
        error.code === '23505'
          ? 'Essa transportadora já foi cadastrada. Atualize a lista.'
          : 'Não foi possível salvar no Supabase: ' + error.message
      )
      return
    }

    setTransportadorasCadastradas((atuais) => [...atuais, nome])
    setForm((atual) => ({ ...atual, transportadora: nome }))
    setNovaTransportadora('')
    setExibirCadastroTransportadora(false)
    await carregarTransportadorasCadastradas()
  }

  async function carregar() {
    setLoading(true)

    try {
      const [respostaFaturas, itens, financeiros] = await Promise.all([
        supabase
          .from('faturas_transportadoras')
          .select('*')
          .order('vencimento', { ascending: true, nullsFirst: false })
          .order('criado_em', { ascending: false }),
        carregarItensConciliacao(),
        carregarFinanceirosConciliacao(),
      ])

      if (respostaFaturas.error) {
        throw new Error('Erro ao carregar faturas de transportadoras: ' + respostaFaturas.error.message)
      }

      setFaturas((respostaFaturas.data as FaturaTransportadora[]) || [])
      setItensConciliacao(itens)
      setFinanceirosConciliacao(financeiros)
    } catch (error: any) {
      alert(error?.message || 'Erro ao carregar a conciliação das faturas.')
    } finally {
      setLoading(false)
    }
  }

  function numero(valor: any) {
    return numeroValorBR(valor)
  }

  function moeda(valor: any, moedaBase = 'BRL') {
    const numeroValor = Number(valor || 0)

    return numeroValor.toLocaleString('pt-BR', {
      style: 'currency',
      currency: moedaBase || 'BRL',
    })
  }

  function dataBR(data?: string | null) {
    if (!data) return '-'

    const texto = String(data).slice(0, 10)
    const [ano, mes, dia] = texto.split('-')

    if (ano && mes && dia) return `${dia}/${mes}/${ano}`

    return new Date(data).toLocaleDateString('pt-BR')
  }

  function hojeISO() {
    // HC_HOJE_FUSO_BR_V1: data de hoje no horário de Brasília (toISOString usa UTC e virava o dia às 21h).
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  }

  function situacaoAutomatica(item: FaturaTransportadora) {
    const situacao = String(item.situacao || '').toUpperCase()

    if (item.data_pagamento) return 'PAGA'
    if (situacao.includes('PAGO') || situacao.includes('PAGA') || situacao.includes('BAIXADO')) return 'PAGA'
    if (situacao.includes('CANCEL')) return 'FATURA CANCELADA'

    const statusContestacao = String(item.status_contestacao || '').toUpperCase()
    if (situacao.includes('CONTEST') || statusContestacao.includes('CONTEST')) return 'CONTESTADA'

    const vencimento = String(item.vencimento || '').slice(0, 10)

    if (vencimento && vencimento < hojeISO()) return 'VENCIDA'

    return situacao || 'EM ABERTO'
  }

  function classeSituacao(status: string) {
    if (status === 'PAGA') return 'bg-green-600/20 text-green-300 border-green-500'
    if (status === 'VENCIDA') return 'bg-red-600/20 text-red-300 border-red-500'
    if (status.includes('CANCEL')) return 'bg-slate-600/20 text-slate-300 border-slate-500'
    if (status.includes('CONTEST')) return 'bg-purple-600/20 text-purple-300 border-purple-500'
    return 'bg-yellow-500/20 text-yellow-300 border-yellow-500'
  }

  function textoStatusConciliacao(status: StatusConciliacao | string) {
    if (status === 'PRONTA_PARA_PAGAR') return 'Pronta para pagar'
    if (status === 'AGUARDANDO_RECEBIMENTO') return 'Aguardando recebimento'
    if (status === 'COBERTURA_INSUFICIENTE') return 'Cobertura insuficiente'
    if (status === 'PAGA_COM_PENDENCIA') return 'Paga com recebimento pendente'
    if (status === 'PAGA_COBERTA') return 'Paga e conciliada'
    if (status === 'PAGA_ABAIXO_CUSTO') return 'Paga · tudo recebido (abaixo do custo)'
    if (status === 'PAGA_SEM_CONFERENCIA') return 'Paga sem conferência (sem PDF)'
    return 'Sem conciliação'
  }

  function classeStatusConciliacao(status: StatusConciliacao) {
    if (status === 'PRONTA_PARA_PAGAR') return 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
    if (status === 'PAGA_COBERTA') return 'border-green-500 bg-green-500/15 text-green-300'
    if (status === 'PAGA_ABAIXO_CUSTO') return 'border-amber-500 bg-amber-500/15 text-amber-300'
    if (status === 'PAGA_COM_PENDENCIA') return 'border-red-500 bg-red-500/15 text-red-300'
    if (status === 'AGUARDANDO_RECEBIMENTO') return 'border-amber-500 bg-amber-500/15 text-amber-300'
    if (status === 'COBERTURA_INSUFICIENTE') return 'border-orange-500 bg-orange-500/15 text-orange-300'
    return 'border-slate-600 bg-slate-700/30 text-slate-300'
  }

  // HC_COR_RECEBIMENTOS_V1: cor do quadro "Recebimentos".
  // Verde = todos os AWBs recebidos; amarelo = fatura paga e ainda falta receber;
  // vermelho = paga há mais de 30 dias e ainda falta receber. Demais casos: cor padrão.
  function corQuadroRecebimentos(fatura: FaturaTransportadora, conciliacao: ResumoConciliacao) {
    if (conciliacao.totalItens > 0 && conciliacao.todosRecebidos) {
      return { fundo: '#15803d', borda: '#22c55e', dias: null as number | null }
    }
    if (fatura.data_pagamento && conciliacao.totalItens > 0) {
      const pago = new Date(String(fatura.data_pagamento).slice(0, 10) + 'T12:00:00').getTime()
      const dias = Number.isFinite(pago) ? Math.floor((Date.now() - pago) / 86400000) : 0
      return dias > 30
        ? { fundo: '#b91c1c', borda: '#f87171', dias }
        : { fundo: '#b45309', borda: '#fbbf24', dias }
    }
    return null
  }

  function normalizarBusca(valor: any) {
    return String(valor || '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
  }

  function pegarCampoExcel(linha: any, nomes: string[]) {
    for (const nome of nomes) {
      if (linha[nome] !== undefined && linha[nome] !== null && linha[nome] !== '') {
        return linha[nome]
      }
    }

    const chaves = Object.keys(linha || {})

    for (const nome of nomes) {
      const nomeNormalizado = normalizarBusca(nome)
      const chaveEncontrada = chaves.find((chave) => normalizarBusca(chave) === nomeNormalizado)

      if (
        chaveEncontrada &&
        linha[chaveEncontrada] !== undefined &&
        linha[chaveEncontrada] !== null &&
        linha[chaveEncontrada] !== ''
      ) {
        return linha[chaveEncontrada]
      }
    }

    const nomesNormalizados = nomes.map(normalizarBusca)

    for (const chave of chaves) {
      const chaveNormalizada = normalizarBusca(chave)

      if (
        nomesNormalizados.some(
          (nome) => chaveNormalizada.includes(nome) || nome.includes(chaveNormalizada)
        ) &&
        linha[chave] !== undefined &&
        linha[chave] !== null &&
        linha[chave] !== ''
      ) {
        return linha[chave]
      }
    }

    return ''
  }

  function normalizarDataExcel(valor: any) {
    if (!valor) return null

    if (valor instanceof Date && !isNaN(valor.getTime())) {
      return valor.toISOString().slice(0, 10)
    }

    if (typeof valor === 'number') {
      const data = new Date((valor - 25569) * 86400 * 1000)
      if (!isNaN(data.getTime())) return data.toISOString().slice(0, 10)
    }

    const texto = String(valor).trim()
    if (!texto) return null
    if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10)

    const partesBarra = texto.split('/')
    if (partesBarra.length === 3) {
      const [dia, mes, ano] = partesBarra
      const anoFinal = ano.length === 2 ? `20${ano}` : ano
      return `${anoFinal.padStart(4, '20')}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
    }

    const dataTentativa = new Date(texto)
    if (!isNaN(dataTentativa.getTime())) {
      return dataTentativa.toISOString().slice(0, 10)
    }

    return null
  }


  function extrairDataPagamentoTexto(valor: any) {
    const texto = String(valor || '').trim()
    if (!texto) return null

    const match = texto.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)
    if (!match) return null

    const dia = match[1].padStart(2, '0')
    const mes = match[2].padStart(2, '0')
    const ano = match[3].length === 2 ? `20${match[3]}` : match[3]

    return `${ano}-${mes}-${dia}`
  }

  function normalizarNumeroFaturaParaSistema(numeroFatura: any) {
    const textoOriginal = String(numeroFatura || '').trim()
    if (!textoOriginal) return ''

    const somenteDigitos = textoOriginal.replace(/\D/g, '')

    // DHL: usar o número da fatura/boleto com 10 dígitos. Ex.: 2542443959.
    // FedEx: usar o número da fatura sem pontos/traços. Ex.: 5-475-48028 vira 547548028.
    if (somenteDigitos.length === 10 || somenteDigitos.length === 9) {
      return somenteDigitos
    }

    return textoOriginal.toUpperCase()
  }

  function identificarTransportadoraPelaFatura(numeroFatura: any) {
    const textoOriginal = String(numeroFatura || '').trim()
    const texto = textoOriginal.toUpperCase()
    const somenteDigitos = textoOriginal.replace(/\D/g, '')

    // Regra oficial que vamos usar no portal:
    // DHL: número da fatura/boleto com 10 dígitos. Ex.: 2542443959.
    // FedEx: número da fatura sem pontos/traços com 9 dígitos. Ex.: 5-475-48028 => 547548028.
    // CLIPPER: contém "/" ou tem 6 dígitos.
    // KPM: contém "-", desde que não seja uma fatura FedEx de 9 dígitos.
    if (somenteDigitos.length === 10) return 'DHL'
    if (somenteDigitos.length === 9) return 'FedEx'
    if (texto.includes('/')) return 'CLIPPER'
    if (somenteDigitos.length === 6) return 'CLIPPER'
    if (texto.includes('-')) return 'KPM'

    return ''
  }

  function normalizarTransportadora(valor: any) {
    const texto = normalizarBusca(valor)

    if (texto.includes('FEDEX') || texto.includes('FED EX')) return 'FedEx'
    if (texto.includes('DHL')) return 'DHL'
    if (texto.includes('KPM')) return 'KPM'
    if (texto.includes('CLIPPER')) return 'CLIPPER'
    if (texto.includes('UPS')) return 'UPS'

    return ''
  }

  function normalizarSituacaoExcel(valor: any, vencimento?: string | null, dataPagamento?: string | null) {
    const texto = normalizarBusca(valor)

    if (dataPagamento) return 'PAGA'
    if (texto.includes('PAGO') || texto.includes('PAGA')) return 'PAGA'
    if (texto.includes('CANCEL')) return 'FATURA CANCELADA'
    if (texto.includes('CONTEST')) return 'CONTESTADA'
    if (texto.includes('ATRAS') || texto.includes('VENCIDA')) return 'VENCIDA'
    if (texto.includes('ABERTO') || texto.includes('OUTSTANDING')) return 'EM ABERTO'

    if (vencimento && vencimento < hojeISO()) return 'VENCIDA'

    return 'EM ABERTO'
  }

  function chaveFaturaTransportadora(transportadora: any, numeroFatura: any) {
    const transportadoraFinal = normalizarTransportadora(transportadora) || normalizarBusca(transportadora)
    const numeroFinal = normalizarNumeroFaturaParaSistema(numeroFatura)
    return `${transportadoraFinal}|${numeroFinal}`
  }

  function observacoesImportacao(linha: any) {
    const partes = [
      ['Dias restantes', pegarCampoExcel(linha, ['DIAS RESTANTES', 'DIAS_RESTANTES'])],
      ['Data pagamento', pegarCampoExcel(linha, ['DATA DE PAGAMENTO', 'DATA PAGAMENTO', 'PAGAMENTO'])],
      ['Banco / utilizado para', pegarCampoExcel(linha, ['UTILIZADO PARA', 'UTILIZADO_PARA', 'BANCO UTILIZADO PARA PAGAMENTO', 'BANCO UTILIZADO', 'BANCO'])],
      ['Status recebimento', pegarCampoExcel(linha, ['STATUS_RECEBIMENTO_FATURA', 'STATUS RECEBIMENTO FATURA', 'STATUS_RECEBIMENTO', 'STATUS RECEBIME'])],
      ['Status contestação', pegarCampoExcel(linha, ['STATUS DE CONTESTAÇÃO', 'STATUS CONTESTACAO', 'STATUS DE COR', 'STATUS_DE_CONTESTACAO'])],
      ['Observação', pegarCampoExcel(linha, ['OBSERVAÇÕES', 'OBSERVACOES', 'OBSERVAÇÃO', 'OBSERVACAO'])],
    ]
      .filter(([, valor]) => valor !== undefined && valor !== null && String(valor).trim() !== '')
      .map(([titulo, valor]) => `${titulo}: ${valor}`)

    return partes.join(' | ')
  }


  function normalizarAwb(valor: any) {
    return String(valor || '').replace(/\D/g, '')
  }

  function statusPreviaImportacao(item: ItemImportacaoPdf) {
    if (!item.processo_encontrado) return 'AGUARDANDO_PROCESSO'

    const valorAtual = Number(item.valor_compra_atual || 0)
    const valorPdf = Number(item.valor_compra || 0)

    if (valorAtual <= 0) return 'PRONTO_PARA_LANCAR'
    if (Math.abs(valorAtual - valorPdf) < 0.01) return 'JA_TEM_MESMO_VALOR'

    return 'CONFERIR_VALOR_EXISTENTE'
  }

  function classeStatusImportacao(status: string) {
    if (status === 'PRONTO_PARA_LANCAR') return 'bg-green-600/20 text-green-300 border-green-500'
    if (status === 'JA_TEM_MESMO_VALOR') return 'bg-blue-600/20 text-blue-300 border-blue-500'
    if (status === 'CONFERIR_VALOR_EXISTENTE') return 'bg-red-600/20 text-red-300 border-red-500'
    return 'bg-yellow-500/20 text-yellow-300 border-yellow-500'
  }

  function textoStatusImportacao(status: string) {
    if (status === 'PRONTO_PARA_LANCAR') return 'Pronto para lançar'
    if (status === 'JA_TEM_MESMO_VALOR') return 'Já tem mesmo valor'
    if (status === 'CONFERIR_VALOR_EXISTENTE') return 'Conferir valor existente'
    return 'Aguardando processo'
  }

  async function complementarPreviewComProcessos(preview: PreviewImportacaoPdf) {
    const awbs = Array.from(new Set(preview.itens.map((item) => normalizarAwb(item.awb)).filter(Boolean)))

    if (awbs.length === 0) return preview

    const { data, error } = await supabase
      .from('financeiro_embarques')
      .select('id, awb, cliente, valor_compra')
      .in('awb', awbs)

    if (error) {
      alert('PDF lido, mas houve erro ao conferir processos existentes: ' + error.message)
      return preview
    }

    const processosPorAwb = new Map(
      ((data as any[]) || []).map((item) => [normalizarAwb(item.awb), item])
    )

    return {
      ...preview,
      itens: preview.itens.map((item) => {
        const processo = processosPorAwb.get(normalizarAwb(item.awb))

        return {
          ...item,
          processo_encontrado: !!processo,
          financeiro_id: processo?.id || null,
          valor_compra_atual: processo?.valor_compra ?? null,
          cliente: processo?.cliente || null,
        }
      }),
    }
  }

  async function importarPdfTransportadora(event: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0]
    if (!arquivo) return

    if (arquivo.type !== 'application/pdf') {
      alert('Envie apenas arquivo PDF.')
      event.target.value = ''
      return
    }

    const confirmar = confirm(
      'Importar esta fatura PDF DHL/FedEx?\n\n' +
        'O sistema vai tentar identificar a fatura, os AWBs e lançar o valor de compra nos processos encontrados.'
    )

    if (!confirmar) {
      event.target.value = ''
      return
    }

    setImportandoPdf(true)

    try {
      const formData = new FormData()
      formData.append('arquivo', arquivo)

      const resposta = await fetchAutenticado('/api/faturas-transportadoras/importar-pdf', {
        method: 'POST',
        body: formData,
      })

      const retorno = await resposta.json().catch(() => null)

      if (!resposta.ok) {
        throw new Error(retorno?.error || 'Erro ao importar PDF.')
      }

      const previews = Array.isArray(retorno?.previews)
        ? retorno.previews
        : retorno?.preview
          ? [retorno.preview]
          : []

      const importacoes = Array.isArray(retorno?.importacoes)
        ? retorno.importacoes
        : retorno?.importacao
          ? [retorno.importacao]
          : []

      if (previews.length > 1) {
        const linhasFaturas = previews.map((item: any, index: number) => {
          const importacaoItem = importacoes[index] || {}
          const itensItem = Array.isArray(item?.itens) ? item.itens : []

          return (
            `• ${item.numero_fatura || '-'} — ${moeda(item.valor_total || 0)}` +
            ` — ${itensItem.length} AWB(s)` +
            ` — ${importacaoItem.itens_salvos ?? 0} item(ns) salvo(s)`
          )
        })

        const totalDocumento = previews.reduce(
          (acc: number, item: any) => acc + Number(item?.valor_total || 0),
          0
        )

        const totalAwbs = previews.reduce(
          (acc: number, item: any) => acc + (Array.isArray(item?.itens) ? item.itens.length : 0),
          0
        )

        const custosLancados = importacoes.reduce(
          (acc: number, item: any) => acc + Number(item?.custos_lancados || 0),
          0
        )

        const aguardandoProcesso = importacoes.reduce(
          (acc: number, item: any) => acc + Number(item?.aguardando_processo || 0),
          0
        )

        const jaTinhamCusto = importacoes.reduce(
          (acc: number, item: any) => acc + Number(item?.ja_tinham_custo || 0),
          0
        )

        alert(
          'Importação do PDF consolidado concluída.\n\n' +
            `Faturas encontradas: ${previews.length}\n` +
            `Total do documento: ${moeda(totalDocumento)}\n` +
            `AWBs encontrados: ${totalAwbs}\n\n` +
            linhasFaturas.join('\n') +
            '\n\nO mesmo PDF consolidado foi vinculado a todas as faturas.\n\n' +
            `Custos lançados nos processos: ${custosLancados}\n` +
            `Aguardando criação do processo: ${aguardandoProcesso}\n` +
            `Processos que já tinham custo: ${jaTinhamCusto}`
        )

        await carregar()
        return
      }

      const preview = previews[0] || retorno?.preview || {}
      const importacao = importacoes[0] || retorno?.importacao || {}
      const itens = Array.isArray(preview.itens) ? preview.itens : []

      const awbsResumo = itens
        .slice(0, 12)
        .map((item: any) => `• ${item.awb} - ${moeda(item.valor_compra || 0)}`)
        .join('\n')

      const maisAwbs =
        itens.length > 12 ? `\n... +${itens.length - 12} AWB(s) no PDF` : ''

      const mensagem =
        (importacao.pendente_conferencia
          ? 'PDF cadastrado como pendente de conferência.\n\n'
          : 'Importação do PDF concluída.\n\n') +
        `Transportadora: ${preview.transportadora || '-'}\n` +
        `Fatura: ${preview.numero_fatura || importacao.numero_fatura || '-'}\n` +
        `Total da fatura: ${moeda(preview.valor_total || 0)}\n` +
        `AWBs encontrados no PDF: ${itens.length}\n` +
        (importacao.pendente_conferencia
          ? '\nAtenção: o PDF foi cadastrado, mas os AWBs/valores não foram identificados automaticamente. Confira manualmente.\n\n'
          : '\n') +
        `Itens salvos: ${importacao.itens_salvos ?? 'não informado'}\n` +
        `Custos lançados nos processos: ${importacao.custos_lancados ?? 0}\n` +
        `Aguardando criação do processo: ${importacao.aguardando_processo ?? 0}\n` +
        `Processos que já tinham custo: ${importacao.ja_tinham_custo ?? 0}\n` +
        (awbsResumo ? `\nAWBs lidos:\n${awbsResumo}${maisAwbs}` : '')

      alert(mensagem)

      await carregar()
    } catch (error: any) {
      alert('Erro ao importar PDF: ' + error.message)
    } finally {
      setImportandoPdf(false)
      event.target.value = ''
    }
  }

  function limparImportacaoPdf() {
    setPreviewPdf(null)
    setArquivoPdfImportacao(null)
  }

  async function subirPdfImportado(faturaId: string, preview: PreviewImportacaoPdf) {
    if (!arquivoPdfImportacao) return ''

    const nomeLimpo = arquivoPdfImportacao.name.replaceAll(' ', '-')
    const caminho = 'transportadoras/' + preview.transportadora + '/' + faturaId + '/' + Date.now() + '-' + nomeLimpo

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(caminho, arquivoPdfImportacao, {
        cacheControl: '3600',
        upsert: true,
        contentType: 'application/pdf',
      })

    if (uploadError) throw new Error(uploadError.message)

    const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(caminho)

    return urlData.publicUrl
  }

  async function confirmarImportacaoPdf() {
    if (!previewPdf) return
    if (previewPdf.itens.length === 0) return alert('Nenhum item encontrado no PDF.')

    const numeroFatura = normalizarNumeroFaturaParaSistema(previewPdf.numero_fatura)
    const totalPdf = Number(previewPdf.valor_total || 0)

    const faturaMesmoNumero = faturas.find((item) => {
      return (
        String(item.transportadora || '') === previewPdf.transportadora &&
        normalizarNumeroFaturaParaSistema(item.numero_fatura) === numeroFatura
      )
    })

    const faturaMesmoValor = faturas.find((item) => {
      return (
        String(item.transportadora || '') === previewPdf.transportadora &&
        Number(item.total || 0).toFixed(2) === totalPdf.toFixed(2) &&
        String(item.vencimento || '').slice(0, 10) === String(previewPdf.vencimento || '').slice(0, 10)
      )
    })

    const faturaExistente = faturaMesmoNumero || faturaMesmoValor

    if (faturaExistente) {
      const motivo = faturaMesmoNumero
        ? 'mesmo número de fatura'
        : 'mesmo valor, transportadora e vencimento'

      const confirmar = confirm(
        'Atenção: já existe uma fatura registrada com ' + motivo + '.\n\n' +
          'Fatura existente: ' + faturaExistente.numero_fatura + '\n' +
          'Valor: ' + moeda(faturaExistente.total) + '\n\n' +
          'O sistema NÃO vai duplicar a fatura. Ele vai usar o registro existente e apenas vincular os AWBs/valores do PDF.\n\n' +
          'Deseja continuar?'
      )

      if (!confirmar) return
    }

    setConfirmandoPdf(true)

    try {
      let faturaId = faturaExistente?.id || ''

      if (!faturaId) {
        const payload = {
          transportadora: previewPdf.transportadora,
          conta: previewPdf.conta,
          numero_fatura: numeroFatura,
          emissao: previewPdf.emissao,
          vencimento: previewPdf.vencimento,
          data_pagamento: null,
          utilizado_para: null,
          situacao: 'EM ABERTO',
          total: totalPdf,
          valor_contestado: 0,
          pago_ajustado: 0,
          saldo: totalPdf,
          moeda: 'BRL',
          observacoes: 'Importada automaticamente por PDF. Os valores por AWB foram registrados para lançamento de valor_compra.',
          atualizado_em: new Date().toISOString(),
        }

        const { data, error } = await supabase
          .from('faturas_transportadoras')
          .insert([payload])
          .select('id')
          .single()

        if (error) throw new Error(error.message)
        faturaId = data.id
      }

      if (arquivoPdfImportacao) {
        const arquivoPdfUrl = await subirPdfImportado(faturaId, previewPdf)

        const { error: erroPdf } = await supabase
          .from('faturas_transportadoras')
          .update({
            arquivo_pdf: arquivoPdfUrl,
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', faturaId)

        if (erroPdf) throw new Error(erroPdf.message)
      }

      const itensPayload = previewPdf.itens.map((item) => ({
        fatura_transportadora_id: faturaId,
        transportadora: previewPdf.transportadora,
        numero_fatura: numeroFatura,
        awb: normalizarAwb(item.awb),
        referencia: item.referencia,
        data_envio: item.data_envio,
        valor_compra: Number(item.valor_compra || 0),
        financeiro_embarque_id: item.financeiro_id || null,
        valor_compra_anterior: item.valor_compra_atual ?? null,
        status_lancamento: 'AGUARDANDO_PROCESSO',
        observacao: item.processo_encontrado
          ? 'Item importado por PDF. Processo encontrado na prévia.'
          : 'Item importado por PDF. Aguardando criação do processo financeiro.',
        atualizado_em: new Date().toISOString(),
      }))

      const { error: erroItens } = await supabase
        .from('faturas_transportadoras_itens')
        .upsert(itensPayload, {
          onConflict: 'transportadora,numero_fatura,awb',
        })

      if (erroItens) throw new Error(erroItens.message)

      const { data: sincronizacao, error: erroSync } = await supabase
        .rpc('hc_sincronizar_itens_faturas_transportadoras')

      if (erroSync) throw new Error(erroSync.message)

      const resultado = Array.isArray(sincronizacao) ? sincronizacao[0] : sincronizacao

      alert(
        'Importação confirmada com sucesso.\n\n' +
          'Fatura: ' + numeroFatura + '\n' +
          'AWBs no PDF: ' + previewPdf.itens.length + '\n' +
          'Lançados agora: ' + (resultado?.total_lancados ?? 0) + '\n' +
          'Aguardando processo: ' + (resultado?.total_aguardando ?? 0) + '\n' +
          'Para conferir valor existente: ' + (resultado?.total_conferir ?? 0)
      )

      limparImportacaoPdf()
      await carregar()
    } catch (error: any) {
      alert('Erro ao confirmar importação PDF: ' + error.message)
    }

    setConfirmandoPdf(false)
  }


  async function importarExcel(event: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0]
    if (!arquivo) return

    if (!confirm('Importar este Excel para Faturas DHL/FedEx?')) {
      event.target.value = ''
      return
    }

    setImportando(true)

    try {
      const XLSX = await import('xlsx')
      const buffer = await arquivo.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      const linhas: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false })

      const registros = linhas
        .map((linha) => {
          const numeroFaturaOriginal = String(
            pegarCampoExcel(linha, [
              'NUMERO DA FATURA',
              'NÚMERO DA FATURA',
              'NUMERO_FATURA',
              'Nº FATURA',
              'N° FATURA',
              'FATURA',
              'Fatura Fiscal Nº',
              'FATURA FISCAL Nº',
              'INVOICE',
            ]) || ''
          ).trim()

          const numeroFatura = normalizarNumeroFaturaParaSistema(numeroFaturaOriginal)

          const transportadoraPlanilha = normalizarTransportadora(
            pegarCampoExcel(linha, [
              'FEDEX / DHL',
              'FEDEX/DHL',
              'DHL / FEDEX',
              'TRANSPORTADORA',
              'EMPRESA',
              'CARRIER',
            ])
          )

          const transportadora =
            transportadoraPlanilha || identificarTransportadoraPelaFatura(numeroFatura) || 'DHL'

          const emissao = normalizarDataExcel(
            pegarCampoExcel(linha, [
              'EMISSÃO',
              'EMISSAO',
              'DATA DE EMISSÃO',
              'DATA DE EMISSAO',
              'DATA EMISSÃO',
              'DATA EMISSAO',
            ])
          )

          const vencimento = normalizarDataExcel(
            pegarCampoExcel(linha, [
              'DATA DE VENCIMENTO',
              'DATA VENCIMENTO',
              'DATA DE VENCIMEN',
              'VENCIMENTO',
              'VENCIMENTO_CLIENTE',
            ])
          )

          const diasRestantes = String(
            pegarCampoExcel(linha, ['DIAS RESTANTES', 'DIAS_RESTANTES']) || ''
          ).trim()

          const campoDataPagamento = pegarCampoExcel(linha, [
            'DATA DE PAGAMENTO',
            'DATA PAGAMENTO',
            'DATA_PAGAMENTO',
            'PAGAMENTO',
            'PAGO EM',
            'PAGA EM',
          ])

          const dataPagamento =
            normalizarDataExcel(campoDataPagamento) ||
            extrairDataPagamentoTexto(campoDataPagamento) ||
            extrairDataPagamentoTexto(diasRestantes) ||
            extrairDataPagamentoTexto(pegarCampoExcel(linha, ['STATUS DA FATURA', 'STATUS_DA_FATURA']))

          const utilizadoPara = String(
            pegarCampoExcel(linha, [
              'BANCO UTILIZADO PARA PAGAMENTO',
              'BANCO UTILIZADO PARA PAGTO',
              'UTILIZADO PARA',
              'UTILIZADO_PARA',
              'UTILIZADO',
              'BANCO UTILIZADO',
              'BANCO PAGAMENTO',
              'BANCO',
              'PAGO POR',
              'PAGAMENTO REALIZADO POR',
            ]) || ''
          ).trim()

          const valor = numero(
            pegarCampoExcel(linha, [
              'VALOR',
              'VALOR DA FATURA',
              'TOTAL',
              'TOTAL FATURA',
            ])
          )

          const totalAtualizado =
            numero(
              pegarCampoExcel(linha, [
                'TOTAL ATUALIZADO',
                'TOTAL_ATUALIZADO',
                'TOTAL AJUSTADO',
              ])
            ) || valor

          const valorContestado = numero(
            pegarCampoExcel(linha, [
              'VALOR CONTESTADO',
              'VALOR_CONTES',
              'VALOR CONTEST',
              'VALOR_CONTESTADO',
            ])
          )

          const pagoAjustado = numero(
            pegarCampoExcel(linha, [
              'PAGO / AJUST.',
              'PAGO/AJUST.',
              'PAGO AJUST.',
              'PAGO AJUSTADO',
              'PAGO_AJUSTADO',
              'PAGO AJUST',
            ])
          )

          const saldoInformado = numero(
            pegarCampoExcel(linha, [
              'SALDO',
              'DIFERENCA_FATURA',
              'DIFERENÇA_FATURA',
              'DIFERENCA_FA',
              'DIFERENÇA_FA',
            ])
          )

          const statusRecebimento = String(
            pegarCampoExcel(linha, [
              'STATUS_RECEBIMENTO_FATURA',
              'STATUS RECEBIMENTO FATURA',
              'STATUS_RECEBIMENTO',
              'STATUS RECEBIMENTO',
            ]) || ''
          ).trim()

          const statusContestacao = String(
            pegarCampoExcel(linha, [
              'STATUS DE CONTESTAÇÃO',
              'STATUS DE CONTESTACAO',
              'STATUS CONTESTACAO',
              'STATUS DE CORREÇÃO',
              'STATUS DE CORRECAO',
              'CONTESTAÇÃO',
              'CONTESTACAO',
            ]) || ''
          ).trim()

          const statusPlanilha = pegarCampoExcel(linha, [
            'STATUS DA FATURA',
            'STATUS_DA_FATURA',
            'SITUAÇÃO',
            'SITUACAO',
            'STATUS',
            'DIAS RESTANTES',
          ])

          const situacao = normalizarSituacaoExcel(statusPlanilha, vencimento, dataPagamento)
          const faturaPagaOuCancelada = situacao === 'PAGA' || situacao.includes('CANCEL')
          const saldo = faturaPagaOuCancelada
            ? 0
            : saldoInformado > 0
              ? saldoInformado
              : Math.max(totalAtualizado - pagoAjustado, 0)

          return {
            transportadora,
            conta: String(pegarCampoExcel(linha, ['CONTA', 'CONTA ENTIDADE', 'ACCOUNT']) || '').trim() || null,
            numero_fatura: numeroFatura || null,
            emissao,
            vencimento,
            data_pagamento: dataPagamento,
            utilizado_para: utilizadoPara || null,
            dias_restantes: diasRestantes || null,
            status_recebimento_fatura: statusRecebimento || null,
            status_contestacao: statusContestacao || null,
            diferenca_fatura: saldoInformado,
            situacao,
            total: totalAtualizado,
            valor_contestado: valorContestado,
            pago_ajustado: faturaPagaOuCancelada ? totalAtualizado : pagoAjustado,
            saldo,
            moeda: String(pegarCampoExcel(linha, ['MOEDA', 'CURRENCY']) || 'BRL').trim() || 'BRL',
            observacoes: observacoesImportacao(linha) || null,
            atualizado_em: new Date().toISOString(),
          }
        })
        .filter((item) => item.numero_fatura || item.total > 0)

      if (registros.length === 0) {
        alert('Nenhuma fatura válida encontrada no Excel.')
        setImportando(false)
        event.target.value = ''
        return
      }

      const { data: faturasExistentes, error: erroFaturasExistentes } = await supabase
        .from('faturas_transportadoras')
        .select('id, transportadora, numero_fatura')

      if (erroFaturasExistentes) {
        alert('Erro ao buscar faturas existentes: ' + erroFaturasExistentes.message)
        setImportando(false)
        return
      }

      const faturasAtuaisPorChave = new Map(
        ((faturasExistentes as any[]) || [])
          .filter((item) => item.numero_fatura && item.id)
          .map((item) => [chaveFaturaTransportadora(item.transportadora, item.numero_fatura), item])
      )

      const novosPorChave = new Map<string, any>()
      const atualizacoesPorChave = new Map<string, { id: string; payload: any }>()
      let duplicadasNoExcel = 0

      registros.forEach((registro) => {
        const chave = chaveFaturaTransportadora(registro.transportadora, registro.numero_fatura)
        const existenteNoBanco = faturasAtuaisPorChave.get(chave)

        if (existenteNoBanco?.id) {
          atualizacoesPorChave.set(chave, {
            id: existenteNoBanco.id,
            payload: registro,
          })
          return
        }

        if (novosPorChave.has(chave)) {
          duplicadasNoExcel += 1
        }

        // Se a mesma fatura vier repetida no Excel, mantém uma linha só.
        // A última ocorrência ganha, evitando tentar atualizar id "undefined".
        novosPorChave.set(chave, registro)
      })

      const novos = Array.from(novosPorChave.values())
      const atualizacoes = Array.from(atualizacoesPorChave.values())

      for (let i = 0; i < novos.length; i += 500) {
        const lote = novos.slice(i, i + 500)
        const { error } = await supabase.from('faturas_transportadoras').insert(lote)

        if (error) {
          alert('Erro ao importar lote: ' + error.message)
          setImportando(false)
          return
        }
      }

      for (const item of atualizacoes) {
        const { error } = await supabase
          .from('faturas_transportadoras')
          .update(item.payload)
          .eq('id', item.id)

        if (error) {
          alert('Erro ao atualizar fatura existente: ' + error.message)
          setImportando(false)
          return
        }
      }

      alert(
        `Importação concluída.\n\n` +
          `Novas faturas: ${novos.length}\n` +
          `Faturas atualizadas: ${atualizacoes.length}` +
          (duplicadasNoExcel > 0
            ? `\nDuplicadas no Excel ignoradas/mescladas: ${duplicadasNoExcel}`
            : '')
      )


      await carregar()
    } catch (error: any) {
      alert('Erro ao importar Excel: ' + error.message)
    }

    setImportando(false)
    event.target.value = ''
  }


  async function salvarFatura() {
    if (!form.transportadora) return alert('Selecione a transportadora.')
    if (!form.numero_fatura.trim()) return alert('Informe o número da fatura.')
    if (form.situacao === 'PAGA' && !form.data_pagamento) {
      return alert('Para marcar a fatura como paga, informe a data real do pagamento.')
    }

    // HC_FATURA_TRANSP_SEM_DUPLICAR_V1: mesma regra das importações (transportadora + número).
    {
      const numeroNormalizado = normalizarNumeroFaturaParaSistema(form.numero_fatura)
      const chaveNova = chaveFaturaTransportadora(form.transportadora, form.numero_fatura)
      const { data: mesmasNumero, error: erroDuplicada } = await supabase
        .from('faturas_transportadoras')
        .select('id, transportadora, numero_fatura')
        .eq('numero_fatura', numeroNormalizado)
      if (erroDuplicada) return alert('Não foi possível conferir se a fatura já existe: ' + erroDuplicada.message)
      const duplicada = (mesmasNumero || []).find(
        (item: any) => item.id !== editandoId && chaveFaturaTransportadora(item.transportadora, item.numero_fatura) === chaveNova
      )
      if (duplicada) {
        return alert(
          `Já existe a fatura ${duplicada.numero_fatura} da ${duplicada.transportadora} cadastrada.\n\n` +
            'Para alterar dados ou pagamento, use "Editar" na fatura existente.'
        )
      }
    }

    if (form.data_pagamento && editandoId) {
      const faturaAtual = faturas.find((item) => item.id === editandoId)

      if (faturaAtual && !faturaAtual.data_pagamento) {
        const conciliacao = resumoConciliacao(faturaAtual)

        if (!conciliacao.liberadaPagamento) {
          const pendentes = conciliacao.itens
            .filter(({ processo, recebido }) => !processo || !recebido)
            .map(({ item, processo }) => `${item.awb || '-'}${processo?.cliente ? ` - ${processo.cliente}` : ''}`)
            .slice(0, 12)

          const linhasAlertaPagamento = [
            'ATENÇÃO — PAGAMENTO SEM COBERTURA COMPLETA',
            '',
            `Fatura: ${faturaAtual.numero_fatura || '-'}`,
            `Transportadora: ${faturaAtual.transportadora || '-'}`,
            `AWBs na fatura: ${conciliacao.totalItens}`,
            `Recebidos: ${conciliacao.recebidos}`,
            `Aguardando recebimento: ${conciliacao.pendentes}`,
            `Não localizados no Financeiro: ${conciliacao.naoLocalizados}`,
            `Valor pendente conhecido: ${moeda(conciliacao.valorPendente)}`,
            `Cobertura financeira: ${conciliacao.cobertura.toFixed(1)}%`,
            '',
          ]

          if (pendentes.length) {
            linhasAlertaPagamento.push('Pendências:', ...pendentes, '')
          }

          linhasAlertaPagamento.push(
            'Se continuar, a fatura ficará sinalizada em vermelho como PAGA COM RECEBIMENTO PENDENTE até a regularização.',
            '',
            'Deseja registrar o pagamento mesmo assim?'
          )

          const confirmarPagamento = confirm(linhasAlertaPagamento.join('\n'))

          if (!confirmarPagamento) return
        }
      }
    }

    if (numero(form.valor_contestado) > numero(form.total) + 0.01) {
      alert('O valor contestado não pode superar o valor total da fatura.')
      return
    }

    // HC_ENCERRAR_CONTESTACAO_EDICAO_V1: ao editar uma fatura contestada e escolher outra situação, a contestação é
    // encerrada como FRETE DEVIDO (recusada): limpa status_contestacao, zera o valor contestado
    // e devolve os AWBs contestados ao fluxo normal. Fica registrado nas observações.
    let encerrarContestacao = false
    let historicoEncerramento = ''
    let awbsContestados: ItemFaturaConciliacao[] = []
    const faturaEditada = editandoId ? faturas.find((item) => item.id === editandoId) : null
    if (faturaEditada && form.situacao !== 'CONTESTADA') {
      awbsContestados = (itensPorFatura.get(faturaEditada.id) || []).filter(awbEmContestacao)
      const faturaContestada =
        String(faturaEditada.status_contestacao || '').toUpperCase().includes('CONTEST') ||
        String(faturaEditada.situacao || '').toUpperCase().includes('CONTEST') ||
        awbsContestados.length > 0
      if (faturaContestada) {
        const ok = confirm([
          'ENCERRAR CONTESTAÇÃO — FRETE DEVIDO',
          '',
          `Fatura: ${faturaEditada.numero_fatura || '-'} (${faturaEditada.transportadora || '-'})`,
          `Valor contestado: ${moeda(faturaEditada.valor_contestado, faturaEditada.moeda || 'BRL')} → R$ 0,00`,
          awbsContestados.length > 0
            ? `AWBs que saem da contestação: ${awbsContestados.map((i) => i.awb || '-').join(', ')}`
            : '',
          `Nova situação: ${form.data_pagamento ? 'PAGA' : form.situacao || 'EM ABERTO'}`,
          '',
          'O total da fatura não muda (a transportadora não abateu nada).',
          'O encerramento fica registrado nas observações. Confirmar?',
        ].filter((linha) => linha !== null).join('\n'))
        if (!ok) return
        encerrarContestacao = true
        const { data: { user } } = await supabase.auth.getUser()
        historicoEncerramento = 'Contestação encerrada: FRETE DEVIDO (recusada) em ' +
          new Date().toLocaleString('pt-BR') + ' por ' + (user?.email || 'admin') +
          '. Valor contestado ' + moeda(faturaEditada.valor_contestado, faturaEditada.moeda || 'BRL') + ' → R$ 0,00'
      }
    }

    setSalvando(true)

    const payload = {
      transportadora: form.transportadora,
      conta: form.conta || null,
      numero_fatura: normalizarNumeroFaturaParaSistema(form.numero_fatura) || null,
      emissao: form.emissao || null,
      vencimento: form.vencimento || null,
      data_pagamento: form.data_pagamento || null,
      utilizado_para: form.utilizado_para || null,
      situacao: form.data_pagamento ? 'PAGA' : form.situacao || 'EM ABERTO',
      total: numero(form.total),
      valor_contestado: numero(form.valor_contestado),
      pago_ajustado: form.data_pagamento ? numero(form.total) : numero(form.pago_ajustado),
      // Nunca reduzir a divida contabil por uma contestacao ainda nao aprovada.
      saldo: saldoContabilEdicao,
      moeda: form.moeda || 'BRL',
      observacoes: form.observacoes || null,
      atualizado_em: new Date().toISOString(),
    }

    if (encerrarContestacao) {
      Object.assign(payload, {
        status_contestacao: null,
        valor_contestado: 0,
        observacoes: [String(form.observacoes || '').trim(), historicoEncerramento].filter(Boolean).join('\n'),
      })

      for (const awb of awbsContestados) {
        const { error: erroAwb } = await supabase
          .from('faturas_transportadoras_itens')
          .update({
            status_lancamento: awb.financeiro_embarque_id ? 'LANCADO' : 'AGUARDANDO_PROCESSO',
            observacao: [String(awb.observacao || '').trim(), historicoEncerramento].filter(Boolean).join(' | ').slice(0, 1000),
            atualizado_em: new Date().toISOString(),
          })
          .eq('id', awb.id)
        if (erroAwb) {
          setSalvando(false)
          alert('Não foi possível tirar o AWB ' + (awb.awb || '-') + ' da contestação: ' + erroAwb.message)
          return
        }
      }
    }

    if (editandoId) {
      const { error } = await supabase
        .from('faturas_transportadoras')
        .update(payload)
        .eq('id', editandoId)

      setSalvando(false)

      if (error) {
        alert(error.message)
        return
      }

      alert('Fatura atualizada com sucesso.')
    } else {
      const { error } = await supabase
        .from('faturas_transportadoras')
        .insert([payload])

      setSalvando(false)

      if (error) {
        alert(error.message)
        return
      }

      alert('Fatura cadastrada com sucesso.')
    }

    limparFormulario()
    carregar()
  }

  function editar(item: FaturaTransportadora) {
    setEditandoId(item.id)

    setForm({
      transportadora: item.transportadora || 'DHL',
      conta: item.conta || '',
      numero_fatura: item.numero_fatura || '',
      emissao: item.emissao ? String(item.emissao).slice(0, 10) : '',
      vencimento: item.vencimento ? String(item.vencimento).slice(0, 10) : '',
      data_pagamento: item.data_pagamento ? String(item.data_pagamento).slice(0, 10) : '',
      utilizado_para: item.utilizado_para || '',
      // HC_ENCERRAR_CONTESTACAO_EDICAO_V1: fatura contestada abre como "Contestada"; trocar a situação encerra a contestação.
      situacao: situacaoAutomatica(item) === 'CONTESTADA' ? 'CONTESTADA' : item.situacao || 'EM ABERTO',
      total: item.total ? String(item.total).replace('.', ',') : '',
      valor_contestado: item.valor_contestado ? String(item.valor_contestado).replace('.', ',') : '',
      pago_ajustado: item.pago_ajustado ? String(item.pago_ajustado).replace('.', ',') : '',
      saldo: item.saldo ? String(item.saldo).replace('.', ',') : '',
      moeda: item.moeda || 'BRL',
      observacoes: item.observacoes || '',
    })

    setTimeout(() => {
      document.getElementById('form_fatura_transportadora')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  function limparFormulario() {
    setEditandoId(null)
    setForm(formVazio)
  }

  async function anexarPdf(item: FaturaTransportadora, arquivo: File | null) {
    if (!arquivo) return
    if (arquivo.type !== 'application/pdf') return alert('Anexe apenas PDF.')

    setUploadingId(item.id)

    const nomeLimpo = arquivo.name.replaceAll(' ', '-')
    const caminho = `transportadoras/${item.transportadora}/${item.id}/${Date.now()}-${nomeLimpo}`

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(caminho, arquivo, {
        cacheControl: '3600',
        upsert: true,
        contentType: 'application/pdf',
      })

    if (uploadError) {
      setUploadingId(null)
      alert(uploadError.message)
      return
    }

    const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(caminho)

    const { error } = await supabase
      .from('faturas_transportadoras')
      .update({
        arquivo_pdf: urlData.publicUrl,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', item.id)

    setUploadingId(null)

    if (error) {
      alert(error.message)
      return
    }

    alert('PDF anexado com sucesso.')
    carregar()
  }

  async function alternarArquivada(item: FaturaTransportadora) {
    const arquivar = !item.arquivada
    const confirmar = confirm(
      arquivar
        ? `Arquivar a fatura ${item.numero_fatura}?`
        : `Restaurar a fatura ${item.numero_fatura}?`
    )

    if (!confirmar) return

    const { error } = await supabase
      .from('faturas_transportadoras')
      .update({
        arquivada: arquivar,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', item.id)

    if (error) {
      alert(error.message)
      return
    }

    carregar()
  }



  function alternarSelecao(id: string, marcado: boolean) {
    setSelecionadas((atual) =>
      marcado ? Array.from(new Set([...atual, id])) : atual.filter((item) => item !== id)
    )
  }

  function selecionarTodasFiltradas(marcado: boolean) {
    if (!marcado) {
      setSelecionadas([])
      return
    }

    setSelecionadas(filtradas.map((item) => item.id))
  }

  async function arquivarSelecionadas(arquivar: boolean) {
    if (selecionadas.length === 0) {
      alert('Selecione pelo menos uma fatura.')
      return
    }

    const acao = arquivar ? 'arquivar' : 'restaurar'
    const confirmar = confirm(`Deseja ${acao} ${selecionadas.length} fatura(s)?`)
    if (!confirmar) return

    const { error } = await supabase
      .from('faturas_transportadoras')
      .update({
        arquivada: arquivar,
        atualizado_em: new Date().toISOString(),
      })
      .in('id', selecionadas)

    if (error) {
      alert(error.message)
      return
    }

    setSelecionadas([])
    await carregar()
  }
  // HC_PAGAR_LOTE_TRANSP_V1: registra data de pagamento, banco e status PAGA em todas as selecionadas de uma vez.
  async function pagarSelecionadas() {
    if (!pagamentoLoteData) return alert('Informe a data do pagamento.')
    if (!pagamentoLoteBanco.trim()) return alert('Informe o banco utilizado.')

    const alvo = faturas.filter((item) => selecionadas.includes(item.id))
    const pagaveis = alvo.filter(
      (item) => !item.data_pagamento && !String(item.situacao || '').toUpperCase().includes('CANCEL')
    )
    const ignoradas = alvo.length - pagaveis.length
    if (pagaveis.length === 0) return alert('Nenhuma das faturas selecionadas está em aberto.')

    const semCobertura = pagaveis.filter((item) => !resumoConciliacao(item).liberadaPagamento)
    const total = pagaveis.reduce((soma, item) => soma + numero(item.total), 0)

    const linhas = [
      `Registrar pagamento de ${pagaveis.length} fatura(s)?`,
      '',
      ...pagaveis.map((item) => `• ${item.transportadora || '-'} ${item.numero_fatura || '-'} — ${moeda(item.total, item.moeda || 'BRL')}`),
      '',
      `Total: ${moeda(total)}`,
      `Data: ${dataBR(pagamentoLoteData)}`,
      `Banco: ${pagamentoLoteBanco.trim().toUpperCase()}`,
    ]
    if (ignoradas > 0) linhas.push('', `${ignoradas} selecionada(s) já paga(s) ou cancelada(s) serão ignoradas.`)
    if (semCobertura.length > 0) {
      linhas.push(
        '',
        'ATENÇÃO — SEM COBERTURA COMPLETA DE RECEBIMENTO:',
        ...semCobertura.map((item) => {
          const r = resumoConciliacao(item)
          return `• ${item.numero_fatura || '-'}: ${r.recebidos}/${r.totalItens} recebidos (${r.cobertura.toFixed(0)}%)`
        }),
        'Elas ficarão sinalizadas como PAGA COM RECEBIMENTO PENDENTE.'
      )
    }
    if (!confirm(linhas.join('\n'))) return

    setPagandoLote(true)
    const agora = new Date().toISOString()
    const erros: string[] = []
    for (const item of pagaveis) {
      const { error } = await supabase
        .from('faturas_transportadoras')
        .update({
          data_pagamento: pagamentoLoteData,
          utilizado_para: pagamentoLoteBanco.trim().toUpperCase(),
          situacao: 'PAGA',
          pago_ajustado: numero(item.total),
          saldo: 0,
          atualizado_em: agora,
        })
        .eq('id', item.id)
        .is('data_pagamento', null)
      if (error) erros.push(`${item.numero_fatura || item.id}: ${error.message}`)
    }
    setPagandoLote(false)

    if (erros.length) alert('Algumas faturas não foram atualizadas:\n\n' + erros.join('\n'))
    else alert(`${pagaveis.length} fatura(s) registrada(s) como paga(s).`)

    setSelecionadas([])
    await carregar()
  }

  async function excluir(item: FaturaTransportadora) {
    const confirmar = confirm(`Excluir definitivamente a fatura ${item.numero_fatura}?`)
    if (!confirmar) return

    const { error } = await supabase
      .from('faturas_transportadoras')
      .delete()
      .eq('id', item.id)

    if (error) {
      alert(error.message)
      return
    }

    alert('Fatura excluída.')
    carregar()
  }

  function limparFiltros() {
    setBusca('')
    setFiltroTransportadoras([])
    setFiltroSituacoes([])
    setFiltroArquivadas('ATIVAS')
    setFiltroPrazo('')
    setFiltroConciliacao('TODAS')
    setFiltroDashboard('')
  }

  function filtroRapido(tipo: string) {
    setFiltroConciliacao('TODAS')

    if (tipo === 'DHL') {
      setFiltroTransportadoras(['DHL'])
      setFiltroSituacoes([])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('')
    }

    if (tipo === 'FEDEX') {
      setFiltroTransportadoras(['FedEx'])
      setFiltroSituacoes([])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('')
    }

    if (tipo === 'VENCENDO_HOJE') {
      setFiltroTransportadoras([])
      setFiltroSituacoes([])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('HOJE')
    }

    if (tipo === 'VENCIDAS') {
      setFiltroTransportadoras([])
      setFiltroSituacoes(['VENCIDA'])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('')
    }

    if (tipo === 'ABERTAS') {
      setFiltroTransportadoras([])
      setFiltroSituacoes(['EM ABERTO'])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('')
    }

    if (tipo === 'ARQUIVADAS') {
      setFiltroTransportadoras([])
      setFiltroSituacoes([])
      setFiltroArquivadas('ARQUIVADAS')
      setFiltroPrazo('')
    }

    if (tipo === 'PRONTAS_PAGAR') {
      setFiltroTransportadoras([])
      setFiltroSituacoes([])
      setFiltroArquivadas('ATIVAS')
      setFiltroPrazo('')
      setFiltroConciliacao('PRONTA_PARA_PAGAR')
    }

    if (tipo === 'PAGAS_PENDENTES') {
      setFiltroTransportadoras([])
      setFiltroSituacoes([])
      setFiltroArquivadas('TODAS')
      setFiltroPrazo('')
      setFiltroConciliacao('PAGA_COM_PENDENCIA')
    }
  }

  const itensPorFatura = useMemo(() => {
    const mapa = new Map<string, ItemFaturaConciliacao[]>()

    itensConciliacao.forEach((item) => {
      const lista = mapa.get(item.fatura_transportadora_id) || []
      lista.push(item)
      mapa.set(item.fatura_transportadora_id, lista)
    })

    return mapa
  }, [itensConciliacao])

  // HC_TIPO_FATURA_IMPOSTO_FRETE_V1: usa o tipo que a importação do PDF já grava nos itens (IMPOSTOS x COMPRA).
  function tipoFaturaTransportadora(fatura: FaturaTransportadora): 'IMPOSTO' | 'FRETE' {
    const itens = itensPorFatura.get(fatura.id) || []
    if (itens.some((i) => String(i.tipo_lancamento || '').toUpperCase() === 'IMPOSTOS')) return 'IMPOSTO'
    if (!itens.length && /impostos/i.test(String(fatura.observacoes || ''))) return 'IMPOSTO'
    return 'FRETE'
  }

  const financeirosPorId = useMemo(() => {
    return new Map(financeirosConciliacao.map((item) => [item.id, item]))
  }, [financeirosConciliacao])

  const financeirosPorAwb = useMemo(() => {
    const mapa = new Map<string, ProcessoFinanceiroConciliacao[]>()

    financeirosConciliacao.forEach((item) => {
      const awb = normalizarAwb(item.awb)
      if (!awb) return
      const lista = mapa.get(awb) || []
      lista.push(item)
      mapa.set(awb, lista)
    })

    return mapa
  }, [financeirosConciliacao])

  // HC_NAO_LOCALIZADO_EMBARQUE_V1: AWB sem lançamento no Financeiro pode ter processo em Embarques.
  // Busca o embarque, o cliente vinculado e as faturas do cliente para mostrar na conciliação.
  const [embarquesSemFinanceiro, setEmbarquesSemFinanceiro] = useState<Map<string, EmbarqueSemFinanceiro>>(new Map())

  useEffect(() => {
    const awbs = Array.from(new Set(
      itensConciliacao
        .filter((item) => !item.financeiro_embarque_id && !itemCanceladoNaFatura(item))
        .map((item) => normalizarAwb(item.awb))
        .filter((awb) => awb && !financeirosPorAwb.has(awb))
    ))
    if (!awbs.length) {
      setEmbarquesSemFinanceiro(new Map())
      return
    }

    let ativo = true
    ;(async () => {
      try {
        const embarques: any[] = []
        for (let i = 0; i < awbs.length; i += 150) {
          const { data, error } = await supabase
            .from('embarques')
            .select('id, awb, status_operacional, arquivado_admin, criado_em')
            .in('awb', awbs.slice(i, i + 150))
          if (error) throw error
          embarques.push(...(data || []))
        }
        const ids = embarques.map((e) => e.id)
        const vinculos: any[] = []
        const faturasCli: any[] = []
        for (let i = 0; i < ids.length; i += 150) {
          const lote = ids.slice(i, i + 150)
          const [v, f] = await Promise.all([
            supabase.from('embarque_clientes').select('embarque_id, cliente_id').in('embarque_id', lote),
            supabase.from('faturas').select('id, embarque_id, numero_fatura, status_pagamento').in('embarque_id', lote),
          ])
          vinculos.push(...(v.data || []))
          faturasCli.push(...(f.data || []))
        }
        const clienteIds = Array.from(new Set(vinculos.map((v) => v.cliente_id).filter(Boolean)))
        const perfis: any[] = []
        for (let i = 0; i < clienteIds.length; i += 150) {
          const { data } = await supabase.from('perfis').select('*').in('id', clienteIds.slice(i, i + 150))
          perfis.push(...(data || []))
        }
        const nomePerfil = new Map(perfis.map((p) => [String(p.id), String(p.nome_empresa || p.empresa || p.nome || p.email || '')]))

        const mapa = new Map<string, EmbarqueSemFinanceiro>()
        embarques
          .sort((a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')))
          .forEach((e) => {
            const awb = normalizarAwb(e.awb)
            if (!awb || mapa.has(awb)) return
            mapa.set(awb, {
              id: e.id,
              status: e.status_operacional || null,
              arquivado: !!e.arquivado_admin,
              clientes: vinculos
                .filter((v) => v.embarque_id === e.id)
                .map((v) => nomePerfil.get(String(v.cliente_id)) || '')
                .filter(Boolean),
              faturas: faturasCli
                .filter((f) => f.embarque_id === e.id)
                .map((f) => ({ numero: f.numero_fatura || null, status: f.status_pagamento || null })),
            })
          })
        if (ativo) setEmbarquesSemFinanceiro(mapa)
      } catch (error) {
        console.error('Não foi possível buscar embarques dos AWBs não localizados:', error)
      }
    })()

    return () => {
      ativo = false
    }
  }, [itensConciliacao, financeirosPorAwb])

  // HC_CONCILIACAO_IMPOSTO_CLIENTE_V1: para faturas de IMPOSTOS, busca se o imposto foi faturado e pago pelo cliente.
  // O recebimento do frete NÃO cobre a fatura de impostos da transportadora.
  const [impostoClientePorAwb, setImpostoClientePorAwb] = useState<Map<string, ImpostoClienteAwb>>(new Map())

  useEffect(() => {
    const awbs = Array.from(new Set(
      itensConciliacao
        .filter((item) => String(item.tipo_lancamento || '').toUpperCase() === 'IMPOSTOS' && !itemCanceladoNaFatura(item))
        .map((item) => normalizarAwb(item.awb))
        .filter(Boolean)
    ))
    if (!awbs.length) {
      setImpostoClientePorAwb(new Map())
      return
    }

    let ativo = true
    ;(async () => {
      try {
        const embarques: any[] = []
        for (let i = 0; i < awbs.length; i += 150) {
          const { data, error } = await supabase.from('embarques').select('id, awb').in('awb', awbs.slice(i, i + 150))
          if (error) throw error
          embarques.push(...(data || []))
        }
        const ids = embarques.map((e) => e.id)
        const faturasCli: any[] = []
        const arquivos: any[] = []
        for (let i = 0; i < ids.length; i += 150) {
          const lote = ids.slice(i, i + 150)
          const [fc, arq] = await Promise.all([
            supabase.from('faturas').select('*').in('embarque_id', lote),
            supabase.from('fatura_arquivos').select('*').in('embarque_id', lote),
          ])
          if (fc.error) throw fc.error
          faturasCli.push(...(fc.data || []))
          arquivos.push(...(arq.data || []))
        }

        const regexImposto = /IMPOST|TRIBUT|ICMS|DUTIES|TAXES|\bII\b|\bIPI\b/i
        const numeroValor = (v: any) => {
          if (typeof v === 'number') return v
          const txt = String(v || '').trim()
          if (!txt) return 0
          return Number(txt.includes(',') ? txt.replace(/\./g, '').replace(',', '.') : txt) || 0
        }
        const valorImpostoFatura = (fc: any) => {
          const tipo = String(fc.tipo_fatura || '').toUpperCase()
          if (fc.fatura_complementar === true || tipo.includes('IMPOSTO')) return Math.max(numeroValor(fc.valor_total), 0.01)
          if (numeroValor(fc.valor_impostos) > 0) return numeroValor(fc.valor_impostos)
          let itens: any[] = []
          if (Array.isArray(fc.itens_fatura)) itens = fc.itens_fatura
          else if (typeof fc.itens_fatura === 'string') {
            try { const p = JSON.parse(fc.itens_fatura); itens = Array.isArray(p) ? p : [] } catch {}
          }
          return itens
            .filter((it: any) => regexImposto.test(String(it?.descricao || it?.servico || '')))
            .reduce((acc: number, it: any) => acc + numeroValor(it?.valor_brl ?? it?.valor ?? it?.valor_original), 0)
        }
        const faturaPaga = (fc: any) => !!fc.data_pagamento || String(fc.status_pagamento || '').toUpperCase() === 'PAGO'

        const mapa = new Map<string, ImpostoClienteAwb>()
        embarques.forEach((e) => {
          const awb = normalizarAwb(e.awb)
          if (!awb) return
          const atual = mapa.get(awb) || { faturado: false, pago: true, soAnexo: false, valor: 0, faturas: [] }
          const doEmbarque = faturasCli.filter((fc) => fc.embarque_id === e.id)
          const comImposto = doEmbarque
            .filter((fc) => !String(fc.status_pagamento || '').toUpperCase().includes('CANCEL'))
            .map((fc) => ({ fc, valor: valorImpostoFatura(fc) }))
            .filter((x) => x.valor > 0)
          comImposto.forEach(({ fc, valor }) => {
            atual.faturado = true
            atual.valor += valor >= 0.02 ? valor : 0
            atual.pago = atual.pago && faturaPaga(fc)
            atual.faturas.push(String(fc.numero_fatura || 's/nº'))
          })
          if (!comImposto.length) {
            const idsFaturas = new Set(doEmbarque.map((fc) => fc.id))
            const anexo = arquivos.some((arq) => {
              if (arq.embarque_id !== e.id && !idsFaturas.has(arq.fatura_id)) return false
              const texto = String((arq.tipo || '') + ' ' + (arq.nome || '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
              if (texto.includes('BOLETO') || texto.includes('RECIBO')) return false
              return texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTO')
            })
            if (anexo && !atual.faturado) {
              atual.faturado = true
              atual.soAnexo = true
              atual.faturas.push('complementar anexada')
            }
          }
          mapa.set(awb, atual)
        })
        mapa.forEach((info) => { if (!info.faturado) info.pago = false })
        if (ativo) setImpostoClientePorAwb(mapa)
      } catch (error) {
        console.error('Não foi possível conferir os impostos cobrados dos clientes:', error)
      }
    })()

    return () => {
      ativo = false
    }
  }, [itensConciliacao])

  // HC_AWB_CANCELADO_FATURA_V1: AWB cancelado na fatura não entra na conciliação.
  async function cancelarAwbNaFatura(item: ItemFaturaConciliacao) {
    if (item.financeiro_embarque_id) {
      alert('Este AWB está vinculado a um processo do Financeiro e não pode ser cancelado por aqui.')
      return
    }
    const motivo = window.prompt(
      'Cancelar o AWB ' + (item.awb || '') + ' nesta fatura?\n\n' +
        'Ele deixa de contar na conciliação. Nada no Financeiro é alterado e é possível restaurar depois.\n\n' +
        'Motivo (opcional):',
      'Cancelado pela transportadora'
    )
    if (motivo === null) return

    const { data: { user } } = await supabase.auth.getUser()
    const observacao = ('Cancelado na fatura em ' + new Date().toLocaleString('pt-BR') + ' por ' + (user?.email || 'admin') +
      (motivo.trim() ? ': ' + motivo.trim() : '')).slice(0, 1000)
    const { data, error } = await supabase
      .from('faturas_transportadoras_itens')
      .update({ status_lancamento: STATUS_ITEM_CANCELADO_NA_FATURA, observacao, atualizado_em: new Date().toISOString() })
      .eq('id', item.id)
      .is('financeiro_embarque_id', null)
      .select('id, status_lancamento, observacao')

    if (error || !data || data.length !== 1) {
      alert('Não foi possível cancelar o AWB: ' + (error?.message || 'o item mudou, atualize a página.'))
      return
    }
    setItensConciliacao((atuais) => atuais.map((atual) => (atual.id === item.id ? { ...atual, ...data[0] } : atual)))
  }

  async function restaurarAwbNaFatura(item: ItemFaturaConciliacao) {
    if (!window.confirm('Restaurar o AWB ' + (item.awb || '') + ' nesta fatura? Ele volta a contar na conciliação.')) return
    const { data: { user } } = await supabase.auth.getUser()
    const observacao = ('Restaurado na fatura em ' + new Date().toLocaleString('pt-BR') + ' por ' + (user?.email || 'admin') +
      '. Antes: ' + (item.observacao || '-')).slice(0, 1000)
    const { data, error } = await supabase
      .from('faturas_transportadoras_itens')
      .update({ status_lancamento: 'AGUARDANDO_PROCESSO', observacao, atualizado_em: new Date().toISOString() })
      .eq('id', item.id)
      .eq('status_lancamento', STATUS_ITEM_CANCELADO_NA_FATURA)
      .select('id, status_lancamento, observacao')

    if (error || !data || data.length !== 1) {
      alert('Não foi possível restaurar o AWB: ' + (error?.message || 'o item mudou, atualize a página.'))
      return
    }
    setItensConciliacao((atuais) => atuais.map((atual) => (atual.id === item.id ? { ...atual, ...data[0] } : atual)))
  }

  // HC_CONTESTAR_AWB_SEM_PROCESSO_V1 / HC_RESOLVER_CONTESTACAO_AWB_V1
  // Contestação por AWB: o valor contestado da fatura é sempre a soma dos AWBs em contestação.
  // Ao resolver (aceita/recusada) a fatura é recalculada pelo abatimento real e ganha novo vencimento.
  function awbEmContestacao(item: { status_lancamento?: string | null }) {
    return String(item?.status_lancamento || '').toUpperCase().includes('CONTEST')
  }

  async function contestarAwbFatura(item: ItemFaturaConciliacao) {
    const fatura = faturas.find((registro) => registro.id === item.fatura_transportadora_id)
    if (!fatura) return alert('Fatura não encontrada. Atualize a página.')
    const valorItem = Math.abs(numero(item.valor_compra))
    const motivo = window.prompt(
      'Contestar o AWB ' + (item.awb || '') + ' na fatura ' + (fatura.numero_fatura || '') + '?\n\n' +
        'Valor: ' + moeda(valorItem) + ' (entra no Contestado da fatura).\n' +
        'Data de pagamento, total e saldo só mudam quando você resolver a contestação.\n\nMotivo:',
      'Cobrança indevida'
    )
    if (motivo === null) return

    const { data: { user } } = await supabase.auth.getUser()
    const agora = new Date().toISOString()
    const historico = 'Contestação aberta na fatura em ' + new Date().toLocaleString('pt-BR') + ' por ' +
      (user?.email || 'admin') + (motivo.trim() ? ': ' + motivo.trim() : '')
    const observacao = [String(item.observacao || '').trim(), historico].filter(Boolean).join(' | ').slice(0, 1000)

    const { data, error } = await supabase
      .from('faturas_transportadoras_itens')
      .update({ status_lancamento: 'CONTESTACAO', observacao, atualizado_em: agora })
      .eq('id', item.id)
      .select('id, status_lancamento, observacao')
    if (error || !data || data.length !== 1) {
      return alert('Não foi possível contestar: ' + (error?.message || 'o item mudou, atualize a página.'))
    }

    const itensDaFatura = (itensPorFatura.get(fatura.id) || []).map((atual) => (atual.id === item.id ? { ...atual, ...data[0] } : atual))
    const somaContestada = Math.round(
      itensDaFatura.filter(awbEmContestacao).reduce((soma, atual) => soma + Math.abs(numero(atual.valor_compra)), 0) * 100
    ) / 100
    const payloadFatura = { status_contestacao: 'EM CONTESTAÇÃO', valor_contestado: somaContestada, atualizado_em: agora }
    const { error: erroFatura } = await supabase.from('faturas_transportadoras').update(payloadFatura).eq('id', fatura.id)
    if (erroFatura) alert('O AWB foi contestado, mas a fatura não foi atualizada: ' + erroFatura.message)

    setItensConciliacao((atuais) => atuais.map((atual) => (atual.id === item.id ? { ...atual, ...data[0] } : atual)))
    if (!erroFatura) setFaturas((atuais) => atuais.map((atual) => (atual.id === fatura.id ? { ...atual, ...payloadFatura } : atual)))
  }

  function abrirResolucaoContestacao(item: ItemFaturaConciliacao) {
    const fatura = faturas.find((registro) => registro.id === item.fatura_transportadora_id)
    if (!fatura) return alert('Fatura não encontrada. Atualize a página.')
    setResolucaoContestacao({
      item,
      fatura,
      aceita: true,
      abatimento: formatarEntradaValorBR(Math.abs(numero(item.valor_compra)).toFixed(2).replace('.', ',')),
      vencimento: fatura.vencimento ? String(fatura.vencimento).slice(0, 10) : '',
      atualizarProcesso: true,
    })
  }

  async function confirmarResolucaoContestacao() {
    const r = resolucaoContestacao
    if (!r) return
    const { item, fatura, aceita } = r
    const paga = !!fatura.data_pagamento
    const valorItem = Math.abs(numero(item.valor_compra))
    const abatimento = aceita ? Math.round(numeroValorBR(r.abatimento) * 100) / 100 : 0
    const totalAtual = numero(fatura.total)

    if (aceita && abatimento <= 0) return alert('Informe o valor abatido pela transportadora.')
    if (aceita && abatimento > totalAtual + 0.01) return alert('O abatimento não pode ser maior que o total da fatura.')
    if (!paga && !r.vencimento) return alert('Informe o novo vencimento da fatura.')

    setSalvandoResolucao(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const agora = new Date().toISOString()
      const quando = new Date().toLocaleString('pt-BR') + ' por ' + (user?.email || 'admin')
      const textoResultado = aceita
        ? 'Contestação ACEITA: abatimento de ' + moeda(abatimento) + ' (contestado ' + moeda(valorItem) + ')'
        : 'Contestação RECUSADA'

      // 1) item
      const novoValorItem = aceita ? Math.max(0, Math.round((valorItem - abatimento) * 100) / 100) : valorItem
      const payloadItem: any = {
        status_lancamento: item.financeiro_embarque_id ? 'LANCADO' : aceita ? 'ABATIDO_NA_FATURA' : 'AGUARDANDO_PROCESSO',
        observacao: [String(item.observacao || '').trim(), textoResultado + ' em ' + quando].filter(Boolean).join(' | ').slice(0, 1000),
        atualizado_em: agora,
      }
      if (aceita) {
        payloadItem.valor_compra_anterior = valorItem
        payloadItem.valor_compra = novoValorItem
      }
      const { data: itemAtualizado, error: erroItem } = await supabase
        .from('faturas_transportadoras_itens')
        .update(payloadItem)
        .eq('id', item.id)
        .ilike('status_lancamento', '%CONTEST%')
        .select('id, status_lancamento, observacao, valor_compra')
      if (erroItem || !itemAtualizado || itemAtualizado.length !== 1) {
        throw new Error(erroItem?.message || 'o AWB não está mais em contestação, atualize a página.')
      }

      // 2) processo vinculado (Processos Faturados): reduz o Valor Compra pelo abatimento
      let avisoProcesso = ''
      if (aceita && r.atualizarProcesso && item.financeiro_embarque_id) {
        const { data: processo, error: erroBusca } = await supabase
          .from('financeiro_embarques')
          .select('id, valor_compra')
          .eq('id', item.financeiro_embarque_id)
          .maybeSingle()
        if (erroBusca || !processo) {
          avisoProcesso = '\n\nNão foi possível localizar o processo para ajustar o Valor Compra.'
        } else {
          const anterior = numero((processo as any).valor_compra)
          const novo = Math.max(0, Math.round((anterior - abatimento) * 100) / 100)
          const { error: erroProcesso } = await supabase
            .from('financeiro_embarques')
            .update({ valor_compra: novo, atualizado_em: agora })
            .eq('id', item.financeiro_embarque_id)
          avisoProcesso = erroProcesso
            ? '\n\nValor Compra do processo NÃO foi ajustado: ' + erroProcesso.message
            : '\n\nValor Compra do processo: ' + moeda(anterior) + ' → ' + moeda(novo)
        }
      }

      // 3) fatura
      const itensDaFatura = (itensPorFatura.get(fatura.id) || []).map((atual) =>
        atual.id === item.id ? { ...atual, ...itemAtualizado[0] } : atual
      )
      const somaContestada = Math.round(
        itensDaFatura.filter(awbEmContestacao).reduce((soma, atual) => soma + Math.abs(numero(atual.valor_compra)), 0) * 100
      ) / 100
      const aindaContestada = itensDaFatura.some(awbEmContestacao)
      const novoTotal = Math.round((totalAtual - abatimento) * 100) / 100
      const pago = numero(fatura.pago_ajustado)
      const credito = paga && aceita ? Math.max(0, Math.round((pago - novoTotal) * 100) / 100) : 0
      const historicoFatura = textoResultado + ' no AWB ' + (item.awb || '-') + ' em ' + quando +
        (aceita ? '. Total ' + moeda(totalAtual) + ' → ' + moeda(novoTotal) : '') +
        (credito > 0 ? '. Fatura já paga: crédito de ' + moeda(credito) + ' a receber da transportadora' : '') +
        (!paga && r.vencimento ? '. Novo vencimento ' + dataBR(r.vencimento) : '')

      const payloadFatura: any = {
        status_contestacao: aindaContestada ? 'EM CONTESTAÇÃO' : null,
        valor_contestado: somaContestada,
        observacoes: [String(fatura.observacoes || '').trim(), historicoFatura].filter(Boolean).join('\n'),
        atualizado_em: agora,
      }
      if (aceita) payloadFatura.total = novoTotal
      if (!paga) {
        payloadFatura.vencimento = r.vencimento
        payloadFatura.situacao = 'EM ABERTO'
        payloadFatura.saldo = Math.max(0, Math.round((novoTotal - pago) * 100) / 100)
      }

      const { error: erroFatura } = await supabase.from('faturas_transportadoras').update(payloadFatura).eq('id', fatura.id)
      if (erroFatura) throw new Error('AWB resolvido, mas a fatura não foi atualizada: ' + erroFatura.message)

      setResolucaoContestacao(null)
      alert(
        textoResultado + '.\n\n' +
          (aceita ? 'Total da fatura: ' + moeda(totalAtual) + ' → ' + moeda(novoTotal) + '\n' : '') +
          (paga ? 'A fatura já estava paga; pagamento não foi alterado.' : 'Fatura EM ABERTO, vencimento ' + dataBR(r.vencimento) + '.') +
          (credito > 0 ? '\nCrédito a receber da transportadora: ' + moeda(credito) : '') +
          avisoProcesso
      )
      await carregar()
    } catch (error: any) {
      alert('Não foi possível resolver a contestação: ' + (error?.message || error))
    } finally {
      setSalvandoResolucao(false)
    }
  }

  // HC_RELATORIO_NAO_LOCALIZADOS_V1: Excel com os AWBs das faturas que não têm processo no portal (respeita os filtros da lista).
  async function gerarRelatorioNaoLocalizados() {
    const linhas: Record<string, string | number>[] = []
    for (const fatura of filtradas) {
      const conciliacao = resumoConciliacao(fatura)
      const naoLocalizados = conciliacao.itens.filter((registro) => !registro.processo).map((registro) => registro.item)
      const contestados = conciliacao.contestados || []
      for (const item of [...naoLocalizados, ...contestados]) {
        const statusItem = String(item.status_lancamento || '').toUpperCase()
        linhas.push({
          AWB: item.awb || '',
          Transportadora: fatura.transportadora || '',
          Conta: fatura.conta || '',
          'Nº fatura': fatura.numero_fatura || '',
          'Emissão': dataBR(fatura.emissao),
          Vencimento: dataBR(fatura.vencimento),
          'Valor na fatura (R$)': Math.round(numero(item.valor_compra) * 100) / 100,
          'Status da fatura': situacaoAutomatica(fatura),
          'Data de pagamento': fatura.data_pagamento ? dataBR(fatura.data_pagamento) : '',
          Banco: fatura.utilizado_para || '',
          'Situação do AWB': statusItem.includes('CONTEST')
            ? 'EM CONTESTAÇÃO'
            : statusItem === 'ABATIDO_NA_FATURA'
              ? 'ABATIDO NA FATURA'
              : 'NÃO LOCALIZADO',
          'Observação': item.observacao || '',
        })
      }
    }

    if (linhas.length === 0) {
      alert('Nenhum AWB não localizado nas faturas exibidas (confira os filtros).')
      return
    }

    const total = linhas.reduce((soma, linha) => soma + Number(linha['Valor na fatura (R$)'] || 0), 0)
    linhas.push({ AWB: 'TOTAL', 'Valor na fatura (R$)': Math.round(total * 100) / 100 })

    const XLSX = await import('xlsx')
    const planilha = XLSX.utils.json_to_sheet(linhas)
    planilha['!cols'] = [
      { wch: 16 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
      { wch: 18 }, { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 20 }, { wch: 60 },
    ]
    const pasta = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(pasta, planilha, 'Não localizados')
    XLSX.writeFile(pasta, 'awbs-nao-localizados-' + new Date().toLocaleDateString('sv-SE') + '.xlsx')
  }

  function resumoConciliacao(fatura: FaturaTransportadora): ResumoConciliacao {
    const todosItens = itensPorFatura.get(fatura.id) || []
    const itens = todosItens.filter((item) => !itemCanceladoNaFatura(item))
    const cancelados = todosItens.filter((item) => itemCanceladoNaFatura(item))
    const faturaDeImposto = tipoFaturaTransportadora(fatura) === 'IMPOSTO'

    const detalhadosTodos: ItemConciliado[] = itens.map((item) => {
      const vinculado = item.financeiro_embarque_id
        ? financeirosPorId.get(item.financeiro_embarque_id) || null
        : null

      const candidatos = financeirosPorAwb.get(normalizarAwb(item.awb)) || []
      const processo = vinculado || candidatos.find((registro) => !!registro.recebimento) || candidatos[0] || null

      // HC_CONCILIACAO_IMPOSTO_CLIENTE_V1: em fatura de IMPOSTOS, só conta como recebido o imposto faturado e pago pelo cliente.
      if (faturaDeImposto) {
        const info = impostoClientePorAwb.get(normalizarAwb(item.awb))
        const faturado = !!info?.faturado
        const pago = faturado && (info!.soAnexo ? !!processo?.recebimento : info!.pago)
        const valorCliente = faturado ? (info!.valor > 0 ? info!.valor : Number(item.valor_compra || 0)) : 0
        return {
          item,
          processo,
          recebido: !!processo && pago,
          valorCliente,
          impostoNaoFaturado: !!processo && !faturado,
        }
      }

      return {
        item,
        processo,
        recebido: !!processo?.recebimento,
        valorCliente: Number(processo?.valor_cobranca || 0),
      }
    })
    // HC_CONTESTAR_AWB_SEM_PROCESSO_V1: AWB sem processo em contestação não é pendência de recebimento.
    const contestadoSemProcesso = (registro: ItemConciliado) => {
      const statusItem = String(registro.item.status_lancamento || '').toUpperCase()
      return !registro.processo && (statusItem.includes('CONTEST') || statusItem === 'ABATIDO_NA_FATURA') // HC_RESOLVER_CONTESTACAO_AWB_V1
    }
    const detalhados = detalhadosTodos.filter((registro) => !contestadoSemProcesso(registro))
    const contestados = detalhadosTodos.filter(contestadoSemProcesso).map((registro) => registro.item)

    const recebidos = detalhados.filter((item) => item.recebido).length
    const naoLocalizados = detalhados.filter((item) => !item.processo).length
    const pendentes = detalhados.filter((item) => !!item.processo && !item.recebido).length
    const valorRecebido = detalhados.reduce(
      (acc, item) => acc + (item.recebido ? item.valorCliente : 0),
      0
    )
    const valorPendente = detalhados.reduce(
      (acc, item) => acc + (item.processo && !item.recebido ? item.valorCliente : 0),
      0
    )
    const totalFatura = Number(fatura.total || 0)
    const cobertura = totalFatura > 0 ? (valorRecebido / totalFatura) * 100 : 0
    const todosRecebidos = detalhados.length > 0 && recebidos === detalhados.length && naoLocalizados === 0
    const coberturaSuficiente = totalFatura <= 0 || valorRecebido + 0.01 >= totalFatura
    const liberadaPagamento = todosRecebidos && coberturaSuficiente
    const paga = situacaoAutomatica(fatura) === 'PAGA'

    // HC_PAGA_SEM_CONFERENCIA_V1: paga sem AWBs (ex.: paga antes do portal, sem PDF) não é pendência.
    let status: StatusConciliacao = paga ? 'PAGA_SEM_CONFERENCIA' : 'SEM_CONCILIACAO'

    if (detalhados.length > 0) {
      if (paga) {
        // HC_PAGA_ABAIXO_CUSTO_V1: todos os AWBs recebidos não é pendência, mesmo que os clientes tenham pago menos que o custo.
        status = liberadaPagamento ? 'PAGA_COBERTA' : todosRecebidos ? 'PAGA_ABAIXO_CUSTO' : 'PAGA_COM_PENDENCIA'
      } else if (!todosRecebidos) {
        status = 'AGUARDANDO_RECEBIMENTO'
      } else if (!coberturaSuficiente) {
        status = 'COBERTURA_INSUFICIENTE'
      } else {
        status = 'PRONTA_PARA_PAGAR'
      }
    }

    return {
      status,
      itens: detalhados,
      cancelados,
      contestados,
      totalItens: detalhados.length,
      recebidos,
      pendentes,
      naoLocalizados,
      valorRecebido,
      valorPendente,
      cobertura,
      todosRecebidos,
      coberturaSuficiente,
      liberadaPagamento,
    }
  }

  // HC_BUSCA_AWB_FATURAS_V1: busca por AWB nos itens das faturas. Quando acha, mostra as faturas do AWB
  // ignorando os demais filtros (para não esconder o resultado).
  const awbBusca = busca.replace(/\D/g, '').length >= 8 && !/[a-z]/i.test(busca) ? busca.replace(/\D/g, '') : ''
  const faturasDoAwbBusca = useMemo(() => {
    const ids = new Set<string>()
    if (!awbBusca) return ids
    itensConciliacao.forEach((item) => {
      if (normalizarAwb(item.awb).includes(awbBusca)) ids.add(item.fatura_transportadora_id)
    })
    return ids
  }, [awbBusca, itensConciliacao])

  useEffect(() => {
    if (faturasDoAwbBusca.size === 1) setFaturaConciliacaoAberta(Array.from(faturasDoAwbBusca)[0])
  }, [faturasDoAwbBusca])

  const filtradas = useMemo(() => {
    const termo = busca.toLowerCase().trim()

    if (awbBusca && faturasDoAwbBusca.size > 0) {
      return faturas.filter((item) => faturasDoAwbBusca.has(item.id))
    }

    return faturas.filter((item) => {
      const statusAuto = situacaoAutomatica(item)

      const texto = `
        ${item.transportadora || ''}
        ${item.conta || ''}
        ${item.numero_fatura || ''}
        ${item.situacao || ''}
        ${item.utilizado_para || ''}
        ${item.status_recebimento_fatura || ''}
        ${item.status_contestacao || ''}
        ${item.moeda || ''}
        ${item.observacoes || ''}
      `.toLowerCase()

      const passaBusca = !termo || texto.includes(termo)
      const passaTransportadora =
        filtroTransportadoras.length === 0 ||
        filtroTransportadoras.includes(String(item.transportadora || ''))

      const situacaoManual = String(item.situacao || '').toUpperCase()
      const passaSituacao =
        filtroSituacoes.length === 0 ||
        filtroSituacoes.includes(statusAuto) ||
        filtroSituacoes.includes(situacaoManual)
      const passaArquivadas =
        filtroArquivadas === 'TODAS' ||
        (filtroArquivadas === 'ATIVAS' && !item.arquivada) ||
        (filtroArquivadas === 'ARQUIVADAS' && !!item.arquivada)

      const passaPrazo = passaFiltroPrazo(item)
      const conciliacao = resumoConciliacao(item)
      const passaConciliacao = filtroConciliacao === 'TODAS' || conciliacao.status === filtroConciliacao

      return passaBusca && passaTransportadora && passaSituacao && passaArquivadas && passaPrazo && passaConciliacao
    })
  }, [faturas, busca, filtroTransportadoras, filtroSituacoes, filtroArquivadas, filtroPrazo, filtroConciliacao, itensPorFatura, financeirosPorId, financeirosPorAwb, awbBusca, faturasDoAwbBusca, impostoClientePorAwb])


  const todasFiltradasSelecionadas =
    filtradas.length > 0 && filtradas.every((item) => selecionadas.includes(item.id))

  const selecionadasAtivas = faturas.filter(
    (item) => selecionadas.includes(item.id) && !item.arquivada
  ).length

  const selecionadasArquivadas = faturas.filter(
    (item) => selecionadas.includes(item.id) && !!item.arquivada
  ).length

  const totais = useMemo(() => {
    const ativas = faturas.filter((item) => !item.arquivada)
    const dhl = ativas.filter((item) => item.transportadora === 'DHL')
    const fedex = ativas.filter((item) => item.transportadora === 'FedEx')

    const vencendoHoje = ativas.filter((item) => {
      const status = situacaoAutomatica(item)

      const podeVencer =
        status !== 'PAGA' &&
        status !== 'VENCIDA' &&
        status !== 'CONTESTADA' &&
        status !== 'FATURA CANCELADA'

      return podeVencer && diasAteVencimento(item) === 0
    })

    const vencidas = ativas.filter((item) => situacaoAutomatica(item) === 'VENCIDA')
    const abertas = ativas.filter((item) => situacaoAutomatica(item) === 'EM ABERTO')
    const arquivadas = faturas.filter((item) => item.arquivada)
    const prontasPagar = ativas.filter((item) => resumoConciliacao(item).status === 'PRONTA_PARA_PAGAR')
    const pagasPendentes = faturas.filter((item) => resumoConciliacao(item).status === 'PAGA_COM_PENDENCIA')

    function somarSaldo(lista: FaturaTransportadora[]) {
      return lista.reduce((acc, item) => acc + Number(item.saldo || 0), 0)
    }

    function somarTotal(lista: FaturaTransportadora[]) {
      return lista.reduce((acc, item) => acc + Number(item.total || 0), 0)
    }

    return {
      dhl: { qtd: dhl.length, saldo: somarSaldo(dhl), total: somarTotal(dhl) },
      fedex: { qtd: fedex.length, saldo: somarSaldo(fedex), total: somarTotal(fedex) },
      vencendoHoje: {
        qtd: vencendoHoje.length,
        saldo: somarSaldo(vencendoHoje),
      },
      vencidas: { qtd: vencidas.length, saldo: somarSaldo(vencidas) },
      abertas: { qtd: abertas.length, saldo: somarSaldo(abertas) },
      arquivadas: { qtd: arquivadas.length, saldo: somarSaldo(arquivadas) },
      prontasPagar: { qtd: prontasPagar.length, saldo: somarSaldo(prontasPagar) },
      pagasPendentes: {
        qtd: pagasPendentes.length,
        processos: pagasPendentes.reduce((acc, item) => {
          const resumo = resumoConciliacao(item)
          return acc + resumo.pendentes + resumo.naoLocalizados
        }, 0),
        valorPendente: pagasPendentes.reduce((acc, item) => acc + resumoConciliacao(item).valorPendente, 0),
      },
      geral: { qtd: ativas.length, saldo: somarSaldo(ativas), total: somarTotal(ativas) },
    }
  }, [faturas, itensPorFatura, financeirosPorId, financeirosPorAwb, impostoClientePorAwb])

  return (
    <main className="w-full max-w-none p-6 lg:p-8 text-white">
      <div className="mb-8 flex flex-col xl:flex-row justify-between gap-6">
        <div>
          <p className="text-blue-400 font-bold mb-2">Transportadoras</p>
          <h1 className="text-5xl font-black mb-2">Faturas DHL e FedEx</h1>
          <p className="text-slate-400 text-lg">
            Controle as faturas das transportadoras sem misturar com as faturas emitidas para clientes.
          </p>

          <p className="text-slate-500 text-sm mt-3">
            Última alteração dos filtros: {ultimaAlteracao || '-'}
          </p>
        </div>

        <div className="flex gap-3 flex-wrap h-fit">
          <Link
            href="/admin/faturas"
            className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold"
          >
            Faturas clientes
          </Link>

          <label className="bg-emerald-600 hover:bg-emerald-500 px-5 py-3 rounded-xl font-bold cursor-pointer">
            {importando ? 'Importando...' : 'Importar Excel'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              disabled={importando}
              onChange={importarExcel}
            />
          </label>


          <label className="bg-orange-600 hover:bg-orange-500 px-5 py-3 rounded-xl font-bold cursor-pointer">
            {importandoPdf ? 'Lendo PDF...' : 'Importar PDF FedEx'}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              disabled={importandoPdf}
              onChange={importarPdfTransportadora}
            />
          </label>

          <button
            onClick={carregar}
            className="bg-blue-600 hover:bg-blue-500 px-5 py-3 rounded-xl font-bold"
          >
            Atualizar
          </button>

        <button
          type="button"
          onClick={importarPdfDhlSeparado}
          disabled={importandoPdf}
          className="rounded-xl bg-orange-600 px-5 py-3 text-sm font-black text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {importandoPdf ? 'Lendo PDF...' : 'Importar PDF DHL'}
        </button>
        </div>
      </div>

      {filtroDashboard && (
        <section className="mb-6 rounded-2xl border border-blue-500/40 bg-blue-600/10 p-4 text-blue-100">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-blue-300">Filtro aplicado pela Dashboard</p>
              <p className="mt-1 font-bold">{filtroDashboard}</p>
            </div>

            <button
              type="button"
              onClick={limparFiltros}
              className="w-fit rounded-xl bg-slate-700 px-4 py-2 text-sm font-black text-white hover:bg-slate-600"
            >
              Limpar filtro
            </button>
          </div>
        </section>
      )}

      {filtroPrazo && (
        <section className="mb-6 rounded-2xl border border-yellow-500/40 bg-yellow-500/10 p-4 text-yellow-100">
          <p className="text-sm font-black">Filtro de prazo ativo: {nomeFiltroPrazo(filtroPrazo)}</p>
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-9 gap-5 mb-8">
        <KpiCard titulo="DHL" valor={totais.dhl.qtd} detalhe={`Saldo ${moeda(totais.dhl.saldo)}`} icone="🟡" onClick={() => filtroRapido('DHL')} />
        <KpiCard titulo="FedEx" valor={totais.fedex.qtd} detalhe={`Saldo ${moeda(totais.fedex.saldo)}`} icone="🟣" onClick={() => filtroRapido('FEDEX')} />
        <KpiCard titulo="Vencendo hoje" valor={totais.vencendoHoje.qtd} detalhe={`Saldo ${moeda(totais.vencendoHoje.saldo)}`} icone="📅" onClick={() => filtroRapido('VENCENDO_HOJE')} />
        <KpiCard titulo="Vencidas" valor={totais.vencidas.qtd} detalhe={`Saldo ${moeda(totais.vencidas.saldo)}`} icone="🚨" onClick={() => filtroRapido('VENCIDAS')} />
        <KpiCard titulo="Em aberto" valor={totais.abertas.qtd} detalhe={`Saldo ${moeda(totais.abertas.saldo)}`} icone="⏳" onClick={() => filtroRapido('ABERTAS')} />
        <KpiCard titulo="Prontas para pagar" valor={totais.prontasPagar.qtd} detalhe={`Saldo ${moeda(totais.prontasPagar.saldo)} • AWBs recebidos`} icone="✅" onClick={() => filtroRapido('PRONTAS_PAGAR')} />
        <KpiCard titulo="Pagas c/ pendência" valor={totais.pagasPendentes.qtd} detalhe={`${totais.pagasPendentes.processos} processo(s) • ${moeda(totais.pagasPendentes.valorPendente)}`} icone="⚠️" onClick={() => filtroRapido('PAGAS_PENDENTES')} />
        <KpiCard titulo="Arquivadas" valor={totais.arquivadas.qtd} detalhe="Ocultas da visão principal" icone="🗄️" onClick={() => filtroRapido('ARQUIVADAS')} />
        <KpiCard titulo="Saldo ativo" valor={moeda(totais.geral.saldo)} detalhe={`${totais.geral.qtd} fatura(s)`} icone="💰" />
      </section>

      <section id="form_fatura_transportadora" className="border border-blue-900 rounded-3xl bg-[#071225] p-7 mb-8">
        <div className="flex flex-col lg:flex-row justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-black">
              {editandoId ? 'Editar fatura da transportadora' : 'Cadastrar fatura da transportadora'}
            </h2>
            <p className="text-slate-400 text-sm">
              Cadastre manualmente ou cole os dados principais da DHL/FedEx.
            </p>
          </div>

          {editandoId && (
            <button
              onClick={limparFormulario}
              className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold h-fit"
            >
              Cancelar edição
            </button>
          )}
        </div>

        {exibirCadastroTransportadora && (
          <div className="mb-5 rounded-2xl border border-blue-700 bg-[#020817] p-4">
            <p className="mb-2 text-sm font-black text-blue-200">Nova transportadora</p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={novaTransportadora}
                onChange={(e) => setNovaTransportadora(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!salvandoNovaTransportadora) void salvarNovaTransportadora() } }}
                placeholder="Ex.: LATAM Cargo"
                maxLength={80}
                className="min-w-[220px] flex-1 rounded-xl border border-blue-900 bg-[#071225] px-4 py-3 text-white outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={salvandoNovaTransportadora || !novaTransportadora.trim()}
                onClick={() => void salvarNovaTransportadora()}
                className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {salvandoNovaTransportadora ? 'Salvando...' : 'Salvar transportadora'}
              </button>
              <button type="button" onClick={() => { setExibirCadastroTransportadora(false); setNovaTransportadora(''); setErroCadastroTransportadora('') }} className="rounded-xl border border-slate-600 px-4 py-3 text-sm font-bold text-slate-300">
                Cancelar
              </button>
            </div>
          </div>
        )}
        {erroCadastroTransportadora && (
          <p className="mb-4 text-sm font-semibold text-amber-300">{erroCadastroTransportadora}</p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 xl:grid-cols-6 gap-4">
          <Campo label="Transportadora">
            <div className="flex flex-col gap-2">
              <select
                value={form.transportadora}
                onChange={(e) => setForm({ ...form, transportadora: e.target.value })}
              >
                {opcoesTransportadoras.map((nome) => (
                  <option key={nome} value={nome}>{nome}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setExibirCadastroTransportadora((atual) => !atual)
                  setErroCadastroTransportadora('')
                }}
                className="rounded-xl border border-blue-600 bg-blue-950/50 px-3 py-2 text-left text-xs font-black text-blue-200 hover:bg-blue-900/50"
              >
                + Adicionar transportadora
              </button>
            </div>
          </Campo>

          <Campo label="Conta">
            <input
              value={form.conta}
              onChange={(e) => setForm({ ...form, conta: e.target.value })}
              placeholder="Ex: 965847180"
            />
          </Campo>

          <Campo label="Nº fatura">
            <input
              value={form.numero_fatura}
              onChange={(e) => {
                const numeroDigitado = e.target.value
                const numeroNormalizado = normalizarNumeroFaturaParaSistema(numeroDigitado)
                const transportadoraDetectada = identificarTransportadoraPelaFatura(numeroDigitado)

                setForm({
                  ...form,
                  numero_fatura: numeroNormalizado,
                  transportadora: transportadoraDetectada || form.transportadora,
                })
              }}
              placeholder="DHL: 2542443959 | FedEx: 5-475-48028 ou 547548028"
            />
          </Campo>

          <Campo label="Emissão">
            <input
              type="date"
              value={form.emissao}
              onChange={(e) => setForm({ ...form, emissao: e.target.value })}
            />
          </Campo>

          <Campo label="Vencimento">
            <input
              type="date"
              value={form.vencimento}
              onChange={(e) => setForm({ ...form, vencimento: e.target.value })}
            />
          </Campo>

          <Campo label="Data de pagamento">
            <input
              type="date"
              value={form.data_pagamento}
              onChange={(e) => setForm({ ...form, data_pagamento: e.target.value })}
            />
            {editandoId && (() => {
              const faturaAtual = faturas.find((item) => item.id === editandoId)
              if (!faturaAtual) return null
              const conciliacao = resumoConciliacao(faturaAtual)

              return (
                <p className={`mt-2 rounded-lg border px-3 py-2 text-xs font-bold ${classeStatusConciliacao(conciliacao.status)}`}>
                  {textoStatusConciliacao(conciliacao.status)} • {conciliacao.recebidos}/{conciliacao.totalItens} AWB(s) recebidos
                </p>
              )
            })()}
          </Campo>

          <Campo label="Banco utilizado">
            <input
              list="bancos-pagamento"
              value={form.utilizado_para}
              onChange={(e) => setForm({ ...form, utilizado_para: e.target.value })}
              placeholder="Ex: ITAU, BS2 ou CONTABILIZEI BANK"
            />
            <datalist id="bancos-pagamento">
              <option value="ITAU" />
              <option value="BS2" />
              <option value="CONTABILIZEI BANK" />
            </datalist>
          </Campo>

          <Campo label="Situação">
            <select
              value={form.situacao}
              onChange={(e) => setForm({ ...form, situacao: e.target.value })}
            >
              <option value="EM ABERTO">Em aberto</option>
              <option value="VENCIDA">Vencida</option>
              <option value="PAGA">Paga</option>
              <option value="CONTESTADA">Contestada</option>
              <option value="FATURA CANCELADA">Fatura cancelada</option>
            </select>
          </Campo>

          <Campo label="Total">
            <input
              value={formatarEntradaValorBR(form.total)}
              inputMode="decimal"
              onChange={(e) => setForm({ ...form, total: formatarEntradaValorBR(e.target.value) })}
              placeholder="Ex: 3810,58"
            />
          </Campo>

          <Campo label="Valor contestado">
            <input
              value={formatarEntradaValorBR(form.valor_contestado)}
              inputMode="decimal"
              onChange={(e) => setForm({ ...form, valor_contestado: formatarEntradaValorBR(e.target.value) })}
              placeholder="Ex: 0,00"
            />
          </Campo>

          <Campo label="Pago / Ajustado">
            <input
              value={formatarEntradaValorBR(form.pago_ajustado)}
              inputMode="decimal"
              onChange={(e) => setForm({ ...form, pago_ajustado: formatarEntradaValorBR(e.target.value) })}
              placeholder="Ex: 0,00"
            />
          </Campo>

          <Campo label="Saldo contábil (sem contestação)">
            <input
              value={formatarEntradaValorBR(saldoContabilEdicao.toFixed(2).replace('.', ','))}
              readOnly
              title="Total menos pagamentos e ajustes efetivos; a contestação não é desconto aprovado."
              className="cursor-not-allowed opacity-80"
            />
          </Campo>

          <div className="md:col-span-4 xl:col-span-6 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4" data-hc-previsao-contestacao="v1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-black text-amber-300">Previsão se a contestação for aceita</p>
                <p className="mt-1 text-xs text-slate-300">Total menos o valor contestado e o valor já pago/ajustado. Não altera o saldo contábil nem confirma abatimento da transportadora.</p>
              </div>
              <p className="text-2xl font-black text-emerald-400">{moeda(saldoPrevistoEdicao, form.moeda || 'BRL')}</p>
            </div>
            {contestadoEdicao > 0 && (
              <p className="mt-2 text-xs text-amber-200">Valor em contestação: {moeda(contestadoEdicao, form.moeda || 'BRL')} · Saldo contábil: {moeda(saldoContabilEdicao, form.moeda || 'BRL')}</p>
            )}
          </div>

          <Campo label="Moeda">
            <select
              value={form.moeda}
              onChange={(e) => setForm({ ...form, moeda: e.target.value })}
            >
              <option value="BRL">BRL</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </Campo>

          <div className="md:col-span-4 xl:col-span-6">
            <Campo label="Observações">
              <textarea
                value={form.observacoes}
                onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                className="min-h-[80px]"
                placeholder="Observações internas"
              />
            </Campo>
          </div>

          <button
            onClick={salvarFatura}
            disabled={salvando}
            className="md:col-span-4 xl:col-span-6 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 px-5 py-4 rounded-2xl font-black"
          >
            {salvando ? 'Salvando...' : editandoId ? 'Salvar edição' : 'Cadastrar fatura'}
          </button>
        </div>
      </section>

      <section className="border border-blue-900 rounded-3xl bg-[#071225] p-7">
        <div className="flex flex-col xl:flex-row justify-between gap-5 mb-6">
          <div>
            <h2 className="text-2xl font-black">Faturas cadastradas</h2>
            <p className="text-slate-400 text-sm">
              {filtradas.length} de {faturas.length} fatura(s) encontrada(s)
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 w-full xl:max-w-[1320px]">
            <MultiFiltro
              titulo="Transportadora"
              opcoes={opcoesTransportadoras.map((nome) => ({ valor: nome, label: nome }))}
              selecionados={filtroTransportadoras}
              onChange={setFiltroTransportadoras}
            />

            <MultiFiltro
              titulo="Situação"
              opcoes={[
                { valor: 'EM ABERTO', label: 'Em aberto' },
                { valor: 'VENCIDA', label: 'Vencida' },
                { valor: 'PAGA', label: 'Paga' },
                { valor: 'CONTESTADA', label: 'Contestada' },
                { valor: 'FATURA CANCELADA', label: 'Fatura cancelada' },
              ]}
              selecionados={filtroSituacoes}
              onChange={setFiltroSituacoes}
            />

            <select
              value={filtroArquivadas}
              onChange={(e) => setFiltroArquivadas(e.target.value)}
            >
              <option value="ATIVAS">Ativas</option>
              <option value="ARQUIVADAS">Arquivadas</option>
              <option value="TODAS">Todas</option>
            </select>

            <select
              value={filtroPrazo}
              onChange={(e) => setFiltroPrazo(e.target.value)}
            >
              <option value="">Vencimento: todos</option>
              <option value="HOJE">Vencendo hoje</option>
              <option value="AMANHA">Vencendo amanhã</option>
              <option value="PROXIMOS_7_DIAS">Próximos 7 dias</option>
              <option value="VENCIDAS">Vencidas</option>
              <option value="SEM_DATA">Sem vencimento</option>
            </select>

            <select
              value={filtroConciliacao}
              onChange={(e) => setFiltroConciliacao(e.target.value)}
            >
              <option value="TODAS">Recebimentos: todos</option>
              <option value="PRONTA_PARA_PAGAR">Prontas para pagar</option>
              <option value="AGUARDANDO_RECEBIMENTO">Aguardando recebimento</option>
              <option value="COBERTURA_INSUFICIENTE">Cobertura insuficiente</option>
              <option value="PAGA_COM_PENDENCIA">Pagas com pendência</option>
              <option value="PAGA_COBERTA">Pagas e conciliadas</option>
              <option value="PAGA_ABAIXO_CUSTO">Pagas · recebido abaixo do custo</option>
              <option value="SEM_CONCILIACAO">Sem conciliação</option>
              <option value="PAGA_SEM_CONFERENCIA">Pagas sem conferência (sem PDF)</option>
            </select>

            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar AWB, conta, fatura, observação..."
            />

            {/* HC_RELATORIO_NAO_LOCALIZADOS_V1 */}
            <button
              type="button"
              onClick={gerarRelatorioNaoLocalizados}
              className="bg-red-800 hover:bg-red-700 px-5 py-3 rounded-xl font-bold"
              title="Baixa um Excel com os AWBs sem processo das faturas exibidas (respeita os filtros)"
            >
              Relatório não localizados
            </button>

            <button
              onClick={limparFiltros}
              className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold"
            >
              Limpar filtros
            </button>
          </div>
        </div>

        {/* HC_BUSCA_AWB_FATURAS_V1 */}
        {awbBusca && (
          <div className={'mb-5 rounded-2xl border p-4 text-sm ' + (faturasDoAwbBusca.size > 0 ? 'border-green-700 bg-green-950/20' : 'border-amber-600 bg-amber-950/20')}>
            {faturasDoAwbBusca.size > 0 ? (
              <p className="font-bold text-green-300">
                AWB {awbBusca} encontrado em {faturasDoAwbBusca.size} fatura(s):{' '}
                {faturas.filter((item) => faturasDoAwbBusca.has(item.id)).map((item) => `${item.transportadora} ${item.numero_fatura || '-'}`).join(', ')}
                <span className="font-normal text-slate-400"> · os outros filtros foram ignorados nesta busca.</span>
              </p>
            ) : (
              <p className="font-bold text-amber-300">AWB {awbBusca} não está em nenhuma fatura DHL/FedEx cadastrada.</p>
            )}
          </div>
        )}

        {selecionadas.length > 0 && (
          <div className="mb-5 border border-blue-900 bg-[#020817] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="font-black text-blue-300">
                {selecionadas.length} fatura(s) selecionada(s)
              </p>
              <p className="text-slate-500 text-sm">
                {selecionadasAtivas} ativa(s) • {selecionadasArquivadas} arquivada(s)
              </p>
            </div>

            <div className="flex gap-3 flex-wrap items-center">
              {/* HC_PAGAR_LOTE_TRANSP_V1 */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-green-800 bg-green-950/20 p-2">
                <input
                  type="date"
                  value={pagamentoLoteData}
                  onChange={(e) => setPagamentoLoteData(e.target.value)}
                  className="rounded-lg px-2 py-2"
                  title="Data do pagamento"
                />
                <input
                  list="bancos-pagamento"
                  value={pagamentoLoteBanco}
                  onChange={(e) => setPagamentoLoteBanco(e.target.value)}
                  placeholder="Banco (ITAU, BS2...)"
                  className="w-44 rounded-lg px-2 py-2"
                />
                <button
                  onClick={pagarSelecionadas}
                  disabled={pagandoLote}
                  className="bg-green-700 hover:bg-green-600 disabled:opacity-50 px-5 py-3 rounded-xl font-bold"
                >
                  {pagandoLote ? 'Registrando...' : 'Marcar como pagas'}
                </button>
              </div>

              {selecionadasAtivas > 0 && (
                <button
                  onClick={() => arquivarSelecionadas(true)}
                  className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-xl font-bold"
                >
                  Arquivar selecionadas
                </button>
              )}

              {selecionadasArquivadas > 0 && (
                <button
                  onClick={() => arquivarSelecionadas(false)}
                  className="bg-green-700 hover:bg-green-600 px-5 py-3 rounded-xl font-bold"
                >
                  Restaurar selecionadas
                </button>
              )}

              <button
                onClick={() => setSelecionadas([])}
                className="bg-red-700 hover:bg-red-600 px-5 py-3 rounded-xl font-bold"
              >
                Limpar seleção
              </button>
            </div>
          </div>
        )}

        {/* HC_TOTAIS_FATURAS_FILTRADAS_V1: soma de tudo o que estiver filtrado na lista abaixo, separado por moeda. */}
        {!loading && filtradas.length > 0 && (() => {
          const porMoeda = new Map<string, { qtd: number; total: number; contestado: number; pago: number; saldo: number }>()
          filtradas.forEach((item) => {
            const m = String(item.moeda || 'BRL').toUpperCase().trim() || 'BRL'
            const codigo = m === 'R$' || m.includes('REAL') ? 'BRL' : m
            const atual = porMoeda.get(codigo) || { qtd: 0, total: 0, contestado: 0, pago: 0, saldo: 0 }
            atual.qtd += 1
            atual.total += Number(item.total || 0)
            atual.contestado += Number(item.valor_contestado || 0)
            atual.pago += Number(item.pago_ajustado || 0)
            atual.saldo += Number(item.saldo || 0)
            porMoeda.set(codigo, atual)
          })
          const moedaSegura = (valor: number, codigo: string) => {
            try { return moeda(valor, codigo) } catch { return codigo + ' ' + valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }
          }
          return (
            <div className="mb-5 space-y-2">
              {Array.from(porMoeda.entries()).map(([codigo, soma]) => (
                <div key={codigo} className="grid grid-cols-2 gap-3 rounded-2xl border border-blue-700 bg-blue-950/40 p-4 md:grid-cols-5">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-blue-300">Filtradas{porMoeda.size > 1 ? ' • ' + codigo : ''}</p>
                    <p className="mt-1 text-xl font-black">{soma.qtd} fatura(s)</p>
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-slate-400">Total</p>
                    <p className="mt-1 text-xl font-black">{moedaSegura(soma.total, codigo)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-purple-300">Contestado</p>
                    <p className="mt-1 text-xl font-black text-purple-200">{moedaSegura(soma.contestado, codigo)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-green-300">Pago / ajustado</p>
                    <p className="mt-1 text-xl font-black text-green-300">{moedaSegura(soma.pago, codigo)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-black uppercase tracking-wide text-amber-300">Saldo a pagar</p>
                    <p className="mt-1 text-2xl font-black text-amber-300">{moedaSegura(soma.saldo, codigo)}</p>
                  </div>
                </div>
              ))}
            </div>
          )
        })()}

        {loading ? (
          <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
            Carregando faturas...
          </div>
        ) : filtradas.length === 0 ? (
          <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-slate-400">
            Nenhuma fatura encontrada.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[2050px] border-collapse text-sm [&_th]:border-b [&_th]:border-blue-900 [&_th]:px-3 [&_th]:py-3 [&_th]:text-left [&_th]:font-black [&_th]:text-slate-300 [&_td]:px-3 [&_td]:py-4 [&_td]:align-middle">
              <thead>
                <tr>
                  <th className="w-[48px]">
                    <input
                      type="checkbox"
                      checked={todasFiltradasSelecionadas}
                      onChange={(e) => selecionarTodasFiltradas(e.target.checked)}
                    />
                  </th>
                  <th>Transportadora</th>
                  <th>Conta</th>
                  <th>Fatura</th>
                  <th>Emissão</th>
                  <th>Vencimento</th>
                  <th>Pagamento</th>
                  <th>Banco</th>
                  <th>Situação</th>
                  <th>Recebimentos</th>
                  <th>Total</th>
                  <th>Contestado</th>
                  <th>Pago/Ajust.</th>
                  <th>Saldo</th>
                  <th>PDF</th>
                  <th>Ações</th>
                </tr>
              </thead>

              <tbody>
                {filtradas.map((item) => {
                  const status = situacaoAutomatica(item)
                  const conciliacao = resumoConciliacao(item)
                  const detalhesAbertos = faturaConciliacaoAberta === item.id

                  return (
                    <Fragment key={item.id}>
                    <tr className="border-b border-blue-900/60 hover:bg-[#0b1730] transition">
                      <td>
                        <input
                          type="checkbox"
                          checked={selecionadas.includes(item.id)}
                          onChange={(e) => alternarSelecao(item.id, e.target.checked)}
                        />
                      </td>

                      <td className="font-black">
                        <span className={item.transportadora === 'DHL' ? 'text-yellow-300' : 'text-purple-300'}>
                          {item.transportadora}
                        </span>
                      </td>

                      <td>
                        <strong>{item.conta || '-'}</strong>
                      </td>

                      <td>
                        <strong className="text-blue-400">{item.numero_fatura || '-'}</strong>
                        {tipoFaturaTransportadora(item) === 'IMPOSTO' ? (
                          <span className="ml-2 rounded-full border border-fuchsia-500 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-black text-fuchsia-300" title="Fatura de impostos/taxas">IMPOSTO</span>
                        ) : (
                          <span className="ml-2 rounded-full border border-sky-600 bg-sky-500/10 px-2 py-0.5 text-[10px] font-black text-sky-300" title="Fatura de frete">FRETE</span>
                        )}
                        {item.status_recebimento_fatura ? (
                          <p className="text-slate-500 text-xs mt-1 max-w-[240px] truncate">
                            {item.status_recebimento_fatura}
                          </p>
                        ) : item.dias_restantes ? (
                          <p className="text-slate-500 text-xs mt-1 max-w-[240px] truncate">
                            {item.dias_restantes}
                          </p>
                        ) : item.observacoes ? (
                          <p className="text-slate-500 text-xs mt-1 max-w-[240px] truncate">
                            {item.observacoes}
                          </p>
                        ) : null}
                      </td>

                      <td>{dataBR(item.emissao)}</td>
                      <td>{dataBR(item.vencimento)}</td>
                      <td>{dataBR(item.data_pagamento)}</td>
                      <td>
                        <span className="font-bold text-slate-300">
                          {item.utilizado_para || '-'}
                        </span>
                      </td>

                      <td>
                        <span className={`border px-3 py-1 rounded-full text-xs font-black ${classeSituacao(status)}`}>
                          {status}
                        </span>
                      </td>

                      <td>
                        <button
                          type="button"
                          onClick={() => setFaturaConciliacaoAberta(detalhesAbertos ? null : item.id)}
                          className={`min-w-[190px] rounded-xl border px-3 py-2 text-left ${classeStatusConciliacao(conciliacao.status)}`}
                          style={(() => {
                            const cor = corQuadroRecebimentos(item, conciliacao) // HC_COR_RECEBIMENTOS_V1
                            return cor ? { background: cor.fundo, borderColor: cor.borda, color: '#fff' } : undefined
                          })()}
                        >
                          <span className="block text-xs font-black">{textoStatusConciliacao(conciliacao.status)}</span>
                          <span className="mt-1 block text-[11px] opacity-90">
                            {conciliacao.totalItens > 0
                              ? `${conciliacao.recebidos}/${conciliacao.totalItens} recebidos • cobertura ${conciliacao.cobertura.toFixed(0)}%`
                              : 'Nenhum AWB vinculado para conferência'}
                          </span>
                          {(() => {
                            const cor = corQuadroRecebimentos(item, conciliacao)
                            return cor && cor.dias !== null ? (
                              <span className="mt-1 block text-[11px] font-black">Paga há {cor.dias} dia(s) · falta receber</span>
                            ) : null
                          })()}
                        </button>
                      </td>

                      <td>{moeda(item.total, item.moeda || 'BRL')}</td>
                      <td>{moeda(item.valor_contestado, item.moeda || 'BRL')}</td>
                      <td>{moeda(item.pago_ajustado, item.moeda || 'BRL')}</td>
                      <td className="font-black">{moeda(item.saldo, item.moeda || 'BRL')}</td>

                      <td>
                        {item.arquivo_pdf ? (
                          <a
                            href={item.arquivo_pdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-green-600 hover:bg-green-500 px-3 py-2 rounded-xl font-bold text-xs inline-block"
                          >
                            Abrir
                          </a>
                        ) : (
                          <span className="text-slate-500">Sem PDF</span>
                        )}
                      </td>

                      <td>
                        <div className="flex gap-2 flex-wrap">
                          <label className="bg-blue-600 hover:bg-blue-500 px-3 py-2 rounded-xl font-bold text-xs cursor-pointer">
                            {uploadingId === item.id ? 'Enviando...' : 'PDF'}
                            <input
                              type="file"
                              accept="application/pdf"
                              className="hidden"
                              disabled={uploadingId === item.id}
                              onChange={(e) => anexarPdf(item, e.target.files?.[0] || null)}
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => setFaturaConciliacaoAberta(detalhesAbertos ? null : item.id)}
                            className="bg-emerald-700 hover:bg-emerald-600 px-3 py-2 rounded-xl font-bold text-xs"
                          >
                            {detalhesAbertos ? 'Fechar conciliação' : 'Conferir recebimentos'}
                          </button>

                          <button
                            onClick={() => editar(item)}
                            className="bg-purple-600 hover:bg-purple-500 px-3 py-2 rounded-xl font-bold text-xs"
                          >
                            Editar
                          </button>

                          <button
                            onClick={() => alternarArquivada(item)}
                            className="bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-xl font-bold text-xs"
                          >
                            {item.arquivada ? 'Restaurar' : 'Arquivar'}
                          </button>

                          <button
                            onClick={() => excluir(item)}
                            className="bg-red-700 hover:bg-red-600 px-3 py-2 rounded-xl font-bold text-xs"
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>

                    {detalhesAbertos && (
                      <tr className="border-b border-blue-900/80 bg-[#020817]">
                        <td colSpan={16} className="px-4 py-5">
                          <div className="rounded-2xl border border-blue-900 bg-[#071225] p-5">
                            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                              <div>
                                <p className="text-xs font-black uppercase tracking-wider text-blue-400">Conciliação de recebimentos</p>
                                <h3 className="mt-1 text-xl font-black">
                                  {item.transportadora} • Fatura {item.numero_fatura || '-'}
                                </h3>
                                <p className="mt-2 text-sm text-slate-400">
                                  O pagamento da transportadora fica seguro somente quando todos os AWBs abaixo possuem data de recebimento no Financeiro.
                                </p>
                                {situacaoAutomatica(item) === 'CONTESTADA' ? (
                                  <p className="mt-2 inline-flex rounded-lg border border-purple-500/50 bg-purple-500/10 px-3 py-2 text-sm font-black text-purple-200">
                                    ⏸ Fatura suspensa por contestação de processo. Não liberar pagamento até a regularização.
                                  </p>
                                ) : null}
                              </div>

                              <span className={`w-fit rounded-full border px-4 py-2 text-xs font-black ${classeStatusConciliacao(conciliacao.status)}`}>
                                {textoStatusConciliacao(conciliacao.status)}
                              </span>
                            </div>

                            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                              <MiniResumo titulo="AWBs na fatura" valor={conciliacao.totalItens} />
                              <MiniResumo titulo="Recebidos" valor={conciliacao.recebidos} destaque="verde" />
                              <MiniResumo titulo="Pendentes" valor={conciliacao.pendentes} destaque={conciliacao.pendentes > 0 ? 'vermelho' : 'verde'} />
                              <MiniResumo titulo="Não localizados" valor={conciliacao.naoLocalizados} destaque={conciliacao.naoLocalizados > 0 ? 'vermelho' : 'verde'} />
                              <MiniResumo titulo="Recebido clientes" valor={moeda(conciliacao.valorRecebido)} destaque="verde" />
                              <MiniResumo titulo="Ainda a receber" valor={moeda(conciliacao.valorPendente)} destaque={conciliacao.valorPendente > 0 ? 'vermelho' : 'verde'} />
                              <MiniResumo titulo="Cobertura da fatura" valor={`${conciliacao.cobertura.toFixed(1)}%`} destaque={conciliacao.coberturaSuficiente ? 'verde' : 'vermelho'} />
                            </div>

                            {tipoFaturaTransportadora(item) === 'IMPOSTO' && conciliacao.totalItens > 0 ? (
                              <div className="mt-4 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-3 text-xs font-bold text-fuchsia-200">
                                Fatura de IMPOSTOS: o AWB só conta como recebido quando o imposto foi cobrado do cliente (fatura complementar ou itens de imposto) e pago. O recebimento do frete não cobre esta fatura.
                              </div>
                            ) : null}

                            {conciliacao.totalItens === 0 ? (
                              <div className="mt-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm font-bold text-amber-200">
                                Esta fatura ainda não possui AWBs vinculados em faturas_transportadoras_itens. Não é possível validar se os clientes pagaram até os itens da fatura serem importados/vinculados.
                              </div>
                            ) : (
                              <div className="mt-5 overflow-x-auto rounded-xl border border-blue-900">
                                <table className="w-full min-w-[980px] text-xs">
                                  <thead className="bg-[#020817] text-slate-300">
                                    <tr>
                                      <th className="px-3 py-3 text-left">AWB / Processo</th>
                                      <th className="px-3 py-3 text-left">Cliente</th>
                                      <th className="px-3 py-3 text-right">Custo transportadora</th>
                                      <th className="px-3 py-3 text-right">Cobrança cliente</th>
                                      <th className="px-3 py-3 text-left">Recebimento</th>
                                      <th className="px-3 py-3 text-left">Situação</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {conciliacao.itens.map(({ item: itemFatura, processo, recebido, valorCliente, impostoNaoFaturado }) => (
                                      <tr key={itemFatura.id} className={'border-t border-blue-900/70 ' + (awbBusca && normalizarAwb(itemFatura.awb).includes(awbBusca) ? 'bg-yellow-500/15 outline outline-1 outline-yellow-500' : '')}>
                                        <td className="px-3 py-3 font-black text-blue-300">{itemFatura.awb || '-'}</td>
                                        <td className="px-3 py-3">
                                          {processo ? (processo.cliente || '-') : (() => {
                                            const emb = embarquesSemFinanceiro.get(normalizarAwb(itemFatura.awb))
                                            if (!emb) return 'Não localizado'
                                            return (
                                              <div className="space-y-1">
                                                <div className="font-bold text-slate-100">{emb.clientes.join(', ') || 'Processo sem cliente vinculado'}</div>
                                                <div className="text-[11px] text-slate-400">
                                                  Processo em Embarques • {emb.status || 'sem status'}{emb.arquivado ? ' • arquivado' : ''}
                                                </div>
                                                <div className={'text-[11px] font-bold ' + (emb.faturas.length ? 'text-green-300' : 'text-amber-300')}>
                                                  {emb.faturas.length
                                                    ? 'Fatura cliente: ' + emb.faturas.map((f) => (f.numero || 's/nº') + (f.status ? ' (' + f.status + ')' : '')).join(', ') + ' — sem lançamento no Financeiro'
                                                    : 'Ainda não faturado ao cliente'}
                                                </div>
                                                <Link href={'/admin/embarques/' + emb.id} className="text-[11px] font-bold text-blue-300 underline">Abrir processo</Link>
                                              </div>
                                            )
                                          })()}
                                        </td>
                                        <td className="px-3 py-3 text-right">{moeda(itemFatura.valor_compra)}</td>
                                        <td className="px-3 py-3 text-right">
                                          {!processo ? '-' : tipoFaturaTransportadora(item) === 'IMPOSTO' ? (
                                            <span title={'Imposto cobrado do cliente' + (impostoClientePorAwb.get(normalizarAwb(itemFatura.awb))?.faturas.length ? ': ' + impostoClientePorAwb.get(normalizarAwb(itemFatura.awb))!.faturas.join(', ') : '')}>
                                              {impostoNaoFaturado ? <span className="font-bold text-red-300">não cobrado</span> : moeda(valorCliente)}
                                              <span className="block text-[10px] text-slate-400">imposto • frete {moeda(processo.valor_cobranca)}</span>
                                            </span>
                                          ) : moeda(valorCliente)}
                                        </td>
                                        <td className="px-3 py-3">{processo ? (tipoFaturaTransportadora(item) === 'IMPOSTO' && !recebido ? '-' : dataBR(processo.recebimento)) : '-'}</td>
                                        <td className="px-3 py-3">
                                          {awbEmContestacao(itemFatura) ? (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              <span className="rounded-full border border-purple-500 bg-purple-500/15 px-2 py-1 font-black text-purple-300">EM CONTESTAÇÃO</span>
                                              <button type="button" onClick={() => abrirResolucaoContestacao(itemFatura)} className="rounded-lg bg-purple-700 px-2 py-1 text-xs font-bold text-white hover:bg-purple-600">
                                                Resolver contestação
                                              </button>
                                            </span>
                                          ) : !processo ? (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              {embarquesSemFinanceiro.has(normalizarAwb(itemFatura.awb)) ? (
                                                <span className="rounded-full border border-amber-500 bg-amber-500/15 px-2 py-1 font-black text-amber-300" title="O processo existe em Embarques, mas ainda não tem lançamento no Financeiro">
                                                  {embarquesSemFinanceiro.get(normalizarAwb(itemFatura.awb))!.faturas.length ? 'FATURADO • SEM FINANCEIRO' : 'SEM FATURAMENTO'}
                                                </span>
                                              ) : (
                                                <span className="rounded-full border border-red-500 bg-red-500/15 px-2 py-1 font-black text-red-300">NÃO LOCALIZADO</span>
                                              )}
                                              {!itemFatura.financeiro_embarque_id && (
                                                <button
                                                  type="button"
                                                  onClick={() => cancelarAwbNaFatura(itemFatura)}
                                                  className="rounded-lg border border-slate-600 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800"
                                                  title="A transportadora retirou este AWB da fatura"
                                                >
                                                  Cancelar na fatura
                                                </button>
                                              )}
                                              {!itemFatura.financeiro_embarque_id && (
                                                <button
                                                  type="button"
                                                  onClick={() => contestarAwbFatura(itemFatura)}
                                                  className="rounded-lg border border-purple-500 px-2 py-1 text-xs font-bold text-purple-200 hover:bg-purple-900/40"
                                                  title="Cobrança indevida: contestar só este AWB com a transportadora"
                                                >
                                                  Contestar
                                                </button>
                                              )}
                                            </span>
                                          ) : impostoNaoFaturado ? (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              <span className="rounded-full border border-red-500 bg-red-500/15 px-2 py-1 font-black text-red-300" title="O cliente pagou o frete, mas o imposto desta fatura ainda não foi cobrado dele (fatura complementar ou itens de imposto).">
                                                IMPOSTO NÃO FATURADO AO CLIENTE
                                              </span>
                                              <button type="button" onClick={() => contestarAwbFatura(itemFatura)} className="rounded-lg border border-purple-500 px-2 py-1 text-xs font-bold text-purple-200 hover:bg-purple-900/40">Contestar</button>
                                            </span>
                                          ) : recebido ? (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              <span className="rounded-full border border-green-500 bg-green-500/15 px-2 py-1 font-black text-green-300">RECEBIDO</span>
                                              <button type="button" onClick={() => contestarAwbFatura(itemFatura)} className="rounded-lg border border-purple-500 px-2 py-1 text-xs font-bold text-purple-200 hover:bg-purple-900/40">Contestar</button>
                                            </span>
                                          ) : (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              <span className="rounded-full border border-amber-500 bg-amber-500/15 px-2 py-1 font-black text-amber-300">AGUARDANDO CLIENTE</span>
                                              <button type="button" onClick={() => contestarAwbFatura(itemFatura)} className="rounded-lg border border-purple-500 px-2 py-1 text-xs font-bold text-purple-200 hover:bg-purple-900/40">Contestar</button>
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                    {conciliacao.contestados.map((itemContestado) => (
                                      <tr key={itemContestado.id} className="border-t border-blue-900/70">
                                        <td className="px-3 py-3 font-black text-purple-300">{itemContestado.awb || '-'}</td>
                                        <td className="px-3 py-3 text-slate-400" title={itemContestado.observacao || ''}>
                                          <span className="block max-w-md truncate">{itemContestado.observacao || 'Em contestação'}</span>
                                        </td>
                                        <td className="px-3 py-3 text-right text-purple-200">{moeda(itemContestado.valor_compra)}</td>
                                        <td className="px-3 py-3 text-right">-</td>
                                        <td className="px-3 py-3">-</td>
                                        <td className="px-3 py-3">
                                          {awbEmContestacao(itemContestado) ? (
                                            <span className="inline-flex flex-wrap items-center gap-2">
                                              <span className="rounded-full border border-purple-500 bg-purple-500/15 px-2 py-1 font-black text-purple-300">EM CONTESTAÇÃO</span>
                                              <button type="button" onClick={() => abrirResolucaoContestacao(itemContestado)} className="rounded-lg bg-purple-700 px-2 py-1 text-xs font-bold text-white hover:bg-purple-600">
                                                Resolver contestação
                                              </button>
                                            </span>
                                          ) : (
                                            <span className="rounded-full border border-green-600 bg-green-600/15 px-2 py-1 font-black text-green-300">ABATIDO NA FATURA</span>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                    {conciliacao.cancelados.map((itemCancelado) => (
                                      <tr key={itemCancelado.id} className="border-t border-blue-900/70 text-slate-500">
                                        <td className="px-3 py-3 font-black line-through">{itemCancelado.awb || '-'}</td>
                                        <td className="px-3 py-3" title={itemCancelado.observacao || ''}>
                                          <span className="block max-w-md truncate">{itemCancelado.observacao || 'Cancelado na fatura'}</span>
                                        </td>
                                        <td className="px-3 py-3 text-right line-through">{moeda(itemCancelado.valor_compra)}</td>
                                        <td className="px-3 py-3 text-right">-</td>
                                        <td className="px-3 py-3">-</td>
                                        <td className="px-3 py-3">
                                          <span className="inline-flex flex-wrap items-center gap-2">
                                            <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-1 font-black text-slate-300">CANCELADO NA FATURA</span>
                                            <button
                                              type="button"
                                              onClick={() => restaurarAwbNaFatura(itemCancelado)}
                                              className="rounded-lg border border-slate-600 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800"
                                            >
                                              Restaurar
                                            </button>
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {/* HC_RESOLVER_CONTESTACAO_AWB_V1 */}
      {resolucaoContestacao && (() => {
        const r = resolucaoContestacao
        const paga = !!r.fatura.data_pagamento
        const abat = r.aceita ? numeroValorBR(r.abatimento) : 0
        const novoTotal = Math.round((numero(r.fatura.total) - abat) * 100) / 100
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-purple-700 bg-[#020817] p-6 text-sm">
              <p className="text-xs font-black uppercase tracking-wider text-purple-300">Resolver contestação</p>
              <h3 className="mt-1 text-lg font-black">
                AWB {r.item.awb || '-'} · Fatura {r.fatura.numero_fatura || '-'}
              </h3>
              <p className="mt-1 text-slate-400">Valor contestado: {moeda(r.item.valor_compra)}</p>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setResolucaoContestacao({ ...r, aceita: true })}
                  className={'rounded-xl px-4 py-3 font-bold ' + (r.aceita ? 'bg-green-700' : 'border border-slate-600 text-slate-300')}>
                  Aceita (abateram)
                </button>
                <button type="button" onClick={() => setResolucaoContestacao({ ...r, aceita: false })}
                  className={'rounded-xl px-4 py-3 font-bold ' + (!r.aceita ? 'bg-red-700' : 'border border-slate-600 text-slate-300')}>
                  Recusada
                </button>
              </div>

              {r.aceita && (
                <label className="mt-4 block">
                  <span className="font-bold">Valor abatido pela transportadora</span>
                  <input
                    value={r.abatimento}
                    onChange={(e) => setResolucaoContestacao({ ...r, abatimento: formatarEntradaValorBR(e.target.value) })}
                    className="mt-1 w-full rounded-lg px-3 py-2"
                    placeholder="Ex: 100,00"
                  />
                  <span className="mt-1 block text-xs text-slate-400">Pode ser maior ou menor que o valor contestado.</span>
                </label>
              )}

              {!paga && (
                <label className="mt-4 block">
                  <span className="font-bold">Novo vencimento</span>
                  <input type="date" value={r.vencimento}
                    onChange={(e) => setResolucaoContestacao({ ...r, vencimento: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2" />
                </label>
              )}

              {r.aceita && r.item.financeiro_embarque_id && (
                <label className="mt-4 flex items-center gap-2">
                  <input type="checkbox" checked={r.atualizarProcesso}
                    onChange={(e) => setResolucaoContestacao({ ...r, atualizarProcesso: e.target.checked })} />
                  <span>Abater também do Valor Compra do processo (Processos Faturados)</span>
                </label>
              )}

              <div className="mt-4 rounded-xl border border-blue-900 p-3 text-xs text-slate-300">
                {r.aceita ? (
                  <p>Total da fatura: {moeda(r.fatura.total)} → <b className="text-green-300">{moeda(novoTotal)}</b></p>
                ) : (
                  <p>Total da fatura continua {moeda(r.fatura.total)}.</p>
                )}
                {paga ? (
                  <p className="mt-1 text-amber-300">
                    Fatura já paga: o pagamento não muda.
                    {r.aceita && numero(r.fatura.pago_ajustado) > novoTotal ? ' A diferença fica anotada como crédito a receber.' : ''}
                  </p>
                ) : (
                  <p className="mt-1">A fatura volta para EM ABERTO com o novo vencimento.</p>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setResolucaoContestacao(null)} className="rounded-xl bg-slate-700 px-4 py-2 font-bold hover:bg-slate-600">
                  Cancelar
                </button>
                <button type="button" disabled={salvandoResolucao} onClick={confirmarResolucaoContestacao}
                  className="rounded-xl bg-purple-700 px-4 py-2 font-bold hover:bg-purple-600 disabled:opacity-50">
                  {salvandoResolucao ? 'Salvando...' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </main>
  )
}


function MultiFiltro({
  titulo,
  opcoes,
  selecionados,
  onChange,
}: {
  titulo: string
  opcoes: { valor: string; label: string }[]
  selecionados: string[]
  onChange: (valores: string[]) => void
}) {
  function alternar(valor: string) {
    if (selecionados.includes(valor)) {
      onChange(selecionados.filter((item) => item !== valor))
      return
    }

    onChange([...selecionados, valor])
  }

  const resumo =
    selecionados.length === 0
      ? `${titulo}: todos`
      : selecionados.length === 1
        ? `${titulo}: ${opcoes.find((opcao) => opcao.valor === selecionados[0])?.label || selecionados[0]}`
        : `${titulo}: ${selecionados.length} selecionados`

  return (
    <details className="relative group">
      <summary className="list-none cursor-pointer select-none border border-blue-900 bg-[#020817] rounded-xl px-4 py-3 font-bold text-white flex items-center justify-between gap-3">
        <span className="truncate">{resumo}</span>
        <span className="text-slate-400 group-open:rotate-180 transition">⌄</span>
      </summary>

      <div className="absolute z-30 mt-2 w-full min-w-[240px] rounded-2xl border border-blue-900 bg-[#020817] p-3 shadow-2xl">
        <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
          {opcoes.map((opcao) => {
            const ativo = selecionados.includes(opcao.valor)

            return (
              <label
                key={opcao.valor}
                className={
                  ativo
                    ? 'flex items-center gap-3 rounded-xl border border-blue-500 bg-blue-600/20 px-3 py-2 font-bold text-white cursor-pointer'
                    : 'flex items-center gap-3 rounded-xl border border-blue-900 bg-[#071225] px-3 py-2 font-bold text-slate-300 hover:border-blue-500 cursor-pointer'
                }
              >
                <input
                  type="checkbox"
                  checked={ativo}
                  onChange={() => alternar(opcao.valor)}
                />
                {opcao.label}
              </label>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => onChange([])}
          className="mt-3 w-full bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-xl font-bold text-xs"
        >
          Limpar {titulo.toLowerCase()}
        </button>
      </div>
    </details>
  )
}

function MiniResumo({
  titulo,
  valor,
  destaque = 'padrao',
}: {
  titulo: string
  valor: any
  destaque?: 'padrao' | 'verde' | 'vermelho' | 'amarelo'
}) {
  const classe =
    destaque === 'verde'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
      : destaque === 'vermelho'
        ? 'border-red-500/40 bg-red-500/10 text-red-300'
        : destaque === 'amarelo'
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          : 'border-blue-900 bg-[#020817] text-white'

  return (
    <div className={`rounded-xl border p-3 ${classe}`}>
      <p className="text-[10px] font-black uppercase tracking-wide opacity-75">{titulo}</p>
      <p className="mt-2 text-lg font-black">{valor}</p>
    </div>
  )
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-slate-300 font-bold mb-2">{label}</label>
      {children}
    </div>
  )
}

function KpiCard({
  titulo,
  valor,
  detalhe,
  icone,
  onClick,
}: {
  titulo: string
  valor: any
  detalhe: string
  icone: string
  onClick?: () => void
}) {
  const conteudo = (
    <div className="flex justify-between items-start gap-4">
      <div>
        <p className="text-slate-300 font-bold">{titulo}</p>
        <h2 className="text-4xl font-black mt-4 text-white">{valor}</h2>
        <p className="text-slate-400 mt-2 text-sm">{detalhe}</p>
      </div>

      <div className="text-4xl">{icone}</div>
    </div>
  )

  if (!onClick) {
    return (
      <div className="border border-blue-900 rounded-3xl bg-[#071225] p-6">
        {conteudo}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-blue-900 rounded-3xl bg-[#071225] hover:border-blue-400 hover:bg-blue-600/10 transition p-6 text-left"
    >
      {conteudo}
    </button>
  )
}

