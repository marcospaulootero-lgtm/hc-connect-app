'use client'
import { fetchAutenticado } from '@/lib/fetchAutenticado'

// HC_PERFORMANCE_FATURAS_HOTFIX_V1

// HC_PERFORMANCE_FATURAS_V1

// HC_AGENTE_CNPJ_V1

// HC_AGENTE_BUSCA_MANUAL_V1

// HC_CUSTO_AWB_V1

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { reservarAbaPdfHC, mostrarPdfNaAbaHC, fecharAbaPdfHC } from '@/lib/pdfAutoOpenHC' // HC_PDF_AUTOABRIR_V1
import { supabase } from '@/lib/supabaseClient'
import { liberarRepasseParceiroAposRecibo } from '@/lib/liberarRepasseParceiro' // HC_LIBERAR_REPASSE_NO_RECIBO_V1
import StatusBadge from '@/components/StatusBadge'
import CustoTransportadoraAwb from '@/components/admin/CustoTransportadoraAwb'
import FaturamentoLoteCourier from '@/components/admin/FaturamentoLoteCourier' // HC_FATURAMENTO_LOTE_COURIER_V1
import { ehFaturaLoteCourier, faturaLoteDoEmbarque, rotuloAwbsLote } from '@/lib/faturamentoLoteCourier'
import ImportarFichaCnpjEmissor from '@/components/admin/ImportarFichaCnpjEmissor' // HC_IMPORTAR_FICHA_CNPJ_EMISSOR_V1
import { formatarEntradaTaxaBR, formatarEntradaValorBR, numeroValorBR } from '@/lib/valorContabil'

const LOTE_SUPABASE = 1000
const LOTE_IDS_IN = 150 // HC_PERF_FATURAS_V2: IDs por consulta .in()
const STORAGE_FILTROS_FATURAS_ADMIN = 'hc_admin_faturas_filtros_v1'

type Embarque = {
  id: string
  awb: string
  usuario_id: string | null
  cliente_final: string | null
  exportador?: string | null
  importador?: string | null
  transportadora: string | null
  status_operacional: string | null
  data_envio?: string | null
  criado_em?: string | null
  servico?: string | null
  origem?: string | null
  destino?: string | null
  referencia_cliente?: string | null
  referencia_hc?: string | null
  valor_venda?: number | string | null
  valor_fechado?: number | string | null
  valor_cobrado_cliente?: number | string | null
  moeda?: string | null
  moeda_cobranca?: string | null
  taxa_conversao?: number | string | null
  spread?: number | string | null
  peso_real?: number | string | null
  peso_taxado?: number | string | null
  servicos_financeiros?: ServicoFinanceiroEmbarque[] | any[] | null
}

type Fatura = {
  id: string
  embarque_id: string | null
  usuario_id: string | null
  cliente_faturamento_id?: string | null
  numero_fatura: string | null
  arquivo_pdf: string | null
  recibo_pdf: string | null
  recibo_nome: string | null
  comprovante_pagamento?: string | null
  data_comprovante?: string | null
  status_pagamento?: string | null
  observacao_pagamento?: string | null
  criado_em: string
  visivel_cliente?: boolean | null
  observacoes?: string | null
  valor_total?: number | string | null
  valor_usd?: number | string | null
  taxa_conversao?: number | string | null
  spread?: number | string | null
  vencimento?: string | null
  data_pagamento?: string | null
  valor_pago?: number | string | null
  recibo_emitido_em?: string | null
  recibo_observacoes?: string | null
  dados_cliente_faturamento?: any
  itens_fatura?: any
  arquivado_admin?: boolean | null
  arquivado_admin_em?: string | null
  arquivado_admin_por?: string | null
  tipo_fatura?: string | null
  embarques?: any
}



type FaturaArquivo = {
  id: string
  fatura_id: string
  embarque_id?: string | null
  usuario_id?: string | null
  tipo: string
  nome: string | null
  url: string
  caminho?: string | null
  visivel_cliente?: boolean | null
  criado_em?: string | null
}

type FinanceiroProcesso = {
  id?: string
  embarque_id?: string | null
  awb?: string | number | null
  numero_awb?: string | number | null
  hawb?: string | number | null
  h_awb?: string | number | null
  valor_cobranca?: number | string | null
  valor_faturado?: number | string | null
  valor_venda?: number | string | null
  valor?: number | string | null
  vencimento_cobranca?: string | null
  vencimento_cliente?: string | null
  vencimento?: string | null
  data_vencimento?: string | null
  recebimento?: string | null
  recebimento_cliente?: string | null
  data_recebimento?: string | null
  data_pagamento?: string | null
  cliente?: string | null
  cliente_final?: string | null
  fatura?: string | null
  numero_fatura?: string | null
  despachante?: string | null
  transportadora?: string | null
  servico?: string | null
  mes?: string | null
  mes_profit?: string | null
  observacoes?: string | null
  doc_dta?: number | string | null
  debito_terceiro?: number | string | null
  valor_compra?: number | string | null
}

type DocumentoEmbarque = {
  id: string
  embarque_id: string
  nome?: string | null
  nome_arquivo?: string | null
  filename?: string | null
  tipo?: string | null
  categoria?: string | null
  url?: string | null
  arquivo_url?: string | null
  arquivo_pdf?: string | null
  criado_em?: string | null
}

type StatusPagamentoFinanceiro = {
  status: 'PAGO' | 'ATRASADO' | 'EM_ABERTO' | 'SEM_FINANCEIRO'
  label: string
  detalhe: string
  classe: string
}

// HC_BANCOS_RECIBO_FALLBACK_V1
const BANCOS_RECIBO_PADRAO = [
  { id: 'BANCO:ITAU', banco: 'ITAU', nome_conta: null },
  { id: 'BANCO:BS2', banco: 'BS2', nome_conta: null },
  { id: 'BANCO:CONTABILIZEI', banco: 'CONTABILIZEI BANK', nome_conta: null },
]
const contaReciboEhUuid = (id: string) => !!id && !String(id).startsWith('BANCO:')

type AbaFaturasAdmin = 'FATURAS' | 'EMISSOR' | 'AGENTE_CARGA' | 'RECIBO' | 'COMPROVANTES' | 'LOTE_COURIER' // HC_ABA_COMPROVANTES_FORMAIS_V1

type ServicoFinanceiroEmbarque = {
  nome?: string | null
  valor?: string | number | null
  moeda?: string | null
}


type ClienteFaturamento = {
  id: string
  codigo_hc?: string | null
  nome_empresa: string
  razao_social?: string | null
  nome?: string | null
  cliente?: string | null
  documento?: string | null
  nome_contato?: string | null
  endereco?: string | null
  cidade?: string | null
  estado?: string | null
  cep?: string | null
  cnpj?: string | null
  cpf?: string | null
  email?: string | null
  contato?: string | null
  inscricao_estadual?: string | null
  inscricao_municipal?: string | null
  observacoes?: string | null
  ativo?: boolean | null
}

type PerfilCliente = {
  id: string
  nome?: string | null
  email?: string | null
  tipo_acesso?: string | null
  ativo?: boolean | null
}

type VinculoEmbarqueCliente = {
  embarque_id: string
  cliente_id: string
}

type VinculoFaturaCliente = {
  fatura_id: string
  cliente_id: string
}

type VisualizacaoFatura = {
  fatura_id: string
  cliente_id: string
  primeira_visualizacao_em?: string | null
  ultima_visualizacao_em?: string | null
  visualizacoes?: number | string | null
}

type MoedaItemFatura = 'BRL' | 'USD' | 'EUR' | 'GBP' | 'CNY' | 'HKD'

type ItemFaturaServico = {
  id: string
  descricao: string
  selecionado: boolean
  moeda?: MoedaItemFatura
  // Nome legado: na tela multimoeda este campo guarda o valor ORIGINAL do item.
  valor_usd: string
  valor_brl: string
  observacao: string
}

type MoedaFaturaAgente = MoedaItemFatura
type MoedaAdicional = 'GBP' | 'CNY' | 'HKD'
const MOEDAS_ADICIONAIS: MoedaAdicional[] = ['GBP', 'CNY', 'HKD']
const TAXAS_ADICIONAIS_VAZIAS: Record<MoedaAdicional, string> = { GBP: '', CNY: '', HKD: '' }
type IdiomaFatura = 'PT' | 'EN' // HC_FATURA_INGLES_V1

type ItemFaturaAgente = {
  id: string
  descricao: string
  moeda: MoedaFaturaAgente
  valor_original: string
  valor_brl: string
  observacao: string
  handling_embutido?: string // HC_HANDLING_EMBUTIDO_FORMAL_V1: parte do valor que é HANDLING do parceiro (mesma moeda do item)
}

export default function FaturasPage() {
  const [embarques, setEmbarques] = useState<Embarque[]>([])
  const [faturas, setFaturas] = useState<Fatura[]>([])
  const [arquivosFaturas, setArquivosFaturas] = useState<FaturaArquivo[]>([])
  // HC_AVISO_IMPOSTO_EMBARQUE_V1: AWBs que aparecem em fatura de IMPOSTOS da DHL/FedEx (tipo gravado na importação do PDF).
  const [impostosTransportadoraPorAwb, setImpostosTransportadoraPorAwb] = useState<Map<string, { numero: string; transportadora: string; valor: number }[]>>(new Map())
  const [financeiros, setFinanceiros] = useState<FinanceiroProcesso[]>([])
  const [documentosPorEmbarque, setDocumentosPorEmbarque] = useState<Record<string, DocumentoEmbarque[]>>({})
  const [pacoteAbertoId, setPacoteAbertoId] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [enviandoRecibo, setEnviandoRecibo] = useState<string | null>(null)
  const [removendoFatura, setRemovendoFatura] = useState<string | null>(null)
  const [enviandoArquivoExtra, setEnviandoArquivoExtra] = useState<string | null>(null)
  const [removendoArquivoExtra, setRemovendoArquivoExtra] = useState<string | null>(null)
  const [cancelandoReciboId, setCancelandoReciboId] = useState<string | null>(null)
  const [reciboSelecionado, setReciboSelecionado] = useState<Embarque | null>(null)
  const [dataRecebimentoRecibo, setDataRecebimentoRecibo] = useState('')
  const [valorRecebidoRecibo, setValorRecebidoRecibo] = useState('')
  const [formaRecebimentoRecibo, setFormaRecebimentoRecibo] = useState('PIX / Transferência bancária')
  // HC_BANCO_RECIBO_V1: conta bancária que recebeu (usada na conciliação automática do extrato)
  const [contasBancariasRecibo, setContasBancariasRecibo] = useState<{ id: string; banco: string | null; nome_conta: string | null }[]>([])
  const [reciboContaBancariaId, setReciboContaBancariaId] = useState('')
  const [reciboAgenteContaBancariaId, setReciboAgenteContaBancariaId] = useState('')
  const [erroContasRecibo, setErroContasRecibo] = useState('') // HC_BANCOS_RECIBO_FALLBACK_V1
  const [observacoesRecibo, setObservacoesRecibo] = useState('')
  const [buscaClienteRecibo, setBuscaClienteRecibo] = useState('')
  const [reciboClienteId, setReciboClienteId] = useState('')
  const [emitindoRecibo, setEmitindoRecibo] = useState(false)
  const [reciboComplementarSelecionado, setReciboComplementarSelecionado] =
    useState<any | null>(null)

  const [busca, setBusca] = useState('')
  const [filtroDocumento, setFiltroDocumento] = useState('TODOS')
  const [filtroStatusEmbarque, setFiltroStatusEmbarque] = useState('TODOS')
  const [filtroPagamento, setFiltroPagamento] = useState('TODOS')
  const [filtroArquivamento, setFiltroArquivamento] = useState('ATIVAS')
  const [filtrosCarregados, setFiltrosCarregados] = useState(false)
  const [faturasSelecionadasLote, setFaturasSelecionadasLote] = useState<string[]>([]) // HC_FATURAS_ARQUIVAMENTO_LOTE_V1
  // HC_FATURAS_ARQUIVAMENTO_LOTE_V2: qualquer status pode ser arquivado em lote.
  const [arquivandoFaturasLote, setArquivandoFaturasLote] = useState(false)

  const [embarqueSelecionado, setEmbarqueSelecionado] = useState<Embarque | null>(null)
  const [numeroFatura, setNumeroFatura] = useState('')
  const [visivelCliente, setVisivelCliente] = useState(true)
  const [observacoes, setObservacoes] = useState('')
  const [arquivoPdf, setArquivoPdf] = useState<File | null>(null)


  const [abaAtiva, setAbaAtiva] = useState<AbaFaturasAdmin>('FATURAS')
  const [buscaRecibo, setBuscaRecibo] = useState('')
  const [clientesFaturamento, setClientesFaturamento] = useState<ClienteFaturamento[]>([])
  const [usuariosPortal, setUsuariosPortal] = useState<PerfilCliente[]>([])
  const [vinculosEmbarquesClientes, setVinculosEmbarquesClientes] =
    useState<VinculoEmbarqueCliente[]>([])
  const [vinculosFaturasClientes, setVinculosFaturasClientes] =
    useState<VinculoFaturaCliente[]>([])
  const [visualizacoesFaturas, setVisualizacoesFaturas] =
    useState<VisualizacaoFatura[]>([])
  const [gerenciandoVinculos, setGerenciandoVinculos] = useState<{ embarque: Embarque; fatura: Fatura | null } | null>(null)
  const [vinculosSelecionados, setVinculosSelecionados] = useState<string[]>([])
  const [vinculoPrincipal, setVinculoPrincipal] = useState('')
  const [buscaVinculoPortal, setBuscaVinculoPortal] = useState('')
  const [salvandoVinculos, setSalvandoVinculos] = useState(false)
  const [buscaEmissorAwb, setBuscaEmissorAwb] = useState('')
  const [filtroStatusEmissor, setFiltroStatusEmissor] = useState('TODOS')
  const [buscaClienteEmissor, setBuscaClienteEmissor] = useState('')
  const [buscandoClientesEmissor, setBuscandoClientesEmissor] = useState(false)
  const [buscaUsuarioEmissor, setBuscaUsuarioEmissor] = useState('')
  const [emissorEmbarqueId, setEmissorEmbarqueId] = useState('')
  const embarqueEmissorAtualRef = useRef('') // HC_EMISSOR_DATA_PELO_RASTREIO_V1
  const [emissorClienteId, setEmissorClienteId] = useState('')
  const [emissorUsuarioId, setEmissorUsuarioId] = useState('')
  const [emissorDespachante, setEmissorDespachante] = useState('')
  // HC_PARCEIRO_HISTORICO_FATURAS_V1
  const [emissorParceiroEditadoManualmente, setEmissorParceiroEditadoManualmente] = useState(false)
  const [emissorTipoFatura, setEmissorTipoFatura] = useState<'FRETE' | 'IMPOSTOS'>('FRETE')
  const [tipoCentralEmissao, setTipoCentralEmissao] = useState<'FRETE' | 'IMPOSTOS' | 'FORMAL'>('FRETE') // HC_CENTRAL_EMISSAO_FATURAS_V1
  const [idiomaFatura, setIdiomaFatura] = useState<IdiomaFatura>('PT') // HC_FATURA_INGLES_V1 / HC_FATURA_IDIOMA_SELECAO_VISUAL_V3
  const [emissorNumeroFatura, setEmissorNumeroFatura] = useState('')
  const [emissorVencimento, setEmissorVencimento] = useState('')
  const [emissorDataEmbarque, setEmissorDataEmbarque] = useState('')
  const [emissorTaxaConversao, setEmissorTaxaConversao] = useState('')
  const [emissorTaxaBaseEur, setEmissorTaxaBaseEur] = useState('')
  // HC_MOEDAS_INTERNACIONAIS_V1: valores-base em BRL por unidade da moeda.
  const [emissorTaxasAdicionais, setEmissorTaxasAdicionais] = useState<Record<MoedaAdicional, string>>({...TAXAS_ADICIONAIS_VAZIAS})
  const [emissorDatasAdicionais, setEmissorDatasAdicionais] = useState<Record<MoedaAdicional, string>>({...TAXAS_ADICIONAIS_VAZIAS})
  const [emissorTipoCambio, setEmissorTipoCambio] = useState('DOLAR_VENDA_DIA')
  const [emissorDolarVendaDia, setEmissorDolarVendaDia] = useState('')
  const [emissorEuroVendaDia, setEmissorEuroVendaDia] = useState('')
  const [emissorDataEuroVendaDia, setEmissorDataEuroVendaDia] = useState('')
  const [emissorPtaxDhlMesAnterior, setEmissorPtaxDhlMesAnterior] = useState('')
  const [emissorDataPtaxDhlMesAnterior, setEmissorDataPtaxDhlMesAnterior] = useState('')
  const [emissorSpread, setEmissorSpread] = useState('3')
  // HC_VALOR_FECHADO_LINHA_UNICA_V1: valor fechado com o cliente -> HANDLING calculado; PDF opcional em uma linha só.
  const [emissorValorFechado, setEmissorValorFechado] = useState('')
  const [emissorPdfLinhaUnica, setEmissorPdfLinhaUnica] = useState(false)
  const [emissorDescricaoLinhaUnica, setEmissorDescricaoLinhaUnica] = useState('FRETE PORTA A PORTA')
  const [emissorObservacoes, setEmissorObservacoes] = useState('')
  const [emissorVisivelCliente, setEmissorVisivelCliente] = useState(true)
  const [carregandoCambioEmissor, setCarregandoCambioEmissor] = useState(false)
  const [carregandoDados, setCarregandoDados] = useState(true) // HC_PERF_FATURAS_V2
  const [emissorAvisoCambio, setEmissorAvisoCambio] = useState('')
  const [salvandoEmissao, setSalvandoEmissao] = useState(false)

  const [reemissaoFaturaId, setReemissaoFaturaId] = useState('')
  const [reemissaoValorBase, setReemissaoValorBase] = useState('')
  const [reemissaoVencimentoOriginal, setReemissaoVencimentoOriginal] = useState('')
  const [reemissaoMulta, setReemissaoMulta] = useState('2')
  const [reemissaoJurosMensal, setReemissaoJurosMensal] = useState('3')
  const [regeracaoPdfFaturaId, setRegeracaoPdfFaturaId] = useState('')
  // HC_EDICAO_COMPLETA_FATURA_V1
  const [edicaoCompletaFatura, setEdicaoCompletaFatura] = useState<{ id: string; numero: string; taxa: number; spread: number } | null>(null)
  const pularCambioAutomaticoRef = useRef(false)

  const [itensFatura, setItensFatura] = useState<ItemFaturaServico[]>(itensPadraoFatura())

  const [agenteEmbarqueId, setAgenteEmbarqueId] = useState('')
  const [agenteProcesso, setAgenteProcesso] = useState('')
  const [buscaAgenteAwb, setBuscaAgenteAwb] = useState('')
  const [agenteProcessoManual, setAgenteProcessoManual] = useState(false)
  const [sugestoesAgenteAbertas, setSugestoesAgenteAbertas] = useState(false)
  const [agenteClienteId, setAgenteClienteId] = useState('')
  const [avisoClienteAgente, setAvisoClienteAgente] = useState('')
  const [agenteUsuarioIds, setAgenteUsuarioIds] = useState<string[]>([])
  const [agenteNumeroFatura, setAgenteNumeroFatura] = useState('')
  const [agenteDataFatura, setAgenteDataFatura] = useState(() => new Date().toISOString().slice(0, 10))
  const [agenteVencimento, setAgenteVencimento] = useState('')
  const [agenteSpread, setAgenteSpread] = useState('3')
  const [agenteTaxaBaseUsd, setAgenteTaxaBaseUsd] = useState('')
  const [agenteTaxaBaseEur, setAgenteTaxaBaseEur] = useState('')
  const [agenteTaxasAdicionais, setAgenteTaxasAdicionais] = useState<Record<MoedaAdicional, string>>({...TAXAS_ADICIONAIS_VAZIAS})
  const [agenteDatasAdicionais, setAgenteDatasAdicionais] = useState<Record<MoedaAdicional, string>>({...TAXAS_ADICIONAIS_VAZIAS})
  const [agenteBuscandoCambio, setAgenteBuscandoCambio] = useState(false)
  const [agenteAvisoCambio, setAgenteAvisoCambio] = useState('')
  const [agenteObservacoes, setAgenteObservacoes] = useState('')
  const [agenteVisivelCliente, setAgenteVisivelCliente] = useState(true)
  const [salvandoFaturaAgente, setSalvandoFaturaAgente] = useState(false)
  const [itensFaturaAgente, setItensFaturaAgente] = useState<ItemFaturaAgente[]>([
    novoItemFaturaAgente(),
  ])
  const [faturaAgenteEditando, setFaturaAgenteEditando] = useState<Fatura | null>(null)
  const [buscaFormalConsolidada, setBuscaFormalConsolidada] = useState('') // HC_FATURAS_FORMAL_CONSOLIDADA_V2
  // HC_COMPROVANTES_PAINEL_V1: alertas sem modificar o financeiro ou a emissão existente.
  const [visaoComprovantes, setVisaoComprovantes] = useState<'PENDENTES' | 'CONCILIACAO' | 'TODOS'>('PENDENTES')
  const [mostrarTodosComprovantes, setMostrarTodosComprovantes] = useState(false)
  const [atualizandoPainelComprovantes, setAtualizandoPainelComprovantes] = useState(false)
  const [reciboAgenteSelecionado, setReciboAgenteSelecionado] = useState<Fatura | null>(null)
  const [reciboAgenteData, setReciboAgenteData] = useState('')
  const [reciboAgenteValor, setReciboAgenteValor] = useState('')
  const [reciboAgenteForma, setReciboAgenteForma] = useState('PIX / Transferência bancária')
  const [reciboAgenteObservacoes, setReciboAgenteObservacoes] = useState('')
  const [emitindoReciboAgente, setEmitindoReciboAgente] = useState(false)
  const [excluindoFaturaAgenteId, setExcluindoFaturaAgenteId] = useState<string | null>(null)

  useEffect(() => {
    carregar()
  }, [])

  useEffect(() => {
    let ativo = true
    ;(async () => {
      try {
        const itens: any[] = []
        for (let inicio = 0; ; inicio += 1000) {
          const { data, error } = await supabase
            .from('faturas_transportadoras_itens')
            .select('awb, valor_compra, fatura_transportadora_id, status_lancamento')
            .eq('tipo_lancamento', 'IMPOSTOS')
            .range(inicio, inicio + 999)
          if (error) throw error
          itens.push(...(data || []))
          if (!data || data.length < 1000) break
        }
        const validos = itens.filter((i) => !String(i.status_lancamento || '').toUpperCase().includes('CANCEL'))
        const ids = Array.from(new Set(validos.map((i) => i.fatura_transportadora_id).filter(Boolean)))
        const faturasTransp: any[] = []
        for (let i = 0; i < ids.length; i += 150) {
          const { data } = await supabase
            .from('faturas_transportadoras')
            .select('id, numero_fatura, transportadora')
            .in('id', ids.slice(i, i + 150))
          faturasTransp.push(...(data || []))
        }
        const porId = new Map(faturasTransp.map((ft) => [ft.id, ft]))
        const mapa = new Map<string, { numero: string; transportadora: string; valor: number }[]>()
        validos.forEach((i) => {
          const awb = String(i.awb || '').replace(/\D/g, '')
          if (!awb) return
          const ft = porId.get(i.fatura_transportadora_id)
          const lista = mapa.get(awb) || []
          lista.push({ numero: ft?.numero_fatura || '-', transportadora: ft?.transportadora || '', valor: Number(i.valor_compra || 0) })
          mapa.set(awb, lista)
        })
        if (ativo) setImpostosTransportadoraPorAwb(mapa)
      } catch (error) {
        console.error('Não foi possível carregar as faturas de impostos das transportadoras:', error)
      }
    })()
    return () => {
      ativo = false
    }
  }, [])

  // HC_COMPROVANTES_PAINEL_V1: atualiza apenas os campos de comprovante/recibo
  // enquanto a central estiver visível; evita recarregar todas as consultas financeiras.
  useEffect(() => {
    if (abaAtiva !== 'FATURAS' && abaAtiva !== 'COMPROVANTES') return
    let ativo = true
    let consultando = false

    const atualizarComprovantesEmSegundoPlano = async () => {
      if (document.visibilityState !== 'visible' || consultando) return
      consultando = true
      try {
        const { data, error } = await supabase
          .from('faturas')
          .select('id, comprovante_pagamento, data_comprovante, recibo_pdf, status_pagamento, observacao_pagamento')
          .order('criado_em', { ascending: false })
          .limit(1000)
        if (!ativo || error || !data?.length) return

        const recentesPorId = new Map<string, Partial<Fatura>>(data.map((item) => [String(item.id), item as Partial<Fatura>]))
        setFaturas((anteriores) => {
          let houveMudanca = false
          const atualizadas = anteriores.map((fatura) => {
            const recente = recentesPorId.get(String(fatura.id))
            if (!recente) return fatura
            const campos = [
              'comprovante_pagamento', 'data_comprovante', 'recibo_pdf',
              'status_pagamento', 'observacao_pagamento',
            ] as const
            if (campos.every((campo) => fatura[campo] === recente[campo])) return fatura
            houveMudanca = true
            return { ...fatura, ...recente }
          })
          return houveMudanca ? atualizadas : anteriores
        })
      } catch (erro) {
        console.warn('Não foi possível sincronizar os alertas de comprovantes:', erro)
      } finally {
        consultando = false
      }
    }

    const aoRetornarParaJanela = () => { void atualizarComprovantesEmSegundoPlano() }
    window.addEventListener('focus', aoRetornarParaJanela)
    document.addEventListener('visibilitychange', aoRetornarParaJanela)
    const intervalo = window.setInterval(() => { void atualizarComprovantesEmSegundoPlano() }, 90000)
    return () => {
      ativo = false
      window.removeEventListener('focus', aoRetornarParaJanela)
      document.removeEventListener('visibilitychange', aoRetornarParaJanela)
      window.clearInterval(intervalo)
    }
  }, [abaAtiva])

  useEffect(() => {
    const termo = buscaClienteEmissor.trim()

    if (termo.length < 2) return

    const timer = setTimeout(() => {
      buscarClientesFaturamentoEmissor(termo)
    }, 350)

    return () => clearTimeout(timer)
  }, [buscaClienteEmissor])

  useEffect(() => {
    const termo = buscaClienteRecibo.trim()

    if (termo.length < 2) return

    const timer = setTimeout(() => {
      buscarClientesFaturamentoEmissor(termo)
    }, 350)

    return () => clearTimeout(timer)
  }, [buscaClienteRecibo])

  useEffect(() => {
    try {
      const filtrosSalvos = localStorage.getItem(STORAGE_FILTROS_FATURAS_ADMIN)

      if (filtrosSalvos) {
        const filtros = JSON.parse(filtrosSalvos)

        setBusca(filtros.busca || '')
        setFiltroDocumento(filtros.filtroDocumento || 'TODOS')
        setFiltroStatusEmbarque(filtros.filtroStatusEmbarque || 'TODOS')
        setFiltroPagamento(filtros.filtroPagamento || 'TODOS')
        setFiltroArquivamento(filtros.filtroArquivamento || 'ATIVAS')
      }
    } catch (error) {
      console.log('Não foi possível carregar filtros salvos:', error)
    } finally {
      setFiltrosCarregados(true)
    }
  }, [])

  useEffect(() => {
    if (!filtrosCarregados) return

    try {
      localStorage.setItem(
        STORAGE_FILTROS_FATURAS_ADMIN,
        JSON.stringify({
          busca,
          filtroDocumento,
          filtroStatusEmbarque,
          filtroPagamento,
          filtroArquivamento,
        })
      )
    } catch (error) {
      console.log('Não foi possível salvar filtros:', error)
    }
  }, [
    busca,
    filtroDocumento,
    filtroStatusEmbarque,
    filtroPagamento,
    filtroArquivamento,
    filtrosCarregados,
  ])

  // HC_PERF_FATURAS_V2: indicador de carregamento enquanto as consultas rodam.
  async function carregar() {
    setCarregandoDados(true)
    try {
      await carregarDados()
    } finally {
      setCarregandoDados(false)
    }
  }

  async function carregarDados() {
    // PERFORMANCE V1:
    // consultas independentes do carregamento inicial rodam em paralelo;
    // filtros, cálculos, vínculos e automações permanecem inalterados.
    const [
      embarquesRes,
      faturasRes,
      financeiroCountRes,
    ] = await Promise.all([
      supabase
      .from('embarques')
      .select('*')
      .order('criado_em', { ascending: false }),
      supabase
      .from('faturas')
      .select(`
        id,
        embarque_id,
        usuario_id,
        cliente_faturamento_id,
        numero_fatura,
        arquivo_pdf,
        recibo_pdf,
        recibo_nome,
        comprovante_pagamento,
        data_comprovante,
        status_pagamento,
        observacao_pagamento,
        criado_em,
        visivel_cliente,
        observacoes,
        valor_total,
        valor_usd,
        taxa_conversao,
        spread,
        vencimento,
        data_pagamento,
        valor_pago,
        recibo_emitido_em,
        recibo_observacoes,
        dados_cliente_faturamento,
        itens_fatura,
        tipo_fatura,
        fatura_complementar,
        fatura_principal_id,
        valor_impostos,
        arquivado_admin,
        arquivado_admin_em,
        arquivado_admin_por,
        embarques (
          awb,
          cliente_final,
          exportador,
          importador,
          transportadora,
          status_operacional
        )
      `)
      .order('criado_em', { ascending: false }),
      supabase
      .from('financeiro_embarques')
      .select('id', { count: 'exact', head: true }),
    ])

    const {
      data: embarquesData,
      error: erroEmbarques,
    } = embarquesRes

    const {
      data: faturasData,
      error: erroFaturas,
    } = faturasRes

    const {
      count: totalFinanceiro,
      error: erroCountFinanceiro,
    } = financeiroCountRes

    if (erroEmbarques) console.log(erroEmbarques)
    if (erroFaturas) console.log(erroFaturas)

    if (erroCountFinanceiro) console.log('ERRO COUNT FINANCEIRO:', erroCountFinanceiro)

    let financeiroData: any[] = []

    const total = totalFinanceiro || 0
    const paginasFinanceiro = Math.max(1, Math.ceil(total / LOTE_SUPABASE))

    if (total > 0) {
      const consultasFinanceiro = Array.from({ length: paginasFinanceiro }, (_, index) => {
        const inicio = index * LOTE_SUPABASE
        const fim = inicio + LOTE_SUPABASE - 1

        return supabase
          .from('financeiro_embarques')
          .select('*')
          .range(inicio, fim)
      })

      const respostasFinanceiro = await Promise.all(consultasFinanceiro)
      const erroFinanceiro = respostasFinanceiro.find((res) => res.error)

      if (erroFinanceiro?.error) {
        console.log('ERRO FINANCEIRO:', erroFinanceiro.error)
      }

      financeiroData = respostasFinanceiro.flatMap((res) => res.data || [])
    }

    // HC_PERF_FATURAS_V2: consultas secundárias em paralelo e listas de IDs
    // divididas em lotes (evita URL gigante e o limite de 1000 linhas por consulta).
    // Mesmos dados e mesmos filtros da versão anterior.
    const idsEmbarques = ((embarquesData as Embarque[]) || []).map((item) => item.id).filter(Boolean)
    const idsFaturas = ((faturasData as Fatura[]) || []).map((item) => item.id).filter(Boolean)

    const buscarEmLotes = async (
      rotulo: string,
      ids: string[],
      montar: (lote: string[]) => PromiseLike<{ data: any[] | null; error: any }>
    ): Promise<any[] | null> => {
      if (ids.length === 0) return []
      const lotes: string[][] = []
      for (let i = 0; i < ids.length; i += LOTE_IDS_IN) lotes.push(ids.slice(i, i + LOTE_IDS_IN))
      const respostas = await Promise.all(lotes.map((lote) => montar(lote)))
      const comErro = respostas.find((res) => res.error)
      if (comErro?.error) {
        console.log(rotulo, comErro.error)
        return null
      }
      return respostas.flatMap((res) => res.data || [])
    }

    const [
      documentosData,
      clientesFaturamentoRes,
      usuariosPortalRes,
      vinculosData,
      vinculosDiretosData,
      visualizacoesDataConsulta,
      arquivosData,
    ] = await Promise.all([
      buscarEmLotes('ERRO DOCUMENTOS EMBARQUES:', idsEmbarques, (lote) =>
        supabase.from('documentos_embarques').select('*').in('embarque_id', lote)),
      supabase
        .from('clientes_faturamento')
        .select('*')
        .eq('ativo', true)
        .order('nome_empresa', { ascending: true }),
      supabase
        .from('perfis')
        .select('id, nome, email, tipo_acesso, ativo')
        .neq('tipo_acesso', 'admin')
        .order('nome', { ascending: true }),
      buscarEmLotes('ERRO VINCULOS EMBARQUES/CLIENTES:', idsEmbarques, (lote) =>
        supabase.from('embarque_clientes').select('embarque_id, cliente_id').in('embarque_id', lote)),
      buscarEmLotes('ERRO VINCULOS FATURAS/CLIENTES:', idsFaturas, (lote) =>
        supabase.from('fatura_clientes').select('fatura_id, cliente_id').in('fatura_id', lote)),
      buscarEmLotes('ERRO VISUALIZACOES DAS FATURAS:', idsFaturas, (lote) =>
        supabase
          .from('fatura_visualizacoes')
          .select('fatura_id, cliente_id, primeira_visualizacao_em, ultima_visualizacao_em, visualizacoes')
          .in('fatura_id', lote)),
      buscarEmLotes('ERRO ARQUIVOS EXTRAS DAS FATURAS:', idsFaturas, (lote) =>
        supabase.from('fatura_arquivos').select('*').in('fatura_id', lote)),
    ])

    const documentosAgrupados: Record<string, DocumentoEmbarque[]> = {}
    ;((documentosData as DocumentoEmbarque[]) || []).forEach((doc) => {
      if (!doc.embarque_id) return
      if (!documentosAgrupados[doc.embarque_id]) documentosAgrupados[doc.embarque_id] = []
      documentosAgrupados[doc.embarque_id].push(doc)
    })

    if (clientesFaturamentoRes.error) {
      console.log('ERRO CLIENTES FATURAMENTO:', clientesFaturamentoRes.error)
    }
    setClientesFaturamento((clientesFaturamentoRes.data as ClienteFaturamento[]) || [])

    if (usuariosPortalRes.error) {
      console.log('ERRO USUÁRIOS PORTAL:', usuariosPortalRes.error)
    }
    setUsuariosPortal(((usuariosPortalRes.data as PerfilCliente[]) || []).filter((item) => item.ativo !== false))

    const vinculosEmbarquesData = (vinculosData as VinculoEmbarqueCliente[]) || []
    const vinculosFaturasData = (vinculosDiretosData as VinculoFaturaCliente[]) || []
    const visualizacoesData = (visualizacoesDataConsulta as VisualizacaoFatura[]) || []
    // Mesma ordem de antes (mais recentes primeiro), agora feita após juntar os lotes.
    const arquivosFaturasData = ((arquivosData as FaturaArquivo[]) || []).sort((a: any, b: any) =>
      String(b?.criado_em || '').localeCompare(String(a?.criado_em || '')))

    setEmbarques((embarquesData as Embarque[]) || [])
    setFaturas((faturasData as Fatura[]) || [])
    setArquivosFaturas(arquivosFaturasData)
    setFinanceiros((financeiroData as FinanceiroProcesso[]) || [])
    setDocumentosPorEmbarque(documentosAgrupados)
    setVinculosEmbarquesClientes(vinculosEmbarquesData)
    setVinculosFaturasClientes(vinculosFaturasData)
    setVisualizacoesFaturas(visualizacoesData)
  }


  function dataHoraVisualizacaoAdmin(
    data?: string | null
  ) {
    if (!data) return '-'

    const valor = new Date(data)

    if (Number.isNaN(valor.getTime())) {
      return '-'
    }

    return valor.toLocaleString('pt-BR')
  }


  function usuariosVinculadosFatura(
    embarque: Embarque,
    fatura?: Fatura | null
  ) {
    const ids = new Set<string>()

    if (embarque?.usuario_id) {
      ids.add(
        String(embarque.usuario_id)
      )
    }

    if (fatura?.usuario_id) {
      ids.add(
        String(fatura.usuario_id)
      )
    }

    vinculosEmbarquesClientes
      .filter(
        (item) =>
          String(item.embarque_id) ===
          String(embarque.id)
      )
      .forEach((item) => {
        if (item.cliente_id) {
          ids.add(
            String(item.cliente_id)
          )
        }
      })

    if (fatura?.id) {
      vinculosFaturasClientes
        .filter(
          (item) =>
            String(item.fatura_id) ===
            String(fatura.id)
        )
        .forEach((item) => {
          if (item.cliente_id) {
            ids.add(
              String(item.cliente_id)
            )
          }
        })
    }

    return Array.from(ids).map((id) => {
      const perfil =
        usuariosPortal.find(
          (item) =>
            String(item.id) === id
        ) || null

      return {
        id,
        nome:
          perfil?.nome ||
          'Login vinculado',
        email:
          perfil?.email ||
          '',
      }
    })
  }


  function abrirGerenciadorVinculos(embarque: Embarque, fatura?: Fatura | null) {
    const atuais = usuariosVinculadosFatura(embarque, fatura || null).map((item) => item.id)
    const principal = String(fatura?.usuario_id || embarque.usuario_id || atuais[0] || '')
    setGerenciandoVinculos({ embarque, fatura: fatura || null })
    setVinculosSelecionados(Array.from(new Set(atuais)))
    setVinculoPrincipal(principal)
    setBuscaVinculoPortal('')
  }

  function alternarVinculoPortal(usuarioId: string) {
    setVinculosSelecionados((atuais) => {
      if (atuais.includes(usuarioId)) {
        const novos = atuais.filter((id) => id !== usuarioId)
        if (vinculoPrincipal === usuarioId) setVinculoPrincipal(novos[0] || '')
        return novos
      }
      const novos = [...atuais, usuarioId]
      if (!vinculoPrincipal) setVinculoPrincipal(usuarioId)
      return novos
    })
  }

  async function salvarGerenciadorVinculos() {
    if (!gerenciandoVinculos) return
    const embarque = gerenciandoVinculos.embarque
    const fatura = gerenciandoVinculos.fatura
    const ids = Array.from(new Set(vinculosSelecionados.filter(Boolean)))
    const principal = ids.length ? (ids.includes(vinculoPrincipal) ? vinculoPrincipal : ids[0]) : null

    setSalvandoVinculos(true)
    try {
      const { error: erroDeleteEmbarque } = await supabase
        .from('embarque_clientes')
        .delete()
        .eq('embarque_id', embarque.id)
      if (erroDeleteEmbarque) throw erroDeleteEmbarque

      if (ids.length > 0) {
        const { error } = await supabase.from('embarque_clientes').insert(
          ids.map((clienteId) => ({ embarque_id: embarque.id, cliente_id: clienteId }))
        )
        if (error) throw error
      }

      const { error: erroPrincipal } = await supabase
        .from('embarques')
        .update({ usuario_id: principal })
        .eq('id', embarque.id)
      if (erroPrincipal) throw erroPrincipal

      if (fatura?.id) {
        const { error: erroDeleteFatura } = await supabase
          .from('fatura_clientes')
          .delete()
          .eq('fatura_id', fatura.id)
        if (erroDeleteFatura) throw erroDeleteFatura

        if (ids.length > 0) {
          const { error } = await supabase.from('fatura_clientes').insert(
            ids.map((clienteId) => ({ fatura_id: fatura.id, cliente_id: clienteId }))
          )
          if (error) throw error
        }

        const { error: erroFaturaPrincipal } = await supabase
          .from('faturas')
          .update({ usuario_id: principal })
          .eq('id', fatura.id)
        if (erroFaturaPrincipal) throw erroFaturaPrincipal
      }

      await carregar()
      setGerenciandoVinculos(null)
      setVinculosSelecionados([])
      setVinculoPrincipal('')
    } catch (error: any) {
      alert('Erro ao salvar vínculos: ' + (error?.message || error))
    } finally {
      setSalvandoVinculos(false)
    }
  }

  const usuariosPortalFiltradosVinculo = usuariosPortal.filter((usuario) => {
    const termo = buscaVinculoPortal.trim().toLowerCase()
    if (!termo) return true
    return `${usuario.nome || ''} ${usuario.email || ''}`.toLowerCase().includes(termo)
  })

  function visualizacaoFaturaUsuario(
    faturaId?: string | null,
    usuarioId?: string | null
  ) {
    if (!faturaId || !usuarioId) {
      return null
    }

    return (
      visualizacoesFaturas.find(
        (item) =>
          String(item.fatura_id) ===
            String(faturaId) &&
          String(item.cliente_id) ===
            String(usuarioId)
      ) || null
    )
  }


  async function buscarClientesFaturamentoEmissor(termoBusca: string) {
    const termo = termoBusca.trim()
    if (termo.length < 2) return

    setBuscandoClientesEmissor(true)

    try {
      const termoSeguro = termo.replace(/[%_,]/g, ' ').trim()
      const termoNumerico = termo.replace(/\D/g, '')
      const filtros = [
        `nome_empresa.ilike.%${termoSeguro}%`,
        `nome_contato.ilike.%${termoSeguro}%`,
        `codigo_hc.ilike.%${termoSeguro}%`,
        `email.ilike.%${termoSeguro}%`,
        `cidade.ilike.%${termoSeguro}%`,
        `estado.ilike.%${termoSeguro}%`,
        `cnpj.ilike.%${termoSeguro}%`,
        `cpf.ilike.%${termoSeguro}%`,
      ]

      if (termoNumerico && termoNumerico !== termoSeguro) {
        filtros.push(`cnpj.ilike.%${termoNumerico}%`)
        filtros.push(`cpf.ilike.%${termoNumerico}%`)
        filtros.push(`contato.ilike.%${termoNumerico}%`)
      }

      const { data, error } = await supabase
        .from('clientes_faturamento')
        .select('*')
        .eq('ativo', true)
        .or(filtros.join(','))
        .order('nome_empresa', { ascending: true })
        .limit(120)

      if (error) {
        console.log('ERRO BUSCA CLIENTES FATURAMENTO:', error)
        return
      }

      const encontrados = (data as ClienteFaturamento[]) || []

      setClientesFaturamento((atuais) => {
        const mapa = new Map<string, ClienteFaturamento>()

        ;(atuais || []).forEach((item) => {
          if (item?.id) mapa.set(item.id, item)
        })

        encontrados.forEach((item) => {
          if (item?.id) mapa.set(item.id, item)
        })

        return Array.from(mapa.values()).sort((a, b) =>
          String(a.nome_empresa || '').localeCompare(String(b.nome_empresa || ''), 'pt-BR')
        )
      })
    } finally {
      setBuscandoClientesEmissor(false)
    }
  }

  function documentoFiscalClienteRecibo(cliente?: any) {
    const cnpj = String(cliente?.cnpj || '').trim()
    const cpf = String(cliente?.cpf || '').trim()
    const documento = String(cliente?.documento || '').trim()

    return cnpj || cpf || documento || '-'
  }

  function nomeFiscalClienteRecibo(cliente?: any) {
    return (
      cliente?.nome_empresa ||
      cliente?.razao_social ||
      cliente?.nome ||
      cliente?.cliente ||
      '-'
    )
  }

  function clienteFaturamentoReciboSelecionado() {
    if (!reciboClienteId) return null

    return clientesFaturamento.find((cliente: any) => String(cliente.id) === String(reciboClienteId)) || null
  }

  function clientesFaturamentoReciboFiltrados() {
    const termo = normalizarTexto(buscaClienteRecibo)

    const base = clientesFaturamento || []

    if (!termo) return base.slice(0, 120)

    return base
      .filter((cliente: any) => {
        const textoBusca = normalizarTexto([
          cliente.nome_empresa,
          cliente.razao_social,
          cliente.nome_contato,
          cliente.codigo_hc,
          cliente.email,
          cliente.cidade,
          cliente.estado,
          cliente.cnpj,
          cliente.cpf,
          cliente.contato,
        ].filter(Boolean).join(' '))

        return textoBusca.includes(termo)
      })
      .slice(0, 120)
  }

  function localizarClienteFaturamentoParaRecibo(embarque: any, fatura: any) {
    const dadosSalvos = fatura?.dados_cliente_faturamento || {}

    const documentoSalvo = String(
      dadosSalvos.cnpj ||
      dadosSalvos.cpf ||
      dadosSalvos.documento ||
      ''
    ).replace(/\D/g, '')

    const nomeSalvo = normalizarTexto(
      dadosSalvos.nome_empresa ||
      dadosSalvos.razao_social ||
      dadosSalvos.nome ||
      embarque?.cliente_final ||
      embarque?.importador ||
      ''
    )

    if (documentoSalvo) {
      const porDocumento = clientesFaturamento.find((cliente: any) => {
        const documentoCliente = String(cliente.cnpj || cliente.cpf || '').replace(/\D/g, '')
        return documentoCliente && documentoCliente === documentoSalvo
      })

      if (porDocumento) return porDocumento
    }

    if (nomeSalvo) {
      const porNome = clientesFaturamento.find((cliente: any) => {
        const nomeCliente = normalizarTexto(cliente.nome_empresa || cliente.razao_social || cliente.nome || '')
        return nomeCliente && (nomeCliente.includes(nomeSalvo) || nomeSalvo.includes(nomeCliente))
      })

      if (porNome) return porNome
    }

    return null
  }

  function dadosClienteFiscalRecibo(fatura: any, embarque: any) {
    const clienteSelecionado = clienteFaturamentoReciboSelecionado()
    const dadosSalvos = fatura?.dados_cliente_faturamento || {}
    const base = clienteSelecionado || dadosSalvos || {}

    const nome =
      nomeFiscalClienteRecibo(base) ||
      embarque?.cliente_final ||
      embarque?.importador ||
      '-'

    return {
      nome,
      nome_empresa: nome,
      documento: documentoFiscalClienteRecibo(base),
      cnpj: base?.cnpj || null,
      cpf: base?.cpf || null,
      endereco: base?.endereco || '-',
      cidade: base?.cidade || '-',
      estado: base?.estado || '-',
      cep: base?.cep || '-',
      email: base?.email || '-',
      contato: base?.nome_contato || base?.contato || '-',
      inscricao_estadual: base?.inscricao_estadual || '-',
      inscricao_municipal: base?.inscricao_municipal || '-',
      cliente_faturamento_id: clienteSelecionado?.id || null,
      codigo_hc: base?.codigo_hc || null,
    }
  }

  // HC_AVISO_IMPOSTO_EMBARQUE_V1: confere se o cliente já foi cobrado dos impostos que a transportadora faturou.
  function situacaoImpostoEmbarque(embarque: any) {
    const awb = String(embarque?.awb || '').replace(/\D/g, '')
    const impostos = awb ? impostosTransportadoraPorAwb.get(awb) || [] : []
    if (!impostos.length) return null
    const regexImposto = /IMPOST|TRIBUT|ICMS|DUTIES|TAXES|\bII\b|\bIPI\b/i
    const lancado = faturas.some((f: any) => {
      if (f.embarque_id !== embarque.id) return false
      if (f.fatura_complementar === true) return true
      if (String(f.tipo_fatura || '').toUpperCase().includes('IMPOSTOS')) return true
      if (Number(f.valor_impostos || 0) > 0) return true
      let itens: any[] = []
      if (Array.isArray(f.itens_fatura)) itens = f.itens_fatura
      else if (typeof f.itens_fatura === 'string') {
        try { const p = JSON.parse(f.itens_fatura); itens = Array.isArray(p) ? p : [] } catch {}
      }
      return itens.some((it: any) => regexImposto.test(String(it?.descricao || '')) && Number(it?.valor_brl || it?.valor_original || it?.valor || 0) > 0)
    })
    // HC_AVISO_IMPOSTO_EMBARQUE_V2: fatura complementar anexada no pacote (fatura_arquivos) também conta como lançada.
    const idsFaturasEmbarque = new Set(faturas.filter((f: any) => f.embarque_id === embarque.id).map((f: any) => f.id))
    const lancadoPorArquivo = arquivosFaturas.some((arquivo: any) => {
      if (arquivo.embarque_id !== embarque.id && !idsFaturasEmbarque.has(arquivo.fatura_id)) return false
      const texto = String((arquivo.tipo || '') + ' ' + (arquivo.nome || '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      if (texto.includes('BOLETO') || texto.includes('RECIBO')) return false
      return texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTO')
    })
    return { impostos, lancado: lancado || lancadoPorArquivo, total: impostos.reduce((acc, i) => acc + i.valor, 0) }
  }

  function normalizarAwb(valor?: any) {
    return String(valor || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
  }

  function awbsFinanceiro(item: FinanceiroProcesso) {
    return [
      item.awb,
      item.numero_awb,
      item.hawb,
      item.h_awb,
    ]
      .map((valor) => normalizarAwb(valor as any))
      .filter(Boolean)
  }

  function faturaDoEmbarque(embarqueId: string): Fatura | null {
    const lote = faturaLoteDoEmbarque(faturas, embarqueId)
    if (lote) return lote
    const faturasDoEmbarque = faturas.filter((f) => f.embarque_id === embarqueId)

    return (
      faturasDoEmbarque.find((f) => {
        const item: any = f
        const tipo = String((item as any).tipo_fatura || 'FRETE').toUpperCase()
        return item.fatura_complementar !== true && !['IMPOSTOS', 'AGENTE_CARGA'].includes(tipo)
      }) ||
      // HC_SEPARAR_FORMAL_FINANCEIRO_V1: jamais transformar fatura formal em fatura courier principal.
      faturasDoEmbarque.find((item) => String(item.tipo_fatura || '').toUpperCase() !== 'AGENTE_CARGA') ||
      null
    )
  }

  function faturaAgenteDoEmbarque(embarque: Embarque) {
    if (!embarque) return null

    const itemEmbarque: any = embarque

    const chavesProcesso = [
      itemEmbarque.awb,
      itemEmbarque.referencia_cliente,
      itemEmbarque.referencia_hc,
    ]
      .map((valor) => normalizarAwb(valor))
      .filter(Boolean)

    return (
      faturas.find((fatura: any) => {
        const tipo = String(fatura?.tipo_fatura || '').toUpperCase()

        if (tipo !== 'AGENTE_CARGA') return false

        if (
          fatura?.embarque_id &&
          String(fatura.embarque_id) === String(itemEmbarque.id || '')
        ) {
          return true
        }

        const processoFatura = normalizarAwb(
          fatura?.dados_cliente_faturamento?.processo
        )

        return (
          !!processoFatura &&
          chavesProcesso.includes(processoFatura)
        )
      }) || null
    )
  }

  function financeiroDoEmbarque(embarque: Embarque) {
    if (!embarque) return null

    // Regra principal correta: se existir embarque_id no financeiro, usa ele.
    const porEmbarqueId =
      financeiros.find((item) => String(item.embarque_id || '') === String(embarque.id || '')) ||
      null

    if (porEmbarqueId) return porEmbarqueId

    // Fallback: enquanto financeiro_embarques ainda não tiver embarque_id em todos os registros,
    // procura pelo AWB de forma forte, inclusive se vier com pontuação, texto, aspas ou outro nome de coluna.
    const awbLimpo = normalizarAwb(embarque.awb)
    if (!awbLimpo) return null

    return (
      financeiros.find((item) => {
        const awbsDiretos = awbsFinanceiro(item)

        if (awbsDiretos.includes(awbLimpo)) return true

        return Object.values(item || {}).some((valor) => {
          const valorNormalizado = normalizarAwb(valor as any)
          if (!valorNormalizado) return false

          if (valorNormalizado === awbLimpo) return true

          // Ex.: campo vindo como "AWB 9284060166" ou "9284060166 / 123".
          if (awbLimpo.length >= 8 && valorNormalizado.includes(awbLimpo)) return true
          if (valorNormalizado.length >= 8 && awbLimpo.includes(valorNormalizado)) return true

          return false
        })
      }) ||
      null
    )
  }

  function valorFinanceiro(item?: FinanceiroProcesso | null) {
    if (!item) return 0

    // Mesmo campo usado em Financeiro > Processos Faturados.
    return (
      numero(item.valor_cobranca) ||
      numero(item.valor_faturado) ||
      numero(item.valor_venda) ||
      numero(item.valor)
    )
  }

  async function buscarPerfilClienteNotificacao(usuarioId?: string | null) {
    const id = String(usuarioId || '').trim()
    if (!id) return null

    try {
      const { data } = await supabase
        .from('perfis')
        .select('id, nome, email, nome_empresa, razao_social')
        .eq('id', id)
        .maybeSingle()

      if (data?.email) return data
    } catch (error) {
      console.warn('Não foi possível buscar perfil por id:', error)
    }

    try {
      const { data } = await supabase
        .from('perfis')
        .select('id, user_id, nome, email, nome_empresa, razao_social')
        .eq('user_id', id)
        .maybeSingle()

      if (data?.email) return data
    } catch (error) {
      console.warn('Não foi possível buscar perfil por user_id:', error)
    }

    return null
  }

  async function enviarEmailClienteFatura(params: {
    tipo: string
    fatura: any
    embarque?: any
    mensagem?: string
    dados?: Record<string, any>
  }) {
    try {
      const faturaBase = params.fatura || {}
      const tipoEmail = String(params.tipo || '').trim()

      if (!tipoEmail) return

      if (tipoEmail !== 'FATURA_VENCIDA' && faturaBase.visivel_cliente === false) {
        console.warn('E-mail não enviado: fatura/documento não está visível para o cliente.')
        return
      }

      const embarqueBase =
        params.embarque ||
        embarques.find((embarque: any) => {
          return String(embarque.id) === String(faturaBase.embarque_id)
        })

      const perfil = await buscarPerfilClienteNotificacao(faturaBase.usuario_id || embarqueBase?.usuario_id)

      const emailCliente = String(
        faturaBase.email_cliente ||
          faturaBase.cliente_email ||
          faturaBase.email ||
          perfil?.email ||
          ''
      )
        .trim()
        .toLowerCase()

      if (!emailCliente) {
        console.warn('E-mail não enviado: cliente sem e-mail vinculado.', {
          fatura_id: faturaBase.id,
          usuario_id: faturaBase.usuario_id,
          embarque_id: faturaBase.embarque_id,
        })
        return
      }

      const nomeCliente =
        perfil?.nome ||
        perfil?.nome_empresa ||
        perfil?.razao_social ||
        faturaBase.cliente_nome ||
        faturaBase.nome_cliente ||
        emailCliente

      const resposta = await fetchAutenticado('/api/email-cliente-notificacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: tipoEmail,
          email: emailCliente,
          nome: nomeCliente,
          awb: embarqueBase?.awb || faturaBase.awb || '',
          referencia:
            embarqueBase?.referencia_cliente ||
            embarqueBase?.referencia_hc ||
            faturaBase.numero_fatura ||
            '',
          referencia_tipo: 'faturas',
          referencia_id: faturaBase.id || faturaBase.embarque_id || '',
          link: `${window.location.origin}/cliente/faturas`,
          mensagem: params.mensagem || '',
          dados: {
            Fatura: faturaBase.numero_fatura || '-',
            AWB: embarqueBase?.awb || '-',
            Vencimento: dataBR(normalizarData(faturaBase.vencimento) || normalizarData(faturaBase.vencimento_cobranca)),
            Valor: numero(faturaBase.valor_total) > 0 ? moeda(faturaBase.valor_total) : '',
            ...(params.dados || {}),
          },
        }),
      })

      if (!resposta.ok) {
        const textoErro = await resposta.text()
        console.warn('E-mail de fatura não enviado:', textoErro)
      }
    } catch (error) {
      console.warn('Falha ao enviar e-mail de fatura ao cliente:', error)
    }
  }

  function vencimentoFinanceiro(item?: FinanceiroProcesso | null) {
    if (!item) return null

    // No banco, o campo da coluna "Vencimento cliente" é vencimento_cobranca.
    return (
      item.vencimento_cobranca ||
      item.vencimento_cliente ||
      item.vencimento ||
      item.data_vencimento ||
      null
    )
  }

  function recebimentoFinanceiro(item?: FinanceiroProcesso | null) {
    if (!item) return null

    // Mesmo campo usado em Financeiro > Processos Faturados.
    return (
      item.recebimento ||
      item.recebimento_cliente ||
      item.data_recebimento ||
      item.data_pagamento ||
      null
    )
  }

  function statusOperacionaisDisponiveis() {
    return Array.from(
      new Set(
        embarques
          .map((item) => item.status_operacional)
          .filter(Boolean)
      )
    ).sort((a: any, b: any) => String(a).localeCompare(String(b), 'pt-BR'))
  }

  function dataBR(data?: string | null) {
    if (!data) return '-'

    const texto = String(data).slice(0, 10)
    const [ano, mes, dia] = texto.split('-')

    if (ano && mes && dia) return `${dia}/${mes}/${ano}`

    return new Date(data).toLocaleDateString('pt-BR')
  }

  function rotuloPdf(pt: string, en: string) {
    return idiomaFatura === 'EN' ? en : pt
  }

  function dataPdf(data?: string | null) {
    if (!data) return '-'

    const textoData = String(data).slice(0, 10)
    const [ano, mes, dia] = textoData.split('-')

    if (ano && mes && dia) {
      return idiomaFatura === 'EN'
        ? `${mes}/${dia}/${ano}`
        : `${dia}/${mes}/${ano}`
    }

    return new Date(data).toLocaleDateString(idiomaFatura === 'EN' ? 'en-US' : 'pt-BR')
  }

  function formatarValorPdf(valor: number) {
    return Number(valor || 0).toLocaleString(
      idiomaFatura === 'EN' ? 'en-US' : 'pt-BR',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 }
    )
  }

  function moedaBrlPdf(valor: number | string | null | undefined) {
    const valorNumero = Number(valor || 0)

    if (idiomaFatura === 'EN') {
      return `BRL ${valorNumero.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    }

    return moeda(valorNumero)
  }

  function traduzirDescricaoPdf(descricao: any) {
    const original = String(descricao || '').trim()
    if (idiomaFatura !== 'EN' || !original) return original

    const chave = normalizarTexto(original)
    const traducoes: Record<string, string> = {
      'AREA REMOTA': 'REMOTE AREA',
      'MANUSEIO FORMAL': 'FORMAL HANDLING',
      'DESCONTO': 'DISCOUNT',
      'TARIFA ADICIONAL P/ CARGA NAO EMPILHAVEL': 'NON-STACKABLE CARGO SURCHARGE',
      'OUTRAS TAXAS': 'OTHER CHARGES',
      'FRETE': 'FREIGHT',
      'FRETE FEDEX': 'FEDEX FREIGHT',
      'IMPOSTOS': 'TAXES',
      'IMPOSTOS R$': 'TAXES BRL',
      'DIVERGENCIA DE PESO': 'WEIGHT DISCREPANCY',
      'SEGURO': 'INSURANCE',
      'TAXA DE ALTA DEMANDA': 'HIGH DEMAND SURCHARGE',
      'ENTREGA FORA DA AREA': 'OUT-OF-AREA DELIVERY',
      'COBERTA NIVEL B': 'COVERAGE LEVEL B',
      'SALDO DA FATURA ORIGINAL': 'ORIGINAL INVOICE BALANCE',
      'MULTA POR ATRASO': 'LATE PAYMENT PENALTY',
      'JUROS DE MORA': 'LATE PAYMENT INTEREST',
      'FRETE INTERNACIONAL': 'INTERNATIONAL FREIGHT',
      'COLETA': 'PICKUP',
      'DESEMBARACO ADUANEIRO': 'CUSTOMS CLEARANCE',
      'SERVICOS DE SEGURO DE CARGA': 'CARGO INSURANCE SERVICES',
      'TAXA ORIGEM': 'ORIGIN FEE',
      'TESTE MAGNETICO': 'MAGNETIC TEST',
      'DTA - TRANSITO ADUANEIRO': 'DTA - CUSTOMS TRANSIT',
    }

    return traducoes[chave] || original
  }

  function valorPorExtensoPdf(valor: number) {
    return idiomaFatura === 'EN'
      ? valorPorExtensoUSDEn(valor)
      : valorPorExtensoBRL(valor)
  } // HC_FATURA_INGLES_USD_V2

  function normalizarData(valor: any) {
    if (!valor) return null

    if (valor instanceof Date && !isNaN(valor.getTime())) {
      return valor.toISOString().split('T')[0]
    }

    if (typeof valor === 'number') {
      const data = new Date((valor - 25569) * 86400 * 1000)
      return data.toISOString().split('T')[0]
    }

    const texto = String(valor).trim()
    if (!texto || texto === '0') return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto

    const partes = texto.split('/')
    if (partes.length === 3) {
      const [dia, mes, ano] = partes
      return `${ano.padStart(4, '20')}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
    }

    return null
  }

  function moeda(valor?: number | string | null) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    })
  }

  function numero(valor: any) {
    return numeroValorBR(valor)
  }

  function texto(valor: any) {
    return String(valor || '').trim()
  }

  function normalizarTexto(valor: any) {
    return texto(valor)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
  }

  function moedaFechada(embarque: Embarque, financeiro: FinanceiroProcesso | null) {
    const valorFin = valorFinanceiro(financeiro)

    if (valorFin > 0) return moeda(valorFin)

    const valor =
      numero(embarque.valor_fechado) ||
      numero(embarque.valor_cobrado_cliente) ||
      numero(embarque.valor_venda)

    if (!valor) return '-'

    const moedaBase = normalizarTexto(embarque.moeda_cobranca || embarque.moeda || 'BRL')

    if (moedaBase === 'BRL' || !moedaBase) return moeda(valor)

    return `${moedaBase} ${valor.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
  }

  function documentosDoEmbarque(embarqueId: string) {
    return documentosPorEmbarque[embarqueId] || []
  }


  function labelDocumentoPacoteFatura(item: any) {
    const texto = String(`${item?.tipo || ''} ${item?.nome || ''} ${item?.tipo_fatura || ''}`)
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    if (texto.includes('BOLETO')) return 'Boleto'
    if (
      texto.includes('RECIBO') &&
      (texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTOS'))
    ) {
      return 'Recibo complementar'
    }
    if (texto.includes('RECIBO')) return 'Recibo'
    if (texto.includes('COMPLEMENTAR') || texto.includes('IMPOSTOS')) {
      return 'Fatura complementar / impostos'
    }
    if (texto.includes('FRETE')) return 'Fatura principal / frete'
    if (texto.includes('FATURA')) return 'Fatura'
    return item?.nome || item?.tipo || 'Documento'
  }

  function origemDocumentoPacoteFatura(item: any) {
    if (item?.origem) return item.origem
    if (item?.fatura_complementar !== undefined || item?.tipo_fatura) return 'faturas'
    return 'fatura_arquivos'
  }

  function dataDocumentoPacoteFatura(item: any) {
    return item?.criado_em ? dataBR(item.criado_em) : '-'
  }

  function valorDocumentoPacoteFatura(item: any) {
    return numero(item?.valor_total) > 0 ? moeda(item.valor_total) : '-'
  }

  // HC_EXCLUSAO_SEGURA_V1: IDs virtuais da tabela faturas não são IDs de anexos.
  function ehIdAnexoRemovivel(item: any) {
    const id = String(item?.id || '').trim()
    return origemDocumentoPacoteFatura(item) === 'fatura_arquivos' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  }

  async function removerAnexoPacoteFatura(item: any) {
    const origem = origemDocumentoPacoteFatura(item)

    if (origem !== 'fatura_arquivos' || !ehIdAnexoRemovivel(item)) {
      alert('Este documento é oficial ou não possui registro de anexo removível. A fatura e o financeiro foram preservados.')
      return
    }

    const confirmar = confirm(
      `Deseja remover este anexo?\n\n${labelDocumentoPacoteFatura(item)}\n${item?.nome || ''}`
    )

    if (!confirmar) return

    await removerArquivoExtraFatura(item as FaturaArquivo)
  }

  // HC_ADMIN_DOCUMENTOS_V3: remoção administrativa com confirmação simples e auditoria no backend.
  async function removerDocumentoAdmin(item: any) {
    if (!item?.url) return alert('Documento não encontrado. Atualize a tela.')
    const origem = origemDocumentoPacoteFatura(item)
    let id = String(item?.id || '').trim()
    if (origem === 'faturas') {
      // IDs virtuais representam o PDF, não são IDs de linhas de fatura.
      id = id.replace(/-(fatura-principal|recibo|comprovante)$/i, '')
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return alert('Não foi possível identificar o registro do documento.')
    }
    if (!confirm('Tem certeza que deseja remover definitivamente este arquivo?\n\n' +
      (item?.nome || labelDocumentoPacoteFatura(item)) +
      '\n\nA fatura e os dados financeiros permanecerão inalterados.')) return
    setRemovendoArquivoExtra(String(item?.id || id))
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.')
      const resposta = await fetch('/api/admin/faturas/remover-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ origem, id, url: item.url }),
      })
      const resultado = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(resultado.error || 'Falha ao remover documento.')
      alert('Documento removido.' + (resultado.aviso ? '\n\n' + resultado.aviso : ''))
      await carregar()
    } catch (erro: any) {
      alert(erro?.message || 'Não foi possível remover o documento.')
    } finally {
      setRemovendoArquivoExtra(null)
    }
  }

  function documentosPacoteAdmin(embarque: any, faturaPrincipal?: any | null) {
    const embarqueId = embarque?.id
    if (!embarqueId) return []

    const docs: any[] = []

    const faturaPrincipalAny: any = faturaPrincipal

    if (faturaPrincipalAny?.arquivo_pdf) {
      docs.push({
        id: String(faturaPrincipal.id || '') + '-fatura-principal',
        origem: 'faturas',
        tipo: 'FATURA_PRINCIPAL',
        nome: faturaPrincipalAny.numero_fatura
          ? 'Fatura principal ' + faturaPrincipalAny.numero_fatura
          : 'Fatura principal',
        url: faturaPrincipalAny.arquivo_pdf,
        valor_total: faturaPrincipalAny.valor_total,
        criado_em: faturaPrincipalAny.criado_em,
        bloqueado_financeiro: true,
      })
    }

    const faturasDoEmbarque = faturas.filter((item: any) => item.embarque_id === embarqueId)

    for (const item of faturasDoEmbarque) {
      if (!item?.arquivo_pdf) continue
      if (faturaPrincipal?.id && item.id === faturaPrincipal.id) continue

      const itemFatura: any = item
      const tipo = String(itemFatura.tipo_fatura || '').toUpperCase()
      const complementar =
        itemFatura.fatura_complementar === true ||
        tipo.includes('IMPOSTOS') ||
        tipo.includes('COMPLEMENTAR')

      docs.push({
        id: item.id,
        origem: 'faturas',
        tipo: complementar ? 'FATURA_COMPLEMENTAR_IMPOSTOS' : itemFatura.tipo_fatura || 'FATURA',
        nome: complementar
          ? 'Fatura complementar / impostos ' + (item.numero_fatura || '')
          : 'Fatura adicional ' + (item.numero_fatura || ''),
        url: item.arquivo_pdf,
        valor_total: itemFatura.valor_total,
        criado_em: item.criado_em,
        fatura_complementar: itemFatura.fatura_complementar,
        bloqueado_financeiro: true,
      })
    }

    const idsFaturasDoEmbarque = new Set(
      faturasDoEmbarque.map((item: any) => item.id).filter(Boolean)
    )

    if (faturaPrincipal?.id) idsFaturasDoEmbarque.add(faturaPrincipal.id)

    for (const arquivo of arquivosFaturas || []) {
      if (!arquivo?.url) continue

      const pertenceAoEmbarque =
        arquivo.embarque_id === embarqueId ||
        idsFaturasDoEmbarque.has(arquivo.fatura_id)

      if (!pertenceAoEmbarque) continue

      docs.push({
        ...arquivo,
        origem: 'fatura_arquivos',
        bloqueado_financeiro: false,
      })
    }

    if (faturaPrincipal?.recibo_pdf) {
      docs.push({
        id: String(faturaPrincipal.id || '') + '-recibo',
        origem: 'faturas',
        tipo: 'RECIBO',
        nome: faturaPrincipalAny.recibo_nome || 'Recibo',
        url: faturaPrincipalAny.recibo_pdf,
        criado_em: faturaPrincipalAny.data_pagamento || faturaPrincipalAny.criado_em,
        bloqueado_financeiro: true,
      })
    }

    if (faturaPrincipal?.comprovante_pagamento) {
      docs.push({
        id: String(faturaPrincipal.id || '') + '-comprovante',
        origem: 'faturas',
        tipo: 'COMPROVANTE',
        nome: 'Comprovante de pagamento',
        url: faturaPrincipalAny.comprovante_pagamento,
        criado_em: faturaPrincipalAny.data_comprovante || faturaPrincipalAny.criado_em,
        bloqueado_financeiro: true,
      })
    }

    const mapa = new Map<string, any>()

    for (const doc of docs) {
      if (!doc?.url) continue
      mapa.set(doc.url, doc)
    }

    return Array.from(mapa.values()).sort((a: any, b: any) => {
      const dataA = new Date(a.criado_em || 0).getTime()
      const dataB = new Date(b.criado_em || 0).getTime()
      return dataB - dataA
    })
  }

  function arquivosDaFatura(faturaId?: string | null) {
    if (!faturaId) return []
    return arquivosFaturas.filter((arquivo) => arquivo.fatura_id === faturaId)
  }

  function documentosComplementaresDoEmbarque(embarque: Embarque, faturaPrincipal?: Fatura | null) {
    const embarqueId = embarque?.id

    if (!embarqueId) return []

    const complementaresFaturas = faturas
      .filter((f: any) => {
        if (f.embarque_id !== embarqueId) return false
        if (!f.arquivo_pdf) return false

        const tipo = String(f.tipo_fatura || '').toUpperCase()

        return f.fatura_complementar === true || tipo.includes('IMPOSTOS') || tipo.includes('COMPLEMENTAR')
      })
      .map((f: any) => ({
        id: f.id,
        nome: f.numero_fatura ? `Complementar ${f.numero_fatura}` : 'Fatura complementar',
        url: f.arquivo_pdf,
        origem: 'faturas',
        tipo: f.tipo_fatura || 'IMPOSTOS',
        valor_total: f.valor_total,
        criado_em: f.criado_em,
        fatura_complementar: f.fatura_complementar,
      }))

    const idsFaturasDoEmbarque = new Set(
      faturas
        .filter((f: any) => f.embarque_id === embarqueId)
        .map((f: any) => f.id)
        .filter(Boolean)
    )

    if (faturaPrincipal?.id) {
      idsFaturasDoEmbarque.add(faturaPrincipal.id)
    }

    const complementaresArquivos = arquivosFaturas
      .filter((arquivo: any) => {
        const tipo = String(arquivo.tipo || arquivo.nome || '').toUpperCase()

        return (
          arquivo.url &&
          (
            arquivo.embarque_id === embarqueId ||
            idsFaturasDoEmbarque.has(arquivo.fatura_id)
          ) &&
          !tipo.includes('BOLETO') &&
          !tipo.includes('RECIBO') &&
          (
            tipo.includes('COMPLEMENTAR') ||
            tipo.includes('IMPOSTOS') ||
            tipo.includes('FATURA_EXTRA') ||
            tipo.includes('FATURA')
          )
        )
      })
      .map((arquivo: any) => ({
        id: arquivo.id,
        nome: arquivo.nome || arquivo.tipo || 'Anexo complementar',
        url: arquivo.url,
        origem: 'fatura_arquivos',
      }))

    const mapa = new Map()

    for (const doc of [...complementaresFaturas, ...complementaresArquivos]) {
      if (!doc.url) continue
      mapa.set(doc.url, doc)
    }

    return Array.from(mapa.values())
  }

  function labelTipoArquivoFatura(tipo?: string | null) {
    const normalizado = normalizarTexto(tipo || 'OUTRO')
    if (normalizado.includes('BOLETO')) return 'Boleto'
    if (
      normalizado.includes('RECIBO') &&
      (normalizado.includes('COMPLEMENTAR') || normalizado.includes('IMPOSTOS'))
    ) {
      return 'Recibo complementar'
    }
    if (normalizado.includes('RECIBO')) return 'Recibo'

    if (
      normalizado.includes('FATURA') &&
      normalizado.includes('ANTERIOR')
    ) {
      return 'Fatura anterior'
    }

    if (normalizado.includes('FATURA') && normalizado.includes('EXTRA')) return 'PDF faturamento'
    if (normalizado.includes('COMPLEMENTAR')) return 'Fatura complementar'
    if (normalizado.includes('FATURA')) return 'Fatura'
    return 'Outro arquivo'
  }

  async function anexarArquivoExtraFatura(fatura: Fatura | null | undefined, tipo: string, arquivo: File | null) {
    if (!fatura?.id) return alert('Cadastre ou emita a fatura antes de anexar arquivos adicionais.')
    if (!arquivo) return

    const tiposPermitidos = ['application/pdf', 'image/png', 'image/jpeg']
    if (!tiposPermitidos.includes(arquivo.type)) {
      return alert('Arquivo inválido. Use PDF, JPG ou PNG.')
    }

    // Complementares e boletos nao precisam ter o mesmo valor da fatura principal.
    // Exigimos somente o AWB correto; o valor deve ser revisado pelo operador.
    if (normalizarTexto(tipo).includes('FATURA') || normalizarTexto(tipo).includes('RECIBO')) {
      const embarqueDoArquivo = embarques.find((e) => e.id === fatura.embarque_id)
      if (embarqueDoArquivo && !conferirDocumentoManualHC(arquivo, embarqueDoArquivo.awb, null, false)) return
      if (!embarqueDoArquivo && !window.confirm('Nao ha embarque associado a esta fatura. Confirme manualmente o processo e o documento antes de continuar.')) return
    }

    setEnviandoArquivoExtra(`${fatura.id}-${tipo}`)

    try {
      const nomeSeguro = arquivo.name.replace(/[^a-zA-Z0-9_.-]/g, '-')
      const caminho = `extras/${fatura.id}/${Date.now()}-${tipo.toLowerCase()}-${nomeSeguro}`

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(caminho, arquivo, {
          cacheControl: '3600',
          upsert: true,
          contentType: arquivo.type || 'application/octet-stream',
        })

      if (erroUpload) throw new Error(erroUpload.message)

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(caminho)

      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { error } = await supabase.from('fatura_arquivos').insert([
        {
          fatura_id: fatura.id,
          embarque_id: fatura.embarque_id || null,
          usuario_id: fatura.usuario_id || null,
          tipo,
          nome: arquivo.name,
          url: urlData.publicUrl,
          caminho,
          visivel_cliente: true,
          criado_por: user?.id || null,
        },
      ])

      if (error) {
        throw new Error(`${error.message}. Rode o SQL da tabela fatura_arquivos antes de anexar boleto ou complementar.`)
      }

      await enviarEmailClienteFatura({
        tipo: normalizarTexto(tipo).includes('BOLETO') ? 'BOLETO_DISPONIVEL' : 'DOCUMENTO_DISPONIVEL',
        fatura,
        mensagem: `${labelTipoArquivoFatura(tipo)} disponível no Portal HC Connect.`,
        dados: {
          Documento: labelTipoArquivoFatura(tipo),
          Arquivo: arquivo.name,
        },
      })

      alert(`${labelTipoArquivoFatura(tipo)} anexado com sucesso.`)
      carregar()
    } catch (error: any) {
      console.error(error)
      alert(error?.message || 'Erro ao anexar arquivo adicional.')
    } finally {
      setEnviandoArquivoExtra(null)
    }
  }

  // HC_CANCELAMENTO_RECIBO_V2: confirmação simples, exclusão do PDF e trilha mínima no banco.
  async function cancelarReciboPrincipal(fatura: Fatura, awb: string) {
    if (!fatura?.id || !fatura.recibo_pdf) return alert('Recibo não encontrado. Atualize a página.')
    if (!window.confirm('Tem certeza que deseja cancelar e EXCLUIR DEFINITIVAMENTE o PDF do recibo do AWB ' + awb + '?\n\n' +
      'O registro de pagamento e a fatura serão mantidos. Você poderá emitir outro recibo.')) return
    setCancelandoReciboId(fatura.id)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.')
      const resposta = await fetch('/api/admin/faturas/remover-documento', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.access_token,
        },
        body: JSON.stringify({ origem: 'faturas', id: fatura.id, url: fatura.recibo_pdf }),
      })
      const resultado = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(resultado.error || 'Falha ao cancelar recibo.')
      alert('Recibo cancelado. O registro financeiro e a fatura foram preservados.' +
        (resultado.aviso ? '\n\nATENÇÃO: ' + resultado.aviso : ''))
      await carregar()
    } catch (erro: any) {
      alert(erro?.message || 'Erro no cancelamento do recibo.')
    } finally {
      setCancelandoReciboId(null)
    }
  }

  async function removerArquivoExtraFatura(arquivo: FaturaArquivo) {
    const confirmar = confirm(
      `Deseja remover ${arquivo.nome || labelTipoArquivoFatura(arquivo.tipo)}?`
    )

    if (!confirmar) return

    setRemovendoArquivoExtra(arquivo.id)

    try {
      const idArquivo = String(arquivo.id || '').trim()
      const tipoArquivo = normalizarTexto(arquivo.tipo || '')

      const regexUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

      const idEhUuid = regexUuid.test(idArquivo)

      const ehReciboPrincipal =
        tipoArquivo.includes('RECIBO') &&
        (!idEhUuid || idArquivo.toLowerCase().endsWith('-recibo'))

      const caminhoArquivo =
        arquivo.caminho || extrairCaminhoStorage(arquivo.url)

      /*
        O recibo principal não é um registro de fatura_arquivos.

        Ele fica salvo diretamente na tabela faturas, nos campos:
        recibo_pdf, recibo_nome, recibo_emitido_em e recibo_observacoes.
      */
      if (ehReciboPrincipal) {
        const faturaId = String(
          arquivo.fatura_id ||
            idArquivo.replace(/-recibo$/i, '')
        ).trim()

        if (!regexUuid.test(faturaId)) {
          throw new Error(
            'Não foi possível identificar a fatura vinculada ao recibo.'
          )
        }

        if (caminhoArquivo) {
          const { error: erroStorage } = await supabase.storage
            .from('faturas')
            .remove([caminhoArquivo])

          if (erroStorage) {
            console.log(
              'Não foi possível remover o PDF antigo do Storage:',
              erroStorage
            )
          }
        }

        const { error: erroFatura } = await supabase
          .from('faturas')
          .update({
            recibo_pdf: null,
            recibo_nome: null,
            recibo_emitido_em: null,
            recibo_observacoes: null,
          })
          .eq('id', faturaId)

        if (erroFatura) {
          throw new Error(erroFatura.message)
        }

        alert(
          'Recibo removido com sucesso. O pagamento registrado no Financeiro foi mantido.'
        )

        await carregar()
        return
      }

      /*
        Boleto, fatura complementar e outros arquivos realmente pertencem
        à tabela fatura_arquivos e precisam possuir um UUID válido.
      */
      if (!idEhUuid) {
        throw new Error(
          'O documento não possui um identificador válido para exclusão.'
        )
      }

      // Excluir registro primeiro: se falhar, o arquivo continua acessível.
      const { data: excluido, error } = await supabase
        .from('fatura_arquivos')
        .delete()
        .eq('id', idArquivo)
        .select('id')
        .maybeSingle()

      if (error) throw new Error(error.message)
      if (!excluido) throw new Error('Anexo não encontrado ou exclusão não autorizada.')

      if (caminhoArquivo) {
        const { error: erroStorage } = await supabase.storage
          .from('faturas')
          .remove([caminhoArquivo])
        if (erroStorage) console.warn('Anexo desvinculado; limpeza de Storage pendente:', erroStorage)
      }

      alert('Documento removido com sucesso.')
      await carregar()
    } catch (error: any) {
      console.error('Erro ao remover documento da fatura:', error)

      alert(
        error?.message ||
          'Erro ao remover o documento da fatura.'
      )
    } finally {
      setRemovendoArquivoExtra(null)
    }
  }

  function nomeDocumento(doc: DocumentoEmbarque) {
    return texto(doc.nome || doc.nome_arquivo || doc.filename || doc.tipo || doc.categoria || 'Documento')
  }

  function urlDocumento(doc: DocumentoEmbarque) {
    return texto(doc.url || doc.arquivo_url || doc.arquivo_pdf)
  }

  function documentoEhCotacao(doc: DocumentoEmbarque) {
    const base = normalizarTexto(`${nomeDocumento(doc)} ${doc.tipo || ''} ${doc.categoria || ''}`)
    return (
      base.includes('COTACAO') ||
      base.includes('ORCAMENTO') ||
      base.includes('PROPOSTA') ||
      base.includes('QUOTE')
    )
  }

  function cotacoesDoEmbarque(embarqueId: string) {
    return documentosDoEmbarque(embarqueId).filter(documentoEhCotacao)
  }

  function nomeSeguroPdf(valor: any) {
    return String(valor || 'documento')
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
  }

  function nomeArquivoPdf(prefixo: string, identificador: any) {
    const base = nomeSeguroPdf(identificador || 'documento')
    return `${nomeSeguroPdf(prefixo)}-${base}.pdf`
  }

  async function salvarPdf(url?: string | null, nomeArquivo = 'documento.pdf') {
    if (!url) {
      alert('PDF não disponível.')
      return
    }

    try {
      const resposta = await fetch(url, { cache: 'no-store' })
      if (!resposta.ok) {
        throw new Error(`Falha ao carregar PDF (${resposta.status}).`)
      }

      const blobOriginal = await resposta.blob()
      const blob = blobOriginal.type === 'application/pdf'
        ? blobOriginal
        : new Blob([blobOriginal], { type: 'application/pdf' })
      const nomeFinal = nomeArquivo.toLowerCase().endsWith('.pdf')
        ? nomeArquivo
        : `${nomeArquivo}.pdf`

      const seletorSalvar = (window as any).showSaveFilePicker

      if (typeof seletorSalvar === 'function') {
        try {
          const arquivo = await seletorSalvar({
            suggestedName: nomeFinal,
            types: [
              {
                description: 'Arquivo PDF',
                accept: {
                  'application/pdf': ['.pdf'],
                },
              },
            ],
          })

          const gravador = await arquivo.createWritable()
          await gravador.write(blob)
          await gravador.close()
          return
        } catch (error: any) {
          if (error?.name === 'AbortError') return
          throw error
        }
      }

      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = nomeFinal
      link.style.display = 'none'

      document.body.appendChild(link)
      link.click()
      link.remove()

      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 3000)
    } catch (error) {
      console.error('Erro ao salvar PDF:', error)
      window.open(url, '_blank', 'noopener,noreferrer')
      alert('Não foi possível abrir a janela para escolher onde salvar. O PDF foi aberto em nova aba para você salvar pelo navegador.')
    }
  }

  async function imprimirPdf(url?: string | null) {
    if (!url) {
      alert('PDF não disponível.')
      return
    }

    const janela = window.open('', '_blank')

    if (!janela) {
      alert('O navegador bloqueou a janela de impressão. Libere pop-ups para o HC Connect e tente novamente.')
      return
    }

    try {
      janela.opener = null
      janela.document.write(
        '<!doctype html><html><head><title>Preparando impressão...</title></head><body style="font-family:Arial;padding:24px">Preparando PDF para impressão...</body></html>'
      )
      janela.document.close()

      const resposta = await fetch(url, { cache: 'no-store' })
      if (!resposta.ok) {
        throw new Error(`Falha ao carregar PDF (${resposta.status}).`)
      }

      const blobOriginal = await resposta.blob()
      const blob = blobOriginal.type === 'application/pdf'
        ? blobOriginal
        : new Blob([blobOriginal], { type: 'application/pdf' })
      const blobUrl = URL.createObjectURL(blob)

      janela.location.href = blobUrl

      window.setTimeout(() => {
        try {
          janela.focus()
          janela.print()
        } catch (error) {
          console.error('Erro ao abrir impressão do PDF:', error)
        }

        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
      }, 1800)
    } catch (error) {
      console.error('Erro ao preparar impressão do PDF:', error)
      janela.location.href = url
      alert('Não foi possível abrir a impressão automaticamente. O PDF foi aberto em nova aba; use Ctrl+P para imprimir.')
    }
  }

  function hojeISO() {
    return new Date().toISOString().slice(0, 10)
  }

  function statusPagamentoFinanceiro(financeiro: FinanceiroProcesso | null): StatusPagamentoFinanceiro {
    if (!financeiro) {
      return {
        status: 'SEM_FINANCEIRO',
        label: 'Não lançado',
        detalhe: 'Sem registro em Processos Faturados',
        classe: 'border-slate-600 bg-slate-700/20 text-slate-300',
      }
    }

    const recebimento = normalizarData(recebimentoFinanceiro(financeiro))
    const vencimento = normalizarData(vencimentoFinanceiro(financeiro))
    const valor = valorFinanceiro(financeiro)

    // Igual ao Financeiro: se tem recebimento, é PAGO.
    if (recebimento) {
      return {
        status: 'PAGO',
        label: `Pago em ${dataBR(recebimento)}`,
        detalhe: moeda(valor),
        classe: 'border-green-500 bg-green-600/20 text-green-300',
      }
    }

    // Igual ao Financeiro: sem recebimento + vencido = ATRASADO.
    if (vencimento && vencimento < hojeISO()) {
      return {
        status: 'ATRASADO',
        label: `Vencido desde ${dataBR(vencimento)}`,
        detalhe: moeda(valor),
        classe: 'border-red-500 bg-red-600/20 text-red-300',
      }
    }

    if (vencimento) {
      return {
        status: 'EM_ABERTO',
        label: `Em aberto até ${dataBR(vencimento)}`,
        detalhe: moeda(valor),
        classe: 'border-yellow-500 bg-yellow-500/20 text-yellow-300',
      }
    }

    return {
      status: 'EM_ABERTO',
      label: 'Em aberto',
      detalhe: moeda(valor),
      classe: 'border-yellow-500 bg-yellow-500/20 text-yellow-300',
    }
  }


  function statusPagamentoExibicao(
    financeiro: FinanceiroProcesso | null,
    fatura?: Fatura | null,
    faturaAgente?: Fatura | null
  ): StatusPagamentoFinanceiro {
    const statusFinanceiro = statusPagamentoFinanceiro(financeiro)

    const candidatas = [fatura, faturaAgente].filter(Boolean) as Fatura[]

    const faturaComPagamento = candidatas.find((item) => {
      const statusFatura = String(item?.status_pagamento || '')
        .trim()
        .toUpperCase()

      return (
        !!item?.recibo_pdf ||
        !!normalizarData(item?.data_pagamento) ||
        statusFatura === 'PAGO'
      )
    })

    if (!faturaComPagamento) {
      return statusFinanceiro
    }

    const dataPagamento =
      normalizarData(faturaComPagamento.data_pagamento) ||
      normalizarData(faturaComPagamento.recibo_emitido_em)

    const valorRegistrado =
      numero(faturaComPagamento.valor_pago) ||
      numero(faturaComPagamento.valor_total)

    const detalhe =
      financeiro
        ? statusFinanceiro.detalhe
        : valorRegistrado > 0
          ? moeda(valorRegistrado)
          : 'Recibo registrado'

    return {
      status: 'PAGO',
      label: dataPagamento
        ? `Pago em ${dataBR(dataPagamento)}`
        : faturaComPagamento.recibo_pdf
          ? 'Pago - recibo emitido'
          : 'Pago',
      detalhe,
      classe: 'border-green-500 bg-green-600/20 text-green-300',
    }
  }


  function statusComprovanteFatura(fatura?: Fatura | null) {
    if (!fatura?.arquivo_pdf) {
      return {
        label: '-',
        detalhe: 'Sem fatura',
        classe: 'border-slate-600 bg-slate-700/20 text-slate-400',
      }
    }

    if (!fatura.comprovante_pagamento) {
      return {
        label: 'Não enviado',
        detalhe: 'Cliente ainda não anexou',
        classe: 'border-slate-600 bg-slate-700/20 text-slate-300',
      }
    }

    const status = String(fatura.status_pagamento || 'COMPROVANTE ENVIADO').toUpperCase()

    if (status === 'PAGO') {
      return {
        label: 'Aprovado',
        detalhe: fatura.data_comprovante ? `Enviado em ${dataBR(fatura.data_comprovante)}` : 'Comprovante aprovado',
        classe: 'border-green-500 bg-green-600/20 text-green-300',
      }
    }

    if (status === 'COMPROVANTE REJEITADO') {
      return {
        label: 'Rejeitado',
        detalhe: fatura.observacao_pagamento || 'Aguardando reenvio do cliente',
        classe: 'border-red-500 bg-red-600/20 text-red-300',
      }
    }

    return {
      label: 'Enviado pelo cliente',
      detalhe: fatura.data_comprovante ? `Enviado em ${dataBR(fatura.data_comprovante)}` : 'Aguardando análise',
      classe: 'border-yellow-500 bg-yellow-500/20 text-yellow-300',
    }
  }

  function extrairCaminhoStorage(url?: string | null) {
    if (!url) return null
    const marcador = '/storage/v1/object/public/faturas/'
    if (!url.includes(marcador)) return null
    return url.split(marcador)[1] || null
  }



async function otimizarImagemBase64Pdf(dataUrl: string, larguraMax = 480) {
  try {
    return await new Promise<string>((resolve) => {
      const img = new Image()

      img.onload = () => {
        const larguraOriginal = img.naturalWidth || img.width
        const alturaOriginal = img.naturalHeight || img.height

        if (
          !larguraOriginal ||
          !alturaOriginal ||
          larguraOriginal <= larguraMax
        ) {
          resolve(dataUrl)
          return
        }

        const escala = larguraMax / larguraOriginal
        const largura = Math.max(1, Math.round(larguraOriginal * escala))
        const altura = Math.max(1, Math.round(alturaOriginal * escala))

        const canvas = document.createElement('canvas')
        canvas.width = largura
        canvas.height = altura

        const ctx = canvas.getContext('2d')

        if (!ctx) {
          resolve(dataUrl)
          return
        }

        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.clearRect(0, 0, largura, altura)
        ctx.drawImage(img, 0, 0, largura, altura)

        resolve(canvas.toDataURL('image/png'))
      }

      img.onerror = () => resolve(dataUrl)
      img.src = dataUrl
    })
  } catch {
    return dataUrl
  }
}

async function carregarImagemBase64Pdf(caminhos: string[]) {
  const imagem = await carregarImagemBase64(caminhos)

  if (!imagem) return null

  return otimizarImagemBase64Pdf(imagem, 480)
}

async function carregarImagemBase64(caminhos: string[]) {
    for (const caminho of caminhos) {
      try {
        const url = caminho.startsWith('http') ? caminho : `${window.location.origin}${caminho}`
        const resposta = await fetch(url, { cache: 'force-cache' })
        if (!resposta.ok) continue

        const blob = await resposta.blob()
        if (!blob.type.startsWith('image/')) continue

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(String(reader.result || ''))
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })

        if (base64) return base64
      } catch (error) {
        console.log('Não foi possível carregar imagem para PDF:', caminho, error)
      }
    }

    return null
  }


  async function obterDimensoesImagemBase64(base64: string) {
    return await new Promise<{ width: number; height: number } | null>((resolve) => {
      try {
        const img = new Image()
        img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height })
        img.onerror = () => resolve(null)
        img.src = base64
      } catch (error) {
        console.log('Não foi possível medir a logo:', error)
        resolve(null)
      }
    })
  }

  function encaixarImagemSemDistorcer(
    larguraOriginal: number,
    alturaOriginal: number,
    larguraMaxima: number,
    alturaMaxima: number
  ) {
    if (!larguraOriginal || !alturaOriginal) {
      return {
        width: larguraMaxima,
        height: alturaMaxima,
      }
    }

    const escala = Math.min(larguraMaxima / larguraOriginal, alturaMaxima / alturaOriginal)

    return {
      width: larguraOriginal * escala,
      height: alturaOriginal * escala,
    }
  }

  function limparTextoPix(valor: string, limite: number) {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9 $%*+\-./:]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase()
      .slice(0, limite)
  }

  function campoPix(id: string, valor: string) {
    const textoCampo = String(valor || '')
    return `${id}${String(textoCampo.length).padStart(2, '0')}${textoCampo}`
  }

  function crc16Pix(payload: string) {
    let crc = 0xffff

    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8

      for (let bit = 0; bit < 8; bit++) {
        if ((crc & 0x8000) !== 0) {
          crc = (crc << 1) ^ 0x1021
        } else {
          crc = crc << 1
        }

        crc &= 0xffff
      }
    }

    return crc.toString(16).toUpperCase().padStart(4, '0')
  }

  function gerarPixCopiaECola(valor: number, txid: string) {
    const chavePixCnpj = '41456630000152'
    const nomeRecebedor = limparTextoPix('COUTO E OTERO INTERMEDIACAO LTDA', 25)
    const cidadeRecebedor = limparTextoPix('BELO HORIZONTE', 15)
    const identificador = limparTextoPix(txid || 'HC', 25) || 'HC'
    const descricao = limparTextoPix(`FATURA ${txid || ''}`, 60)
    const valorFormatado = Math.max(0, Number(valor || 0)).toFixed(2)

    const merchantAccount =
      campoPix('00', 'br.gov.bcb.pix') +
      campoPix('01', chavePixCnpj) +
      campoPix('02', descricao)

    const payloadSemCRC =
      campoPix('00', '01') +
      campoPix('26', merchantAccount) +
      campoPix('52', '0000') +
      campoPix('53', '986') +
      campoPix('54', valorFormatado) +
      campoPix('58', 'BR') +
      campoPix('59', nomeRecebedor) +
      campoPix('60', cidadeRecebedor) +
      campoPix('62', campoPix('05', identificador)) +
      '6304'

    return `${payloadSemCRC}${crc16Pix(payloadSemCRC)}`
  }

  async function gerarQrCodePixBase64(valor: number, txid: string) {
    try {
      const qrcodeModule = await import('qrcode')
      const qrcode = (qrcodeModule as any).default || qrcodeModule
      const pixPayload = gerarPixCopiaECola(valor, txid)

      return await qrcode.toDataURL(pixPayload, {
        margin: 1,
        width: 190,
        errorCorrectionLevel: 'M',
      })
    } catch (error) {
      console.log('Não foi possível gerar QR Code PIX:', error)
      return null
    }
  }


  const embarquesFiltrados = useMemo(() => {
    if (abaAtiva !== 'FATURAS') return []

    return embarques.filter((e) => {
      const fatura = faturaDoEmbarque(e.id)
      const faturaAgente = faturaAgenteDoEmbarque(e)
      // O lote tem uma única linha na área dedicada; não duplicar a cobrança por AWB.
      if (ehFaturaLoteCourier(fatura)) return false

      const reciboPdfExibicao =
        fatura?.recibo_pdf ||
        faturaAgente?.recibo_pdf ||
        null

      const financeiro = financeiroDoEmbarque(e)

      const pagamento = statusPagamentoExibicao(
        financeiro,
        fatura,
        faturaAgente
      )

      const texto = `
        ${e.awb || ''}
        ${e.cliente_final || ''}
        ${e.exportador || ''}
        ${e.importador || ''}
        ${e.transportadora || ''}
        ${e.servico || ''}
        ${e.referencia_cliente || ''}
        ${e.referencia_hc || ''}
        ${fatura?.numero_fatura || ''}
        ${fatura?.status_pagamento || ''}
        ${fatura?.observacao_pagamento || ''}
        ${fatura?.comprovante_pagamento ? 'comprovante enviado' : ''}
        ${documentosDoEmbarque(e.id).map(nomeDocumento).join(' ')}
      `.toLowerCase()

      const passaBusca = texto.includes(busca.toLowerCase())

      const passaDocumento =
        filtroDocumento === 'TODOS' ||
        (filtroDocumento === 'COM_FATURA' && !!fatura?.arquivo_pdf) ||
        (filtroDocumento === 'SEM_FATURA' && !fatura?.arquivo_pdf) ||
        (filtroDocumento === 'COM_RECIBO' && !!reciboPdfExibicao) ||
        (filtroDocumento === 'SEM_RECIBO' && !!(fatura?.arquivo_pdf || faturaAgente?.arquivo_pdf) && !reciboPdfExibicao) ||
        (filtroDocumento === 'COM_COMPROVANTE' && !!fatura?.comprovante_pagamento) ||
        (filtroDocumento === 'SEM_COMPROVANTE' && !!fatura?.arquivo_pdf && !fatura?.comprovante_pagamento) ||
        (filtroDocumento === 'VISIVEL' && !!fatura?.visivel_cliente) ||
        (filtroDocumento === 'OCULTO' && fatura && !fatura?.visivel_cliente)

      const passaStatusEmbarque =
        filtroStatusEmbarque === 'TODOS' ||
        e.status_operacional === filtroStatusEmbarque

      const passaPagamento =
        filtroPagamento === 'TODOS' ||
        (filtroPagamento === 'PAGO' && pagamento.status === 'PAGO') ||
        (filtroPagamento === 'ATRASADO' && pagamento.status === 'ATRASADO') ||
        (filtroPagamento === 'EM_ABERTO' && pagamento.status === 'EM_ABERTO') ||
        (filtroPagamento === 'SEM_FINANCEIRO' && pagamento.status === 'SEM_FINANCEIRO') ||
        (filtroPagamento === 'SEM_FATURA' && !fatura)

      const passaArquivamento =
        filtroArquivamento === 'TODAS' ||
        (filtroArquivamento === 'ARQUIVADAS'
          ? !!fatura?.arquivado_admin
          : !fatura?.arquivado_admin)

      // HC_CORRIGIR_BUILD_FORMAIS_V1: filtro no retorno evita estreitar faturaAgente a never.
      // AGENTE_CARGA continua exclusivamente na listagem formal superior.
      return (
        !faturaAgente &&
        passaBusca &&
        passaDocumento &&
        passaStatusEmbarque &&
        passaPagamento &&
        passaArquivamento
      )
    })
  }, [
    abaAtiva,
    embarques,
    faturas,
    financeiros,
    documentosPorEmbarque,
    busca,
    filtroDocumento,
    filtroStatusEmbarque,
    filtroPagamento,
    filtroArquivamento,
  ])

  function faturaElegivelArquivamentoDoEmbarque(embarque: Embarque) {
    const fatura = faturaDoEmbarque(embarque.id)
    const faturaAgente = faturaAgenteDoEmbarque(embarque)

    const candidatas = [fatura, faturaAgente].filter(Boolean) as Fatura[]

    return (
      candidatas.find((item) => item?.id && !item?.arquivado_admin) ||
      null
    )
  }

  const faturasElegiveisArquivamentoLote = useMemo(() => {
    const mapa = new Map<string, Fatura>()

    embarquesFiltrados.forEach((embarque) => {
      const faturaElegivel = faturaElegivelArquivamentoDoEmbarque(embarque)

      if (!faturaElegivel?.id) return
      if (faturaElegivel.arquivado_admin) return

      mapa.set(faturaElegivel.id, faturaElegivel)
    })

    return Array.from(mapa.values())
  }, [embarquesFiltrados, faturas])

  const idsElegiveisArquivamentoLote = useMemo(
    () => faturasElegiveisArquivamentoLote.map((fatura) => fatura.id),
    [faturasElegiveisArquivamentoLote]
  )

  const todasElegiveisSelecionadas =
    idsElegiveisArquivamentoLote.length > 0 &&
    idsElegiveisArquivamentoLote.every((id) => faturasSelecionadasLote.includes(id))

  function alternarSelecaoFaturaLote(faturaId: string) {
    setFaturasSelecionadasLote((atuais) =>
      atuais.includes(faturaId)
        ? atuais.filter((id) => id !== faturaId)
        : [...atuais, faturaId]
    )
  }

  function alternarTodasFaturasElegiveisLote() {
    setFaturasSelecionadasLote((atuais) => {
      if (todasElegiveisSelecionadas) {
        return atuais.filter((id) => !idsElegiveisArquivamentoLote.includes(id))
      }

      return Array.from(new Set([...atuais, ...idsElegiveisArquivamentoLote]))
    })
  }

  async function arquivarFaturasEmLote(idsOriginais: string[], origem: 'SELECAO' | 'FILTRADAS') {
    const ids = Array.from(
      new Set(
        idsOriginais.filter((id) =>
          faturasElegiveisArquivamentoLote.some((fatura) => fatura.id === id)
        )
      )
    )

    if (ids.length === 0) {
      alert('Nenhuma fatura ativa elegível para arquivamento.')
      return
    }

    const mensagem =
      origem === 'FILTRADAS'
        ? `Arquivar todas as ${ids.length} faturas exibidas pelos filtros atuais?`
        : `Arquivar ${ids.length} fatura(s) selecionada(s)?`

    if (!confirm(`${mensagem}\n\nO arquivamento independe do status de pagamento ou da existência de recibo.`)) {
      return
    }

    setArquivandoFaturasLote(true)

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const agora = new Date().toISOString()

      const { error } = await supabase
        .from('faturas')
        .update({
          arquivado_admin: true,
          arquivado_admin_em: agora,
          arquivado_admin_por: user?.id || null,
        })
        .in('id', ids)

      if (error) throw error

      setFaturasSelecionadasLote((atuais) =>
        atuais.filter((id) => !ids.includes(id))
      )

      await carregar()

      alert(
        `${ids.length} fatura(s) arquivada(s) com sucesso.\n\n` +
          'Os registros continuam disponíveis no filtro Arquivadas.'
      )
    } catch (error: any) {
      console.error('Erro ao arquivar faturas em lote:', error)
      alert('Erro ao arquivar faturas em lote: ' + (error?.message || error))
    } finally {
      setArquivandoFaturasLote(false)
    }
  }

  const resumoFaturasAdmin = useMemo(() => {
    if (abaAtiva !== 'FATURAS') {
      return {
        totalComFatura: 0,
        totalVisiveis: 0,
        totalRecibos: 0,
        totalSemFatura: 0,
        totalFaturasArquivadas: 0,
        totalPagos: 0,
        totalAtrasados: 0,
        totalEmAberto: 0,
        totalSemFinanceiro: 0,
        statusDisponiveis: [] as any[],
      }
    }

    const faturasAtivas = faturas.filter((f) => !f.arquivado_admin)
    const pagamentosFinanceiros = embarques.map((e) => {
      const financeiro = financeiroDoEmbarque(e)
      const fatura = faturaDoEmbarque(e.id)
      const faturaAgente = faturaAgenteDoEmbarque(e)

      return {
        embarque: e,
        fatura,
        financeiro,
        pagamento: statusPagamentoExibicao(
          financeiro,
          fatura,
          faturaAgente
        ),
      }
    })

    return {
      totalComFatura: faturasAtivas.filter((f) => f.arquivo_pdf).length,
      totalVisiveis: faturasAtivas.filter((f) => f.visivel_cliente).length,
      totalRecibos: faturasAtivas.filter((f) => f.recibo_pdf).length,
      totalSemFatura: embarques.filter((e) => !faturaDoEmbarque(e.id)?.arquivo_pdf).length,
      totalFaturasArquivadas: faturas.filter((f) => f.arquivado_admin).length,
      totalPagos: pagamentosFinanceiros.filter((item) => item.pagamento.status === 'PAGO').length,
      totalAtrasados: pagamentosFinanceiros.filter((item) => item.pagamento.status === 'ATRASADO').length,
      totalEmAberto: pagamentosFinanceiros.filter((item) => item.pagamento.status === 'EM_ABERTO').length,
      totalSemFinanceiro: pagamentosFinanceiros.filter((item) => item.pagamento.status === 'SEM_FINANCEIRO').length,
      statusDisponiveis: statusOperacionaisDisponiveis(),
    }
  }, [abaAtiva, embarques, faturas, financeiros])

  const {
    totalComFatura,
    totalVisiveis,
    totalRecibos,
    totalSemFatura,
    totalFaturasArquivadas,
    totalPagos,
    totalAtrasados,
    totalEmAberto,
    totalSemFinanceiro,
    statusDisponiveis,
  } = resumoFaturasAdmin

  function abrirFormulario(embarque: Embarque) {
    if (faturaLoteDoEmbarque(faturas, embarque.id)) { setAbaAtiva('LOTE_COURIER'); return }
    const fatura = faturaDoEmbarque(embarque.id)

    setEmbarqueSelecionado(embarque)
    setNumeroFatura(fatura?.numero_fatura || '')
    setVisivelCliente(fatura?.visivel_cliente ?? true)
    setObservacoes(fatura?.observacoes || '')
    setArquivoPdf(null)

    setTimeout(() => {
      document.getElementById('form_fatura')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  function limparFormulario() {
    setEmbarqueSelecionado(null)
    setNumeroFatura('')
    setVisivelCliente(true)
    setObservacoes('')
    setArquivoPdf(null)

    const inputArquivo = document.getElementById('pdf_fatura') as HTMLInputElement | null
    if (inputArquivo) inputArquivo.value = ''
  }

  function limparFiltros() {
    setBusca('')
    setFiltroDocumento('TODOS')
    setFiltroStatusEmbarque('TODOS')
    setFiltroPagamento('TODOS')
    setFiltroArquivamento('ATIVAS')
    setPacoteAbertoId(null)
    setFaturasSelecionadasLote([])
  }

  function aplicarFiltroRapido(opcoes: {
    documento?: string
    statusEmbarque?: string
    pagamento?: string
    arquivamento?: string
  }) {
    setBusca('')
    setFiltroDocumento(opcoes.documento || 'TODOS')
    setFiltroStatusEmbarque(opcoes.statusEmbarque || 'TODOS')
    setFiltroPagamento(opcoes.pagamento || 'TODOS')
    setFiltroArquivamento(opcoes.arquivamento || 'ATIVAS')
    setPacoteAbertoId(null)
    setFaturasSelecionadasLote([])

    setTimeout(() => {
      document.getElementById('tabela_faturas')?.scrollIntoView({ behavior: 'smooth' })
    }, 50)
  }


// HC_INTEGRIDADE_DOCUMENTOS_V1: conferencia assistida de anexos manuais.
// Nao interpreta automaticamente o conteudo: exige verificacao do operador.
function conferirDocumentoManualHC(
  arquivo: File,
  awbEsperado: string,
  valorFinanceiroEsperado: number | null,
  validarValor: boolean
) {
  const awb = normalizarAwb(awbEsperado)
  if (!awb) {
    alert('Anexo bloqueado: o embarque nao possui AWB valido.')
    return false
  }

  const nomeNormalizado = normalizarAwb(arquivo.name)
  const outroEmbarque = embarques.find((e) => {
    const awbOutro = normalizarAwb(e.awb)
    return awbOutro && awbOutro !== awb && awbOutro.length >= 8 && nomeNormalizado.includes(awbOutro)
  })
  if (outroEmbarque) {
    alert(`ANEXO BLOQUEADO: o nome do arquivo menciona outro AWB (${outroEmbarque.awb}). Destino selecionado: ${awbEsperado}.`)
    return false
  }

  const urlTemporaria = URL.createObjectURL(arquivo)
  const abaVerificacao = window.open(urlTemporaria, '_blank')
  if (!abaVerificacao) {
    URL.revokeObjectURL(urlTemporaria)
    alert('A visualizacao do arquivo foi bloqueada pelo navegador. Autorize pop-ups e tente novamente. Nenhum arquivo foi anexado.')
    return false
  }
  // Tempo suficiente para leitura na nova aba. Nenhuma modificacao no banco nesta etapa.
  window.setTimeout(() => URL.revokeObjectURL(urlTemporaria), 300000)

  const informado = window.prompt(
    `CONFERENCIA OBRIGATORIA DE DOCUMENTO\n\n` +
    `Destino selecionado: ${awbEsperado}\nArquivo: ${arquivo.name}\n\n` +
    'Confira visualmente o documento aberto na nova aba.\n' +
    'Digite o AWB/HAWB QUE ESTA IMPRESSO NO DOCUMENTO (nao copie sem conferir):',
    ''
  )
  if (informado === null) return false
  if (normalizarAwb(informado) !== awb) {
    alert(`ANEXO BLOQUEADO: AWB/HAWB informado (${informado}) diferente do destino (${awbEsperado}).`)
    return false
  }

  if (validarValor) {
    const valorTexto = window.prompt(
      `Digite o TOTAL EM R$ QUE ESTA IMPRESSO NO PDF.\n` +
      `Valor no financeiro: ${valorFinanceiroEsperado && valorFinanceiroEsperado > 0 ? moeda(valorFinanceiroEsperado) : 'nao encontrado'}.\n` +
      'Use virgula para centavos:',
      ''
    )
    if (valorTexto === null || !/[0-9]/.test(valorTexto)) return false
    const valorPdf = numero(valorTexto)
    if (!Number.isFinite(valorPdf) || valorPdf <= 0) {
      alert('Valor invalido. Documento nao anexado.')
      return false
    }
    if (valorFinanceiroEsperado && valorFinanceiroEsperado > 0 && Math.abs(valorPdf - valorFinanceiroEsperado) > 0.01) {
      alert(`ANEXO BLOQUEADO: PDF ${moeda(valorPdf)}; financeiro ${moeda(valorFinanceiroEsperado)}. Concilie primeiro o processo.`)
      return false
    }
    if (!valorFinanceiroEsperado || valorFinanceiroEsperado <= 0) {
      const continuar = window.confirm(
        `Nao foi localizado valor financeiro confiavel para o AWB ${awbEsperado}.\n` +
        `Total conferido no PDF: ${moeda(valorPdf)}.\n\n` +
        'ATENCAO: esta operacao so vincula o documento e nao registra recebimento.\n' +
        'Confirma que o AWB e o valor foram conferidos manualmente?'
      )
      if (!continuar) return false
    }
  }
  return true
}

  async function salvarFatura() {
    if (!embarqueSelecionado) return alert('Selecione um embarque.')

    const faturaExistente = faturaDoEmbarque(embarqueSelecionado.id)

    if (!faturaExistente && !arquivoPdf) {
      return alert('Selecione o PDF da fatura.')
    }

    if (arquivoPdf && arquivoPdf.type !== 'application/pdf') {
      return alert('O arquivo precisa ser um PDF.')
    }

    if (arquivoPdf) {
      const financeiro = financeiroDoEmbarque(embarqueSelecionado)
      if (!conferirDocumentoManualHC(
        arquivoPdf, embarqueSelecionado.awb, financeiro ? valorFinanceiro(financeiro) : null, true
      )) return
    }

    setSalvando(true)

    let urlPdf = faturaExistente?.arquivo_pdf || null

    if (arquivoPdf) {
      const nomeArquivo = `${embarqueSelecionado.id}/${Date.now()}-${arquivoPdf.name.replaceAll(' ', '-')}`

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(nomeArquivo, arquivoPdf, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) {
        setSalvando(false)
        alert(erroUpload.message)
        return
      }

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)
      urlPdf = urlData.publicUrl

      // HC_INTEGRIDADE_DOCUMENTOS_V1: preservar a versao anterior ate a nova
      // referencia ser persistida. Nao remover automaticamente o PDF do Storage.
    }

    const payload = {
      embarque_id: embarqueSelecionado.id,
      usuario_id: embarqueSelecionado.usuario_id || null,
      numero_fatura: numeroFatura || null,
      arquivo_pdf: urlPdf,
      visivel_cliente: visivelCliente,
      observacoes: observacoes || null,
    }

    if (faturaExistente) {
      const { error } = await supabase
        .from('faturas')
        .update(payload)
        .eq('id', faturaExistente.id)

      if (error) {
        setSalvando(false)
        alert(error.message)
        return
      }

      alert('Fatura atualizada com sucesso.')
    } else {
      const { error } = await supabase.from('faturas').insert([payload])

      if (error) {
        setSalvando(false)
        alert(error.message)
        return
      }

      alert('Fatura anexada com sucesso.')
    }

    setSalvando(false)
    limparFormulario()
    carregar()
  }

  async function removerFatura(embarque: Embarque) {
    const fatura = faturaDoEmbarque(embarque.id)

    if (!fatura) return alert('Fatura não encontrada.')

    const confirmar = confirm(`Deseja remover a fatura do AWB ${embarque.awb}?`)
    if (!confirmar) return

    setRemovendoFatura(embarque.id)

    const caminhoFatura = extrairCaminhoStorage(fatura.arquivo_pdf)
    const caminhoRecibo = extrairCaminhoStorage(fatura.recibo_pdf)
    const arquivosParaRemover = [caminhoFatura, caminhoRecibo].filter(Boolean) as string[]

    if (arquivosParaRemover.length > 0) {
      await supabase.storage.from('faturas').remove(arquivosParaRemover)
    }

    const { error } = await supabase.from('faturas').delete().eq('id', fatura.id)

    setRemovendoFatura(null)

    if (error) {
      alert(error.message)
      return
    }

    alert('Fatura removida com sucesso.')
    carregar()
  }

  async function anexarRecibo(embarque: Embarque, arquivo: File | null) {
    if (!arquivo) return
    if (arquivo.type !== 'application/pdf') return alert('O recibo precisa ser um PDF.')

    const fatura = faturaDoEmbarque(embarque.id)
    if (!fatura) return alert('Cadastre a fatura antes de anexar o recibo.')
    if (!conferirDocumentoManualHC(arquivo, embarque.awb, null, false)) return

    setEnviandoRecibo(embarque.id)

    const nomeArquivo = `recibos/${fatura.id}/${Date.now()}-${arquivo.name.replaceAll(' ', '-')}`

    const { error: erroUpload } = await supabase.storage
      .from('faturas')
      .upload(nomeArquivo, arquivo, {
        cacheControl: '3600',
        upsert: true,
        contentType: 'application/pdf',
      })

    if (erroUpload) {
      setEnviandoRecibo(null)
      alert(erroUpload.message)
      return
    }

    const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)

    // HC_INTEGRIDADE_DOCUMENTOS_V1: preservar recibo antigo no Storage.
    const { error } = await supabase
      .from('faturas')
      .update({
        recibo_pdf: urlData.publicUrl,
        recibo_nome: arquivo.name,
      })
      .eq('id', fatura.id)

    setEnviandoRecibo(null)

    if (error) {
      alert(error.message)
      return
    }

    alert('Recibo anexado com sucesso.')
    carregar()
  }


  function valorPadraoRecibo(embarque: Embarque) {
    const fatura = faturaDoEmbarque(embarque.id)
    const financeiro = financeiroDoEmbarque(embarque)

    return (
      numero(fatura?.valor_pago) ||
      numero(fatura?.valor_total) ||
      valorFinanceiro(financeiro) ||
      numero(embarque.valor_fechado) ||
      numero(embarque.valor_cobrado_cliente) ||
      numero(embarque.valor_venda)
    )
  }

  function documentoEhFaturaComplementar(documento: any) {
    const base = normalizarTexto(
      String(documento?.tipo || '') +
        ' ' +
        String(documento?.nome || '') +
        ' ' +
        String(documento?.tipo_fatura || '')
    )

    if (!documento?.url) return false
    if (base.includes('RECIBO')) return false
    if (base.includes('BOLETO')) return false

    return (
      base.includes('COMPLEMENTAR') ||
      base.includes('IMPOSTOS') ||
      base.includes('FATURA_EXTRA')
    )
  }

  function documentoEhBoleto(documento: any) {
    const base = normalizarTexto(
      String(documento?.tipo || '') +
        ' ' +
        String(documento?.nome || '') +
        ' ' +
        String(documento?.tipo_fatura || '')
    )

    return !!documento?.url && base.includes('BOLETO')
  }

  function boletoAssociadoAoDocumento(
    embarque: Embarque,
    faturaPrincipal: Fatura | null | undefined,
    documento: any
  ) {
    const boletos = documentosPacoteAdmin(embarque, faturaPrincipal).filter(
      documentoEhBoleto
    )

    if (boletos.length === 0) return null

    const baseDocumento = normalizarTexto(
      `${documento?.tipo || ''} ${documento?.nome || ''} ${documento?.tipo_fatura || ''}`
    )

    const pontuar = (boleto: any) => {
      const baseBoleto = normalizarTexto(
        `${boleto?.tipo || ''} ${boleto?.nome || ''}`
      )

      let pontos = 0

      if (baseDocumento.includes('IMPOSTOS') && baseBoleto.includes('IMPOSTOS')) {
        pontos += 100
      }

      if (
        baseDocumento.includes('COMPLEMENTAR') &&
        baseBoleto.includes('COMPLEMENTAR')
      ) {
        pontos += 80
      }

      if (baseDocumento.includes('DOC') && baseBoleto.includes('DOC')) {
        pontos += 30
      }

      if (baseDocumento.includes('DTA') && baseBoleto.includes('DTA')) {
        pontos += 30
      }

      return pontos
    }

    const ordenados = boletos
      .map((boleto: any) => ({ boleto, pontos: pontuar(boleto) }))
      .sort((a: any, b: any) => b.pontos - a.pontos)

    if (ordenados[0]?.pontos > 0) return ordenados[0].boleto
    if (boletos.length === 1) return boletos[0]

    return null
  }

  function tipoReciboComplementarDocumento(documento: any) {
    return 'RECIBO_COMPLEMENTAR__' + String(documento?.id || '').trim()
  }

  function reciboComplementarDoDocumento(documento: any) {
    if (!documento?.id) return null

    const tipoRecibo = tipoReciboComplementarDocumento(documento)

    return (
      arquivosFaturas.find(
        (arquivo: any) => String(arquivo?.tipo || '') === tipoRecibo
      ) || null
    )
  }

  function abrirEmissaoReciboComplementar(
    embarque: Embarque,
    documento: any
  ) {
    const faturaPrincipal = faturaDoEmbarque(embarque.id)

    if (!faturaPrincipal?.id) {
      alert('Não encontrei a fatura principal vinculada a este AWB.')
      return
    }

    if (!documentoEhFaturaComplementar(documento)) {
      alert('O documento selecionado não é uma fatura complementar.')
      return
    }

    if (!documento?.url) {
      alert('A fatura complementar não possui um PDF disponível.')
      return
    }

    setAbaAtiva('RECIBO')
    setBuscaRecibo(String(embarque.awb || ''))

    const clienteFiscalRecibo = localizarClienteFaturamentoParaRecibo(
      embarque,
      faturaPrincipal
    )

    const valorDocumento = numero(documento?.valor_total)

    setReciboSelecionado(embarque)
    setReciboComplementarSelecionado(documento)
    setReciboClienteId(clienteFiscalRecibo?.id || '')

    setBuscaClienteRecibo(
      clienteFiscalRecibo?.nome_empresa ||
        clienteFiscalRecibo?.razao_social ||
        ''
    )

    setDataRecebimentoRecibo(new Date().toISOString().slice(0, 10))

    setValorRecebidoRecibo(
      valorDocumento > 0
        ? formatarNumeroInput(valorDocumento)
        : ''
    )

    setFormaRecebimentoRecibo('PIX / Transferência bancária')

    setObservacoesRecibo(
      'Recebimento referente a ' +
        String(
          documento?.nome ||
            documento?.tipo ||
            'fatura complementar'
        )
    )

    setTimeout(() => {
      document
        .getElementById('form_recibo')
        ?.scrollIntoView({ behavior: 'smooth' })
    }, 200)
  }

  // HC_BANCO_RECIBO_V1
  // HC_CONTAS_RECIBO_APOS_SESSAO_V1: espera a sessão (RLS devolve lista vazia sem login restaurado)
  // e tenta de novo quando o formulário de recibo é aberto com a lista vazia.
  async function carregarContasBancariasRecibo() {
    await supabase.auth.getSession()
    const { data, error } = await supabase
      .from('financeiro_contas_bancarias')
      .select('id, banco, nome_conta')
      .eq('ativo', true)
      .order('banco', { ascending: true })
    if (error) console.warn('Contas bancárias indisponíveis para o recibo:', error.message)
    const contas = (data as any[]) || []
    // HC_BANCOS_RECIBO_FALLBACK_V1: sem contas cadastradas/visíveis, usa os bancos da HC (mesma lista
    // das faturas DHL/FedEx). Esses ids não são uuid: o banco vai só no histórico, sem conta_bancaria_id.
    setErroContasRecibo(error ? error.message : contas.length === 0 ? 'nenhuma conta ativa em financeiro_contas_bancarias' : '')
    setContasBancariasRecibo(contas.length > 0 ? contas : BANCOS_RECIBO_PADRAO)
  }

  useEffect(() => {
    void carregarContasBancariasRecibo()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_IN' || evento === 'INITIAL_SESSION' || evento === 'TOKEN_REFRESHED') void carregarContasBancariasRecibo()
    })
    return () => subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if ((contasBancariasRecibo.length === 0 || erroContasRecibo) && (reciboSelecionado || reciboAgenteSelecionado)) void carregarContasBancariasRecibo()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reciboSelecionado, reciboAgenteSelecionado])

  function rotuloContaRecibo(conta: any) {
    return [conta?.banco, conta?.nome_conta].filter(Boolean).join(' · ') || 'Conta sem nome'
  }

  function contaReciboPorId(id: string) {
    return contasBancariasRecibo.find((conta) => String(conta.id) === String(id)) || null
  }

  // Grava conta_bancaria_id; se a coluna ainda não existir no banco, salva sem ela e avisa.
  async function gravarFinanceiroComConta(operacao: (payload: any) => any, payload: any) {
    const resultado = await operacao(payload)
    if (resultado?.error && String(resultado.error.message || '').includes('conta_bancaria_id')) {
      const { conta_bancaria_id, ...semConta } = payload
      alert('Aviso: o banco do recibo não foi gravado porque falta rodar no Supabase o SQL da coluna conta_bancaria_id. O restante foi salvo.')
      return operacao(semConta)
    }
    return resultado
  }

  function abrirEmissaoRecibo(embarque: Embarque) {
    if (faturaLoteDoEmbarque(faturas, embarque.id)) { setAbaAtiva('LOTE_COURIER'); return }
    const fatura = faturaDoEmbarque(embarque.id)

    if (!fatura?.arquivo_pdf) {
      alert('Cadastre ou emita a fatura antes de emitir o recibo.')
      return
    }

    const financeiro = financeiroDoEmbarque(embarque)
    const dataRecebimento =
      normalizarData(recebimentoFinanceiro(financeiro)) ||
      normalizarData(fatura.data_pagamento) ||
      new Date().toISOString().slice(0, 10)

    const clienteFiscalRecibo = localizarClienteFaturamentoParaRecibo(embarque, fatura)

    setReciboComplementarSelecionado(null)
    setReciboSelecionado(embarque)
    setReciboClienteId(clienteFiscalRecibo?.id || '')

    // Importante: se não achou o cliente automaticamente, deixa a busca vazia
    // para o select mostrar todos os Clientes Faturamento, igual ao emissor de fatura.
    setBuscaClienteRecibo(
      clienteFiscalRecibo?.nome_empresa ||
        clienteFiscalRecibo?.razao_social ||
        ''
    )

    setDataRecebimentoRecibo(dataRecebimento)
    setValorRecebidoRecibo(formatarNumeroInput(valorPadraoRecibo(embarque)))
    setFormaRecebimentoRecibo('PIX / Transferência bancária')
    setObservacoesRecibo('')
    setReciboContaBancariaId(String((financeiro as any)?.conta_bancaria_id || '')) // HC_BANCO_RECIBO_V1

    setTimeout(() => {
      document.getElementById('form_recibo')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  function limparRecibo() {
    setReciboSelecionado(null)
    setReciboComplementarSelecionado(null)
    setDataRecebimentoRecibo('')
    setValorRecebidoRecibo('')
    setFormaRecebimentoRecibo('PIX / Transferência bancária')
    setObservacoesRecibo('')
    setBuscaClienteRecibo('')
    setReciboClienteId('')
  }

  async function salvarFinanceiroDoRecibo(embarque: Embarque, fatura: Fatura, urlRecibo: string) {
    const financeiroAtual = financeiroDoEmbarque(embarque)
    const valorPago = numero(valorRecebidoRecibo)
    const dataRecebimento = normalizarData(dataRecebimentoRecibo)
    const dadosClienteRecibo = dadosClienteFiscalRecibo(fatura, embarque)

    if (!dataRecebimento) {
      throw new Error('Informe uma data de recebimento válida.')
    }

    const ehFaturaImpostos = emissorTipoFatura === 'IMPOSTOS'
    const valorAnteriorCobranca = numero(financeiroAtual?.valor_cobranca)
    const valorAnteriorDocDta = numero(financeiroAtual?.doc_dta)

    const totalClienteEmissorBRL = numero(totaisEmissor.totalBRL)
    const valorCompraFinanceiroFinal = numero(financeiroAtual?.valor_compra)
    const numeroFaturaFinanceiro = ehFaturaImpostos && financeiroAtual?.fatura
      ? [financeiroAtual.fatura, emissorNumeroFatura].filter(Boolean).join(' + ')
      : emissorNumeroFatura || null

    const observacaoTipoFatura = ehFaturaImpostos
      ? `Fatura complementar de impostos/DOC/DTA lançada em ${dataBR(new Date().toISOString())}: ${moeda(totaisEmissor.totalBRL)}.`
      : 'Fatura principal de frete/serviços emitida pelo HC Connect.'

    const payloadBase: any = {
      cliente:
        financeiroAtual?.cliente ||
        dadosClienteRecibo.nome ||
        embarque.cliente_final ||
        embarque.importador ||
        null,
      awb: embarque.awb || null,
      fatura: fatura.numero_fatura || null,
      despachante: financeiroAtual?.despachante || null,
      transportadora: embarque.transportadora || financeiroAtual?.transportadora || null,
      servico: embarque.servico || financeiroAtual?.servico || null,
      valor_cobranca: valorPago || valorFinanceiro(financeiroAtual) || numero(fatura.valor_total),
      vencimento_cobranca: normalizarData(fatura.vencimento) || normalizarData(vencimentoFinanceiro(financeiroAtual)) || null,
      recebimento: dataRecebimento,
      mes: normalizarData(fatura.vencimento)?.slice(0, 7) || financeiroAtual?.mes || dataRecebimento.slice(0, 7),
      mes_profit: dataRecebimento.slice(0, 7),
      observacoes: [
        financeiroAtual?.observacoes || '',
        `Recibo emitido pelo HC Connect em ${dataBR(new Date().toISOString())}.`,
        `Recebimento em ${dataBR(dataRecebimento)}.`,
        `Valor recebido: ${moeda(valorPago)}.`,
        `Forma: ${formaRecebimentoRecibo || '-'}.`,
        reciboContaBancariaId ? `Banco: ${rotuloContaRecibo(contaReciboPorId(reciboContaBancariaId))}.` : '',
        `Recibo: ${urlRecibo}.`,
        observacoesRecibo ? `Obs recibo: ${observacoesRecibo}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
    }
    if (contaReciboEhUuid(reciboContaBancariaId)) payloadBase.conta_bancaria_id = reciboContaBancariaId // HC_BANCO_RECIBO_V1

    if (financeiroAtual?.id) {
      const { error } = await gravarFinanceiroComConta(
        (dados) => supabase.from('financeiro_embarques').update(dados).eq('id', financeiroAtual.id),
        payloadBase
      )

      if (error) throw new Error(`Recibo salvo, mas houve erro ao atualizar Processos Faturados: ${error.message}`)
      const { data: { user: usuarioRecibo } } = await supabase.auth.getUser()
      await liberarRepasseParceiroAposRecibo(supabase, financeiroAtual.id, usuarioRecibo?.id || null)
      return
    }

    const payloadComEmbarqueId = {
      ...payloadBase,
      embarque_id: embarque.id,
      doc_dta: 0,
      debito_terceiro: 0,
      valor_compra: 0,
    }

    const { error } = await gravarFinanceiroComConta(
      (dados) => supabase.from('financeiro_embarques').insert([dados]),
      payloadComEmbarqueId
    )

    if (error) {
      const erroColunaEmbarque = String(error.message || '').toLowerCase().includes('embarque_id')

      if (erroColunaEmbarque) {
        const { embarque_id, ...payloadSemEmbarqueId } = payloadComEmbarqueId
        const { error: erroSemEmbarque } = await supabase.from('financeiro_embarques').insert([payloadSemEmbarqueId])
        if (erroSemEmbarque) throw new Error(`Recibo salvo, mas houve erro ao lançar em Processos Faturados: ${erroSemEmbarque.message}`)
        return
      }

      throw new Error(`Recibo salvo, mas houve erro ao lançar em Processos Faturados: ${error.message}`)
    }
  }

  async function gerarPdfReciboHC() {
    if (!reciboSelecionado) return alert('Selecione uma fatura para emitir o recibo.')
    if (!dataRecebimentoRecibo) return alert('Informe a data do recebimento.')

    const fatura = faturaDoEmbarque(reciboSelecionado.id)
    const documentoComplementar = reciboComplementarSelecionado
    const ehReciboComplementar = !!documentoComplementar

    if (!fatura?.arquivo_pdf) {
      return alert('Fatura principal não encontrada para este AWB.')
    }

    if (!reciboContaBancariaId) {
      return alert((contasBancariasRecibo.length === 0 ? "Nenhuma conta bancária ativa foi carregada. Cadastre a conta em Painel financeiro > Caixa & Fundo e recarregue a página." : "Informe o banco que recebeu o valor.")) // HC_BANCO_RECIBO_OBRIGATORIO_V1
    }

    if (ehReciboComplementar && !documentoComplementar?.url) {
      return alert('Fatura complementar não encontrada ou sem PDF.')
    }

    const valorPago = numero(valorRecebidoRecibo)
    if (valorPago <= 0) return alert('Informe o valor recebido.')

    if (!clienteFaturamentoReciboSelecionado()) {
      return alert('Selecione o cliente fiscal cadastrado antes de emitir o recibo.')
    }

    const abaPdf = reservarAbaPdfHC() // HC_PDF_AUTOABRIR_V1
    setEmitindoRecibo(true)

    try {
      const jsPDFModule = await import('jspdf')
      const jsPDF = (jsPDFModule as any).jsPDF || (jsPDFModule as any).default

      if (!jsPDF) {
        throw new Error('Biblioteca de PDF não carregou corretamente. Rode npm install jspdf e publique novamente.')
      }

      const logoBase64 = await carregarImagemBase64Pdf(['/HC-CONSULTORIA-TRANSPARENTE.png', '/logo.png', '/logo-hc.png', '/hc-logo.png', '/icon-512.png', '/icon-192.png'])
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' }) as any
      const margem = 44
      const larguraPagina = pdf.internal.pageSize.getWidth()
      const dataRecebimento = normalizarData(dataRecebimentoRecibo) || dataRecebimentoRecibo
      const dadosCliente = dadosClienteFiscalRecibo(fatura, reciboSelecionado)

      const referenciaFaturaRecibo = ehReciboComplementar
        ? String(
            documentoComplementar?.nome ||
              documentoComplementar?.tipo ||
              'Fatura complementar'
          ).trim()
        : String(fatura.numero_fatura || '-').trim()

      pdf.setDrawColor(25, 25, 25)
      pdf.setLineWidth(1)

      if (logoBase64) {
        try {
          const formatoLogo = logoBase64.includes('image/jpeg') || logoBase64.includes('image/jpg')
            ? 'JPEG'
            : logoBase64.includes('image/webp')
              ? 'WEBP'
              : 'PNG'

          const dimensoesLogo = await obterDimensoesImagemBase64(logoBase64)
          const logoAjustada = encaixarImagemSemDistorcer(
            dimensoesLogo?.width || 86,
            dimensoesLogo?.height || 58,
            86,
            58
          )

          pdf.addImage(
            logoBase64,
            formatoLogo,
            larguraPagina - margem - logoAjustada.width,
            36 + (58 - logoAjustada.height) / 2,
            logoAjustada.width,
            logoAjustada.height
          )
        } catch (error) {
          console.log('Logo não pôde ser inserida no recibo:', error)
        }
      }

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(18)
      pdf.text(
        ehReciboComplementar
          ? 'RECIBO COMPLEMENTAR DE PAGAMENTO'
          : 'RECIBO DE PAGAMENTO',
        margem,
        54
      )

      pdf.setFontSize(9)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', margem, 82)
      pdf.setFont('helvetica', 'normal')
      pdf.text('CNPJ 41.456.630/0001-52', margem, 96)
      pdf.text('RUA DOS COMANCHES Nº 131 - BELO HORIZONTE/MG - CEP 31530250', margem, 110)
      pdf.text('E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', margem, 124)

      pdf.setDrawColor(0, 0, 0)
      pdf.line(margem, 146, larguraPagina - margem, 146)

      const caixaDadosY = 166
      const caixaDadosAltura = 126
      const caixaDadosLargura = larguraPagina - margem * 2
      const colunaEsquerdaX = margem + 12
      const colunaDireitaX = margem + 320
      const larguraColunaEsquerda = 275
      const larguraColunaDireita = caixaDadosLargura - 340

      pdf.setFillColor(238, 242, 255)
      pdf.rect(margem, caixaDadosY, caixaDadosLargura, caixaDadosAltura, 'FD')

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8.5)

      pdf.text('Recebemos de:', colunaEsquerdaX, caixaDadosY + 24)
      pdf.text('CNPJ / CPF:', colunaDireitaX, caixaDadosY + 24)

      pdf.text('Referente à fatura:', colunaEsquerdaX, caixaDadosY + 68)
      pdf.text('AWB / HAWB:', colunaDireitaX, caixaDadosY + 68)

      pdf.text('Data do recebimento:', colunaEsquerdaX, caixaDadosY + 104)

      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9)

      pdf.text(
        pdf.splitTextToSize(dadosCliente.nome || '-', larguraColunaEsquerda),
        colunaEsquerdaX,
        caixaDadosY + 39
      )

      pdf.text(
        pdf.splitTextToSize(dadosCliente.documento || '-', larguraColunaDireita),
        colunaDireitaX,
        caixaDadosY + 39
      )

      pdf.text(
        pdf.splitTextToSize(referenciaFaturaRecibo, larguraColunaEsquerda),
        colunaEsquerdaX,
        caixaDadosY + 83
      )

      pdf.text(
        pdf.splitTextToSize(reciboSelecionado.awb || '-', larguraColunaDireita),
        colunaDireitaX,
        caixaDadosY + 83
      )

      pdf.text(dataBR(dataRecebimento), colunaEsquerdaX, caixaDadosY + 119)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(13)
      pdf.text('Valor recebido:', margem, 330)
      pdf.setFontSize(24)
      pdf.text(moeda(valorPago), margem + 130, 334)

      pdf.setFontSize(10)
      pdf.text('Valor por extenso:', margem, 376)
      pdf.setFont('helvetica', 'normal')
      pdf.text(pdf.splitTextToSize(valorPorExtensoBRL(valorPago), larguraPagina - margem * 2 - 125), margem + 125, 376)

      pdf.setFont('helvetica', 'bold')
      pdf.text('Forma de recebimento:', margem, 420)
      pdf.setFont('helvetica', 'normal')
      pdf.text(formaRecebimentoRecibo || '-', margem + 130, 420)

      pdf.setFont('helvetica', 'bold')
      pdf.text('Descrição:', margem, 456)
      pdf.setFont('helvetica', 'normal')
      pdf.text(
        pdf.splitTextToSize(
          `Recebimento referente à fatura ${fatura.numero_fatura || '-'} vinculada ao AWB ${reciboSelecionado.awb || '-'}.`,
          larguraPagina - margem * 2
        ),
        margem,
        474
      )

      if (observacoesRecibo) {
        pdf.setFont('helvetica', 'bold')
        pdf.text('Observações:', margem, 522)
        pdf.setFont('helvetica', 'normal')
        pdf.text(pdf.splitTextToSize(observacoesRecibo, larguraPagina - margem * 2), margem, 540)
      }

      const yAssinatura = 640
      pdf.setDrawColor(70, 70, 70)
      pdf.setLineWidth(0.4)
      pdf.line(larguraPagina / 2 - 95, yAssinatura, larguraPagina / 2 + 95, yAssinatura)
      pdf.setFont('times', 'italic')
      pdf.setFontSize(11)
      pdf.text('Marcos Paulo Otero', larguraPagina / 2, yAssinatura - 8, { align: 'center' })
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', larguraPagina / 2, yAssinatura + 16, { align: 'center' })
      pdf.text('CNPJ: 41.456.630/0001-52', larguraPagina / 2, yAssinatura + 30, { align: 'center' })

      pdf.setFontSize(7)
      pdf.text(`Recibo emitido pelo HC Connect em ${dataBR(new Date().toISOString())}`, margem, 780)

      const blob = pdf.output('blob') as Blob
      const pastaRecibo = ehReciboComplementar
        ? 'recibos-complementares'
        : 'recibos'

      const identificadorRecibo = String(
        referenciaFaturaRecibo ||
          fatura.numero_fatura ||
          reciboSelecionado.awb ||
          'hc'
      ).replace(/[^A-Z0-9_-]/gi, '-')

      const nomeArquivo =
        pastaRecibo +
        '/' +
        fatura.id +
        '/' +
        Date.now() +
        '-' +
        (ehReciboComplementar
          ? 'recibo-complementar-'
          : 'recibo-') +
        identificadorRecibo +
        '.pdf'

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(nomeArquivo, blob, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) throw new Error(erroUpload.message)

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)
      const urlRecibo = urlData.publicUrl

      if (!mostrarPdfNaAbaHC(abaPdf, urlRecibo)) {
        alert('Recibo salvo, mas o navegador bloqueou a abertura automatica. Autorize pop-ups ou use Abrir/Recibo na tabela.')
      }

      if (ehReciboComplementar && documentoComplementar) {
        const reciboExistente =
          reciboComplementarDoDocumento(documentoComplementar)

        const caminhoReciboAnterior =
          reciboExistente?.caminho ||
          extrairCaminhoStorage(reciboExistente?.url)

        // HC_INTEGRIDADE_DOCUMENTOS_V1: conservar o recibo complementar anterior.
        const {
          data: { user },
        } = await supabase.auth.getUser()

        const tipoReciboComplementar =
          tipoReciboComplementarDocumento(documentoComplementar)

        const nomeReciboComplementar =
          'Recibo complementar - ' + referenciaFaturaRecibo

        const payloadReciboComplementar: any = {
          fatura_id: fatura.id,
          embarque_id: reciboSelecionado.id,
          usuario_id:
            fatura.usuario_id ||
            reciboSelecionado.usuario_id ||
            null,
          tipo: tipoReciboComplementar,
          nome: nomeReciboComplementar,
          url: urlRecibo,
          caminho: nomeArquivo,
          visivel_cliente: true,
        }

        if (reciboExistente?.id) {
          const { error: erroAtualizacaoRecibo } = await supabase
            .from('fatura_arquivos')
            .update(payloadReciboComplementar)
            .eq('id', reciboExistente.id)

          if (erroAtualizacaoRecibo) {
            throw new Error(
              'Erro ao atualizar recibo complementar: ' +
                erroAtualizacaoRecibo.message
            )
          }
        } else {
          const { error: erroInsercaoRecibo } = await supabase
            .from('fatura_arquivos')
            .insert([
              {
                ...payloadReciboComplementar,
                criado_por: user?.id || null,
              },
            ])

          if (erroInsercaoRecibo) {
            throw new Error(
              'Erro ao salvar recibo complementar: ' +
                erroInsercaoRecibo.message
            )
          }
        }

        /*
          O valor da fatura complementar já foi somado quando ela foi
          emitida. Aqui registramos somente o histórico do recebimento,
          sem aumentar novamente valor_cobranca, DOC/DTA ou Profit.
        */
        const financeiroAtual =
          financeiroDoEmbarque(reciboSelecionado)

        if (financeiroAtual?.id) {
          const observacoesFinanceiro = [
            financeiroAtual.observacoes || '',
            'Recibo complementar emitido em ' +
              dataBR(new Date().toISOString()) +
              '.',
            'Documento: ' + referenciaFaturaRecibo + '.',
            'Recebimento em ' +
              dataBR(dataRecebimento) +
              '.',
            'Valor recebido: ' + moeda(valorPago) + '.',
            'Forma: ' +
              (formaRecebimentoRecibo || '-') +
              '.',
            'Recibo complementar: ' + urlRecibo + '.',
            observacoesRecibo
              ? 'Obs recibo complementar: ' +
                observacoesRecibo
              : '',
          ]
            .filter(Boolean)
            .join(' | ')

          const { error: erroHistoricoFinanceiro } = await supabase
            .from('financeiro_embarques')
            .update({
              observacoes: observacoesFinanceiro,
            })
            .eq('id', financeiroAtual.id)

          if (erroHistoricoFinanceiro) {
            throw new Error(
              'Recibo complementar salvo, mas houve erro ao registrar o histórico financeiro: ' +
                erroHistoricoFinanceiro.message
            )
          }
        }

        await enviarEmailClienteFatura({
          tipo: 'RECIBO_DISPONIVEL',
          fatura,
          embarque: reciboSelecionado,
          mensagem:
            'Recibo complementar disponível no Portal HC Connect.',
          dados: {
            Documento: 'Recibo complementar',
            Referência: referenciaFaturaRecibo,
            Recebimento: dataBR(dataRecebimento),
            Valor: moeda(valorPago),
          },
        })

        alert(
          'Recibo complementar emitido com sucesso.\n\n' +
            'O recibo principal não foi substituído e o valor não foi somado novamente no Financeiro.'
        )

        limparRecibo()
        await carregar()
        return
      }

      // HC_INTEGRIDADE_DOCUMENTOS_V1: nao apagar recibo antigo antes do novo registro.
      const { error: erroFatura } = await supabase
        .from('faturas')
        .update({
          recibo_pdf: urlRecibo,
          recibo_nome: `Recibo ${fatura.numero_fatura || reciboSelecionado.awb || ''}`.trim(),
          data_pagamento: dataRecebimento,
          valor_pago: valorPago,
          recibo_emitido_em: new Date().toISOString(),
          recibo_observacoes: observacoesRecibo || null,
          dados_cliente_faturamento: { ...dadosCliente, idioma_fatura: idiomaFatura },
          status_pagamento: 'PAGO',
          observacao_pagamento: `Recibo emitido em ${dataBR(new Date().toISOString())}. Recebido em ${dataBR(dataRecebimento)}.`,
        })
        .eq('id', fatura.id)

      if (erroFatura) throw new Error(erroFatura.message)

      await salvarFinanceiroDoRecibo(reciboSelecionado, fatura, urlRecibo)

      await enviarEmailClienteFatura({
        tipo: 'RECIBO_DISPONIVEL',
        fatura,
        embarque: reciboSelecionado,
        mensagem: 'Recibo emitido e disponível no Portal HC Connect.',
        dados: {
          Documento: 'Recibo',
          Recebimento: dataBR(dataRecebimento),
          Valor: moeda(valorPago),
        },
      })

      // HC: recibo emitido = processo finalizado e arquivado automaticamente.
      await arquivarFaturamentoFinalizado(fatura, false)

      alert(
        `Recibo emitido com sucesso, pagamento registrado e processo ${reciboSelecionado.awb || '-'} finalizado pela HC.\n\n` +
          'A fatura foi arquivada automaticamente no admin.'
      )

      limparRecibo()
      carregar()
    } catch (error: any) {
      fecharAbaPdfHC(abaPdf)
      console.log(error)
      alert(`Erro ao emitir recibo: ${error.message || error}`)
    } finally {
      setEmitindoRecibo(false)
    }
  }


  async function alternarVisibilidade(fatura: Fatura) {
    const { error } = await supabase
      .from('faturas')
      .update({
        visivel_cliente: !fatura.visivel_cliente,
      })
      .eq('id', fatura.id)

    if (error) {
      alert(error.message)
      return
    }

    carregar()
  }


  async function alternarArquivamentoFatura(fatura: Fatura, arquivar: boolean) {
    const confirmar = confirm(
      arquivar
        ? `Deseja arquivar a fatura ${fatura.numero_fatura || ''} no painel admin?`
        : `Deseja restaurar a fatura ${fatura.numero_fatura || ''} para a lista principal?`
    )

    if (!confirmar) return

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { error } = await supabase
      .from('faturas')
      .update({
        arquivado_admin: arquivar,
        arquivado_admin_em: arquivar ? new Date().toISOString() : null,
        arquivado_admin_por: arquivar ? user?.id || null : null,
      })
      .eq('id', fatura.id)

    if (error) {
      alert(error.message)
      console.error('Erro arquivamento fatura admin:', error)
      return
    }

    alert(arquivar ? 'Fatura arquivada no admin.' : 'Fatura restaurada no admin.')
    carregar()
  }


  function faturamentoEstaFinalizado(fatura?: Fatura | null, financeiro?: FinanceiroProcesso | null) {
    if (!fatura?.arquivo_pdf) return false
    if (!fatura.recibo_pdf) return false

    const pagamento = statusPagamentoExibicao(
      financeiro || null,
      fatura,
      null
    )

    return pagamento.status === 'PAGO'
  }

  async function alternarArquivamentoFaturamento(embarque: Embarque, fatura: Fatura | null | undefined) {
    if (fatura?.id) {
      await alternarArquivamentoFatura(fatura, !fatura.arquivado_admin)
      return
    }

    const confirmar = confirm(
      `Este embarque ainda não tem fatura emitida. Deseja arquivar mesmo assim da aba de faturas?`
    )

    if (!confirmar) return

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      const { error } = await supabase.from('faturas').insert([
        {
          embarque_id: embarque.id,
          arquivo_pdf: null,
          visivel_cliente: false,
          arquivado_admin: true,
          arquivado_admin_em: new Date().toISOString(),
          arquivado_admin_por: user?.id || null,
        },
      ])

      if (error) throw error

      await carregar()
      alert('Embarque sem fatura arquivado na aba de faturas.')
    } catch (error: any) {
      console.error('Erro ao arquivar embarque sem fatura:', error)
      alert(error?.message || 'Erro ao arquivar embarque sem fatura.')
    }
  }

  async function arquivarFaturamentoFinalizado(fatura: Fatura, mostrarAlerta = true) {
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { error } = await supabase
      .from('faturas')
      .update({
        arquivado_admin: true,
        arquivado_admin_em: new Date().toISOString(),
        arquivado_admin_por: user?.id || null,
        observacoes: [fatura.observacoes || '', 'Faturamento finalizado: fatura, recibo e pagamento confirmados.']
          .filter(Boolean)
          .join(' | '),
      })
      .eq('id', fatura.id)

    if (error) {
      alert('Erro ao arquivar faturamento finalizado: ' + error.message)
      return false
    }

    if (mostrarAlerta) {
      alert('Faturamento finalizado e arquivado na aba de faturas.')
    }

    return true
  }

  async function finalizarFaturamentoDaTabela(embarque: Embarque, fatura: Fatura | null | undefined, financeiro: FinanceiroProcesso | null) {
    if (!fatura?.arquivo_pdf) {
      alert('Para finalizar, primeiro é necessário ter a fatura emitida/anexada.')
      return
    }

    if (!fatura.recibo_pdf) {
      alert('Para finalizar, primeiro é necessário emitir/anexar o recibo.')
      return
    }

    if (!faturamentoEstaFinalizado(fatura, financeiro)) {
      alert('Para finalizar, o pagamento precisa estar confirmado em Processos Faturados ou na fatura.')
      return
    }

    const confirmar = confirm(
      `Faturamento finalizado para o AWB ${embarque.awb || '-'}.\n\n` +
        `Fatura: ${fatura.numero_fatura || '-'}\n` +
        `Cliente: ${embarque.cliente_final || embarque.importador || '-'}\n\n` +
        `Deseja arquivar este processo na aba de faturas?`
    )

    if (!confirmar) return

    const arquivou = await arquivarFaturamentoFinalizado(fatura)

    if (arquivou) {
      carregar()
    }
  }


  const emissorEmbarqueSelecionado = useMemo(() => {
    return embarques.find((item) => item.id === emissorEmbarqueId) || null
  }, [embarques, emissorEmbarqueId])

  const emissorClienteSelecionado = useMemo(() => {
    return clientesFaturamento.find((item) => item.id === emissorClienteId) || null
  }, [clientesFaturamento, emissorClienteId])

  const emissorUsuarioSelecionado = useMemo(() => {
    return usuariosPortal.find((item) => item.id === emissorUsuarioId) || null
  }, [usuariosPortal, emissorUsuarioId])

  // HC_PARCEIRO_HISTORICO_FATURAS_V1: sugere apenas parceiros demonstrados no historico da mesma conta/login.
  // Nomes distintos no historico sao ambiguos; nesses casos o usuario escolhe manualmente.
  const emissorParceiroHistorico = useMemo(() => {
    if (!emissorEmbarqueSelecionado) return { sugestao: '', opcoes: [] as string[], origem: '' }

    const awbAtual = normalizarAwb(emissorEmbarqueSelecionado.awb)
    const clienteFiscalAtual = emissorClienteSelecionado
    const identificadoresCliente = [
      clienteFiscalAtual?.nome_empresa,
      clienteFiscalAtual?.razao_social,
      emissorEmbarqueSelecionado.cliente_final,
    ].map(normalizarTexto).filter(Boolean)
    const embarquesConta = embarques.filter((item) => {
      if (item.id === emissorEmbarqueSelecionado.id) return false
      if (emissorUsuarioId && String(item.usuario_id || '') === String(emissorUsuarioId)) return true
      return vinculosEmbarquesClientes.some((vinculo) =>
        vinculo.embarque_id === item.id && vinculo.cliente_id === emissorUsuarioId
      )
    })
    const awbsLogin = new Set(embarquesConta.map((item) => normalizarAwb(item.awb)).filter(Boolean))
    const faturasCliente = faturas.filter((f) =>
      !!emissorClienteId && String(f.cliente_faturamento_id || '') === String(emissorClienteId)
    )
    const awbsClienteFiscal = new Set(faturasCliente.map((f) => {
      const embarque = embarques.find((e) => e.id === f.embarque_id)
      return normalizarAwb(embarque?.awb)
    }).filter(Boolean))

    const existente = financeiros.find((f) =>
      (f.embarque_id && f.embarque_id === emissorEmbarqueSelecionado.id) ||
      (awbAtual && awbsFinanceiro(f).includes(awbAtual))
    )
    const parceiroAtual = String(existente?.despachante || '').trim()
    if (parceiroAtual) return { sugestao: parceiroAtual, opcoes: [parceiroAtual], origem: 'do processo atual' }

    const candidatos = financeiros.filter((item) => {
      const parceiro = String(item.despachante || '').trim()
      if (!parceiro) return false
      const chaves = awbsFinanceiro(item)
      if (awbAtual && chaves.includes(awbAtual)) return false
      if (item.embarque_id && embarquesConta.some((e) => e.id === item.embarque_id)) return true
      if (chaves.some((awb) => awbsLogin.has(awb))) return true
      if (chaves.some((awb) => awbsClienteFiscal.has(awb))) return true
      // Nome fiscal exato, sem correspondencia parcial entre empresas distintas.
      return identificadoresCliente.includes(normalizarTexto(item.cliente))
    })
    const mapa = new Map<string,string>()
    candidatos.forEach((item) => {
      const nome = String(item.despachante || '').trim()
      const chave = normalizarTexto(nome)
      if (chave && !mapa.has(chave)) mapa.set(chave,nome)
    })
    const opcoes = Array.from(mapa.values()).sort((a,b)=>a.localeCompare(b,'pt-BR'))
    return {
      sugestao: opcoes.length === 1 ? opcoes[0] : '',
      opcoes,
      origem: opcoes.length === 1 ? 'do historico do cliente' : '',
    }
  }, [emissorEmbarqueSelecionado, emissorClienteSelecionado, emissorUsuarioId,
      emissorClienteId, embarques, financeiros, faturas, vinculosEmbarquesClientes])

  useEffect(() => {
    if (emissorParceiroEditadoManualmente || !emissorEmbarqueId) return
    setEmissorDespachante(emissorParceiroHistorico.sugestao)
  }, [emissorParceiroHistorico, emissorEmbarqueId, emissorParceiroEditadoManualmente])

  const statusDisponiveisEmissor = useMemo(() => {
    return Array.from(
      new Set(
        embarques
          .map((item) => String(item.status_operacional || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [embarques])

  const embarquesDisponiveisEmissor = useMemo(() => {
    const termo = normalizarTexto(buscaEmissorAwb)
    const termoNumerico = buscaEmissorAwb.replace(/\D/g, '')
    const embarqueSelecionado = embarques.find((item) => item.id === emissorEmbarqueId) || null

    const filtrados = embarques
      .filter((embarque) => {
        if (faturaLoteDoEmbarque(faturas, embarque.id)) return false
        const passaStatus =
          filtroStatusEmissor === 'TODOS' ||
          String(embarque.status_operacional || '') === filtroStatusEmissor

        if (!passaStatus) return false
        if (!termo && !termoNumerico) return true

        const base = normalizarTexto(`
          ${embarque.awb || ''}
          ${embarque.cliente_final || ''}
          ${embarque.importador || ''}
          ${embarque.exportador || ''}
          ${embarque.referencia_cliente || ''}
          ${embarque.referencia_hc || ''}
          ${embarque.transportadora || ''}
          ${embarque.servico || ''}
          ${embarque.status_operacional || ''}
        `)

        const numeros = `
          ${embarque.awb || ''}
          ${embarque.referencia_cliente || ''}
          ${embarque.referencia_hc || ''}
        `.replace(/\D/g, '')

        return (
          (!!termo && base.includes(termo)) ||
          (!!termoNumerico && numeros.includes(termoNumerico))
        )
      })
      .slice(0, 120)

    if (embarqueSelecionado && !filtrados.some((item) => item.id === embarqueSelecionado.id)) {
      return [embarqueSelecionado, ...filtrados.slice(0, 119)]
    }

    return filtrados
  }, [embarques, faturas, buscaEmissorAwb, filtroStatusEmissor, emissorEmbarqueId])

  const clientesFaturamentoEmissor = useMemo(() => {
    const termo = normalizarTexto(buscaClienteEmissor)
    const termoNumerico = buscaClienteEmissor.replace(/\D/g, '')
    const clienteSelecionado = clientesFaturamento.find((item) => item.id === emissorClienteId) || null

    const filtrados = clientesFaturamento
      .filter((cliente) => {
        if (!termo && !termoNumerico) return true

        const base = normalizarTexto(`
          ${cliente.codigo_hc || ''}
          ${cliente.nome_empresa || ''}
          ${cliente.nome_contato || ''}
          ${cliente.cnpj || ''}
          ${cliente.cpf || ''}
          ${cliente.cidade || ''}
          ${cliente.estado || ''}
          ${cliente.email || ''}
          ${cliente.contato || ''}
        `)

        const numeros = `
          ${cliente.cnpj || ''}
          ${cliente.cpf || ''}
          ${cliente.contato || ''}
          ${cliente.codigo_hc || ''}
        `.replace(/\D/g, '')

        return (
          (!!termo && base.includes(termo)) ||
          (!!termoNumerico && numeros.includes(termoNumerico))
        )
      })
      .slice(0, 120)

    if (clienteSelecionado && !filtrados.some((item) => item.id === clienteSelecionado.id)) {
      return [clienteSelecionado, ...filtrados.slice(0, 119)]
    }

    return filtrados
  }, [clientesFaturamento, buscaClienteEmissor, emissorClienteId])

  const usuariosPortalEmissor = useMemo(() => {
    const termo = normalizarTexto(buscaUsuarioEmissor)
    const usuarioSelecionado = usuariosPortal.find((item) => item.id === emissorUsuarioId) || null

    const filtrados = usuariosPortal
      .filter((usuario) => {
        if (!termo) return true

        const base = normalizarTexto(`
          ${usuario.nome || ''}
          ${usuario.email || ''}
          ${usuario.tipo_acesso || ''}
        `)

        return base.includes(termo)
      })
      .slice(0, 120)

    if (usuarioSelecionado && !filtrados.some((item) => item.id === usuarioSelecionado.id)) {
      return [usuarioSelecionado, ...filtrados.slice(0, 119)]
    }

    return filtrados
  }, [usuariosPortal, buscaUsuarioEmissor, emissorUsuarioId])

  function normalizarMoedaItemFatura(
    valor: any,
    fallback: MoedaItemFatura = 'USD'
  ): MoedaItemFatura {
    const moedaNormalizada = normalizarTexto(valor || fallback)

    if (moedaNormalizada === 'BRL' || moedaNormalizada === 'R$') return 'BRL'
    if (moedaNormalizada === 'EUR' || moedaNormalizada === 'EURO') return 'EUR'
    if (moedaNormalizada === 'USD' || moedaNormalizada === 'DOLAR' || moedaNormalizada === 'DOLAR AMERICANO') return 'USD'
    if (moedaNormalizada === 'GBP') return 'GBP'
    if (moedaNormalizada === 'CNY') return 'CNY'
    if (moedaNormalizada === 'HKD') return 'HKD'
    if (!valor || !String(valor).trim()) return fallback
    throw new Error(`Moeda não reconhecida: ${String(valor)}. Corrija o item antes de emitir a fatura.`)
  }

  function taxaBaseMoedaAdicional(codigo: MoedaItemFatura, taxas = emissorTaxasAdicionais) {
    return MOEDAS_ADICIONAIS.includes(codigo as MoedaAdicional)
      ? numero(taxas[codigo as MoedaAdicional]) : 0
  }

  function taxaConversaoItemFatura(
    moedaItem: MoedaItemFatura,
    baseUsd = emissorTaxaConversao,
    baseEur = emissorTaxaBaseEur,
    spreadValor = emissorSpread
  ) {
    if (moedaItem === 'BRL') return 1

    const base = moedaItem === 'EUR' ? numero(baseEur) : moedaItem === 'USD' ? numero(baseUsd) : taxaBaseMoedaAdicional(moedaItem)
    if (base <= 0) return 0

    return base * (1 + numero(spreadValor) / 100)
  }

  function taxaConversaoItemFaturaFormatada(moedaItem: MoedaItemFatura) {
    const taxa = taxaConversaoItemFatura(moedaItem)
    if (taxa <= 0) return '-'

    return taxa.toLocaleString('pt-BR', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    })
  }

  const totaisEmissor = useMemo(() => {
    return itensFatura.reduce(
      (acc, item) => {
        if (!item.selecionado) return acc

        const moedaItem = normalizarMoedaItemFatura(item.moeda)
        const valorOriginal = numero(item.valor_usd)

        if (moedaItem === 'USD') acc.totalUSD += valorOriginal
        if (moedaItem === 'EUR') acc.totalEUR += valorOriginal
        if (moedaItem === 'GBP') acc.totalGBP += valorOriginal
        if (moedaItem === 'CNY') acc.totalCNY += valorOriginal
        if (moedaItem === 'HKD') acc.totalHKD += valorOriginal
        if (moedaItem === 'BRL') acc.totalBRLOriginal += valorOriginal

        acc.totalBRL += numero(item.valor_brl)
        return acc
      },
      {
        totalUSD: 0,
        totalEUR: 0,
        totalGBP: 0,
        totalCNY: 0,
        totalHKD: 0,
        totalBRLOriginal: 0,
        totalBRL: 0,
      }
    )
  }, [itensFatura])

  const agenteClienteSelecionado = useMemo(() => {
    return clientesFaturamento.find((item) => item.id === agenteClienteId) || null
  }, [clientesFaturamento, agenteClienteId])

  const faturasAgenteCarga = useMemo(() => {
    return faturas.filter((item) => String(item.tipo_fatura || '').toUpperCase() === 'AGENTE_CARGA')
  }, [faturas])

  // HC_COMPROVANTES_PAINEL_V1: conta cada fatura uma única vez, independentemente
  // de haver comprovante no campo principal e em anexo complementar.
  const painelComprovantesFaturas = useMemo(() => {
    const embarquesPorId = new Map<string, Embarque>(embarques.map((embarque) => [String(embarque.id), embarque]))
    const anexosPorFatura = new Map<string, FaturaArquivo[]>()

    arquivosFaturas.forEach((arquivo) => {
      if (!arquivo.url || !arquivo.fatura_id) return
      const descricao = `${arquivo.tipo || ''} ${arquivo.nome || ''}`.toUpperCase()
      if (!descricao.includes('COMPROVANTE')) return
      const atuais = anexosPorFatura.get(String(arquivo.fatura_id)) || []
      atuais.push(arquivo)
      anexosPorFatura.set(String(arquivo.fatura_id), atuais)
    })

    // HC_RECIBO_FORMAL_ALERTA_V1: uma fatura formal do mesmo processo pode ter
    // recibo, mas nunca quitamos outra cobrança apenas por AWB coincidente.
    const localizarRecibosFormaisRelacionados = (embarque: Embarque) => {
      const chaves = [embarque.awb, embarque.referencia_cliente, embarque.referencia_hc]
        .map((valor) => normalizarAwb(valor))
        .filter(Boolean)
      const normalizarCliente = (valor: unknown) => normalizarTexto(valor).replace(/[^A-Z0-9]/g, '')
      const clienteEmbarque = normalizarCliente(embarque.cliente_final || embarque.importador)
      if (!chaves.length || !clienteEmbarque) return [] as Fatura[]
      return faturas.filter((item) => {
        if (String(item.tipo_fatura || '').toUpperCase() !== 'AGENTE_CARGA' || !item.recibo_pdf) return false
        const dados = item.dados_cliente_faturamento || {}
        const clienteFormal = normalizarCliente(dados.nome || dados.razao_social || dados.nome_empresa)
        return clienteFormal === clienteEmbarque && (
          (!!item.embarque_id && String(item.embarque_id) === String(embarque.id)) ||
          chaves.includes(normalizarAwb(dados.processo))
        )
      })
    }

    const itens = faturas.flatMap((fatura) => {
      const anexo = anexosPorFatura.get(String(fatura.id))?.[0] || null
      const comprovanteUrl = fatura.comprovante_pagamento || anexo?.url || null
      if (!comprovanteUrl) return []

      const embarque = fatura.embarque_id
        ? embarquesPorId.get(String(fatura.embarque_id)) || null
        : null
      const dados = fatura.dados_cliente_faturamento || {}
      const formal = String(fatura.tipo_fatura || '').toUpperCase() === 'AGENTE_CARGA'
      const processo = String(rotuloAwbsLote(fatura) || embarque?.awb || dados.processo || embarque?.referencia_hc || fatura.numero_fatura || 'Não informado')
      const cliente = String(embarque?.cliente_final || embarque?.importador || dados.nome || dados.razao_social || dados.nome_empresa || 'Cliente não informado')
      const dataComprovante = fatura.comprovante_pagamento
        ? (fatura.data_comprovante || fatura.criado_em)
        : (anexo?.criado_em || fatura.criado_em)
      const rejeitado = String(fatura.status_pagamento || '').toUpperCase().includes('REJEITADO')
      const reciboEmitido = !!fatura.recibo_pdf
      const recibosRelacionados = !formal && !reciboEmitido && embarque
        ? localizarRecibosFormaisRelacionados(embarque)
        : []
      const requerConciliacao = recibosRelacionados.length > 0
      const reciboOutraFatura = recibosRelacionados.length === 1 ? recibosRelacionados[0] : null
      const valorBase = numero(fatura.valor_pago) || numero(fatura.valor_total) ||
        (embarque ? valorFinanceiro(financeiroDoEmbarque(embarque)) : 0)
      const valorFormal = numero(reciboOutraFatura?.valor_total) || numero(reciboOutraFatura?.valor_pago)
      const valorDivergente = requerConciliacao && valorBase > 0 && valorFormal > 0 &&
        Math.abs(valorBase - valorFormal) > 0.01
      // Nunca oferecer emissão duplicada enquanto existir recibo formal a conciliar.
      const podeEmitirRecibo = !requerConciliacao && !!fatura.arquivo_pdf && !rejeitado &&
        (formal || ehFaturaLoteCourier(fatura) || (!!embarque && faturaDoEmbarque(embarque.id)?.id === fatura.id))

      return [{
        fatura, embarque, formal, processo, cliente,
        comprovanteUrl, dataComprovante,
        anexoComprovanteId: fatura.comprovante_pagamento ? null : (anexo?.id || null), // HC_REMOVER_COMPROVANTE_ERRADO_V1
        enviadoPeloCliente: !!fatura.comprovante_pagamento,
        rejeitado, reciboEmitido, podeEmitirRecibo,
        requerConciliacao, reciboOutraFatura, valorBase, valorFormal, valorDivergente,
        quantidadeRecibosFormais: recibosRelacionados.length,
      }]
    }).sort((a, b) => {
      const dataA = new Date(a.dataComprovante || '').getTime() || 0
      const dataB = new Date(b.dataComprovante || '').getTime() || 0
      return dataB - dataA
    })

    return {
      todos: itens,
      pendentes: itens.filter((item) => !item.reciboEmitido && !item.requerConciliacao),
      conciliacao: itens.filter((item) => item.requerConciliacao),
      comRecibo: itens.filter((item) => item.reciboEmitido).length,
      enviadosPeloCliente: itens.filter((item) => item.enviadoPeloCliente).length,
      anexadosAvulsos: itens.filter((item) => !item.enviadoPeloCliente).length,
    }
  }, [faturas, embarques, arquivosFaturas])

  function abrirProcessoDoPainelComprovantes(item: (typeof painelComprovantesFaturas.todos)[number]) {
    if (ehFaturaLoteCourier(item.fatura)) { setAbaAtiva('LOTE_COURIER'); return }
    setAbaAtiva('FATURAS')
    if (item.reciboOutraFatura) {
      setBuscaFormalConsolidada(item.reciboOutraFatura.numero_fatura || item.processo)
      setAbaAtiva('COMPROVANTES')
      setTimeout(() => document.getElementById('historico_faturas_formais')?.scrollIntoView({ behavior: 'smooth' }), 120)
      return
    }
    if (item.embarque) {
      setBusca(item.embarque.awb || item.fatura.numero_fatura || '')
      setFiltroDocumento('TODOS')
      setFiltroStatusEmbarque('TODOS')
      setFiltroPagamento('TODOS')
      setFiltroArquivamento(item.fatura.arquivado_admin ? 'ARQUIVADAS' : 'ATIVAS')
      setPacoteAbertoId(item.embarque.id)
      setTimeout(() => document.getElementById('tabela_faturas')?.scrollIntoView({ behavior: 'smooth' }), 120)
      return
    }
    if (item.formal) {
      setBuscaFormalConsolidada(item.fatura.numero_fatura || item.processo)
      setAbaAtiva('COMPROVANTES')
      setTimeout(() => document.getElementById('historico_faturas_formais')?.scrollIntoView({ behavior: 'smooth' }), 120)
      return
    }
    alert('Esta fatura ainda não possui embarque vinculado. Utilize o PDF do comprovante e o número da fatura para conferir o registro.')
  }

  function emitirReciboDoPainelComprovantes(item: (typeof painelComprovantesFaturas.todos)[number]) {
    if (ehFaturaLoteCourier(item.fatura)) { setAbaAtiva('LOTE_COURIER'); return }
    if (item.rejeitado) return alert('Comprovante rejeitado: confira o documento antes de emitir o recibo.')
    if (!item.podeEmitirRecibo) return alert('Não foi possível identificar um emissor seguro para esta fatura. Abra o processo para conferir o vínculo e os documentos.')
    if (item.formal) {
      abrirReciboFaturaAgente(item.fatura)
      return
    }
    if (item.embarque) {
      setAbaAtiva('FATURAS')
      abrirEmissaoRecibo(item.embarque)
    }
  }

  // HC_REMOVER_COMPROVANTE_ERRADO_V1: remove o comprovante errado pelo fluxo auditado (hc_documentos_exclusoes).
  // Não altera data_pagamento, valor_pago nem o financeiro; a fatura volta a aguardar comprovante.
  async function removerComprovanteDoPainel(item: any) {
    const url = String(item?.comprovanteUrl || '')
    const deFatura = !!item?.fatura?.comprovante_pagamento && item.fatura.comprovante_pagamento === url
    const origem = deFatura ? 'faturas' : 'fatura_arquivos'
    const id = String(deFatura ? item.fatura.id : item?.anexoComprovanteId || '')
    if (!url || !id) return alert('Não foi possível identificar o comprovante. Atualize a tela.')
    if (!confirm('Remover o comprovante da fatura ' + (item.fatura?.numero_fatura || '') + '?\n\n' +
      'Use quando o cliente enviou o arquivo errado. O arquivo será excluído e o cliente poderá enviar o correto.\n' +
      'Data de pagamento, valor pago e financeiro não são alterados.')) return
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Sessão expirada. Faça login novamente.')
      const resposta = await fetch('/api/admin/faturas/remover-documento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ origem, id, url }),
      })
      const resultado = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(resultado.error || 'Falha ao remover o comprovante.')
      alert('Comprovante removido. O cliente já pode enviar o correto.' + (resultado.aviso ? '\n\n' + resultado.aviso : ''))
      await carregar()
    } catch (erro: any) {
      alert(erro?.message || 'Não foi possível remover o comprovante.')
    }
  }

  async function atualizarPainelComprovantes() {
    if (atualizandoPainelComprovantes) return
    setAtualizandoPainelComprovantes(true)
    try {
      await carregar()
    } catch (erro: any) {
      alert('Erro ao atualizar os comprovantes: ' + (erro?.message || erro))
    } finally {
      setAtualizandoPainelComprovantes(false)
    }
  }

  // HC_FATURAS_FORMAL_CONSOLIDADA_V2: inclui faturas sem embarque vinculado.
  const faturasFormaisFiltradas = useMemo(() => {
    const normalizar = (valor: unknown) => String(valor ?? '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    const termo = normalizar(buscaFormalConsolidada)
    if (!termo) return faturasAgenteCarga
    return faturasAgenteCarga.filter((fatura) => {
      const dados = fatura.dados_cliente_faturamento || {}
      return normalizar([
        fatura.numero_fatura,
        dados.processo,
        dados.nome,
        fatura.observacoes,
        fatura.valor_total,
      ].join(' ')).includes(termo)
    })
  }, [faturasAgenteCarga, buscaFormalConsolidada])

  const totaisFaturaAgente = useMemo(() => {
    return itensFaturaAgente.reduce(
      (acc, item) => {
        const valorOriginal = numero(item.valor_original)
        const valorBrl = numero(item.valor_brl)

        if (item.moeda === 'USD') acc.usd += valorOriginal
        if (item.moeda === 'EUR') acc.eur += valorOriginal
        if (item.moeda === 'GBP') acc.gbp += valorOriginal
        if (item.moeda === 'CNY') acc.cny += valorOriginal
        if (item.moeda === 'HKD') acc.hkd += valorOriginal
        if (item.moeda === 'BRL') acc.brlOriginal += valorOriginal
        acc.totalBrl += valorBrl
        return acc
      },
      { usd: 0, eur: 0, gbp: 0, cny: 0, hkd: 0, brlOriginal: 0, totalBrl: 0 }
    )
  }, [itensFaturaAgente])

  function taxaConversaoFinal(ptaxValor = emissorTaxaConversao, spreadValor = emissorSpread) {
    const ptax = numero(ptaxValor)
    const spread = numero(spreadValor)

    if (ptax <= 0) return 0

    return ptax * (1 + spread / 100)
  }

  function taxaConversaoFinalFormatada(ptaxValor = emissorTaxaConversao, spreadValor = emissorSpread) {
    const taxa = taxaConversaoFinal(ptaxValor, spreadValor)
    if (taxa <= 0) return '-'

    return taxa.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
  }

  function gerarNumeroFaturaSugerido(embarque?: Embarque | null) {
    const data = new Date()
    const ano = String(data.getFullYear()).slice(2)
    const mes = String(data.getMonth() + 1).padStart(2, '0')
    const dia = String(data.getDate()).padStart(2, '0')
    const awbFinal = String(embarque?.awb || '').replace(/\D/g, '').slice(-4) || '0000'

    return `HC${ano}${mes}${dia}${awbFinal}`
  }

  function servicosFinanceirosDoEmbarque(lista: any): ServicoFinanceiroEmbarque[] {
    if (!Array.isArray(lista)) return []

    return lista
      .map((item) => ({
        nome: String(item?.nome || item?.descricao || item?.servico || '').trim(),
        valor: item?.valor ?? item?.valor_original ?? item?.valor_usd ?? item?.valor_brl ?? '',
        moeda: item?.moeda ? String(item.moeda).trim().toUpperCase() : null,
      }))
      .filter((item) => item.nome)
  }

  function chaveServicoFatura(nome: any) {
    const base = normalizarTexto(nome)

    if (base.includes('PRESTACAO DE CONTAS') || base === 'VALOR DE COMPRA') return 'valor_compra'
    if (base.includes('AREA REMOTA')) return 'area_remota'
    if (base.includes('MANUSEIO FORMAL')) return 'manuseio_formal'
    if (base.includes('DELIVER FEE DOC') || base.includes('DELIVERY FEE DOC')) return 'delivery_fee_doc'
    if (base.includes('DESCONTO')) return 'desconto'
    if (base.includes('DGR')) return 'dgr'
    if (base.includes('NAO EMPILHAVEL')) return 'tarifa_carga_nao_empilhavel'
    if (base === 'DTA' || base.includes(' DTA')) return 'dta'
    if (base.includes('OUTRAS TAXAS')) return 'outras_taxas'
    if (base.includes('DUE') || base.includes('DRE')) return 'due_dre'
    if (base.includes('FRETE FEDEX')) return 'frete_fedex'
    if (base === 'FRETE' || base.includes('FRETE ')) return 'frete'
    if (base.includes('HANDLING')) return 'handling'
    if (base === 'IMPOSTOS R$' || base.includes('IMPOSTOS R')) return 'impostos_brl'
    if (base.includes('IMPOSTOS')) return 'impostos'
    if (base.includes('DIVERGENCIA DE PESO')) return 'divergencia_peso'
    if (base.includes('OVERSIZE')) return 'oversize_piece'
    if (base.includes('SEGURO')) return 'seguro'
    if (base.includes('ALTA DEMANDA')) return 'taxa_alta_demanda'
    if (base.includes('ENTREGA FORA')) return 'entrega_fora_area'
    if (base.includes('COBERTA NIVEL B')) return 'coberta_nivel_b'

    return ''
  }

  function carregarItensSalvosDoEmbarque(
    embarque: Embarque,
    taxaFinalUsd: number,
    taxaFinalEur = 0
  ) {
    const servicosSalvos = servicosFinanceirosDoEmbarque((embarque as any).servicos_financeiros)

    if (servicosSalvos.length === 0) return false

    const moedaBase = normalizarMoedaItemFatura(
      embarque.moeda_cobranca || embarque.moeda || 'USD'
    )
    const valoresPorServico = new Map<string, ServicoFinanceiroEmbarque>()

    servicosSalvos.forEach((servico) => {
      const chave = chaveServicoFatura(servico.nome)
      if (!chave) return
      valoresPorServico.set(chave, servico)
    })

    setItensFatura(
      itensPadraoFatura().map((item): ItemFaturaServico => {
        const servicoSalvo = valoresPorServico.get(item.id)

        if (!servicoSalvo) {
          return {
            ...item,
            selecionado: false,
            moeda: 'USD' as MoedaItemFatura,
            valor_usd: '',
            valor_brl: '',
            observacao: '',
          }
        }

        let valorOriginal = numero(servicoSalvo.valor)

        // No cadastro do embarque o desconto entra como abatimento.
        // Na fatura ele precisa entrar negativo para manter o total correto.
        if (item.id === 'desconto' && valorOriginal > 0) valorOriginal = valorOriginal * -1

        const moedaItem = normalizarMoedaItemFatura(
          servicoSalvo.moeda,
          moedaBase
        )

        const taxaItem =
          moedaItem === 'BRL'
            ? 1
            : moedaItem === 'EUR'
              ? taxaFinalEur
              : moedaItem === 'USD'
                ? taxaFinalUsd
                : 0 // Aguarda câmbio do novo embarque; nunca usa cotação do embarque anterior.

        const valorBrl =
          moedaItem === 'BRL'
            ? valorOriginal
            : taxaItem > 0
              ? valorOriginal * taxaItem
              : 0

        return {
          ...item,
          selecionado: true,
          moeda: moedaItem,
          // valor_usd mantém o nome legado no state, mas agora representa o valor original.
          valor_usd: valorOriginal ? formatarNumeroInput(valorOriginal) : '',
          valor_brl: valorBrl ? formatarNumeroInput(valorBrl) : '',
          observacao: embarque.transportadora || '',
        }
      }).concat(
        // HC_EDICAO_COMPLETA_FATURA_V1: serviços com nome livre (ex.: PALETIZAÇÃO) entram como linhas extras.
        servicosSalvos
          .filter((servico) => !chaveServicoFatura(servico.nome))
          .map((servico, indice) => {
            const moedaItem = normalizarMoedaItemFatura(servico.moeda, moedaBase)
            const valorOriginal = numero(servico.valor)
            const taxaItem = moedaItem === 'BRL' ? 1 : moedaItem === 'EUR' ? taxaFinalEur : moedaItem === 'USD' ? taxaFinalUsd : 0
            const valorBrl = moedaItem === 'BRL' ? valorOriginal : taxaItem > 0 ? valorOriginal * taxaItem : 0
            return {
              id: 'extra_' + indice,
              descricao: String(servico.nome).trim().toUpperCase(),
              selecionado: true,
              moeda: moedaItem,
              valor_usd: valorOriginal ? formatarNumeroInput(valorOriginal) : '',
              valor_brl: valorBrl ? formatarNumeroInput(valorBrl) : '',
              observacao: embarque.transportadora || '',
            } as ItemFaturaServico
          })
      )
    )

    return true
  }

  // HC_EDICAO_COMPLETA_FATURA_V1: monta a tabela do emissor a partir dos itens gravados na fatura.
  function itensEmissorDaFaturaSalva(lista: any[]): ItemFaturaServico[] {
    const salvos = lista
      .map((item: any) => ({
        descricao: String(item?.descricao || item?.nome || '').trim(),
        moeda: normalizarMoedaItemFatura(item?.moeda || 'USD'),
        valor_original: numero(item?.valor_original ?? item?.valor_usd ?? item?.valor),
        valor_brl: numero(item?.valor_brl),
        observacao: String(item?.observacao || ''),
      }))
      .filter((item) => item.descricao)
    const porChave = new Map<string, (typeof salvos)[number]>()
    const extras: typeof salvos = []
    for (const item of salvos) {
      const chave = chaveServicoFatura(item.descricao)
      if (chave && !porChave.has(chave)) porChave.set(chave, item)
      else extras.push(item)
    }
    const montar = (base: ItemFaturaServico, salvo: (typeof salvos)[number]): ItemFaturaServico => ({
      ...base,
      selecionado: true,
      moeda: salvo.moeda,
      valor_usd: salvo.valor_original ? formatarNumeroInput(salvo.valor_original) : '',
      valor_brl: salvo.valor_brl ? formatarNumeroInput(salvo.valor_brl) : '',
      observacao: salvo.observacao,
    })
    return [
      ...itensPadraoFatura().map((item) => {
        const salvo = porChave.get(item.id)
        return salvo
          ? montar(item, salvo)
          : { ...item, selecionado: false, moeda: 'USD' as MoedaItemFatura, valor_usd: '', valor_brl: '', observacao: '' }
      }),
      ...extras.map((salvo, indice) =>
        montar({ id: 'extra_salvo_' + indice, descricao: salvo.descricao.toUpperCase() } as ItemFaturaServico, salvo)
      ),
    ]
  }

  function abrirEdicaoCompletaFatura(embarque: Embarque, fatura: Fatura) {
    if (!fatura?.id) return alert('Este embarque ainda não tem fatura para editar.')
    if (String((fatura as any).tipo_fatura || '').toUpperCase() === 'IMPOSTOS') {
      return alert('Fatura complementar de impostos não pode ser editada por aqui.')
    }
    if ((fatura as any).recibo_pdf || (fatura as any).data_pagamento) {
      if (!confirm('Esta fatura já tem pagamento/recibo registrado.\n\nEditar vai gerar um novo PDF e atualizar o valor da cobrança no Financeiro (o recibo e a data de pagamento não mudam).\n\nContinuar?')) return
    }

    let itensSalvos: any[] = []
    const bruto: any = (fatura as any).itens_fatura
    if (Array.isArray(bruto)) itensSalvos = bruto
    else if (typeof bruto === 'string') {
      try { const convertido = JSON.parse(bruto); if (Array.isArray(convertido)) itensSalvos = convertido } catch {}
    }

    limparReemissao()
    limparRegeracaoPdf()
    limparFormulario()
    pularCambioAutomaticoRef.current = true
    setAbaAtiva('EMISSOR')
    setBuscaEmissorAwb(String(embarque.awb || embarque.cliente_final || embarque.importador || ''))
    selecionarEmbarqueEmissor(embarque.id, true)
    pularCambioAutomaticoRef.current = false

    if (fatura.cliente_faturamento_id) setEmissorClienteId(String(fatura.cliente_faturamento_id))
    setEmissorUsuarioId(fatura.usuario_id || embarque.usuario_id || '')
    setEmissorVisivelCliente(fatura.visivel_cliente !== false)

    const spread = numero((fatura as any).spread)
    const taxaFinal = numero((fatura as any).taxa_conversao)

    setTimeout(() => {
      setEmissorTipoFatura('FRETE')
      setEmissorNumeroFatura(fatura.numero_fatura || gerarNumeroFaturaSugerido(embarque))
      setEmissorVencimento(normalizarData(fatura.vencimento) || '')
      if (taxaFinal > 0) {
        const base = spread > -100 ? taxaFinal / (1 + spread / 100) : taxaFinal
        setEmissorSpread(String(spread).replace('.', ','))
        setEmissorTaxaConversao(base.toFixed(4).replace('.', ','))
        setEmissorDolarVendaDia(base.toFixed(4).replace('.', ','))
      }
      if (itensSalvos.length > 0) setItensFatura(itensEmissorDaFaturaSalva(itensSalvos))
      setEdicaoCompletaFatura({ id: fatura.id, numero: fatura.numero_fatura || '', taxa: taxaFinal, spread })
      document.getElementById('emissor_fatura')?.scrollIntoView({ behavior: 'smooth' })
    }, 150)
  }

  // HC_EDICAO_COMPLETA_FATURA_V1: adiciona uma linha de serviço com nome livre no emissor.
  function adicionarServicoLivreEmissor() {
    const campo = document.getElementById('novo-servico-emissor') as HTMLInputElement | null
    const nome = String(campo?.value || '').trim().toUpperCase()
    if (!nome) return
    if (itensFatura.some((item) => normalizarTexto(item.descricao) === normalizarTexto(nome))) {
      alert('Este serviço já está na tabela. Marque a linha existente.')
      return
    }
    setItensFatura((atuais) => [
      ...atuais,
      {
        id: 'extra_manual_' + Date.now(),
        descricao: nome,
        selecionado: true,
        moeda: 'USD' as MoedaItemFatura,
        valor_usd: '',
        valor_brl: '',
        observacao: String(emissorEmbarqueSelecionado?.transportadora || ''),
      } as ItemFaturaServico,
    ])
    if (campo) campo.value = ''
  }

  function dataLocalISO(data: Date) {
    const ano = data.getFullYear()
    const mes = String(data.getMonth() + 1).padStart(2, '0')
    const dia = String(data.getDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  function hojeLocalISO() {
    return dataLocalISO(new Date())
  }

  function somarDiasISO(dataISO: string, dias: number) {
    const dataNormalizada = normalizarData(dataISO) || hojeLocalISO()
    const [ano, mes, dia] = dataNormalizada.split('-').map(Number)
    const data = new Date(ano, mes - 1, dia, 12, 0, 0)
    data.setDate(data.getDate() + dias)
    return dataLocalISO(data)
  }

  function ehClienteDorfKetal(cliente?: ClienteFaturamento | null) {
    const nome = normalizarTexto(
      [
        cliente?.nome_empresa,
        cliente?.razao_social,
        cliente?.nome,
        cliente?.cliente,
      ]
        .filter(Boolean)
        .join(' ')
    )

    return nome.includes('DORF') && nome.includes('KETAL')
  }

  function vencimentoPadraoCliente(cliente?: ClienteFaturamento | null) {
    return somarDiasISO(hojeLocalISO(), ehClienteDorfKetal(cliente) ? 21 : 7)
  }

  function dataUltimoDiaMesAnterior(dataBaseISO?: string | null) {
    const base = normalizarData(dataBaseISO) || hojeLocalISO()
    const [ano, mes] = base.split('-').map(Number)
    const ultimoDiaMesAnterior = new Date(ano, mes - 1, 0, 12, 0, 0)

    return dataLocalISO(ultimoDiaMesAnterior)
  }

  function dataBRSimples(dataISO?: string | null) {
    const data = normalizarData(dataISO)
    if (!data) return '-'

    const [ano, mes, dia] = data.split('-')
    return `${dia}/${mes}/${ano}`
  }

  function sugestaoPtaxDhlMesAnterior(dataBaseISO?: string | null) {
    const data = dataUltimoDiaMesAnterior(dataBaseISO)

    return {
      data,
      valor: '',
    }
  }

  function formatarTaxaCambioInputAdicional(valor: any) {
    const numeroValor = Number(valor || 0)
    return numeroValor > 0 ? numeroValor.toLocaleString('pt-BR', { minimumFractionDigits: 6, maximumFractionDigits: 6 }) : ''
  }

  function recalcularItensPorTaxaAdicional(codigo: MoedaAdicional, novaTaxa: string) {
    const formatada = formatarEntradaTaxaBR(novaTaxa, 6)
    setEmissorTaxasAdicionais((anteriores) => ({ ...anteriores, [codigo]: formatada }))
    setEmissorDatasAdicionais((anteriores) => ({ ...anteriores, [codigo]: '' }))
    const taxa = numero(formatada) * (1 + numero(emissorSpread) / 100)
    setItensFatura((atuais) => atuais.map((item) => {
      if (normalizarMoedaItemFatura(item.moeda) !== codigo) return item
      const original = numero(item.valor_usd)
      return { ...item, valor_brl: taxa > 0 && original !== 0 ? formatarNumeroInput(original * taxa) : '' }
    }))
  }

  function formatarTaxaCambioInput(valor: any) {
    const numeroValor = Number(valor || 0)

    if (!numeroValor) return ''

    return numeroValor.toLocaleString('pt-BR', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    })
  }

  function aplicarTaxaCambio(tipo: string, valor: string) {
    setEmissorTipoCambio(tipo)
    recalcularItensPorTaxa(valor)
  }

  async function carregarCambioAutomaticoEmissor(
    tipoPreferencial?: string,
    aplicarAutomaticamente = true,
    dataBasePtax?: string
  ) {
    const tipoFinal = tipoPreferencial || emissorTipoCambio
    const usandoPtaxDhl = tipoFinal === 'PTAX_DHL_MES_ANTERIOR'
    const dataConsultaPtax = normalizarData(dataBasePtax || emissorDataEmbarque) || ''

    if (usandoPtaxDhl && !dataConsultaPtax) {
      setEmissorAvisoCambio(
        'DHL selecionada: informe a Data do embarque. A PTAX será buscada pelo último valor válido do mês anterior ao envio.'
      )
      return ''
    }

    setCarregandoCambioEmissor(true)

    try {
      const endpoint = usandoPtaxDhl
        ? `/api/cambio-bacen?data=${encodeURIComponent(dataConsultaPtax)}`
        : '/api/cambio-bacen'

      const resposta = await fetch(endpoint, {
        cache: 'no-store',
      })

      const retorno = await resposta.json().catch(() => null)

      if (!resposta.ok) {
        throw new Error(retorno?.error || 'Erro ao consultar câmbio.')
      }

      const dolarVenda = formatarTaxaCambioInput(retorno?.dolar_venda_dia?.valor)
      const dataDolarVenda = retorno?.dolar_venda_dia?.data || ''

      const euroVenda = formatarTaxaCambioInput(
        retorno?.euro_venda_dia?.valor
      )

      const dataEuroVenda =
        retorno?.euro_venda_dia?.data || ''

      // Moedas adicionais usam o fechamento venda mais recente, sem alterar a PTAX DHL/USD.
      const recebidas = retorno?.cotacoes_moedas || {}
      const novasTaxas = { ...emissorTaxasAdicionais }
      const novasDatas = { ...emissorDatasAdicionais }
      MOEDAS_ADICIONAIS.forEach((codigo) => {
        const valorCotacao = Number(recebidas[codigo]?.valor || 0)
        if (valorCotacao > 0) {
          novasTaxas[codigo] = formatarTaxaCambioInputAdicional(valorCotacao)
          novasDatas[codigo] = String(recebidas[codigo]?.data || '')
        }
      })
      setEmissorTaxasAdicionais(novasTaxas)
      setEmissorDatasAdicionais(novasDatas)
      setItensFatura((atuais) => atuais.map((item) => {
        const codigo = normalizarMoedaItemFatura(item.moeda)
        if (!MOEDAS_ADICIONAIS.includes(codigo as MoedaAdicional)) return item
        const original = numero(item.valor_usd)
        const base = numero(novasTaxas[codigo as MoedaAdicional])
        const taxa = base * (1 + numero(emissorSpread) / 100)
        return { ...item, valor_brl: base > 0 && original !== 0 ? formatarNumeroInput(original * taxa) : '' }
      }))

      const ptaxDhl = formatarTaxaCambioInput(retorno?.ptax_dhl_mes_anterior?.valor)
      const dataPtaxDhl = retorno?.ptax_dhl_mes_anterior?.data || ''

      setEmissorEuroVendaDia(
        euroVenda
      )

      setEmissorDataEuroVendaDia(
        dataEuroVenda
      )

      /*
        Quando o BCB devolver EUR,
        ele passa a ser automaticamente
        a base dos itens em euro.
      */
      if (euroVenda) {
        recalcularItensPorTaxaEur(
          euroVenda
        )
      }

      if (usandoPtaxDhl) {
        setEmissorPtaxDhlMesAnterior(ptaxDhl)
        setEmissorDataPtaxDhlMesAnterior(dataPtaxDhl || sugestaoPtaxDhlMesAnterior(dataConsultaPtax).data)

        setEmissorAvisoCambio(
          `DHL: embarque em ${dataBRSimples(dataConsultaPtax)}. PTAX aplicada: ${ptaxDhl || '-'} (${dataBRSimples(dataPtaxDhl)}), último valor válido do mês anterior. Euro venda do dia: ${euroVenda || '-'} (${dataBRSimples(dataEuroVenda)}).`
        )
      } else {
        setEmissorDolarVendaDia(dolarVenda)
        setEmissorAvisoCambio(
          `Câmbio atualizado pelo Banco Central. Dólar venda: ${dolarVenda || '-'} (${dataBRSimples(dataDolarVenda)}). Euro venda: ${euroVenda || '-'} (${dataBRSimples(dataEuroVenda)}).`
        )
      }

      if (aplicarAutomaticamente) {
        if (usandoPtaxDhl && ptaxDhl) {
          aplicarTaxaCambio('PTAX_DHL_MES_ANTERIOR', ptaxDhl)
          return ptaxDhl
        }

        if (!usandoPtaxDhl && dolarVenda) {
          aplicarTaxaCambio('DOLAR_VENDA_DIA', dolarVenda)
          return dolarVenda
        }
      }

      return usandoPtaxDhl ? ptaxDhl : dolarVenda
    } catch (error: any) {
      console.log('Erro ao buscar câmbio automático:', error)
      setEmissorAvisoCambio(
        `Não foi possível buscar o câmbio automático agora. Informe a taxa manualmente se precisar emitir a fatura. Motivo: ${error?.message || error}`
      )

      return ''
    } finally {
      setCarregandoCambioEmissor(false)
    }
  }

  function chaveClienteFaturamentoEmbarque(valor: any) {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
  }

  function localizarClienteFaturamentoDoEmbarque(embarque: any) {
    if (!embarque) return null

    const idsPossiveis = [
      embarque.cliente_faturamento_id,
      embarque.importador_cliente_faturamento_id,
      embarque.exportador_cliente_faturamento_id,
    ]
      .map((valor: any) => String(valor || '').trim())
      .filter(Boolean)

    for (const id of idsPossiveis) {
      const clientePorId = clientesFaturamento.find(
        (cliente: any) => String(cliente.id) === id
      )

      if (clientePorId) return clientePorId
    }

    const nomesEmbarque = [
      embarque.cliente_final,
      embarque.importador,
      embarque.exportador,
    ]
      .map(chaveClienteFaturamentoEmbarque)
      .filter(Boolean)

    if (nomesEmbarque.length === 0) return null

    const candidatosExatos = clientesFaturamento.filter((cliente: any) => {
      const nomesCliente = [
        cliente.nome_empresa,
        cliente.razao_social,
        cliente.nome_fantasia,
        cliente.nome,
      ]
        .map(chaveClienteFaturamentoEmbarque)
        .filter(Boolean)

      return nomesEmbarque.some((nomeEmbarque) =>
        nomesCliente.includes(nomeEmbarque)
      )
    })

    if (candidatosExatos.length === 1) {
      return candidatosExatos[0]
    }

    const candidatosAproximados = clientesFaturamento.filter((cliente: any) => {
      const nomesCliente = [
        cliente.nome_empresa,
        cliente.razao_social,
        cliente.nome_fantasia,
        cliente.nome,
      ]
        .map(chaveClienteFaturamentoEmbarque)
        .filter(Boolean)

      return nomesEmbarque.some((nomeEmbarque) =>
        nomesCliente.some((nomeCliente) => {
          if (nomeEmbarque.length < 8 || nomeCliente.length < 8) return false

          return (
            nomeCliente.includes(nomeEmbarque) ||
            nomeEmbarque.includes(nomeCliente)
          )
        })
      )
    })

    return candidatosAproximados.length === 1
      ? candidatosAproximados[0]
      : null
  }

  function limparReemissao() {
    setReemissaoFaturaId('')
    setReemissaoValorBase('')
    setReemissaoVencimentoOriginal('')
    setReemissaoMulta('2')
    setReemissaoJurosMensal('3')
  }

  function limparRegeracaoPdf() {
    setRegeracaoPdfFaturaId('')
  }

  function adicionarDiasIso(dataIso: string, dias: number) {
    const base = normalizarData(dataIso)

    if (!base) return ''

    const [ano, mes, dia] = base.split('-').map(Number)

    const data = new Date(
      Date.UTC(ano, mes - 1, dia)
    )

    data.setUTCDate(
      data.getUTCDate() + dias
    )

    return data
      .toISOString()
      .slice(0, 10)
  }

  function diferencaDiasIso(
    dataInicial: string,
    dataFinal: string
  ) {
    const inicial = normalizarData(dataInicial)
    const final = normalizarData(dataFinal)

    if (!inicial || !final) return 0

    const paraUtc = (valor: string) => {
      const [ano, mes, dia] =
        valor.split('-').map(Number)

      return Date.UTC(
        ano,
        mes - 1,
        dia
      )
    }

    return Math.max(
      0,
      Math.floor(
        (
          paraUtc(final) -
          paraUtc(inicial)
        ) / 86400000
      )
    )
  }

  function calculoReemissaoAtual() {
    const valorBase = Math.max(
      0,
      numero(reemissaoValorBase)
    )

    const multaPercentual = Math.max(
      0,
      numero(reemissaoMulta)
    )

    const jurosMensalPercentual = Math.max(
      0,
      numero(reemissaoJurosMensal)
    )

    /*
      Os juros correm somente até HOJE.
      O novo vencimento não gera juros futuros antecipados.
    */
    const diasAtraso =
      diferencaDiasIso(
        reemissaoVencimentoOriginal,
        hojeISO()
      )

    const valorMulta = Number(
      (
        valorBase *
        (multaPercentual / 100)
      ).toFixed(2)
    )

    const valorJuros = Number(
      (
        valorBase *
        (jurosMensalPercentual / 100) *
        (diasAtraso / 30)
      ).toFixed(2)
    )

    const total = Number(
      (
        valorBase +
        valorMulta +
        valorJuros
      ).toFixed(2)
    )

    return {
      valorBase,
      multaPercentual,
      jurosMensalPercentual,
      diasAtraso,
      valorMulta,
      valorJuros,
      total,
    }
  }

  function abrirReemissaoComJuros(
    embarque: Embarque,
    fatura: Fatura,
    financeiro: FinanceiroProcesso | null
  ) {
    const pagamento =
      statusPagamentoExibicao(
        financeiro,
        fatura,
        null
      )

    if (pagamento.status !== 'ATRASADO') {
      alert(
        'Somente faturas vencidas e ainda não pagas podem ser reemitidas com juros.'
      )
      return
    }

    if (!fatura.id || !fatura.arquivo_pdf) {
      alert(
        'A fatura precisa possuir um PDF principal para ser reemitida.'
      )
      return
    }

    const vencimentoOriginal =
      normalizarData(fatura.vencimento) ||
      normalizarData(
        vencimentoFinanceiro(financeiro)
      )

    const valorBase =
      numero(fatura.valor_total) ||
      valorFinanceiro(financeiro)

    if (!vencimentoOriginal) {
      alert(
        'Não foi possível localizar o vencimento original.'
      )
      return
    }

    if (valorBase <= 0) {
      alert(
        'Não foi possível localizar o valor atual da fatura.'
      )
      return
    }

    limparReemissao()

    setReemissaoFaturaId(
      fatura.id
    )

    setReemissaoValorBase(
      formatarNumeroInput(valorBase)
    )

    setReemissaoVencimentoOriginal(
      vencimentoOriginal
    )

    setReemissaoMulta('2')
    setReemissaoJurosMensal('3')

    setAbaAtiva('EMISSOR')

    setBuscaEmissorAwb(
      String(
        embarque.awb ||
        embarque.cliente_final ||
        embarque.importador ||
        ''
      )
    )

    selecionarEmbarqueEmissor(
      embarque.id,
      true
    )

    setTimeout(() => {
      setEmissorTipoFatura('FRETE')

      /*
        Mantém o mesmo número da fatura.
      */
      setEmissorNumeroFatura(
        fatura.numero_fatura ||
        gerarNumeroFaturaSugerido(embarque)
      )

      /*
        Sugestão inicial: novo vencimento em 7 dias.
        Continua editável.
      */
      setEmissorVencimento(
        adicionarDiasIso(
          hojeISO(),
          7
        )
      )

      document
        .getElementById('emissor_fatura')
        ?.scrollIntoView({
          behavior: 'smooth',
        })
    }, 150)
  }


  function abrirRegeracaoPdf(
    embarque: Embarque,
    fatura: Fatura
  ) {
    if (!fatura?.id || !fatura?.arquivo_pdf) {
      alert(
        'Esta fatura não possui PDF principal para regenerar.'
      )
      return
    }

    limparReemissao()
    limparRegeracaoPdf()

    setRegeracaoPdfFaturaId(
      fatura.id
    )

    setAbaAtiva('EMISSOR')

    setBuscaEmissorAwb(
      String(
        embarque.awb ||
        embarque.cliente_final ||
        embarque.importador ||
        ''
      )
    )

    selecionarEmbarqueEmissor(
      embarque.id,
      true
    )

    if (fatura.cliente_faturamento_id) {
      setEmissorClienteId(
        String(
          fatura.cliente_faturamento_id
        )
      )
    }

    setEmissorUsuarioId(
      fatura.usuario_id ||
      embarque.usuario_id ||
      ''
    )

    setEmissorVisivelCliente(
      fatura.visivel_cliente !== false
    )

    setEmissorObservacoes('')

    setTimeout(() => {
      setEmissorTipoFatura('FRETE')

      setEmissorNumeroFatura(
        fatura.numero_fatura ||
        gerarNumeroFaturaSugerido(
          embarque
        )
      )

      setEmissorVencimento(
        normalizarData(
          fatura.vencimento
        ) ||
        ''
      )

      document
        .getElementById(
          'emissor_fatura'
        )
        ?.scrollIntoView({
          behavior: 'smooth',
        })
    }, 150)
  }


  function selecionarClienteFaturamentoEmissor(clienteId: string) {
    setEmissorClienteId(clienteId)

    const cliente =
      clientesFaturamento.find((item) => String(item.id) === String(clienteId)) ||
      null

    setEmissorVencimento(vencimentoPadraoCliente(cliente))
  }

  function selecionarEmbarqueEmissor(
    embarqueId: string,
    preservarReemissao = false
  ) {
    if (!preservarReemissao) {
      limparReemissao()
      limparRegeracaoPdf()
    }

    setEmissorEmbarqueId(embarqueId)
    embarqueEmissorAtualRef.current = embarqueId

    const embarque = embarques.find((item) => item.id === embarqueId) || null
    if (!embarque) return

    const nomeBuscaCliente = String(
      embarque.cliente_final ||
        embarque.importador ||
        embarque.exportador ||
        ''
    ).trim()

    const clienteFaturamentoAutomatico =
      localizarClienteFaturamentoDoEmbarque(embarque)

    if (clienteFaturamentoAutomatico?.id) {
      setEmissorClienteId(String(clienteFaturamentoAutomatico.id))
      setBuscaClienteEmissor('')
    } else {
      // Evita manter o cliente do embarque anteriormente selecionado.
      setEmissorClienteId('')

      // Filtra a lista para facilitar a escolha manual quando não houver
      // uma correspondência única e segura.
      setBuscaClienteEmissor(nomeBuscaCliente)
    }

    const financeiro = financeiroDoEmbarque(embarque)
    const valor = valorFinanceiro(financeiro) || numero(embarque.valor_fechado) || numero(embarque.valor_cobrado_cliente) || numero(embarque.valor_venda)
    const vencimentoExistente = normalizarData(vencimentoFinanceiro(financeiro)) || ''
    const vencimento = vencimentoExistente || vencimentoPadraoCliente(clienteFaturamentoAutomatico)
    const dataEmbarque = normalizarData(embarque.data_envio) || normalizarData((embarque as any).data_coleta) || ''
    const taxa = numero(embarque.taxa_conversao)
    const numeroAtual = faturaDoEmbarque(embarque.id)?.numero_fatura || gerarNumeroFaturaSugerido(embarque)
    const transportadoraDhl = normalizarTexto(embarque.transportadora || '').includes('DHL')
    const ptaxDhlSugerido = sugestaoPtaxDhlMesAnterior(dataEmbarque)
    const taxaBaseEmbarque = taxa ? String(taxa).replace('.', ',') : ''
    const taxaBaseInicial = transportadoraDhl ? '' : taxaBaseEmbarque

    setEmissorNumeroFatura(numeroAtual)
    setEmissorValorFechado('') // HC_VALOR_FECHADO_LINHA_UNICA_V1
    setEdicaoCompletaFatura(null) // HC_EDICAO_COMPLETA_FATURA_V1
    setEmissorPdfLinhaUnica(false)
    setEmissorDescricaoLinhaUnica('FRETE PORTA A PORTA')
    setEmissorVencimento(vencimento)
    setEmissorDataEmbarque(dataEmbarque)
    setEmissorTaxaConversao(taxaBaseInicial)
    setEmissorTaxaBaseEur('')
    setEmissorTaxasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setEmissorDatasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setEmissorEuroVendaDia('')
    setEmissorDataEuroVendaDia('')
    setEmissorTipoCambio(transportadoraDhl ? 'PTAX_DHL_MES_ANTERIOR' : 'DOLAR_VENDA_DIA')
    setEmissorDataPtaxDhlMesAnterior(transportadoraDhl && dataEmbarque ? ptaxDhlSugerido.data : '')
    setEmissorPtaxDhlMesAnterior('')
    setEmissorDolarVendaDia(!transportadoraDhl ? taxaBaseEmbarque : '')
    setEmissorUsuarioId(embarque.usuario_id || '')
    setEmissorParceiroEditadoManualmente(false)
    setEmissorDespachante(financeiro?.despachante || '')

    const taxaFinal = taxaConversaoFinal(taxaBaseInicial, emissorSpread)

    const carregouItensSalvos = carregarItensSalvosDoEmbarque(
      embarque,
      taxaFinal,
      0
    )

    if (!carregouItensSalvos) {
      // Sem itens detalhados não há como saber se 'valor' é BRL ou a moeda do embarque.
      // Para GBP/CNY/HKD exige preenchimento explícito do valor original.
      const moedaEmbarque = normalizarMoedaItemFatura(embarque.moeda_cobranca || embarque.moeda || 'USD')
      const precisaValorManual = MOEDAS_ADICIONAIS.includes(moedaEmbarque as MoedaAdicional)
      setItensFatura(() =>
        itensPadraoFatura().map((item) => {
          if (item.id !== 'frete') {
            return {
              ...item,
              selecionado: false,
              moeda: 'USD' as MoedaItemFatura,
              valor_usd: '',
              valor_brl: '',
              observacao: '',
            }
          }

          return {
            ...item,
            selecionado: !precisaValorManual && valor > 0,
            moeda: precisaValorManual ? moedaEmbarque : 'USD' as MoedaItemFatura,
            valor_usd: !precisaValorManual && taxaFinal > 0 && valor > 0 ? formatarNumeroInput(valor / taxaFinal) : '',
            valor_brl: !precisaValorManual && valor > 0 ? formatarNumeroInput(valor) : '',
            observacao: embarque.transportadora || '',
          }
        })
      )
    }

    if (pularCambioAutomaticoRef.current) {
      pularCambioAutomaticoRef.current = false // HC_EDICAO_COMPLETA_FATURA_V1: mantém o câmbio da fatura original
    } else if (transportadoraDhl) {
      if (dataEmbarque) {
        void carregarCambioAutomaticoEmissor('PTAX_DHL_MES_ANTERIOR', true, dataEmbarque)
      } else {
        setEmissorAvisoCambio(
          'DHL selecionada: informe a Data do embarque para buscar automaticamente a PTAX correta do mês anterior.'
        )
      }
    } else {
      void carregarCambioAutomaticoEmissor('DOLAR_VENDA_DIA', true)
    }

    if (!dataEmbarque) void buscarDataEmbarquePeloRastreio(embarque, transportadoraDhl)
  }

  // HC_EMISSOR_DATA_PELO_RASTREIO_V1: embarque sem data de envio no portal → consulta o rastreio
  // (mesma rota do botão "Atualizar rastreio") e preenche a Data do embarque com a coleta.
  async function buscarDataEmbarquePeloRastreio(embarque: Embarque, transportadoraDhl: boolean) {
    const awb = String(embarque.awb || '').replace(/\D/g, '')
    if (awb.length < 8) return
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) return
      if (transportadoraDhl) setEmissorAvisoCambio('Buscando a data de coleta no rastreio da transportadora...')
      await fetch('/api/rastreio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ embarque_id: embarque.id }),
      }).catch(() => null)
      const { data } = await supabase
        .from('embarques')
        .select('data_envio, data_coleta, status_operacional')
        .eq('id', embarque.id)
        .maybeSingle()
      const dataRastreio = normalizarData(data?.data_envio) || normalizarData(data?.data_coleta) || ''
      if (data) {
        setEmbarques((atuais) => atuais.map((item) => (item.id === embarque.id ? { ...item, ...data } as Embarque : item)))
      }
      if (embarqueEmissorAtualRef.current !== embarque.id) return
      if (!dataRastreio) {
        if (transportadoraDhl) {
          setEmissorAvisoCambio('O rastreio ainda não informa a data de coleta. Informe a Data do embarque para buscar a PTAX DHL do mês anterior.')
        }
        return
      }
      setEmissorDataEmbarque((atual) => atual || dataRastreio)
      if (transportadoraDhl) {
        setEmissorDataPtaxDhlMesAnterior(sugestaoPtaxDhlMesAnterior(dataRastreio).data)
        void carregarCambioAutomaticoEmissor('PTAX_DHL_MES_ANTERIOR', true, dataRastreio)
      }
    } catch (erro) {
      console.error('Não foi possível buscar a data de coleta pelo rastreio:', erro)
    }
  }

  // HC_FATURAR_DO_EMBARQUE_V1: /admin/faturas?emitir=<embarque_id> abre o emissor com o embarque selecionado.
  const emitirDaUrlProcessado = useRef(false)
  useEffect(() => {
    if (emitirDaUrlProcessado.current || carregandoDados) return
    const params = new URLSearchParams(window.location.search)
    const embarqueId = params.get('emitir')
    if (!embarqueId) return
    emitirDaUrlProcessado.current = true
    params.delete('emitir')
    const resto = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (resto ? '?' + resto : ''))
    const embarque = embarques.find((item) => item.id === embarqueId)
    if (!embarque) {
      alert('Embarque não encontrado na lista de faturamento (pode estar arquivado). Busque pelo AWB no emissor.')
      setAbaAtiva('EMISSOR')
      return
    }
    abrirEmissaoFaturaDireta(embarque)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregandoDados, embarques])

  function abrirEmissaoFaturaDireta(embarque: Embarque) {
    if (faturaLoteDoEmbarque(faturas, embarque.id)) { setAbaAtiva('LOTE_COURIER'); return }
    setAbaAtiva('EMISSOR')
    setBuscaEmissorAwb(String(embarque.awb || embarque.cliente_final || embarque.importador || ''))
    selecionarEmbarqueEmissor(embarque.id)

    setTimeout(() => {
      document.getElementById('emissor_fatura')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }


  function abrirEmissaoFaturaComplementar(embarque: Embarque) {
    if (faturaLoteDoEmbarque(faturas, embarque.id)) { setAbaAtiva('LOTE_COURIER'); return alert('AWB de fatura consolidada: complementos individuais exigem conferência.') }
    setAbaAtiva('EMISSOR')
    setEmissorTipoFatura('IMPOSTOS')
    setBuscaEmissorAwb(String(embarque.awb || embarque.cliente_final || embarque.importador || ''))
    selecionarEmbarqueEmissor(embarque.id)

    setTimeout(() => {
      setEmissorTipoFatura('IMPOSTOS')
      document.getElementById('emissor_fatura')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  function atualizarItemFatura(id: string, campo: keyof ItemFaturaServico, valor: string | boolean) {
    setItensFatura((atuais) =>
      atuais.map((item) => {
        if (item.id !== id) return item

        const valorTratado =
          campo === 'valor_usd' || campo === 'valor_brl'
            ? formatarEntradaValorBR(valor)
            : valor

        const atualizado: ItemFaturaServico = {
          ...item,
          [campo]: valorTratado,
        } as ItemFaturaServico

        if (campo === 'moeda') {
          atualizado.moeda = normalizarMoedaItemFatura(valor)
        }

        // HC_OBS_TRANSPORTADORA_AUTO_V1: ao marcar um serviço sem observação,
        // preenche com a transportadora do embarque (ou a usada nos outros serviços marcados).
        if (campo === 'selecionado' && valor === true && !String(item.observacao || '').trim()) {
          const transportadora =
            String(emissorEmbarqueSelecionado?.transportadora || '').trim() ||
            String(atuais.find((outro) => outro.id !== id && outro.selecionado && String(outro.observacao || '').trim())?.observacao || '').trim()
          if (transportadora) atualizado.observacao = transportadora
        }

        if (campo === 'valor_usd' || campo === 'moeda') {
          const moedaItem = normalizarMoedaItemFatura(atualizado.moeda)
          const valorOriginal = numero(atualizado.valor_usd)
          const taxa = taxaConversaoItemFatura(moedaItem)

          atualizado.valor_brl =
            moedaItem === 'BRL'
              ? (valorOriginal ? formatarNumeroInput(valorOriginal) : '')
              : taxa > 0 && valorOriginal
                ? formatarNumeroInput(valorOriginal * taxa)
                : ''
        }

        return atualizado
      })
    )
  }

  // HC_VALOR_FECHADO_LINHA_UNICA_V1
  function calcularHandlingPeloValorFechado() {
    const fechado = numero(emissorValorFechado)
    if (!(fechado > 0)) return alert('Informe o valor fechado com o cliente (USD).')
    const outros = itensFatura.filter((item) => {
      const desc = normalizarTexto(item.descricao)
      return item.selecionado && item.id !== 'handling' && !desc.includes('VALOR DE COMPRA')
    })
    if (outros.some((item) => normalizarMoedaItemFatura(item.moeda) !== 'USD' && numero(item.valor_usd) !== 0)) {
      return alert('O cálculo pelo valor fechado funciona só com serviços em USD. Ajuste as moedas ou lance o HANDLING manualmente.')
    }
    const soma = outros.reduce((total, item) => total + numero(item.valor_usd), 0)
    const handling = Number((fechado - soma).toFixed(2))
    if (handling < 0) {
      return alert('O valor fechado (USD ' + formatarValorSimples(fechado) + ') é menor que a soma dos serviços (USD ' + formatarValorSimples(soma) + '). Confira os valores.')
    }
    atualizarItemFatura('handling', 'moeda', 'USD')
    atualizarItemFatura('handling', 'valor_usd', formatarNumeroInput(handling))
    atualizarItemFatura('handling', 'selecionado', handling > 0)
  }

  function recalcularItensPorTaxa(novaTaxa: string) {
    const taxaFormatada = formatarEntradaTaxaBR(novaTaxa)
    setEmissorTaxaConversao(taxaFormatada)

    const taxa = taxaConversaoItemFatura(
      'USD',
      taxaFormatada,
      emissorTaxaBaseEur,
      emissorSpread
    )

    setItensFatura((atuais) =>
      atuais.map((item) => {
        if (normalizarMoedaItemFatura(item.moeda) !== 'USD') return item

        const valorOriginal = numero(item.valor_usd)
        if (!item.selecionado || valorOriginal === 0) return item

        return {
          ...item,
          valor_brl: taxa > 0 ? formatarNumeroInput(valorOriginal * taxa) : '',
        }
      })
    )
  }

  function recalcularItensPorTaxaEur(novaTaxa: string) {
    const taxaFormatada = formatarEntradaTaxaBR(novaTaxa)
    setEmissorTaxaBaseEur(taxaFormatada)

    const taxa = taxaConversaoItemFatura(
      'EUR',
      emissorTaxaConversao,
      taxaFormatada,
      emissorSpread
    )

    setItensFatura((atuais) =>
      atuais.map((item) => {
        if (normalizarMoedaItemFatura(item.moeda) !== 'EUR') return item

        const valorOriginal = numero(item.valor_usd)
        if (!item.selecionado || valorOriginal === 0) return item

        return {
          ...item,
          valor_brl: taxa > 0 ? formatarNumeroInput(valorOriginal * taxa) : '',
        }
      })
    )
  }

  function recalcularItensPorSpread(novoSpread: string) {
    const spreadFormatado = formatarEntradaTaxaBR(novoSpread)
    setEmissorSpread(spreadFormatado)

    setItensFatura((atuais) =>
      atuais.map((item) => {
        if (!item.selecionado) return item

        const moedaItem = normalizarMoedaItemFatura(item.moeda)
        const valorOriginal = numero(item.valor_usd)
        if (valorOriginal === 0) return item

        if (moedaItem === 'BRL') {
          return {
            ...item,
            valor_brl: formatarNumeroInput(valorOriginal),
          }
        }

        const base = moedaItem === 'USD' ? numero(emissorTaxaConversao)
          : moedaItem === 'EUR' ? numero(emissorTaxaBaseEur)
          : taxaBaseMoedaAdicional(moedaItem)
        const taxa = base > 0 ? base * (1 + numero(spreadFormatado) / 100) : 0

        return {
          ...item,
          valor_brl: taxa > 0 ? formatarNumeroInput(valorOriginal * taxa) : '',
        }
      })
    )
  }

  function limparEmissor() {
    limparReemissao()
    limparRegeracaoPdf()

    setBuscaEmissorAwb('')
    setFiltroStatusEmissor('TODOS')
    setBuscaClienteEmissor('')
    setBuscaUsuarioEmissor('')
    setEmissorEmbarqueId('')
    setEmissorClienteId('')
    setEmissorUsuarioId('')
    setEmissorDespachante('')
    setEmissorParceiroEditadoManualmente(false)
    setEmissorTipoFatura('FRETE')
    setEmissorNumeroFatura('')
    setEmissorVencimento('')
    setEmissorDataEmbarque('')
    setEmissorTaxaConversao('')
    setEmissorTaxaBaseEur('')
    setEmissorTaxasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setEmissorDatasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setEmissorTipoCambio('DOLAR_VENDA_DIA')
    setEmissorDolarVendaDia('')
    setEmissorPtaxDhlMesAnterior('')
    setEmissorDataPtaxDhlMesAnterior('')
    setEmissorSpread('3')
    setEmissorObservacoes('')
    setEmissorVisivelCliente(true)
    setEmissorAvisoCambio('')
    setItensFatura(itensPadraoFatura())
  }

  function mesFinanceiroDaFatura() {
    return normalizarData(emissorVencimento)?.slice(0, 7) || new Date().toISOString().slice(0, 7)
  }

  function itensSelecionadosFatura() {
    return itensFatura
      .filter((item) => item.selecionado && (numero(item.valor_usd) !== 0 || numero(item.valor_brl) !== 0 || item.observacao.trim()))
      .map((item) => {
        const moedaItem = normalizarMoedaItemFatura(item.moeda)
        const valorOriginal = numero(item.valor_usd)

        return {
          descricao: item.descricao,
          moeda: moedaItem,
          valor_original: valorOriginal,
          // Compatibilidade: valor_usd só contém USD real nos novos registros.
          valor_usd: moedaItem === 'USD' ? valorOriginal : 0,
          valor_brl: numero(item.valor_brl),
          taxa_conversao: taxaConversaoItemFatura(moedaItem),
          observacao: item.observacao || null,
        }
      })
  }

  async function salvarFinanceiroDaFatura(arquivoPdfUrl: string) {
    if (!emissorEmbarqueSelecionado || !emissorClienteSelecionado) return

    const financeiroAtual =
      financeiroDoEmbarque(
        emissorEmbarqueSelecionado
      )

    /*
      REEMISSÃO:
      muda somente a dívida do cliente.
      Não toca em valor_compra, DOC/DTA,
      débito terceiro ou demais custos.
    */
    if (reemissaoFaturaId) {
      if (!financeiroAtual?.id) {
        throw new Error(
          'Não foi localizado o processo em Financeiro > Processos Faturados.'
        )
      }

      const calculo =
        calculoReemissaoAtual()

      const historico =
        `Reemissão da fatura ${emissorNumeroFatura || financeiroAtual.fatura || '-'} em ${dataBR(new Date().toISOString())}. ` +
        `Vencimento original: ${dataBR(reemissaoVencimentoOriginal)}. ` +
        `Novo vencimento: ${dataBR(emissorVencimento)}. ` +
        `Valor anterior: ${moeda(calculo.valorBase)}. ` +
        `Multa ${formatarValorSimples(calculo.multaPercentual)}%: ${moeda(calculo.valorMulta)}. ` +
        `Juros ${formatarValorSimples(calculo.jurosMensalPercentual)}% a.m. por ${calculo.diasAtraso} dia(s): ${moeda(calculo.valorJuros)}. ` +
        `Novo total: ${moeda(calculo.total)}. ` +
        `PDF: ${arquivoPdfUrl}.`

      const { error } =
        await supabase
          .from('financeiro_embarques')
          .update({
            valor_cobranca:
              calculo.total,

            vencimento_cobranca:
              emissorVencimento ||
              null,

            recebimento:
              null,

            observacoes: [
              financeiroAtual.observacoes || '',
              historico,
              emissorObservacoes
                ? `Obs: ${emissorObservacoes}`
                : '',
            ]
              .filter(Boolean)
              .join(' | '),
          })
          .eq(
            'id',
            financeiroAtual.id
          )

      if (error) {
        throw new Error(
          'Erro ao atualizar Processos Faturados: ' +
          error.message
        )
      }

      return
    }

    const itensSelecionados =
      itensSelecionadosFatura()

    const itensResumo = itensSelecionados
      .map((item) => {
        const moedaItem = normalizarMoedaItemFatura(item.moeda)
        const valorOriginal = numero(item.valor_original)
        return `${item.descricao}: ${moedaItem} ${formatarValorSimples(valorOriginal)} (${moeda(item.valor_brl)})`
      })
      .join(' | ')

    // Regra HC:
    // A fatura para o cliente continua com PTAX + spread.
    // Porém, o item HANDLING entra em Processos Faturados como débito de terceiro
    // SEM o spread, para que somente o spread do HANDLING fique como profit.
    const ptaxBase = numero(emissorTaxaConversao)
    const spreadPercentual = numero(emissorSpread)
    const fatorSpread = 1 + spreadPercentual / 100

    const itensHandling = itensSelecionados.filter((item) =>
      normalizarTexto(item.descricao).includes('HANDLING')
    )

    const handlingComSpread = itensHandling.reduce((total, item) => total + numero(item.valor_brl), 0)

    const handlingSemSpread = itensHandling.reduce((total, item) => {
      const moedaItem = normalizarMoedaItemFatura(item.moeda)
      const valorOriginal = numero(item.valor_original)
      const valorBrl = numero(item.valor_brl)

      if (moedaItem === 'BRL') {
        return total + valorOriginal
      }

      if (moedaItem === 'USD' && valorOriginal !== 0 && ptaxBase > 0) {
        return total + valorOriginal * ptaxBase
      }

      const baseEur = numero(emissorTaxaBaseEur)
      if (moedaItem === 'EUR' && valorOriginal !== 0 && baseEur > 0) {
        return total + valorOriginal * baseEur
      }

      const baseAdicional = taxaBaseMoedaAdicional(moedaItem)
      if (baseAdicional > 0 && valorOriginal !== 0) {
        return total + valorOriginal * baseAdicional
      }

      if (valorBrl !== 0 && fatorSpread > 0) {
        return total + valorBrl / fatorSpread
      }

      return total
    }, 0)

    const spreadHandling = Math.max(0, handlingComSpread - handlingSemSpread)
    const debitoTerceiroAtualizado =
      handlingSemSpread > 0
        ? Number(handlingSemSpread.toFixed(2))
        : numero(financeiroAtual?.debito_terceiro)

    const observacaoHandling =
      handlingSemSpread > 0
        ? `HANDLING sem spread lançado em débito terceiro${emissorDespachante ? ` para ${emissorDespachante}` : ''}: ${moeda(handlingSemSpread)}. Spread/Profit do HANDLING: ${moeda(spreadHandling)}.`
        : ''

    const ehFaturaImpostos = emissorTipoFatura === 'IMPOSTOS'
    const valorAnteriorCobranca = numero(financeiroAtual?.valor_cobranca)
    const valorAnteriorDocDta = numero(financeiroAtual?.doc_dta)

    const numeroFaturaFinanceiro =
      ehFaturaImpostos && financeiroAtual?.fatura
        ? [financeiroAtual.fatura, emissorNumeroFatura].filter(Boolean).join(' + ')
        : emissorNumeroFatura || null

    const observacaoTipoFatura = ehFaturaImpostos
      ? `Fatura complementar de impostos/DOC/DTA lançada em ${dataBR(new Date().toISOString())}: ${moeda(totaisEmissor.totalBRL)}.`
      : 'Fatura principal de frete/serviços emitida pelo HC Connect.'

    const totalClienteEmissorBRL = itensSelecionados
      .filter((item) => {
        return !normalizarTexto(item.descricao).includes('VALOR DE COMPRA')
      })
      .reduce((total, item) => total + numero(item.valor_brl), 0)

    const valorCompraFinanceiroFinal = numero(financeiroAtual?.valor_compra)

    const payloadBase: any = {
      cliente: emissorClienteSelecionado.nome_empresa || emissorEmbarqueSelecionado.cliente_final || emissorEmbarqueSelecionado.importador || null,
      awb: emissorEmbarqueSelecionado.awb || null,
      fatura: numeroFaturaFinanceiro,
      despachante: emissorDespachante || financeiroAtual?.despachante || null,
      transportadora: emissorEmbarqueSelecionado.transportadora || null,
      servico: emissorEmbarqueSelecionado.servico || null,
      valor_cobranca: ehFaturaImpostos ? valorAnteriorCobranca + totalClienteEmissorBRL : totalClienteEmissorBRL,
      /*
        Fatura complementar aumenta o valor cobrado
        do cliente, mas NAO altera o custo DOC/DTA.

        O DOC/DTA representa o custo real já lançado
        no processo e não pode receber novamente o
        valor da fatura complementar.
      */
      doc_dta: valorAnteriorDocDta,
      debito_terceiro: debitoTerceiroAtualizado,
      valor_compra: valorCompraFinanceiroFinal,
      vencimento_cobranca: emissorVencimento || null,
      recebimento: financeiroAtual?.recebimento || null,
      mes: mesFinanceiroDaFatura(),
      mes_profit: financeiroAtual?.mes_profit || '',
      observacoes: [
        financeiroAtual?.observacoes || '',
        `${observacaoTipoFatura} PDF: ${arquivoPdfUrl}. Itens: ${itensResumo}${observacaoHandling ? ` | ${observacaoHandling}` : ''}${emissorObservacoes ? ` | Obs: ${emissorObservacoes}` : ''}`,
      ].filter(Boolean).join(' | '),
    }

    if (financeiroAtual?.id) {
      const { error } = await supabase
        .from('financeiro_embarques')
        .update(payloadBase)
        .eq('id', financeiroAtual.id)

      if (error) throw new Error(`Fatura salva, mas houve erro ao atualizar Processos Faturados: ${error.message}`)
      return
    }

    const payloadComEmbarqueId = {
      ...payloadBase,
      embarque_id: emissorEmbarqueSelecionado.id,
    }

    const { error } = await supabase.from('financeiro_embarques').insert([payloadComEmbarqueId])

    if (error) {
      const erroColunaEmbarque = String(error.message || '').toLowerCase().includes('embarque_id')

      if (erroColunaEmbarque) {
        const { error: erroSemEmbarque } = await supabase.from('financeiro_embarques').insert([payloadBase])
        if (erroSemEmbarque) throw new Error(`Fatura salva, mas houve erro ao lançar em Processos Faturados: ${erroSemEmbarque.message}`)
        return
      }

      throw new Error(`Fatura salva, mas houve erro ao lançar em Processos Faturados: ${error.message}`)
    }
  }

  async function garantirLoginVinculadoAoEmbarque() {
    if (!emissorEmbarqueSelecionado || !emissorUsuarioId) return

    if (!emissorEmbarqueSelecionado.usuario_id) {
      await supabase
        .from('embarques')
        .update({ usuario_id: emissorUsuarioId })
        .eq('id', emissorEmbarqueSelecionado.id)
    }

    const { data: vinculoExistente, error: erroConsultaVinculo } = await supabase
      .from('embarque_clientes')
      .select('*')
      .eq('embarque_id', emissorEmbarqueSelecionado.id)
      .eq('cliente_id', emissorUsuarioId)
      .limit(1)

    if (erroConsultaVinculo) {
      console.log('Não foi possível consultar vínculo do embarque com o login:', erroConsultaVinculo)
      return
    }

    if (vinculoExistente && vinculoExistente.length > 0) return

    const { error: erroInserirVinculo } = await supabase
      .from('embarque_clientes')
      .insert([{
        embarque_id: emissorEmbarqueSelecionado.id,
        cliente_id: emissorUsuarioId,
      }])

    if (erroInserirVinculo) {
      console.log('Não foi possível vincular embarque ao login do cliente:', erroInserirVinculo)
    }
  }

  async function gerarPdfFaturaHC() {
    if (emissorEmbarqueSelecionado && faturaLoteDoEmbarque(faturas, emissorEmbarqueSelecionado.id)) { setAbaAtiva('LOTE_COURIER'); return alert('Este AWB já está faturado em lote.') }
    if (!emissorEmbarqueSelecionado) return alert('Selecione o embarque/AWB primeiro.')
    if (
      !emissorClienteSelecionado &&
      !regeracaoPdfFaturaId
    ) {
      return alert(
        'Selecione o cliente de faturamento.'
      )
    }
    if (!emissorNumeroFatura.trim()) return alert('Informe o número da fatura.')
    if (!emissorDataEmbarque) return alert('Informe a data do embarque.')
    if (!emissorVencimento) {
      return alert(
        'Informe o vencimento da fatura.'
      )
    }

    const ehReemissaoJuros =
      !!reemissaoFaturaId

    const ehRegeracaoPdf =
      !!regeracaoPdfFaturaId

    const faturaRegeracao =
      ehRegeracaoPdf
        ? faturas.find(
            (item) =>
              item.id ===
              regeracaoPdfFaturaId
          ) || null
        : null

    const faturaRegeracaoEhReemissao =
      Array.isArray(
        faturaRegeracao?.itens_fatura
      ) &&
      faturaRegeracao.itens_fatura.some(
        (item: any) => {
          const descricao =
            normalizarTexto(
              item?.descricao ||
              ''
            )

          return (
            descricao.includes(
              'MULTA POR ATRASO'
            ) ||
            descricao.includes(
              'JUROS DE MORA'
            )
          )
        }
      )

    const ehDocumentoComEncargos =
      ehReemissaoJuros ||
      (
        ehRegeracaoPdf &&
        faturaRegeracaoEhReemissao
      )

    const faturaReemissao =
      ehReemissaoJuros
        ? faturas.find(
            (item) =>
              item.id ===
              reemissaoFaturaId
          ) || null
        : null

    const calculoReemissao =
      calculoReemissaoAtual()

    if (ehReemissaoJuros) {
      if (!faturaReemissao?.arquivo_pdf) {
        return alert(
          'Não foi possível localizar o PDF original.'
        )
      }

      if (
        calculoReemissao.valorBase <= 0
      ) {
        return alert(
          'O valor base da reemissão é inválido.'
        )
      }

      const novoVencimento =
        normalizarData(
          emissorVencimento
        )

      if (
        novoVencimento &&
        novoVencimento < hojeISO()
      ) {
        return alert(
          'O novo vencimento não pode estar no passado.'
        )
      }
    }

    const embarqueEhDhl =
      normalizarTexto(
        emissorEmbarqueSelecionado.transportadora || ''
      ).includes('DHL')

    const itensSelecionadosAtuais = itensSelecionadosFatura()
    const itensClienteAtuais = itensSelecionadosAtuais.filter((item) => {
      return !normalizarTexto(item.descricao).includes('VALOR DE COMPRA')
    })

    const possuiUsdCliente = itensClienteAtuais.some(
      (item) => normalizarMoedaItemFatura(item.moeda) === 'USD' && numero(item.valor_original) !== 0
    )
    const possuiEurCliente = itensClienteAtuais.some(
      (item) => normalizarMoedaItemFatura(item.moeda) === 'EUR' && numero(item.valor_original) !== 0
    )

    if (
      !ehReemissaoJuros &&
      !ehRegeracaoPdf &&
      possuiUsdCliente &&
      numero(emissorTaxaConversao) <= 0
    ) {
      return alert(
        embarqueEhDhl
          ? 'Existem serviços em USD. Informe a data do embarque e aguarde a PTAX DHL antes de emitir a fatura.'
          : 'Existem serviços em USD. Informe a taxa base USD antes de emitir a fatura.'
      )
    }

    if (
      !ehReemissaoJuros &&
      !ehRegeracaoPdf &&
      possuiEurCliente &&
      numero(emissorTaxaBaseEur) <= 0
    ) {
      return alert('Existem serviços em EUR. Informe a taxa base EUR antes de emitir a fatura.')
    }

    if (!ehReemissaoJuros && !ehRegeracaoPdf) {
      for (const codigo of MOEDAS_ADICIONAIS) {
        const itens = itensClienteAtuais.filter((item) => item.moeda === codigo && numero(item.valor_original) !== 0)
        if (itens.length && taxaBaseMoedaAdicional(codigo) <= 0) {
          return alert(`Existem serviços em ${codigo}. Aguarde a cotação do BCB ou informe manualmente a taxa base ${codigo}.`)
        }
      }
      for (const item of itensClienteAtuais.filter((item) => MOEDAS_ADICIONAIS.includes(item.moeda as MoedaAdicional))) {
        const taxa = taxaConversaoItemFatura(normalizarMoedaItemFatura(item.moeda))
        if (!(taxa > 0)) return alert(`Taxa inválida para ${item.moeda}.`)
        const esperado = numero(item.valor_original) * taxa
        if (Math.abs(esperado - numero(item.valor_brl)) > Math.max(0.05, Math.abs(esperado) * 0.00001)) {
          return alert(`Valor convertido divergente em ${item.descricao} (${item.moeda}). Recalcule antes de emitir.`)
        }
      }
    }

    if (
      !ehReemissaoJuros &&
      !ehRegeracaoPdf &&
      (
        itensClienteAtuais.length === 0 ||
        itensClienteAtuais.reduce((total, item) => total + numero(item.valor_brl), 0) <= 0
      )
    ) {
      return alert(
        'Selecione pelo menos um serviço cobrado do cliente com valor válido.'
      )
    }

    const ehFaturaImpostos =
      !ehReemissaoJuros &&
      !ehRegeracaoPdf &&
      emissorTipoFatura === 'IMPOSTOS'

    const abaPdf = reservarAbaPdfHC() // HC_PDF_AUTOABRIR_V1
    setSalvandoEmissao(true)

    try {
      const jsPDFModule = await import('jspdf')
      const autoTableModule = await import('jspdf-autotable')

      const jsPDF = (jsPDFModule as any).jsPDF || (jsPDFModule as any).default
      const autoTable = (autoTableModule as any).default || (autoTableModule as any).autoTable

      if (!jsPDF || !autoTable) {
        throw new Error('Biblioteca de PDF não carregou corretamente. Rode npm install jspdf jspdf-autotable e publique novamente.')
      }

      const logoBase64 = await carregarImagemBase64Pdf(['/HC-CONSULTORIA-TRANSPARENTE.png', '/logo.png', '/logo-hc.png', '/hc-logo.png', '/icon-512.png', '/icon-192.png'])
      const itensClientePdf =
        ehRegeracaoPdf
          ? (
              Array.isArray(
                faturaRegeracao?.itens_fatura
              )
                ? faturaRegeracao.itens_fatura
                : []
            )
              .filter((item: any) => {
                return !normalizarTexto(
                  item?.descricao || ''
                ).includes(
                  'VALOR DE COMPRA'
                )
              })
              .map((item: any) => {
                const moedaInferida = normalizarMoedaItemFatura(
                  item?.moeda,
                  numero(item?.valor_usd) !== 0 ? 'USD' : 'BRL'
                )

                const valorOriginal =
                  numero(item?.valor_original) ||
                  (moedaInferida === 'USD'
                    ? numero(item?.valor_usd)
                    : moedaInferida === 'BRL'
                      ? numero(item?.valor_brl)
                      : numero(item?.valor_usd))

                const valorBrl = numero(item?.valor_brl)
                const taxaSalva =
                  numero(item?.taxa_conversao) ||
                  (
                    moedaInferida === 'BRL'
                      ? 1
                      : valorOriginal !== 0 && valorBrl !== 0
                        ? valorBrl / valorOriginal
                        : 0
                  )

                return {
                  descricao: String(item?.descricao || ''),
                  observacao: item?.observacao || null,
                  moeda: moedaInferida,
                  valor_original: valorOriginal,
                  valor_usd: moedaInferida === 'USD' ? valorOriginal : 0,
                  valor_brl: valorBrl,
                  taxa_conversao: taxaSalva,
                }
              })
          : ehReemissaoJuros
            ? [
              {
                descricao: 'SALDO DA FATURA ORIGINAL',
                observacao: `Fatura ${faturaReemissao?.numero_fatura || emissorNumeroFatura || '-'} • vencimento original ${dataBR(reemissaoVencimentoOriginal)}`,
                moeda: 'BRL' as MoedaItemFatura,
                valor_original: calculoReemissao.valorBase,
                valor_usd: 0,
                valor_brl: calculoReemissao.valorBase,
                taxa_conversao: 1,
              },
              ...(
                calculoReemissao.valorMulta > 0
                  ? [
                      {
                        descricao: 'MULTA POR ATRASO',
                        observacao: `${formatarValorSimples(calculoReemissao.multaPercentual)}% sobre o valor original`,
                        moeda: 'BRL' as MoedaItemFatura,
                        valor_original: calculoReemissao.valorMulta,
                        valor_usd: 0,
                        valor_brl: calculoReemissao.valorMulta,
                        taxa_conversao: 1,
                      },
                    ]
                  : []
              ),
              ...(
                calculoReemissao.valorJuros > 0
                  ? [
                      {
                        descricao: 'JUROS DE MORA',
                        observacao: `${formatarValorSimples(calculoReemissao.jurosMensalPercentual)}% a.m. • ${calculoReemissao.diasAtraso} dia(s) em atraso`,
                        moeda: 'BRL' as MoedaItemFatura,
                        valor_original: calculoReemissao.valorJuros,
                        valor_usd: 0,
                        valor_brl: calculoReemissao.valorJuros,
                        taxa_conversao: 1,
                      },
                    ]
                  : []
              ),
            ]
          : itensSelecionadosAtuais
              .filter((item) => {
                return !normalizarTexto(
                  item.descricao
                ).includes(
                  'VALOR DE COMPRA'
                )
              })

      const totalClientePdfUSD = itensClientePdf.reduce((total, item) => {
        return normalizarMoedaItemFatura(item.moeda) === 'USD'
          ? total + numero(item.valor_original)
          : total
      }, 0)

      const totalClientePdfEUR = itensClientePdf.reduce((total, item) => {
        return normalizarMoedaItemFatura(item.moeda) === 'EUR'
          ? total + numero(item.valor_original)
          : total
      }, 0)
      const totalClientePdfMoedasExtras = Object.fromEntries(
        MOEDAS_ADICIONAIS.map((codigo) => [codigo, itensClientePdf.reduce((total, item) =>
          normalizarMoedaItemFatura(item.moeda) === codigo ? total + numero(item.valor_original) : total, 0)])
      ) as Record<MoedaAdicional, number>
      const pdfFormatoUsdEn = idiomaFatura === 'EN' && itensClientePdf.every((item) => normalizarMoedaItemFatura(item.moeda) === 'USD')

      const totalClientePdfBRLOriginal = itensClientePdf.reduce((total, item) => {
        return normalizarMoedaItemFatura(item.moeda) === 'BRL'
          ? total + numero(item.valor_original)
          : total
      }, 0)

      const totalClientePdfBRL = itensClientePdf.reduce((total, item) => {
        return total + numero(item.valor_brl)
      }, 0)

      if (itensClientePdf.length === 0 || totalClientePdfBRL <= 0) {
        fecharAbaPdfHC(abaPdf)
        alert('Selecione pelo menos um serviço cobrado do cliente. VALOR DE COMPRA é interno e não aparece na fatura.')
        return
      }

      const qrPixBase64 = await gerarQrCodePixBase64(totalClientePdfBRL, emissorNumeroFatura)

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' }) as any
      const margem = 32
      const larguraPagina = pdf.internal.pageSize.getWidth()
      // HC_VALOR_FECHADO_LINHA_UNICA_V1: no modo valor fechado o PDF mostra uma linha só; o detalhamento continua salvo.
      const usarLinhaUnicaPdf = emissorPdfLinhaUnica && !ehReemissaoJuros && !ehRegeracaoPdf
      const moedasLinhaUnica = Array.from(new Set(itensClientePdf.map((item) => normalizarMoedaItemFatura(item.moeda))))
      if (usarLinhaUnicaPdf && moedasLinhaUnica.length !== 1) {
        fecharAbaPdfHC(abaPdf)
        setSalvandoEmissao(false)
        alert('Para gerar o PDF em uma linha só, todos os serviços cobrados precisam estar na mesma moeda.')
        return
      }
      const itens = usarLinhaUnicaPdf
        ? [{
            descricao: (emissorDescricaoLinhaUnica || 'FRETE PORTA A PORTA').trim().toUpperCase(),
            observacao: emissorEmbarqueSelecionado.transportadora || null,
            moeda: moedasLinhaUnica[0],
            valor_original: itensClientePdf.reduce((total, item) => total + numero(item.valor_original), 0),
            valor_usd: 0,
            valor_brl: itensClientePdf.reduce((total, item) => total + numero(item.valor_brl), 0),
            taxa_conversao: 0,
          }]
        : itensClientePdf
      const dadosCliente =
        ehRegeracaoPdf &&
        faturaRegeracao?.dados_cliente_faturamento
          ? faturaRegeracao.dados_cliente_faturamento
          : emissorClienteSelecionado
            ? dadosClienteFiscal(
                emissorClienteSelecionado
              )
            : {
                nome: '-',
                documento: '-',
                endereco: '-',
                cidade: '-',
                estado: '-',
                cep: '-',
                inscricao_estadual: '-',
                inscricao_municipal: '-',
              }

      const codigoClientePdf =
        String(
          emissorClienteSelecionado?.codigo_hc ||
          '-'
        ).trim() ||
        '-'
      const numeroFaturaPdf = String(emissorNumeroFatura || '-').trim() || '-'

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(11)

      pdf.text(
        ehDocumentoComEncargos
          ? rotuloPdf('FATURA REEMITIDA', 'REISSUED INVOICE')
          : ehFaturaImpostos
            ? rotuloPdf('FATURA COMPLEMENTAR - IMPOSTOS', 'SUPPLEMENTARY INVOICE - TAXES')
            : rotuloPdf('FATURA DE SERVIÇO', 'SERVICE INVOICE'),
        margem,
        34
      )

      if (ehDocumentoComEncargos) {
        pdf.setFontSize(7.5)
        pdf.text(
          rotuloPdf('ENCARGOS POR ATRASO', 'LATE PAYMENT CHARGES'),
          margem,
          47
        )
        pdf.setFontSize(11)
      }

      pdf.text(
        `${rotuloPdf('CÓDIGO CLIENTE', 'CUSTOMER CODE')}: ${codigoClientePdf}`,
        220,
        34
      )
      pdf.text(`${rotuloPdf('FATURA Nº', 'INVOICE NO.')}: ${numeroFaturaPdf}`, larguraPagina - margem, 34, { align: 'right' })

      pdf.setFontSize(10)
      pdf.text(`${rotuloPdf('DATA DA FATURA', 'INVOICE DATE')}: ${dataPdf(new Date().toISOString())}`, 430, 56)
      pdf.text(`${rotuloPdf('DATA DE VENC.', 'DUE DATE')}: ${dataPdf(emissorVencimento)}`, 430, 76)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(9)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', margem, 58)
      pdf.setFont('helvetica', 'normal')
      pdf.text('RUA DOS COMANCHES Nº 131', margem, 78)
      pdf.text('BELO HORIZONTE, MG', margem, 92)
      pdf.text('31530250', margem, 106)
      pdf.text('CNPJ 41.456.630/0001-52', margem, 120)
      pdf.text(`${rotuloPdf('TELEFONE', 'PHONE')}: 55 (31) 3643-6175`, 185, 78)
      pdf.text('E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', 185, 106)
      pdf.text(rotuloPdf('INSCRIÇÃO ESTADUAL: ISENTO', 'STATE TAX REGISTRATION: EXEMPT'), 185, 128)
      pdf.text(`${rotuloPdf('INSCRIÇÃO MUNICIPAL', 'MUNICIPAL REGISTRATION')}: 1296606100`, 350, 128)

      const larguraMaximaLogo = 88
      const alturaMaximaLogo = 58
      const xLogoBase = larguraPagina - margem - larguraMaximaLogo
      const yLogoBase = 74

      if (logoBase64) {
        try {
          const formatoLogo = logoBase64.includes('image/jpeg') || logoBase64.includes('image/jpg')
            ? 'JPEG'
            : logoBase64.includes('image/webp')
              ? 'WEBP'
              : 'PNG'

          const dimensoesLogo = await obterDimensoesImagemBase64(logoBase64)
          const logoAjustada = encaixarImagemSemDistorcer(
            dimensoesLogo?.width || larguraMaximaLogo,
            dimensoesLogo?.height || alturaMaximaLogo,
            larguraMaximaLogo,
            alturaMaximaLogo
          )

          const xLogo = xLogoBase + (larguraMaximaLogo - logoAjustada.width) / 2
          const yLogo = yLogoBase + (alturaMaximaLogo - logoAjustada.height) / 2

          // Sem fundo e sem distorção: mantém transparência e proporção original da logo.
          pdf.addImage(logoBase64, formatoLogo, xLogo, yLogo, logoAjustada.width, logoAjustada.height)
        } catch (error) {
          console.log('Logo não pôde ser inserida no PDF. Usando fallback em texto:', error)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(22)
          pdf.text('HC', xLogoBase + larguraMaximaLogo / 2, yLogoBase + 32, { align: 'center' })
          pdf.setFontSize(7)
          pdf.text('CONSULTORIA', xLogoBase + larguraMaximaLogo / 2, yLogoBase + 44, { align: 'center' })
        }
      } else {
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(22)
        pdf.text('HC', xLogoBase + larguraMaximaLogo / 2, yLogoBase + 32, { align: 'center' })
        pdf.setFontSize(7)
        pdf.text('CONSULTORIA', xLogoBase + larguraMaximaLogo / 2, yLogoBase + 44, { align: 'center' })
      }

      pdf.setDrawColor(0, 0, 0)
      pdf.setFillColor(221, 229, 244)
      pdf.rect(margem, 140, larguraPagina - margem * 2, 104, 'FD')
      pdf.setFontSize(8)
      pdf.setFont('helvetica', 'bold')
      pdf.text(`${rotuloPdf('Cobrança para', 'BILL TO')}:`, margem + 8, 160)
      pdf.text(`${rotuloPdf('CNPJ / CPF', 'TAX ID (CNPJ/CPF)')}:`, 382, 160)
      pdf.text(`${rotuloPdf('Endereço', 'ADDRESS')}:`, margem + 8, 190)

      pdf.setFont('helvetica', 'normal')
      const nomeClienteLinhas = pdf.splitTextToSize(dadosCliente.nome || '-', 215)
      const enderecoClienteLinhas = pdf.splitTextToSize(dadosCliente.endereco || '-', 320)
      pdf.text(nomeClienteLinhas, 150, 160)
      pdf.text(dadosCliente.documento || '-', 455, 160)
      pdf.text(enderecoClienteLinhas, 150, 190)
      pdf.text(`${dadosCliente.cidade || '-'} / ${dadosCliente.estado || '-'}`, 150, 216)
      pdf.text(`${rotuloPdf('CEP', 'POSTAL CODE')}: ${dadosCliente.cep || '-'}`, 150, 234)

      pdf.setFont('helvetica', 'bold')
      pdf.text(rotuloPdf('DISCRIMINAÇÃO DOS SERVIÇOS', 'SERVICE DESCRIPTION'), margem, 264)
      pdf.text(`HAWB/AWB: ${emissorEmbarqueSelecionado.awb || '-'}`, 245, 264)

      const linhas = itens.map((item) => {
        const moedaItem = normalizarMoedaItemFatura(item.moeda)
        const valorOriginal = numero(item.valor_original)

        if (pdfFormatoUsdEn) {
          return [
            traduzirDescricaoPdf(item.descricao),
            item.observacao || '',
            moedaItem,
            valorOriginal !== 0 ? `USD ${formatarValorPdf(valorOriginal)}` : '-',
          ]
        }

        return [
          traduzirDescricaoPdf(item.descricao),
          item.observacao || '',
          moedaItem,
          valorOriginal !== 0 ? formatarValorPdf(valorOriginal) : '-',
          numero(item.valor_brl) !== 0 ? moedaBrlPdf(item.valor_brl) : '-',
        ]
      })

      autoTable(pdf, {
        startY: 272,
        head:
          pdfFormatoUsdEn
            ? [['SERVICE', 'NOTES', 'CURRENCY', 'AMOUNT']]
            : [[rotuloPdf('SERVIÇO', 'SERVICE'), rotuloPdf('OBSERVAÇÃO', 'NOTES'), rotuloPdf('MOEDA', 'CURRENCY'), rotuloPdf('VALOR ORIGINAL', 'ORIGINAL AMOUNT'), rotuloPdf('VALOR R$', 'BRL EQUIVALENT')]],
        body: linhas,
        theme: 'grid',
        margin: { left: margem, right: margem },
        styles: { fontSize: 7.5, cellPadding: 4, lineColor: [25, 25, 25], lineWidth: 0.4 },
        headStyles: { fillColor: [230, 230, 230], textColor: [0, 0, 0], fontStyle: 'bold' },
        columnStyles:
          pdfFormatoUsdEn
            ? {
                0: { cellWidth: 180 },
                1: { cellWidth: 170 },
                2: { cellWidth: 70, halign: 'center' },
                3: { cellWidth: 110, halign: 'right' },
              }
            : {
                0: { cellWidth: 145 },
                1: { cellWidth: 145 },
                2: { cellWidth: 50, halign: 'center' },
                3: { cellWidth: 85, halign: 'right' },
                4: { cellWidth: 95, halign: 'right' },
              },
      })

      const yFinal = (pdf as any).lastAutoTable.finalY + 14
      pdf.setFillColor(190, 190, 190)
      const moedasNoTotal = itensClientePdf.filter((item) => numero(item.valor_original) !== 0)
        .map((item) => normalizarMoedaItemFatura(item.moeda))
      const alturaTotaisPdf = new Set(moedasNoTotal).size > 3 && !pdfFormatoUsdEn ? 48 : 34
      pdf.rect(margem, yFinal, larguraPagina - margem * 2, alturaTotaisPdf, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8)

      if (pdfFormatoUsdEn) {
        pdf.text('INVOICE TOTAL', margem + 6, yFinal + 20)
        pdf.text(
          `USD ${formatarValorPdf(totalClientePdfUSD)}`,
          larguraPagina - margem - 6,
          yFinal + 20,
          { align: 'right' }
        )
      } else {
        pdf.setFontSize(7.5)
        pdf.text(rotuloPdf('TOTAIS ORIGINAIS', 'ORIGINAL TOTALS'), margem + 6, yFinal + 12)

        const partesTotaisOriginaisPdf = [
          numero(totalClientePdfUSD) > 0
            ? `USD ${formatarValorPdf(totalClientePdfUSD)}`
            : '',
          numero(totalClientePdfEUR) > 0
            ? `EUR ${formatarValorPdf(totalClientePdfEUR)}`
            : '',
          ...MOEDAS_ADICIONAIS.map((codigo) => totalClientePdfMoedasExtras[codigo] !== 0 ? `${codigo} ${formatarValorPdf(totalClientePdfMoedasExtras[codigo])}` : ''),
          numero(totalClientePdfBRLOriginal) > 0
            ? `BRL ${formatarValorPdf(totalClientePdfBRLOriginal)}`
            : '',
        ].filter(Boolean)

        pdf.text(
          pdf.splitTextToSize(partesTotaisOriginaisPdf.join('  •  '), 380),
          145,
          yFinal + 12
        )
        pdf.setFontSize(8)
        pdf.text(rotuloPdf('TOTAL CONVERTIDO EM BRL', 'TOTAL IN BRL'), margem + 6, yFinal + 28)
        pdf.text(
          moedaBrlPdf(totalClientePdfBRL),
          larguraPagina - margem - 6,
          yFinal + 28,
          { align: 'right' }
        )
      }

      const yExtenso = yFinal + 58 + (alturaTotaisPdf - 34)
      pdf.setDrawColor(0, 0, 0)
      pdf.rect(margem, yExtenso - 20, larguraPagina - margem * 2, 32)
      pdf.setFont('helvetica', 'bold')
      pdf.text(idiomaFatura === 'EN' && !pdfFormatoUsdEn ? 'AMOUNT PAYABLE' : rotuloPdf('VALOR POR EXTENSO', 'AMOUNT IN WORDS'), margem + 8, yExtenso)
      pdf.setFont('helvetica', 'normal')
      pdf.text(
        pdfFormatoUsdEn
          ? valorPorExtensoPdf(totalClientePdfUSD)
          : idiomaFatura === 'EN'
            ? `BRL ${formatarValorPdf(totalClientePdfBRL)} (equivalent in Brazilian reais)`
            : valorPorExtensoPdf(totalClientePdfBRL),
        230,
        yExtenso
      )

      const yTaxa = yExtenso + 36
      const moedasPdfTaxas = new Set(itensClientePdf.map((item) => normalizarMoedaItemFatura(item.moeda)))
      const alturaCambio = moedasPdfTaxas.size > 3 ? 38 : 26
      pdf.rect(margem, yTaxa - 18, larguraPagina - margem * 2, alturaCambio)
      if (!pdfFormatoUsdEn) {
        pdf.setFont('helvetica', 'bold')
        pdf.text(
          ehDocumentoComEncargos ? 'REEMISSÃO EM BRL:' : 'CÂMBIO / SPREAD:',
          margem + 8,
          yTaxa
        )

        const taxaPdfUSD =
          itensClientePdf.find(
            (item) => normalizarMoedaItemFatura(item.moeda) === 'USD'
          )?.taxa_conversao || 0

        const taxaPdfEUR =
          itensClientePdf.find(
            (item) => normalizarMoedaItemFatura(item.moeda) === 'EUR'
          )?.taxa_conversao || 0

        const taxasPdfAdicionais = MOEDAS_ADICIONAIS.map((codigo) => {
          const salva = itensClientePdf.find((item) => normalizarMoedaItemFatura(item.moeda) === codigo)
          const taxa = numero(salva?.taxa_conversao)
          return taxa > 0 ? `${codigo} R$ ${taxa.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}` : ''
        }).filter(Boolean)

        const spreadPdf =
          ehRegeracaoPdf
            ? numero(faturaRegeracao?.spread)
            : numero(emissorSpread)

        const partesCambioPdf = [
          numero(taxaPdfUSD) > 0
            ? `USD R$ ${numero(taxaPdfUSD).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`
            : '',
          numero(taxaPdfEUR) > 0
            ? `EUR R$ ${numero(taxaPdfEUR).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`
            : '',
          ...taxasPdfAdicionais,
          `SPREAD ${formatarValorSimples(spreadPdf)}%`,
        ].filter(Boolean)

        pdf.setFontSize(7)
        pdf.text(
          pdf.splitTextToSize(ehDocumentoComEncargos
            ? 'ENCARGOS POR ATRASO • SEM NOVA CONVERSÃO'
            : partesCambioPdf.join(' • '), 390),
          larguraPagina - margem - 6,
          yTaxa - 5,
          { align: 'right' }
        )
      }

      const yBanco = pdfFormatoUsdEn ? yExtenso + 40 : yTaxa + 30 + (alturaCambio - 26)
      const alturaBanco = pdfFormatoUsdEn ? 126 : 54
      pdf.setFillColor(45, 119, 183)
      pdf.rect(margem, yBanco - 16, larguraPagina - margem * 2, alturaBanco, 'F')
      pdf.setTextColor(255, 255, 255)
      pdf.setFontSize(8)

      if (pdfFormatoUsdEn) {
        pdf.setFont('helvetica', 'bold')
        pdf.text('USD WIRE TRANSFER INSTRUCTIONS', larguraPagina / 2, yBanco, { align: 'center' })
        pdf.setFont('helvetica', 'normal')
        pdf.text('Account with: JPMorgan Chase Bank', margem + 12, yBanco + 17)
        pdf.text('SWIFT Code: CHASUS33', margem + 12, yBanco + 31)
        pdf.text('Beneficiary Bank: Itaú Unibanco S.A.', margem + 12, yBanco + 45)
        pdf.text('SWIFT Code: ITAUBRSP', margem + 12, yBanco + 59)
        pdf.text('Beneficiary Customer: COUTO E OTERO INTERMEDIACAO LTDA', margem + 12, yBanco + 73)
        pdf.text('Branch / Account: 4508 / 0099842-6', margem + 12, yBanco + 87)
        pdf.text('IBAN: BR8460701190045080000998426C1', margem + 12, yBanco + 101)
      } else {
        pdf.setFont('helvetica', 'bold')
        pdf.text('BANCO BS2 - 218 - BS2 - AGÊNCIA 0001 CONTA: 8749272', larguraPagina / 2, yBanco, { align: 'center' })
        pdf.text('BANCO ITAÚ - AG. 4508 CONTA: 99842-6 CHAVE PIX E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', larguraPagina / 2, yBanco + 15, { align: 'center' })
        pdf.text('BANCO CONTABILIZEI DOCK IP S.A. 301 - AG: 0001 CONTA 311413-7 CHAVE PIX CNPJ: 41.456.630/0001-52', larguraPagina / 2, yBanco + 30, { align: 'center' })
      }

      pdf.setTextColor(0, 0, 0)

      const yAssinatura = yBanco + (pdfFormatoUsdEn ? 142 : 68)
      const xAssinaturaCentro = larguraPagina / 2 - 28
      pdf.setDrawColor(70, 70, 70)
      pdf.setLineWidth(0.4)
      pdf.line(xAssinaturaCentro - 68, yAssinatura - 5, xAssinaturaCentro + 68, yAssinatura - 5)
      pdf.setFont('times', 'italic')
      pdf.setFontSize(10)
      pdf.text('Marcos Paulo Otero', xAssinaturaCentro, yAssinatura - 10, { align: 'center' })
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', xAssinaturaCentro, yAssinatura + 8, { align: 'center' })
      pdf.text('CNPJ: 41.456.630/0001-52', xAssinaturaCentro, yAssinatura + 19, { align: 'center' })

      const xQr = larguraPagina - margem - 92
      const yQr = yBanco + 48

      if (!pdfFormatoUsdEn && qrPixBase64) {
        try {
          pdf.addImage(qrPixBase64, xQr, yQr, 72, 72)
        } catch (error) {
          console.log('QR Code PIX não pôde ser inserido no PDF:', error)
          pdf.setDrawColor(0, 0, 0)
          pdf.rect(xQr, yQr, 72, 72)
          pdf.setFont('helvetica', 'bold')
          pdf.setFontSize(7)
          pdf.text('PIX CNPJ', xQr + 36, yQr + 34, { align: 'center' })
          pdf.setFont('helvetica', 'normal')
          pdf.setFontSize(5.5)
          pdf.text('41.456.630/0001-52', xQr + 36, yQr + 46, { align: 'center' })
        }
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(6)
        pdf.text('PIX CNPJ', xQr + 36, yQr + 82, { align: 'center' })
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(5.5)
        pdf.text(rotuloPdf('Escaneie para pagar', 'Scan to pay'), xQr + 36, yQr + 91, { align: 'center' })
      } else if (!pdfFormatoUsdEn) {
        pdf.setDrawColor(0, 0, 0)
        pdf.rect(xQr, yQr, 72, 72)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(7)
        pdf.text('PIX CNPJ', xQr + 36, yQr + 34, { align: 'center' })
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(5.5)
        pdf.text('41.456.630/0001-52', xQr + 36, yQr + 46, { align: 'center' })
      }

      if (emissorObservacoes) {
        pdf.setFontSize(7)
        pdf.text(`${rotuloPdf('Observações', 'Notes')}: ${emissorObservacoes}`, margem, yAssinatura + 48, {
          maxWidth: larguraPagina - margem * 2 - 105,
        })
      }

      const blob = pdf.output('blob') as Blob
      const nomeArquivo = `${emissorEmbarqueSelecionado.id}/${Date.now()}-fatura-${emissorNumeroFatura.replace(/[^A-Z0-9_-]/gi, '-')}.pdf`

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(nomeArquivo, blob, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) throw new Error(erroUpload.message)

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)
      const urlPdf = urlData.publicUrl
      const faturaPrincipal = faturaDoEmbarque(emissorEmbarqueSelecionado.id)
      const faturaExistente = ehFaturaImpostos ? null : faturaPrincipal
      const caminhoAntigo =
        ehFaturaImpostos
          ? null
          : extrairCaminhoStorage(
              faturaExistente?.arquivo_pdf
            )

      /*
        Na reemissão o PDF antigo NÃO é apagado.
        Ele vira documento interno do histórico.
      */
      if (
        ehReemissaoJuros &&
        faturaExistente?.id &&
        faturaExistente.arquivo_pdf
      ) {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        const {
          error: erroHistorico,
        } = await supabase
          .from('fatura_arquivos')
          .insert([
            {
              fatura_id:
                faturaExistente.id,

              embarque_id:
                emissorEmbarqueSelecionado.id,

              usuario_id:
                emissorUsuarioId ||
                emissorEmbarqueSelecionado.usuario_id ||
                null,

              tipo:
                'FATURA_ANTERIOR_REEMISSAO',

              nome:
                `Fatura anterior ${faturaExistente.numero_fatura || emissorNumeroFatura || ''} - substituída por reemissão`.trim(),

              url:
                faturaExistente.arquivo_pdf,

              caminho:
                caminhoAntigo ||
                null,

              visivel_cliente:
                false,

              criado_por:
                user?.id ||
                null,
            },
          ])

        if (erroHistorico) {
          throw new Error(
            'Não foi possível preservar a fatura anterior: ' +
            erroHistorico.message
          )
        }
      }

      /* HC_INTEGRIDADE_DOCUMENTOS_V1:
         Emissao normal gera novo PDF sem apagar o arquivo anterior antes
         de atualizar o banco. O historico fica preservado no Storage. */
      const payloadFatura: any = {
        embarque_id: emissorEmbarqueSelecionado.id,

        usuario_id:
          emissorUsuarioId ||
          (
            ehRegeracaoPdf
              ? faturaExistente?.usuario_id
              : null
          ) ||
          emissorEmbarqueSelecionado.usuario_id ||
          null,

        numero_fatura:
          emissorNumeroFatura ||
          null,
        arquivo_pdf: urlPdf,
        visivel_cliente:
          ehRegeracaoPdf
            ? faturaExistente?.visivel_cliente !== false
            : emissorVisivelCliente,
        observacoes: [
          (
            ehReemissaoJuros ||
            ehRegeracaoPdf
          )
            ? faturaExistente?.observacoes || ''
            : '',

          emissorObservacoes || '',

          ehReemissaoJuros
            ? (
                `Reemissão por atraso. ` +
                `Vencimento original: ${dataBR(reemissaoVencimentoOriginal)}. ` +
                `Novo vencimento: ${dataBR(emissorVencimento)}. ` +
                `Valor anterior: ${moeda(calculoReemissao.valorBase)}. ` +
                `Multa: ${formatarValorSimples(calculoReemissao.multaPercentual)}%. ` +
                `Juros: ${formatarValorSimples(calculoReemissao.jurosMensalPercentual)}% a.m. ` +
                `Dias em atraso: ${calculoReemissao.diasAtraso}. ` +
                `Novo total: ${moeda(totalClientePdfBRL)}.`
              )
            : '',
        ]
          .filter(Boolean)
          .join(' | ') ||
          null,
        cliente_faturamento_id:
          emissorClienteSelecionado?.id ||
          (
            ehRegeracaoPdf
              ? faturaExistente?.cliente_faturamento_id
              : null
          ) ||
          null,
        dados_cliente_faturamento: (ehRegeracaoPdf || ehReemissaoJuros)
          ? dadosCliente
          : { ...dadosCliente, cambio_moedas: Object.fromEntries(MOEDAS_ADICIONAIS.map((codigo) => [codigo, {
              taxa_base: numero(emissorTaxasAdicionais[codigo]),
              data_cotacao: emissorDatasAdicionais[codigo] || null,
              taxa_final: taxaConversaoItemFatura(codigo),
            }])) },
        itens_fatura: itensClientePdf,
        valor_total: totalClientePdfBRL,
        valor_usd: totalClientePdfUSD,
        taxa_conversao:
          (
            ehReemissaoJuros ||
            ehRegeracaoPdf
          )
            ? numero(
                faturaExistente?.taxa_conversao
              )
            : taxaConversaoFinal(),

        spread:
          (
            ehReemissaoJuros ||
            ehRegeracaoPdf
          )
            ? numero(
                faturaExistente?.spread
              )
            : numero(emissorSpread),
        vencimento: emissorVencimento || null,
        tipo_fatura: ehFaturaImpostos ? 'IMPOSTOS' : 'FRETE',
        fatura_complementar: ehFaturaImpostos,
        fatura_principal_id: ehFaturaImpostos ? faturaPrincipal?.id || null : null,
        valor_impostos: ehFaturaImpostos ? totalClientePdfBRL : 0,
      }

      if (ehFaturaImpostos && faturaPrincipal?.id) {
        const { error } = await supabase.from('fatura_arquivos').insert([
          {
            fatura_id: faturaPrincipal.id,
            embarque_id: emissorEmbarqueSelecionado.id,
            usuario_id: emissorUsuarioId || emissorEmbarqueSelecionado.usuario_id || null,
            tipo: 'FATURA_COMPLEMENTAR_IMPOSTOS',
            nome: `Fatura complementar impostos ${emissorNumeroFatura || emissorEmbarqueSelecionado.awb || ''}`.trim(),
            url: urlPdf,
            caminho: nomeArquivo,
          },
        ])

        if (error) {
          throw new Error('Fatura complementar gerada, mas houve erro ao salvar como anexo extra: ' + error.message)
        }
      } else if (faturaExistente) {
        const { error } = await supabase.from('faturas').update(payloadFatura).eq('id', faturaExistente.id)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase.from('faturas').insert([payloadFatura])
        if (error) throw new Error(error.message)
      }

      if (!ehRegeracaoPdf) {
        await garantirLoginVinculadoAoEmbarque()
        await salvarFinanceiroDaFatura(urlPdf)

        await enviarEmailClienteFatura({
        tipo: 'FATURA_DISPONIVEL',
        fatura: payloadFatura,
        mensagem:
          ehReemissaoJuros
            ? 'Fatura reemitida com encargos por atraso e novo vencimento disponível no Portal HC Connect.'
            : 'Nova fatura disponível no Portal HC Connect.',
        dados: {
          Documento: ehFaturaImpostos ? 'Fatura de impostos/taxas' : 'Fatura',
          Vencimento: dataBR(emissorVencimento),
          Valor: moeda(payloadFatura.valor_total),
        },
        })
      }

      const mensagemSucesso =
        ehRegeracaoPdf
          ? 'PDF regenerado com sucesso. Valores, vencimento e Financeiro foram mantidos sem alteração.'
          : ehFaturaImpostos
            ? 'Fatura complementar de impostos emitida como anexo extra. O PDF principal não foi substituído e o valor foi somado ao processo.'
        : emissorUsuarioId
          ? 'Fatura emitida, salva, vinculada ao AWB/login e lançada em Processos Faturados.'
          : 'Fatura emitida, salva e lançada em Processos Faturados. Nenhum login foi vinculado agora; quando o cliente fizer cadastro, vincule o login ao AWB para liberar esta fatura no portal.'

      if (!mostrarPdfNaAbaHC(abaPdf, urlPdf)) {
        alert('Fatura salva, mas o navegador bloqueou a abertura do PDF. Autorize pop-ups ou use Abrir na listagem.')
      }
      alert(mensagemSucesso)
      limparEmissor()
      setAbaAtiva('FATURAS')
      carregar()
    } catch (error: any) {
      fecharAbaPdfHC(abaPdf)
      console.error(error)
      alert(
        `Erro ao emitir fatura: ${error?.message || error}\n\nSe o erro mencionar uma coluna da tabela faturas, rode primeiro o SQL de atualização que eu enviei.`
      )
    } finally {
      setSalvandoEmissao(false)
    }
  }


  function renderFormularioRecibo() {
    if (!reciboSelecionado) return null

    const faturaReciboAtual = faturaDoEmbarque(reciboSelecionado.id)
    const clientesRecibo = clientesFaturamentoReciboFiltrados()
    const clienteReciboSelecionado = clienteFaturamentoReciboSelecionado()
    const dadosClienteRecibo = dadosClienteFiscalRecibo(faturaReciboAtual, reciboSelecionado)
    const ehReciboComplementar = !!reciboComplementarSelecionado

    const referenciaDocumentoRecibo = ehReciboComplementar
      ? String(
          reciboComplementarSelecionado?.nome ||
            reciboComplementarSelecionado?.tipo ||
            'Fatura complementar'
        )
      : faturaReciboAtual?.numero_fatura || '-'

    const valorBaseRecibo = ehReciboComplementar
      ? numero(reciboComplementarSelecionado?.valor_total)
      : valorPadraoRecibo(reciboSelecionado)

    return (
<section id="form_recibo" className="border border-green-700 rounded-3xl bg-green-950/10 p-7 mb-8">
  <div className="flex flex-col lg:flex-row justify-between gap-5 mb-7">
    <div>
      <p className="text-green-400 font-bold mb-2">
        {ehReciboComplementar
          ? 'Emitir recibo complementar'
          : 'Emitir recibo'}
      </p>
      <h2 className="text-2xl font-black">
        {ehReciboComplementar
          ? 'Recibo complementar do AWB '
          : 'Recibo do AWB '}
        {reciboSelecionado.awb}
      </h2>
      <p className="text-slate-400 text-sm">
        {ehReciboComplementar
          ? 'O PDF será vinculado à fatura complementar selecionada, sem substituir o recibo principal e sem duplicar valores no Financeiro.'
          : 'Informe a data em que o pagamento entrou no banco. O sistema vai gerar o PDF, liberar para o cliente e atualizar Processos Faturados.'}
      </p>
    </div>

    <button
      onClick={limparRecibo}
      className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-2xl font-bold h-fit"
    >
      Cancelar
    </button>
  </div>

  <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
    <InfoPacote
      label={ehReciboComplementar ? 'Fatura complementar' : 'Fatura'}
      valor={referenciaDocumentoRecibo}
    />
    <InfoPacote label="Cliente do embarque" valor={reciboSelecionado.cliente_final || reciboSelecionado.importador || '-'} />
    <InfoPacote
      label={ehReciboComplementar ? 'Valor complementar' : 'Valor base'}
      valor={
        valorBaseRecibo > 0
          ? moeda(valorBaseRecibo)
          : 'Informe o valor recebido'
      }
      destaque
    />
    <InfoPacote
      label="Status financeiro"
      valor={
        ehReciboComplementar
          ? 'Histórico complementar'
          : statusPagamentoFinanceiro(
              financeiroDoEmbarque(reciboSelecionado)
            ).label
      }
    />

    <div className="md:col-span-4 rounded-2xl border border-blue-900 bg-[#071225] p-5">
      <div className="flex flex-col lg:flex-row justify-between gap-4 mb-4">
        <div>
          <h3 className="text-xl font-black text-white">Cliente fiscal do recibo</h3>
          <p className="text-slate-400 text-sm">
            O recibo usará os dados da lista de Clientes Faturamento, igual ao emissor de faturas.
          </p>
        </div>

        <Link
          href="/admin/clientes-faturamento"
          className="bg-purple-600 hover:bg-purple-500 px-4 py-3 rounded-xl font-bold h-fit text-center"
        >
          Clientes Faturamento
        </Link>
      </div>

      <input
        value={buscaClienteRecibo}
        onChange={(e) => setBuscaClienteRecibo(e.target.value)}
        placeholder="Buscar cliente fiscal por nome, CNPJ, CPF, e-mail ou código HC..."
        className="mb-3 w-full"
      />

      <select
        value={reciboClienteId}
        onChange={(e) => setReciboClienteId(e.target.value)}
        className="w-full"
      >
        <option value="">Selecione o cliente fiscal</option>
        {clientesRecibo.map((cliente: any) => (
          <option key={cliente.id} value={cliente.id}>
            {(cliente.codigo_hc ? String(cliente.codigo_hc) + ' - ' : '')}
            {cliente.nome_empresa || cliente.razao_social || 'Cliente sem nome'}
            {' - '}
            {cliente.cnpj || cliente.cpf || 'sem documento'}
          </option>
        ))}
      </select>

      {buscandoClientesEmissor && (
        <p className="mt-2 text-xs text-blue-300">
          Buscando clientes cadastrados...
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <InfoPacote label="Razão social / Nome" valor={dadosClienteRecibo.nome || '-'} destaque />
        <InfoPacote label="CNPJ / CPF" valor={dadosClienteRecibo.documento || '-'} destaque />
        <InfoPacote label="E-mail" valor={dadosClienteRecibo.email || '-'} />
        <InfoPacote label="Endereço" valor={dadosClienteRecibo.endereco || '-'} />
        <InfoPacote
          label="Cidade / UF / CEP"
          valor={[dadosClienteRecibo.cidade, dadosClienteRecibo.estado, dadosClienteRecibo.cep].filter(Boolean).join(' / ') || '-'}
        />
        <InfoPacote label="Contato" valor={dadosClienteRecibo.contato || '-'} />
      </div>

      {!clienteReciboSelecionado && (
        <p className="mt-3 text-xs text-yellow-300">
          Selecione o cliente fiscal cadastrado para emitir o recibo com os dados corretos da base Clientes Faturamento.
        </p>
      )}
    </div>

    <div>
      <label className="block text-sm font-black text-slate-300 mb-2">Data do recebimento</label>
      <input
        type="date"
        value={dataRecebimentoRecibo}
        onChange={(e) => setDataRecebimentoRecibo(e.target.value)}
      />
    </div>

    <div>
      <label className="block text-sm font-black text-slate-300 mb-2">Valor recebido</label>
      <input
        value={formatarEntradaValorBR(valorRecebidoRecibo)}
        inputMode="decimal"
        onChange={(e) => setValorRecebidoRecibo(formatarEntradaValorBR(e.target.value))}
        placeholder="Ex: 1.359,29"
      />
    </div>

    <div>
      <label className="block text-sm font-black text-slate-300 mb-2">Forma de recebimento</label>
      <input
        value={formaRecebimentoRecibo}
        onChange={(e) => setFormaRecebimentoRecibo(e.target.value)}
        placeholder="PIX, boleto, transferência..."
      />
    </div>

    {/* HC_BANCO_RECIBO_V1 */}
    <div>
      <label className="block text-sm font-black text-slate-300 mb-2">Banco que recebeu <span className="text-red-400">*</span></label>
      <select value={reciboContaBancariaId} onChange={(e) => setReciboContaBancariaId(e.target.value)} className="w-full">
        <option value="">Selecione o banco/conta</option>
        {contasBancariasRecibo.map((conta) => (
          <option key={conta.id} value={conta.id}>{rotuloContaRecibo(conta)}</option>
        ))}
      </select>
      {erroContasRecibo ? <p className="mt-1 text-[11px] text-amber-300">Mostrando bancos padrão da HC (contas do Caixa & Fundo não carregaram: {erroContasRecibo}).</p> : null}
    </div>

    <textarea
      value={observacoesRecibo}
      onChange={(e) => setObservacoesRecibo(e.target.value)}
      placeholder="Observações que devem constar no recibo ou histórico financeiro"
      className="md:col-span-4 min-h-[90px]"
    />

    <div className="md:col-span-4 border border-green-500/40 bg-green-500/10 rounded-2xl p-4 text-green-200 text-sm">
      {ehReciboComplementar
        ? 'O recibo complementar será salvo como documento adicional, vinculado à complementar selecionada. O recibo principal e os totais financeiros serão mantidos.'
        : 'Ao emitir, o recibo será salvo em Faturas clientes, ficará disponível para o cliente no portal e o AWB será marcado como recebido em Financeiro > Processos Faturados.'}
    </div>

    <button
      onClick={gerarPdfReciboHC}
      disabled={emitindoRecibo}
      className="md:col-span-4 bg-green-600 hover:bg-green-500 rounded-2xl font-bold disabled:opacity-60 py-4"
    >
      {emitindoRecibo
        ? 'Gerando recibo...'
        : ehReciboComplementar
          ? 'Gerar recibo complementar'
          : 'Gerar recibo e registrar recebimento'}
    </button>
  </div>
</section>
    )
  }


  // HC_ABA_COMPROVANTES_FORMAIS_V1: painel de comprovantes recebidos (antes no topo de Faturas clientes).
  function renderPainelComprovantes() {
    return (
      <>
      {/* HC_COMPROVANTES_PAINEL_V1: triagem de comprovantes no topo de Faturas Clientes. */}
      <section id="painel_comprovantes_faturas" className="mb-6 rounded-3xl border border-blue-800 bg-[#071225] p-5 lg:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-blue-400">Acompanhamento de pagamentos</p>
            <h2 className="mt-1 text-2xl font-black text-white">Comprovantes recebidos</h2>
            <p className="mt-1 text-sm text-slate-400">
              Processos com comprovante enviado pelo cliente ou anexado à fatura. Inclui faturas arquivadas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => { void atualizarPainelComprovantes() }}
            disabled={atualizandoPainelComprovantes}
            className="rounded-xl border border-blue-700 bg-blue-900/20 px-4 py-2.5 text-sm font-black text-blue-200 hover:bg-blue-900/50 disabled:opacity-50"
          >
            {atualizandoPainelComprovantes ? 'Atualizando...' : '↻ Atualizar comprovantes'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="rounded-2xl border border-blue-800 bg-[#020817] p-4">
            <p className="text-xs font-black uppercase text-blue-300">Comprovantes anexados</p>
            <p className="mt-1 text-3xl font-black text-white">{painelComprovantesFaturas.todos.length}</p>
            <p className="mt-1 text-xs text-slate-400">{painelComprovantesFaturas.enviadosPeloCliente} pelo portal • {painelComprovantesFaturas.anexadosAvulsos} em anexos</p>
          </div>
          <div className="rounded-2xl border border-amber-600/60 bg-amber-950/15 p-4">
            <p className="text-xs font-black uppercase text-amber-300">Com comprovante, sem recibo</p>
            <p className="mt-1 text-3xl font-black text-amber-200">{painelComprovantesFaturas.pendentes.length}</p>
            <p className="mt-1 text-xs text-slate-400">Precisam de conferência ou emissão de recibo</p>
          </div>
          <div className="rounded-2xl border border-amber-700 bg-[#020817] p-4">
            <p className="text-xs font-black uppercase text-amber-300">Conferir vínculo de recibo</p>
            <p className="mt-1 text-3xl font-black text-amber-200">{painelComprovantesFaturas.conciliacao.length}</p>
            <p className="mt-1 text-xs text-slate-400">Existe recibo formal em outro registro do mesmo processo</p>
          </div>
          <div className="rounded-2xl border border-green-800 bg-[#020817] p-4">
            <p className="text-xs font-black uppercase text-green-300">Comprovante e recibo</p>
            <p className="mt-1 text-3xl font-black text-green-200">{painelComprovantesFaturas.comRecibo}</p>
            <p className="mt-1 text-xs text-slate-400">Recibo PDF já registrado na fatura</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setVisaoComprovantes('PENDENTES'); setMostrarTodosComprovantes(false) }}
              className={visaoComprovantes === 'PENDENTES'
                ? 'rounded-xl bg-amber-600 px-4 py-2 text-sm font-black text-white'
                : 'rounded-xl border border-slate-700 bg-[#020817] px-4 py-2 text-sm font-black text-slate-300 hover:bg-slate-800'}
            >
              Sem recibo ({painelComprovantesFaturas.pendentes.length})
            </button>
            <button
              type="button"
              onClick={() => { setVisaoComprovantes('CONCILIACAO'); setMostrarTodosComprovantes(false) }}
              className={visaoComprovantes === 'CONCILIACAO'
                ? 'rounded-xl bg-amber-600 px-4 py-2 text-sm font-black text-white'
                : 'rounded-xl border border-amber-700 bg-[#020817] px-4 py-2 text-sm font-black text-amber-300 hover:bg-amber-950/40'}
            >
              Conferir vínculos ({painelComprovantesFaturas.conciliacao.length})
            </button>
            <button
              type="button"
              onClick={() => { setVisaoComprovantes('TODOS'); setMostrarTodosComprovantes(false) }}
              className={visaoComprovantes === 'TODOS'
                ? 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-black text-white'
                : 'rounded-xl border border-slate-700 bg-[#020817] px-4 py-2 text-sm font-black text-slate-300 hover:bg-slate-800'}
            >
              Todos recebidos ({painelComprovantesFaturas.todos.length})
            </button>
          </div>
          <p className="text-xs text-slate-500">Atualização automática ao voltar à janela e a cada 90 segundos.</p>
        </div>

        {(() => {
          const lista = visaoComprovantes === 'PENDENTES'
            ? painelComprovantesFaturas.pendentes
            : visaoComprovantes === 'CONCILIACAO'
              ? painelComprovantesFaturas.conciliacao
              : painelComprovantesFaturas.todos
          const visiveis = mostrarTodosComprovantes ? lista : lista.slice(0, 5)
          return (
            <>
              <div className="mt-3 max-h-[470px] space-y-2 overflow-y-auto pr-1">
                {lista.length === 0 ? (
                  <div className="rounded-xl border border-blue-900 bg-[#020817] p-4 text-sm text-slate-400">
                    {visaoComprovantes === 'PENDENTES'
                      ? 'Nenhuma fatura sem recibo e sem conflito identificado entre as faturas carregadas.'
                      : visaoComprovantes === 'CONCILIACAO'
                        ? 'Nenhum recibo formal em outro registro exigindo conferência.'
                        : 'Nenhum comprovante identificado entre as faturas carregadas.'}
                  </div>
                ) : visiveis.map((item) => (
                  <div key={item.fatura.id} className="flex flex-col gap-3 rounded-xl border border-blue-900 bg-[#020817] p-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-white">{item.formal ? 'Processo formal' : 'AWB / Processo'} {item.processo}</span>
                        <span className={item.rejeitado
                          ? 'rounded-md border border-red-700 px-2 py-0.5 text-xs font-bold text-red-300'
                          : item.reciboEmitido
                            ? 'rounded-md border border-green-700 px-2 py-0.5 text-xs font-bold text-green-300'
                            : 'rounded-md border border-amber-700 px-2 py-0.5 text-xs font-bold text-amber-300'}
                        >
                          {item.rejeitado ? 'Comprovante rejeitado' : item.reciboEmitido ? 'Recibo emitido' : item.requerConciliacao ? 'Recibo formal localizado — conferir vínculo' : 'Aguardando recibo'}
                        </span>
                        {item.fatura.arquivado_admin && <span className="text-xs font-bold text-slate-400">Arquivada</span>}
                      </div>
                      <p className="mt-1 truncate text-sm text-slate-300">{item.cliente} • Fatura {item.fatura.numero_fatura || 'sem número'}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {item.enviadoPeloCliente ? 'Enviado pelo cliente' : 'Comprovante anexado'}
                        {' • '}{dataBR(item.dataComprovante)}
                        {item.rejeitado && item.fatura.observacao_pagamento ? ` • ${item.fatura.observacao_pagamento}` : ''}
                      </p>
                      {item.requerConciliacao && (
                        <p className="mt-2 text-xs font-bold text-amber-300">
                          Recibo formal já localizado{item.reciboOutraFatura?.numero_fatura ? ` na fatura ${item.reciboOutraFatura.numero_fatura}` : ''}.
                          {' '}Registro do comprovante: {item.valorBase ? moeda(item.valorBase) : 'valor não informado'}.
                          {' '}Fatura formal: {item.valorFormal ? moeda(item.valorFormal) : 'valor a conferir'}.
                          {item.valorDivergente ? ' Valores diferentes: verificar se são cobranças distintas, sem reemitir recibo.' : ' Conferir os vínculos antes de qualquer reemissão.'}
                          {item.quantidadeRecibosFormais > 1 ? ' Há múltiplos recibos formais correspondentes: conferir manualmente.' : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={item.comprovanteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-purple-700 px-3 py-2 text-center text-xs font-black text-white hover:bg-purple-600"
                      >
                        Ver comprovante
                      </Link>
                      <button
                        type="button"
                        onClick={() => abrirProcessoDoPainelComprovantes(item)}
                        className="rounded-lg border border-blue-700 bg-blue-900/20 px-3 py-2 text-xs font-black text-blue-200 hover:bg-blue-900/50"
                      >
                        Abrir processo
                      </button>
                      {!item.reciboEmitido && (
                        <button
                          type="button"
                          onClick={() => removerComprovanteDoPainel(item)}
                          className="rounded-lg bg-red-800 px-3 py-2 text-xs font-black text-white hover:bg-red-700"
                          title="Cliente enviou o comprovante errado: remove para ele enviar o correto"
                        >
                          Remover comprovante
                        </button>
                      )}
                      {item.reciboOutraFatura?.recibo_pdf && (
                        <Link href={item.reciboOutraFatura.recibo_pdf} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-amber-700 px-3 py-2 text-center text-xs font-black text-amber-200 hover:bg-amber-950/30">
                          Abrir recibo formal
                        </Link>
                      )}
                      {!item.reciboEmitido && item.podeEmitirRecibo && (
                        <button
                          type="button"
                          onClick={() => emitirReciboDoPainelComprovantes(item)}
                          className="rounded-lg bg-green-700 px-3 py-2 text-xs font-black text-white hover:bg-green-600"
                        >
                          Emitir recibo
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {lista.length > 5 && (
                <button
                  type="button"
                  onClick={() => setMostrarTodosComprovantes((atual) => !atual)}
                  className="mt-3 rounded-xl border border-blue-800 px-4 py-2 text-sm font-black text-blue-200 hover:bg-blue-900/30"
                >
                  {mostrarTodosComprovantes ? 'Mostrar menos' : `Ver todos os ${lista.length} processos`}
                </button>
              )}
            </>
          )
        })()}
        <p className="mt-4 text-xs text-slate-500">
          O comprovante anexado não confirma sozinho o pagamento. Antes de emitir, confira a análise e o lançamento financeiro.
        </p>
      </section>
      </>
    )
  }

  function renderAbaRecibos() {
    const termo = normalizarTexto(buscaRecibo)

    // Faturas arquivadas também precisam continuar disponíveis para reemissão
    // e para emissão de recibos de cobranças complementares.
    const faturasParaRecibo = faturas
      .filter((fatura) => !!fatura.arquivo_pdf && !ehFaturaLoteCourier(fatura))
      .map((fatura) => {
        const embarque =
          embarques.find((item) => String(item.id) === String(fatura.embarque_id)) ||
          null

        return {
          fatura,
          embarque,
        }
      })
      .filter(({ fatura, embarque }) => {
        if (!embarque) return false
        if (!termo) return true

        const base = normalizarTexto(`
          ${fatura.numero_fatura || ''}
          ${embarque.awb || ''}
          ${embarque.cliente_final || ''}
          ${embarque.exportador || ''}
          ${embarque.importador || ''}
          ${embarque.transportadora || ''}
          ${fatura.status_pagamento || ''}
        `)

        return base.includes(termo)
      })
      .slice(0, 150)

    return (
      <section className="space-y-6">
        <div className="rounded-3xl border border-green-800 bg-green-950/10 p-6 lg:p-7">
          <div className="flex flex-col lg:flex-row justify-between gap-5 mb-6">
            <div>
              <p className="text-green-400 font-bold mb-2">Emissor de recibos</p>
              <h2 className="text-3xl font-black">Emitir recibo vinculado ao AWB</h2>
              <p className="text-slate-400 text-sm mt-2">
                Localize a fatura, informe a data real do recebimento e o sistema registra em Processos Faturados.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setBuscaRecibo('')
                limparRecibo()
              }}
              className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-2xl font-bold h-fit"
            >
              Limpar recibo
            </button>
          </div>

          <input
            value={buscaRecibo}
            onChange={(e) => setBuscaRecibo(e.target.value)}
            placeholder="Buscar por AWB, cliente, número da fatura ou transportadora..."
            className="w-full mb-5"
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {faturasParaRecibo.map(({ fatura, embarque }) => {
              if (!embarque) return null

              const financeiro = financeiroDoEmbarque(embarque)
              const pagamento = statusPagamentoFinanceiro(financeiro)

              const faturasComplementares =
                documentosPacoteAdmin(embarque, fatura).filter(
                  documentoEhFaturaComplementar
                )

              return (
                <div
                  key={fatura.id}
                  className="rounded-3xl border border-blue-900 bg-[#020817] p-5"
                >
                  <div className="flex flex-col md:flex-row justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-slate-500 font-black">AWB / Fatura</p>
                      <h3 className="mt-1 text-2xl font-black text-blue-300">{embarque.awb || '-'}</h3>
                      <p className="text-slate-300 font-bold mt-1">Fatura: {fatura.numero_fatura || '-'}</p>
                      <p className="text-slate-500 text-sm mt-1">
                        {embarque.cliente_final || embarque.importador || '-'} • {embarque.transportadora || '-'}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 min-w-[160px]">
                      {fatura.recibo_pdf ? (
                        <a
                          href={fatura.recibo_pdf}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl bg-green-600 px-4 py-3 text-center text-sm font-black text-white hover:bg-green-500"
                        >
                          Abrir recibo
                        </a>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => abrirEmissaoRecibo(embarque)}
                        className="rounded-xl bg-green-600 px-4 py-3 text-sm font-black text-white hover:bg-green-500"
                      >
                        {fatura.recibo_pdf ? 'Reemitir recibo' : 'Emitir recibo'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-5">
                    <InfoPacote label="Valor fatura" valor={moeda(valorPadraoRecibo(embarque))} destaque />
                    <InfoPacote label="Vencimento" valor={dataBR(normalizarData(fatura.vencimento) || normalizarData(vencimentoFinanceiro(financeiro)))} />
                    <InfoPacote label="Recebimento" valor={dataBR(normalizarData(recebimentoFinanceiro(financeiro)) || fatura.data_pagamento)} />
                    <InfoPacote label="Status financeiro" valor={pagamento.label} />
                  </div>

                  <div className="mt-5 rounded-2xl border border-yellow-700 bg-yellow-950/10 p-4">
                      <div className="mb-3">
                        <p className="font-black text-yellow-300">
                          Faturas complementares
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          Emita o recibo específico de cada cobrança complementar.
                        </p>
                      </div>

                      {faturasComplementares.length === 0 ? (
                        <div className="rounded-xl border border-yellow-900 bg-[#071225] p-4">
                          <p className="font-black text-yellow-200">
                            Nenhuma fatura complementar vinculada a este AWB
                          </p>

                          <p className="mt-2 text-xs leading-5 text-slate-400">
                            Emita uma fatura do tipo Complementar — Impostos /
                            DOC / DTA ou anexe o PDF complementar no pacote de
                            documentos deste processo.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {faturasComplementares.map((documento: any) => {
                          const reciboComplementar =
                            reciboComplementarDoDocumento(documento)
                          const boletoVinculado =
                            boletoAssociadoAoDocumento(
                              embarque,
                              fatura,
                              documento
                            )

                          return (
                            <div
                              key={
                                String(documento.id || '') +
                                '-complementar'
                              }
                              className="flex flex-col gap-3 rounded-xl border border-yellow-900 bg-[#071225] p-4 md:flex-row md:items-center md:justify-between"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-black text-yellow-100">
                                  {documento.nome ||
                                    'Fatura complementar'}
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  {numero(documento.valor_total) > 0
                                    ? moeda(documento.valor_total)
                                    : 'Valor será informado na emissão do recibo'}
                                </p>

                                {boletoVinculado ? (
                                  <div className="mt-3 rounded-lg border border-blue-800 bg-blue-950/20 p-3">
                                    <p className="text-[11px] font-black uppercase tracking-wide text-blue-300">
                                      Boleto da mesma cobrança
                                    </p>
                                    <p className="mt-1 truncate text-xs text-slate-300">
                                      {boletoVinculado.nome || 'Boleto'}
                                    </p>
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                      <Link
                                        href={boletoVinculado.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="rounded-lg bg-blue-600 px-3 py-2 text-[11px] font-black text-white hover:bg-blue-500"
                                      >
                                        Abrir boleto
                                      </Link>
                                      <span
                                        className={
                                          reciboComplementar
                                            ? 'rounded-lg border border-green-700 bg-green-950/30 px-3 py-2 text-[11px] font-black text-green-300'
                                            : 'rounded-lg border border-yellow-700 bg-yellow-950/30 px-3 py-2 text-[11px] font-black text-yellow-300'
                                        }
                                      >
                                        {reciboComplementar
                                          ? 'Baixado pelo mesmo recibo'
                                          : 'Será baixado junto com a fatura'}
                                      </span>
                                    </div>
                                  </div>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap gap-2">
                                <Link
                                  href={documento.url}
                                  target="_blank"
                                  className="rounded-lg bg-yellow-600 px-3 py-2 text-xs font-black text-white hover:bg-yellow-500"
                                >
                                  Abrir fatura
                                </Link>

                                {reciboComplementar?.url && (
                                  <Link
                                    href={reciboComplementar.url}
                                    target="_blank"
                                    className="rounded-lg bg-green-700 px-3 py-2 text-xs font-black text-white hover:bg-green-600"
                                  >
                                    Abrir recibo
                                  </Link>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    abrirEmissaoReciboComplementar(
                                      embarque,
                                      documento
                                    )
                                  }
                                  className="rounded-lg bg-green-600 px-3 py-2 text-xs font-black text-white hover:bg-green-500"
                                >
                                  {reciboComplementar
                                    ? 'Reemitir recibo complementar'
                                    : 'Emitir recibo complementar'}
                                </button>
                              </div>
                            </div>
                          )
                          })}
                        </div>
                      )}
                    </div>
                </div>
              )
            })}
          </div>

          {faturasParaRecibo.length === 0 && (
            <div className="mt-5 rounded-2xl border border-blue-900 bg-[#020817] p-6 text-center text-slate-400">
              Nenhuma fatura emitida encontrada para gerar recibo.
            </div>
          )}
        </div>

        {renderFormularioRecibo()}
      </section>
    )
  }

  function taxaFinalFaturaAgente(
    moedaItem: MoedaFaturaAgente,
    baseUsd = agenteTaxaBaseUsd,
    baseEur = agenteTaxaBaseEur,
    spread = agenteSpread
  ) {
    if (moedaItem === 'BRL') return 1

    const base = moedaItem === 'USD' ? numero(baseUsd)
      : moedaItem === 'EUR' ? numero(baseEur)
      : numero(agenteTaxasAdicionais[moedaItem as MoedaAdicional])
    if (base <= 0) return 0

    return base * (1 + numero(spread) / 100)
  }

  function taxaFinalFaturaAgenteFormatada(moedaItem: MoedaFaturaAgente) {
    const taxa = taxaFinalFaturaAgente(moedaItem)
    if (taxa <= 0) return '-'
    return taxa.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
  }

  async function consultarCambioFaturaAgente() {
    setAgenteBuscandoCambio(true)
    try {
      const resposta = await fetch('/api/cambio-bacen', { cache: 'no-store' })
      const retorno = await resposta.json().catch(() => null)
      if (!resposta.ok) throw new Error(retorno?.error || 'Falha na consulta de câmbio')
      const novas = { ...agenteTaxasAdicionais }
      const datas = { ...agenteDatasAdicionais }
      for (const codigo of MOEDAS_ADICIONAIS) {
        const cotacao = retorno?.cotacoes_moedas?.[codigo]
        if (Number(cotacao?.valor || 0) > 0) {
          novas[codigo] = formatarTaxaCambioInputAdicional(cotacao.valor)
          datas[codigo] = String(cotacao.data || '')
        }
      }
      setAgenteTaxasAdicionais(novas)
      setAgenteDatasAdicionais(datas)
      const baseUsd = formatarTaxaCambioInput(retorno?.dolar_venda_dia?.valor)
      const baseEur = formatarTaxaCambioInput(retorno?.euro_venda_dia?.valor)
      if (baseUsd) setAgenteTaxaBaseUsd(baseUsd)
      if (baseEur) setAgenteTaxaBaseEur(baseEur)
      const spread = numero(agenteSpread)
      setItensFaturaAgente((atuais) => atuais.map((item) => {
        const original = numero(item.valor_original)
        const base = item.moeda === 'BRL' ? 1
          : item.moeda === 'USD' ? numero(baseUsd || agenteTaxaBaseUsd)
          : item.moeda === 'EUR' ? numero(baseEur || agenteTaxaBaseEur)
          : numero(novas[item.moeda as MoedaAdicional])
        const taxa = item.moeda === 'BRL' ? 1 : base * (1 + spread / 100)
        return { ...item, valor_brl: base > 0 && original !== 0 ? formatarNumeroInput(original * taxa) : '' }
      }))
      const faltantes = MOEDAS_ADICIONAIS.filter((codigo) => !numero(novas[codigo]))
      setAgenteAvisoCambio(faltantes.length
        ? `Câmbio BCB parcialmente atualizado. Sem cotação para: ${faltantes.join(', ')}. Preencha manualmente antes de emitir.`
        : 'Câmbio de GBP, CNY e HKD atualizado pelo Banco Central.')
    } catch (error: any) {
      setAgenteAvisoCambio(`Falha ao consultar BCB: ${error?.message || error}. Informe as taxas manualmente.`)
    } finally {
      setAgenteBuscandoCambio(false)
    }
  }

  function atualizarTaxaAgenteAdicional(codigo: MoedaAdicional, valor: string) {
    const formatada = formatarEntradaTaxaBR(valor, 6)
    const novas = { ...agenteTaxasAdicionais, [codigo]: formatada }
    setAgenteTaxasAdicionais(novas)
    setAgenteDatasAdicionais((anterior) => ({ ...anterior, [codigo]: '' }))
    setItensFaturaAgente((atuais) => atuais.map((item) => {
      if (item.moeda !== codigo) return item
      const original = numero(item.valor_original)
      const taxa = numero(formatada) * (1 + numero(agenteSpread) / 100)
      return { ...item, valor_brl: taxa > 0 && original !== 0 ? formatarNumeroInput(original * taxa) : '' }
    }))
  }

  function recalcularItensFaturaAgente(
    baseUsd = agenteTaxaBaseUsd,
    baseEur = agenteTaxaBaseEur,
    spread = agenteSpread
  ) {
    setItensFaturaAgente((atuais) =>
      atuais.map((item) => {
        const valorOriginal = numero(item.valor_original)
        const taxa = taxaFinalFaturaAgente(item.moeda, baseUsd, baseEur, spread)

        return {
          ...item,
          valor_brl: valorOriginal > 0 && taxa > 0 ? formatarNumeroInput(valorOriginal * taxa) : '',
        }
      })
    )
  }

  function atualizarItemFaturaAgente(
    id: string,
    campo: keyof ItemFaturaAgente,
    valor: string
  ) {
    setItensFaturaAgente((atuais) =>
      atuais.map((item) => {
        if (item.id !== id) return item

        const valorTratado = campo === 'valor_original' || campo === 'handling_embutido' ? formatarEntradaValorBR(valor) : valor
        const atualizado = { ...item, [campo]: valorTratado } as ItemFaturaAgente

        if (campo === 'valor_original' || campo === 'moeda') {
          const taxa = taxaFinalFaturaAgente(atualizado.moeda)
          const valorOriginal = numero(atualizado.valor_original)
          atualizado.valor_brl = valorOriginal > 0 && taxa > 0
            ? formatarNumeroInput(valorOriginal * taxa)
            : ''
        }

        return atualizado
      })
    )
  }

  // HC_FORMAL_PUXA_SERVICOS_EMBARQUE_V1: ao escolher o AWB, traz os serviços do embarque para a fatura formal
  // (somente se a tabela ainda estiver vazia, para não apagar o que já foi digitado).
  function preencherItensAgenteDoEmbarque(embarque: Embarque) {
    const servicos = servicosFinanceirosDoEmbarque((embarque as any).servicos_financeiros)
      .filter((servico) => normalizarTexto(servico.nome) !== 'VALOR DE COMPRA' && numero(servico.valor) !== 0)
    if (servicos.length === 0) return
    const moedaBase = normalizarMoedaItemFatura(embarque.moeda_cobranca || embarque.moeda || 'USD')
    setItensFaturaAgente((atuais) => {
      const temDigitado = atuais.some((item) => item.descricao.trim() || numero(item.valor_original) !== 0)
      if (temDigitado) return atuais
      return servicos.map((servico) => {
        const moedaItem = normalizarMoedaItemFatura(servico.moeda, moedaBase) as MoedaFaturaAgente
        const valorOriginal = Math.abs(numero(servico.valor))
        const taxa = taxaFinalFaturaAgente(moedaItem)
        return {
          ...novoItemFaturaAgente(),
          descricao: String(servico.nome).trim().toUpperCase(),
          moeda: moedaItem,
          valor_original: formatarNumeroInput(valorOriginal),
          valor_brl: taxa > 0 && valorOriginal > 0 ? formatarNumeroInput(valorOriginal * taxa) : '',
          observacao: '',
        }
      })
    })
  }

  function adicionarItemFaturaAgente() {
    setItensFaturaAgente((atuais) => [...atuais, novoItemFaturaAgente()])
  }

  function removerItemFaturaAgente(id: string) {
    setItensFaturaAgente((atuais) => {
      if (atuais.length === 1) return [novoItemFaturaAgente()]
      return atuais.filter((item) => item.id !== id)
    })
  }

  function sugerirNumeroFaturaAgente() {
    const data = agenteDataFatura || new Date().toISOString().slice(0, 10)
    const [ano, mes, dia] = data.split('-')
    const processo = String(agenteProcesso || '').replace(/\D/g, '').slice(-6).padStart(6, '0')
    return `HC${ano}${mes}${dia}${processo}-26`
  }

  function limparFaturaAgente() {
    setFaturaAgenteEditando(null)
    setAgenteEmbarqueId('')
    setAgenteProcesso('')
    setBuscaAgenteAwb('')
    setAgenteProcessoManual(false)
    setSugestoesAgenteAbertas(false)
    setAgenteClienteId('')
    setAvisoClienteAgente('')
    setAgenteUsuarioIds([])
    setAgenteNumeroFatura('')
    setAgenteDataFatura(new Date().toISOString().slice(0, 10))
    setAgenteVencimento('')
    setAgenteSpread('3')
    setAgenteTaxaBaseUsd('')
    setAgenteTaxaBaseEur('')
    setAgenteTaxasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setAgenteDatasAdicionais({...TAXAS_ADICIONAIS_VAZIAS})
    setAgenteAvisoCambio('')
    setAgenteObservacoes('')
    setAgenteVisivelCliente(true)
    setItensFaturaAgente([novoItemFaturaAgente()])
  }

  async function editarFaturaAgente(fatura: Fatura) {
    setAbaAtiva('COMPROVANTES') // HC_FATURAS_FORMAL_CONSOLIDADA_V2 / HC_ABA_COMPROVANTES_FORMAIS_V1
    if (fatura.recibo_pdf) {
      const continuar = confirm(
        'Esta fatura já possui recibo emitido.\n\n' +
          'A edição atualizará a fatura e o lançamento financeiro, mas não modificará o recibo existente. ' +
          'Depois de salvar, reemita o recibo se os valores tiverem sido alterados.\n\n' +
          'Deseja continuar?'
      )

      if (!continuar) return
    }

    const dados = fatura.dados_cliente_faturamento || {}
    const processo = String(dados.processo || '').trim()
    const documentoCliente = normalizarAwb(dados.documento || dados.cnpj || dados.cpf)
    const codigoCliente = normalizarTexto(dados.codigo_hc)
    const nomeCliente = normalizarTexto(dados.nome)

    const clienteCorrespondente = clientesFaturamento.find((cliente) => {
      if (fatura.cliente_faturamento_id && String(cliente.id) === String(fatura.cliente_faturamento_id)) {
        return true
      }

      const documentoCandidato = normalizarAwb(cliente.documento || cliente.cnpj || cliente.cpf)
      if (documentoCliente && documentoCandidato === documentoCliente) return true

      if (codigoCliente && normalizarTexto(cliente.codigo_hc) === codigoCliente) return true

      return nomeCliente && normalizarTexto(cliente.nome_empresa) === nomeCliente
    }) || null

    let itensSalvos: any[] = []

    if (Array.isArray(fatura.itens_fatura)) {
      itensSalvos = fatura.itens_fatura
    } else if (typeof fatura.itens_fatura === 'string') {
      try {
        const itensConvertidos = JSON.parse(fatura.itens_fatura)
        itensSalvos = Array.isArray(itensConvertidos) ? itensConvertidos : []
      } catch (error) {
        console.log('Não foi possível converter os itens da fatura de agente:', error)
      }
    }

    const itensCarregados: ItemFaturaAgente[] = itensSalvos.map((item: any) => {
      const moedaItem = String(item?.moeda || 'USD').toUpperCase()
      const moedaValida: MoedaFaturaAgente = normalizarMoedaItemFatura(moedaItem)

      return {
        id: `agente-edicao-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        descricao: String(item?.descricao || ''),
        moeda: moedaValida,
        valor_original: formatarNumeroInput(numero(item?.valor_original)),
        valor_brl: formatarNumeroInput(numero(item?.valor_brl)),
        observacao: String(item?.observacao || ''),
        handling_embutido: numero(item?.handling_embutido) > 0 ? formatarNumeroInput(numero(item?.handling_embutido)) : '', // HC_HANDLING_EMBUTIDO_FORMAL_V1
      }
    })

    const observacoesSalvas = String(
      dados.observacoes_agente ?? fatura.observacoes ?? ''
    )
      .replace(`Fatura de agente de carga - processo ${processo}.`, '')
      .trim()

    const formatarTaxaInput = (valor: any) => {
      const taxa = numero(valor)
      if (taxa <= 0) return ''
      return String(taxa).replace('.', ',')
    }

    const { data: vinculosClientes, error: erroVinculosClientes } = await supabase
      .from('fatura_clientes')
      .select('cliente_id')
      .eq('fatura_id', fatura.id)

    if (erroVinculosClientes) {
      console.log('Não foi possível carregar os clientes vinculados à fatura:', erroVinculosClientes)
    }

    const clientesVinculados = Array.from(
      new Set(
        [
          ...((vinculosClientes || []).map((item: any) => String(item.cliente_id || ''))),
          String(fatura.usuario_id || ''),
        ].filter(Boolean)
      )
    )

    const embarquesDoProcesso = embarques.filter((item) =>
      normalizarAwb(item.awb) === normalizarAwb(processo)
    )
    const embarqueDaFatura = fatura.embarque_id
      ? embarques.find((item) => item.id === fatura.embarque_id)
      : embarquesDoProcesso.length === 1 ? embarquesDoProcesso[0] : null
    setAgenteEmbarqueId(embarqueDaFatura?.id || '')
    setFaturaAgenteEditando(fatura)
    setAvisoClienteAgente('')
    setAgenteProcesso(embarqueDaFatura?.awb || processo)
    setBuscaAgenteAwb(embarqueDaFatura?.awb || '')
    setAgenteProcessoManual(!embarqueDaFatura?.id)
    setSugestoesAgenteAbertas(false)
    setAgenteClienteId(clienteCorrespondente?.id || String(fatura.cliente_faturamento_id || ''))
    setAgenteUsuarioIds(clientesVinculados)
    setAgenteNumeroFatura(String(fatura.numero_fatura || ''))
    setAgenteDataFatura(
      normalizarData(dados.data_fatura) ||
        normalizarData(String(fatura.criado_em || '').slice(0, 10)) ||
        new Date().toISOString().slice(0, 10)
    )
    setAgenteVencimento(normalizarData(fatura.vencimento) || '')
    setAgenteSpread(formatarTaxaInput(fatura.spread) || '0')
    setAgenteTaxaBaseUsd(formatarTaxaInput(dados.taxa_base_usd))
    setAgenteTaxaBaseEur(formatarTaxaInput(dados.taxa_base_eur))
    setAgenteTaxasAdicionais(Object.fromEntries(MOEDAS_ADICIONAIS.map((codigo) => [codigo,
      formatarTaxaInput(dados.taxa_base_moedas?.[codigo] || dados.cambio_moedas?.[codigo]?.taxa_base)
    ])) as Record<MoedaAdicional, string>)
    setAgenteDatasAdicionais(Object.fromEntries(MOEDAS_ADICIONAIS.map((codigo) => [codigo,
      String(dados.datas_cotacao_moedas?.[codigo] || '')
    ])) as Record<MoedaAdicional, string>)
    setAgenteAvisoCambio('')
    setAgenteObservacoes(observacoesSalvas)
    setAgenteVisivelCliente(fatura.visivel_cliente !== false)
    setItensFaturaAgente(itensCarregados.length > 0 ? itensCarregados : [novoItemFaturaAgente()])
    setReciboAgenteSelecionado(null)

    setTimeout(() => {
      document.getElementById('form_fatura_agente')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  // HC_SEPARAR_FORMAL_FINANCEIRO_V1: mesmo AWB nao significa mesma fatura.
  // So atualiza financeiro se corresponder ao NUMERO da fatura formal; nunca sobrescreve outro frete.
  function localizarFinanceiroAgentePorAwb() {
    const processo = normalizarAwb(agenteProcesso)
    const numeroFormal = normalizarAwb(agenteNumeroFatura)
    if (!processo || !numeroFormal) return null

    const relacionados = financeiros.filter((item) =>
      awbsFinanceiro(item).includes(processo) ||
      (!!agenteEmbarqueId && String(item.embarque_id || '') === String(agenteEmbarqueId))
    )
    const faturamentoNormalizado = (item: FinanceiroProcesso) =>
      normalizarAwb(item.fatura || item.numero_fatura)

    // A mesma fatura pode ser consultada repetidamente, mas nao pode gerar outro lancamento.
    const peloNumero = relacionados.filter((item) => faturamentoNormalizado(item) === numeroFormal)
    if (peloNumero.length > 1) {
      throw new Error('Ha lancamentos duplicados para a mesma fatura formal no financeiro. Concilie antes de emitir.')
    }
    if (peloNumero.length === 1) {
      const atual = peloNumero[0]
      const valorAtual = valorFinanceiro(atual)
      const novoValor = totaisFaturaAgente.totalBrl
      const jaRecebido = !!String(atual.recebimento || atual.recebimento_cliente || atual.data_recebimento || '').trim()
      if (jaRecebido && valorAtual > 0 && Math.abs(valorAtual - novoValor) > 0.01) {
        throw new Error(
          'Esta fatura formal ja possui recebimento registrado, mas o novo valor difere do financeiro. ' +
          'Concilie antes de alterar a fatura: nao modificaremos um recebimento existente.'
        )
      }
      return atual
    }

    // Em versoes anteriores o numero podia estar vazio. Recuperar apenas se o
    // servico e o valor forem os mesmos e houver UM unico candidato inequivoco.
    const candidatosLegados = relacionados.filter((item) => {
      const servico = String(item.servico || '').toUpperCase().replace(/[_-]/g, ' ')
      return !faturamentoNormalizado(item) &&
        servico.includes('AGENTE DE CARGA') &&
        Math.abs(valorFinanceiro(item) - totaisFaturaAgente.totalBrl) <= 0.01
    })
    if (candidatosLegados.length === 1 && relacionados.length === 1) return candidatosLegados[0]

    if (relacionados.length > 0) {
      const resumo = relacionados.slice(0, 3).map((item) =>
        (item.fatura || item.numero_fatura || 'sem numero') + ': ' + moeda(valorFinanceiro(item))
      ).join(' | ')
      throw new Error(
        'Ja existe outra cobranca em Processos Faturados para o mesmo AWB (' + resumo + '). ' +
        'Nao vamos sobrescrever nem duplicar esse lancamento. Concilie a fatura formal com o financeiro primeiro.'
      )
    }

    if (faturaAgenteEditando &&
        (numero(faturaAgenteEditando.valor_pago) > 0 ||
         String(faturaAgenteEditando.status_pagamento || '').toUpperCase() === 'PAGO')) {
      throw new Error(
        'Esta fatura formal antiga ja possui pagamento, mas nao tem lancamento financeiro correspondente. ' +
        'Concilie o recebimento antes de criar um registro novo.'
      )
    }
    return null
  }

  // HC_HANDLING_EMBUTIDO_FORMAL_V1: HANDLING embutido em itens (ex.: dentro do FRETE). Vai para Processos Faturados como
  // débito de terceiro SEM spread, igual ao HANDLING do emissor normal. O PDF não muda.
  function handlingEmbutidoFaturaAgente() {
    const linhas = itensFaturaAgente
      .filter((item) => numero(item.handling_embutido) > 0)
      .map((item) => {
        const original = numero(item.handling_embutido)
        const taxaBase = taxaFinalFaturaAgente(item.moeda, agenteTaxaBaseUsd, agenteTaxaBaseEur, '0')
        return {
          descricao: item.descricao.trim() || '-',
          moeda: item.moeda,
          original,
          brlSemSpread: taxaBase > 0 ? Number((original * taxaBase).toFixed(2)) : 0,
          semTaxa: taxaBase <= 0,
          maiorQueItem: original > numero(item.valor_original) + 0.001,
        }
      })
    return {
      linhas,
      totalBrl: Number(linhas.reduce((soma, linha) => soma + linha.brlSemSpread, 0).toFixed(2)),
    }
  }

  async function salvarFinanceiroFaturaAgente(arquivoPdfUrl: string) {
    if (!agenteClienteSelecionado) return

    const financeiroAtual = localizarFinanceiroAgentePorAwb()

    const itensResumo = itensFaturaAgente
      .filter((item) => item.descricao.trim() && numero(item.valor_brl) > 0)
      .map((item) => `${item.descricao}: ${item.moeda} ${formatarValorSimples(numero(item.valor_original))} = ${moeda(numero(item.valor_brl))}`)
      .join(' | ')

    const handlingEmbutido = handlingEmbutidoFaturaAgente() // HC_HANDLING_EMBUTIDO_FORMAL_V1
    const textoHandling = handlingEmbutido.totalBrl > 0
      ? 'HANDLING embutido lançado em débito terceiro (sem spread): ' +
        handlingEmbutido.linhas.map((linha) => `${linha.moeda} ${formatarValorSimples(linha.original)} em ${linha.descricao}`).join(', ') +
        ' = ' + moeda(handlingEmbutido.totalBrl)
      : ''

    const observacaoNova = [
      financeiroAtual?.observacoes || '',
      `Fatura de agente de carga ${agenteNumeroFatura}, processo ${agenteProcesso}. PDF: ${arquivoPdfUrl}. Itens: ${itensResumo}`,
      textoHandling,
      agenteObservacoes || '',
    ].filter(Boolean).join(' | ')

    const payload: any = {
      cliente: agenteClienteSelecionado.nome_empresa || null,
      embarque_id: agenteEmbarqueId || null,
      awb: agenteProcesso.trim() || null,
      fatura: agenteNumeroFatura || null,
      servico: 'AGENTE DE CARGA',
      valor_cobranca: totaisFaturaAgente.totalBrl,
      doc_dta: numero(financeiroAtual?.doc_dta),
      debito_terceiro: handlingEmbutido.totalBrl > 0 ? handlingEmbutido.totalBrl : numero(financeiroAtual?.debito_terceiro),
      valor_compra: numero(financeiroAtual?.valor_compra),
      vencimento_cobranca: agenteVencimento || null,
      recebimento: financeiroAtual?.recebimento || null,
      mes: normalizarData(agenteVencimento)?.slice(0, 7) || agenteDataFatura.slice(0, 7),
      mes_profit: financeiroAtual?.mes_profit || '',
      observacoes: observacaoNova,
    }

    if (financeiroAtual?.id) {
      const { error } = await supabase
        .from('financeiro_embarques')
        .update(payload)
        .eq('id', financeiroAtual.id)

      if (error) throw new Error(`Fatura salva, mas houve erro ao atualizar Processos Faturados: ${error.message}`)
      return
    }

    const { error } = await supabase.from('financeiro_embarques').insert([payload])
    if (error) throw new Error(`Fatura salva, mas houve erro ao lançar em Processos Faturados: ${error.message}`)
  }

  async function salvarClientesVinculadosFaturaAgente(faturaId: string) {
    const clientesUnicos = Array.from(new Set(agenteUsuarioIds.filter(Boolean)))

    const { error: erroExclusao } = await supabase
      .from('fatura_clientes')
      .delete()
      .eq('fatura_id', faturaId)

    if (erroExclusao) {
      throw new Error(`Erro ao atualizar os clientes da fatura: ${erroExclusao.message}`)
    }

    if (clientesUnicos.length === 0) return

    const { error: erroInclusao } = await supabase
      .from('fatura_clientes')
      .insert(
        clientesUnicos.map((clienteId) => ({
          fatura_id: faturaId,
          cliente_id: clienteId,
        }))
      )

    if (erroInclusao) {
      throw new Error(`Erro ao vincular os clientes à fatura: ${erroInclusao.message}`)
    }
  }

  async function gerarPdfFaturaAgenteCarga() {
    const embarqueAgente = embarques.find((item) => item.id === agenteEmbarqueId)
    const processoNormalizado = normalizarAwb(agenteProcesso)
    if (!processoNormalizado || processoNormalizado.startsWith('AGUARDANDOAWB')) {
      return alert('Informe um AWB ou número de processo válido.')
    }
    if (agenteProcessoManual) {
      if (embarques.some((item) => normalizarAwb(item.awb) === processoNormalizado)) {
        return alert('Este AWB já está cadastrado. Desmarque a opção manual e selecione o embarque na busca.')
      }
    } else if (!embarqueAgente?.awb || embarqueAgente.awb !== agenteProcesso) {
      return alert('Selecione um embarque nas sugestões ou marque a opção de processo manual.')
    }
    if (faturaAgenteEditando?.embarque_id && faturaAgenteEditando.embarque_id !== agenteEmbarqueId) {
      return alert('Esta fatura já pertence a outro embarque. Mantenha o vínculo original na edição.')
    }
    const processoOriginal = faturaAgenteEditando?.dados_cliente_faturamento?.processo
    if (faturaAgenteEditando && processoOriginal && normalizarAwb(processoOriginal) !== processoNormalizado) {
      return alert('Mantenha o processo original ao editar esta fatura. Para outro processo, emita uma nova fatura.')
    }
    try {
      localizarFinanceiroAgentePorAwb()
    } catch (erro: any) {
      return alert(erro.message)
    }
    if (!agenteClienteSelecionado) return alert('Selecione o cliente de faturamento.')
    if (!agenteNumeroFatura.trim()) return alert('Informe o número da fatura.')
    // HC_SEPARAR_FORMAL_FINANCEIRO_V1: nao recriar fatura formal ja emitida.
    const numeroFormalNovo = normalizarAwb(agenteNumeroFatura)
    const numeroDuplicado = faturas.find((item) =>
      String(item.tipo_fatura || '').toUpperCase() === 'AGENTE_CARGA' &&
      item.id !== faturaAgenteEditando?.id &&
      normalizarAwb(item.numero_fatura) === numeroFormalNovo
    )
    if (numeroDuplicado) return alert('Esta fatura formal ja existe. Utilize Editar formal na listagem superior; nao emita uma duplicata.')
    if (!agenteDataFatura) return alert('Informe a data da fatura.')
    if (!agenteVencimento) return alert('Informe o vencimento.')
    if (agenteVisivelCliente && agenteUsuarioIds.length === 0) {
      return alert('Selecione pelo menos um login do portal ou desmarque a opção de disponibilizar para o cliente.')
    }

    const itensValidos = itensFaturaAgente.filter(
      (item) => item.descricao.trim() && numero(item.valor_original) > 0 && numero(item.valor_brl) > 0
    )

    if (itensValidos.length === 0 || totaisFaturaAgente.totalBrl <= 0) {
      return alert('Adicione pelo menos um serviço com descrição, moeda e valor.')
    }

    if (itensValidos.some((item) => item.moeda === 'USD') && taxaFinalFaturaAgente('USD') <= 0) {
      return alert('Informe a taxa base do USD.')
    }

    if (itensValidos.some((item) => item.moeda === 'EUR') && taxaFinalFaturaAgente('EUR') <= 0) {
      return alert('Informe a taxa base do EUR.')
    }
    for (const codigo of MOEDAS_ADICIONAIS) {
      if (itensValidos.some((item) => item.moeda === codigo) && taxaFinalFaturaAgente(codigo) <= 0) {
        return alert(`Informe a taxa base ${codigo} ou consulte o Banco Central.`)
      }
    }
    if (itensFaturaAgente.some((item) => item.descricao.trim() && numero(item.valor_original) !== 0 && !itensValidos.includes(item))) {
      return alert('Há serviços com conversão inválida. Revise as taxas e os valores antes de emitir.')
    }
    const abaPdf = reservarAbaPdfHC() // HC_PDF_AUTOABRIR_V1
    setSalvandoFaturaAgente(true)

    try {
      const jsPDFModule = await import('jspdf')
      const autoTableModule = await import('jspdf-autotable')
      const jsPDF = (jsPDFModule as any).jsPDF || (jsPDFModule as any).default
      const autoTable = (autoTableModule as any).default || (autoTableModule as any).autoTable

      if (!jsPDF || !autoTable) {
        throw new Error('Bibliotecas de PDF não carregadas corretamente.')
      }

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' }) as any
      const margem = 34
      const larguraPagina = pdf.internal.pageSize.getWidth()
      const alturaPagina = pdf.internal.pageSize.getHeight()
      const dadosCliente = dadosClienteFiscal(agenteClienteSelecionado)
      const logoBase64 = await carregarImagemBase64Pdf(['/HC-CONSULTORIA-TRANSPARENTE.png', '/logo.png', '/logo-hc.png', '/hc-logo.png', '/icon-512.png', '/icon-192.png'])
      const qrPixBase64 = await gerarQrCodePixBase64(totaisFaturaAgente.totalBrl, agenteNumeroFatura)

      pdf.setDrawColor(0, 0, 0)
      pdf.setLineWidth(0.7)
      pdf.rect(28, 28, larguraPagina - 56, alturaPagina - 56)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(10)
      pdf.text(rotuloPdf('FATURA DE SERVIÇO', 'SERVICE INVOICE'), margem + 8, 48)
      pdf.text(`${rotuloPdf('CÓDIGO CLIENTE', 'CUSTOMER CODE')}: ${agenteClienteSelecionado.codigo_hc || '-'}`, 225, 48)
      pdf.text(`${rotuloPdf('FATURA Nº', 'INVOICE NO.')}: ${agenteNumeroFatura}`, larguraPagina - margem - 8, 48, { align: 'right' })
      pdf.text(`${rotuloPdf('DATA DA FATURA', 'INVOICE DATE')}: ${dataPdf(agenteDataFatura)}`, larguraPagina - margem - 8, 70, { align: 'right' })
      pdf.text(`${rotuloPdf('DATA DE VENC.', 'DUE DATE')}: ${dataPdf(agenteVencimento)}`, larguraPagina - margem - 8, 91, { align: 'right' })

      pdf.setFontSize(9)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', margem + 8, 70)
      pdf.setFont('helvetica', 'normal')
      pdf.text('RUA DOS COMANCHES Nº 131', margem + 8, 92)
      pdf.text('BELO HORIZONTE, MG - 31530250', margem + 8, 108)
      pdf.text('CNPJ 41.456.630/0001-52', margem + 8, 124)
      pdf.text(`${rotuloPdf('TELEFONE', 'PHONE')}: 55 (31) 3643-6175`, 218, 92)
      pdf.text('E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', 218, 108)
      pdf.text(rotuloPdf('INSCRIÇÃO ESTADUAL: ISENTO', 'STATE TAX REGISTRATION: EXEMPT'), 218, 124)

      if (logoBase64) {
        try {
          const formatoLogo = logoBase64.includes('image/jpeg') ? 'JPEG' : 'PNG'
          pdf.addImage(logoBase64, formatoLogo, larguraPagina - 126, 95, 78, 48)
        } catch (error) {
          console.log('Logo não pôde ser inserida na fatura de agente:', error)
        }
      }

      pdf.setFillColor(221, 229, 244)
      pdf.rect(margem, 148, larguraPagina - margem * 2, 104, 'FD')
      pdf.setFont('helvetica', 'bold')
      pdf.text(`${rotuloPdf('Cobrança para', 'BILL TO')}:`, margem + 8, 168)
      pdf.text(`${rotuloPdf('CNPJ / CPF', 'TAX ID (CNPJ/CPF)')}:`, 395, 168)
      pdf.text(`${rotuloPdf('Endereço', 'ADDRESS')}:`, margem + 8, 196)
      pdf.setFont('helvetica', 'normal')
      pdf.text(pdf.splitTextToSize(dadosCliente.nome || '-', 230), 150, 168)
      pdf.text(dadosCliente.documento || '-', 466, 168)
      pdf.text(pdf.splitTextToSize(dadosCliente.endereco || '-', 315), 150, 196)
      pdf.text(`${dadosCliente.cidade || '-'} / ${dadosCliente.estado || '-'}`, 150, 224)
      pdf.text(`${rotuloPdf('CEP', 'POSTAL CODE')}: ${dadosCliente.cep || '-'}`, 395, 224)

      pdf.setFont('helvetica', 'bold')
      pdf.text(rotuloPdf('DISCRIMINAÇÃO DOS SERVIÇOS', 'SERVICE DESCRIPTION'), margem, 270)
      pdf.text(rotuloPdf('PRESTAÇÃO DE CONTAS', 'STATEMENT OF CHARGES'), margem, 286)
      pdf.text(`${rotuloPdf('PROCESSO', 'PROCESS')}: ${agenteProcesso}`, 260, 286)

      const pdfFormatoUsdEnAgente = idiomaFatura === 'EN' && itensValidos.every((item) => item.moeda === 'USD')
      const linhasPdf = itensValidos.map((item) => {
        if (pdfFormatoUsdEnAgente) {
          return [
            traduzirDescricaoPdf(item.descricao),
            item.observacao || '',
            item.moeda,
            `USD ${formatarValorPdf(numero(item.valor_original))}`,
          ]
        }

        return [
          traduzirDescricaoPdf(item.descricao),
          item.observacao || '',
          item.moeda,
          formatarValorPdf(numero(item.valor_original)),
          moedaBrlPdf(numero(item.valor_brl)),
        ]
      })

      autoTable(pdf, {
        startY: 294,
        head:
          pdfFormatoUsdEnAgente
            ? [['SERVICE', 'NOTES', 'CURRENCY', 'AMOUNT']]
            : [[rotuloPdf('SERVIÇO', 'SERVICE'), rotuloPdf('OBSERVAÇÃO', 'NOTES'), rotuloPdf('MOEDA', 'CURRENCY'), rotuloPdf('VALOR ORIGINAL', 'ORIGINAL AMOUNT'), rotuloPdf('VALOR R$', 'BRL EQUIVALENT')]],
        body: linhasPdf,
        theme: 'grid',
        margin: { left: margem, right: margem },
        styles: { fontSize: 7.5, cellPadding: 3, lineColor: [45, 95, 210], lineWidth: 0.35 },
        headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
        columnStyles:
          pdfFormatoUsdEnAgente
            ? {
                0: { cellWidth: 200 },
                1: { cellWidth: 165 },
                2: { cellWidth: 65, halign: 'center' },
                3: { cellWidth: 100, halign: 'right' },
              }
            : {
                0: { cellWidth: 175 },
                1: { cellWidth: 135 },
                2: { cellWidth: 50, halign: 'center' },
                3: { cellWidth: 80, halign: 'right' },
                4: { cellWidth: 90, halign: 'right' },
              },
      })

      let yFinal = (pdf as any).lastAutoTable.finalY + 14
      if (yFinal > 560) {
        pdf.addPage('letter', 'portrait')
        yFinal = 56
      }

      pdf.setFillColor(190, 190, 190)
      const totaisAgenteAtivos = new Set(itensValidos.map((item) => item.moeda))
      const alturaTotaisAgente = totaisAgenteAtivos.size > 3 && !pdfFormatoUsdEnAgente ? 38 : 22
      pdf.rect(margem, yFinal, larguraPagina - margem * 2, alturaTotaisAgente, 'F')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8)
      pdf.text(pdfFormatoUsdEnAgente ? 'INVOICE TOTAL' : rotuloPdf('TOTAL', 'TOTAL IN BRL'), margem + 8, yFinal + 15)

      if (pdfFormatoUsdEnAgente) {
        pdf.text(
          `USD ${formatarValorPdf(totaisFaturaAgente.usd)}`,
          larguraPagina - margem - 8,
          yFinal + 15,
          { align: 'right' }
        )
      } else {
        const totaisMoedas = [
          totaisFaturaAgente.eur > 0 ? `EUR ${formatarValorPdf(totaisFaturaAgente.eur)}` : '',
          ...MOEDAS_ADICIONAIS.map((codigo) => {
            const total = codigo === 'GBP' ? totaisFaturaAgente.gbp : codigo === 'CNY' ? totaisFaturaAgente.cny : totaisFaturaAgente.hkd
            return total !== 0 ? `${codigo} ${formatarValorPdf(total)}` : ''
          }),
          totaisFaturaAgente.usd > 0 ? `USD ${formatarValorPdf(totaisFaturaAgente.usd)}` : '',
          totaisFaturaAgente.brlOriginal > 0 ? `BRL ${formatarValorPdf(totaisFaturaAgente.brlOriginal)}` : '',
        ].filter(Boolean).join('   ')

        pdf.setFontSize(7)
        pdf.text(pdf.splitTextToSize(totaisMoedas || 'BRL 0,00', 230), 170, yFinal + 12)
        pdf.text(moedaBrlPdf(totaisFaturaAgente.totalBrl), larguraPagina - margem - 8, yFinal + 15, { align: 'right' })
      }

      const yExtenso = yFinal + 48 + (alturaTotaisAgente - 22)
      pdf.rect(margem, yExtenso - 18, larguraPagina - margem * 2, 34)
      pdf.text(`${idiomaFatura === 'EN' && !pdfFormatoUsdEnAgente ? 'AMOUNT PAYABLE' : rotuloPdf('VALOR POR EXTENSO', 'AMOUNT IN WORDS')}:`, margem + 8, yExtenso)
      pdf.setFont('helvetica', 'normal')
      const valorExtensoAgente = pdfFormatoUsdEnAgente ? valorPorExtensoPdf(totaisFaturaAgente.usd)
        : idiomaFatura === 'EN' ? `BRL ${formatarValorPdf(totaisFaturaAgente.totalBrl)} (equivalent in Brazilian reais)`
        : valorPorExtensoPdf(totaisFaturaAgente.totalBrl)
      pdf.text(pdf.splitTextToSize(valorExtensoAgente, 365), 175, yExtenso)

      const yTaxa = yExtenso + 42

      const taxasAgenteAdicionaisPdf = MOEDAS_ADICIONAIS.filter((codigo) => itensValidos.some((item) => item.moeda === codigo))
      const alturaCambioAgente = taxasAgenteAdicionaisPdf.length ? 44 : 28
      if (!pdfFormatoUsdEnAgente) {
        pdf.rect(margem, yTaxa - 18, larguraPagina - margem * 2, alturaCambioAgente)
        pdf.setFont('helvetica', 'bold')
        pdf.text('TAXA DE CONVERSÃO:', margem + 8, yTaxa)
        pdf.text(`SPREAD ${agenteSpread || '0'}%`, 235, yTaxa)
        if (totaisFaturaAgente.eur > 0) pdf.text(`EUR ${taxaFinalFaturaAgenteFormatada('EUR')}`, 345, yTaxa)
        if (totaisFaturaAgente.usd > 0) pdf.text(`USD ${taxaFinalFaturaAgenteFormatada('USD')}`, larguraPagina - margem - 8, yTaxa, { align: 'right' })
        if (taxasAgenteAdicionaisPdf.length) {
          pdf.setFontSize(7)
          pdf.text(taxasAgenteAdicionaisPdf.map((codigo) => `${codigo} ${taxaFinalFaturaAgenteFormatada(codigo)}`).join('   '),
            margem + 10, yTaxa + 16)
        }
      }

      const yBanco = pdfFormatoUsdEnAgente ? yExtenso + 30 : yTaxa + 34 + (alturaCambioAgente - 28)
      const alturaBancoAgente = pdfFormatoUsdEnAgente ? 126 : 54
      pdf.setFillColor(45, 119, 183)
      pdf.rect(margem, yBanco - 16, larguraPagina - margem * 2, alturaBancoAgente, 'F')
      pdf.setTextColor(255, 255, 255)
      pdf.setFontSize(8)

      if (pdfFormatoUsdEnAgente) {
        pdf.setFont('helvetica', 'bold')
        pdf.text('USD WIRE TRANSFER INSTRUCTIONS', larguraPagina / 2, yBanco, { align: 'center' })
        pdf.setFont('helvetica', 'normal')
        pdf.text('Account with: JPMorgan Chase Bank', margem + 12, yBanco + 17)
        pdf.text('SWIFT Code: CHASUS33', margem + 12, yBanco + 31)
        pdf.text('Beneficiary Bank: Itaú Unibanco S.A.', margem + 12, yBanco + 45)
        pdf.text('SWIFT Code: ITAUBRSP', margem + 12, yBanco + 59)
        pdf.text('Beneficiary Customer: COUTO E OTERO INTERMEDIACAO LTDA', margem + 12, yBanco + 73)
        pdf.text('Branch / Account: 4508 / 0099842-6', margem + 12, yBanco + 87)
        pdf.text('IBAN: BR8460701190045080000998426C1', margem + 12, yBanco + 101)
      } else {
        pdf.text('BANCO BS2 - 218 - BS2 - AGÊNCIA 0001 CONTA: 8749272', larguraPagina / 2, yBanco, { align: 'center' })
        pdf.text('BANCO ITAÚ - AG. 4508 CONTA: 99842-6 CHAVE PIX E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', larguraPagina / 2, yBanco + 15, { align: 'center' })
        pdf.text('BANCO CONTABILIZEI DOCK IP S.A. 301 - AG: 0001 CONTA 311413-7 CHAVE PIX CNPJ: 41.456.630/0001-52', larguraPagina / 2, yBanco + 30, { align: 'center' })
      }

      pdf.setTextColor(0, 0, 0)

      const yAssinatura = yBanco + (pdfFormatoUsdEnAgente ? 142 : 78)
      pdf.setFont('times', 'italic')
      pdf.setFontSize(11)
      pdf.text('Marcos Paulo Otero', larguraPagina / 2 - 24, yAssinatura, { align: 'center' })
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(7)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', larguraPagina / 2 - 24, yAssinatura + 14, { align: 'center' })
      pdf.text('CNPJ: 41.456.630/0001-52', larguraPagina / 2 - 24, yAssinatura + 27, { align: 'center' })

      if (!pdfFormatoUsdEnAgente && qrPixBase64) {
        try {
          pdf.addImage(qrPixBase64, larguraPagina - margem - 88, yBanco + 45, 70, 70)
        } catch (error) {
          console.log('QR Code não pôde ser inserido na fatura de agente:', error)
        }
      }

      if (agenteObservacoes) {
        pdf.setFontSize(7)
        pdf.text(`${rotuloPdf('Observações', 'Notes')}: ${agenteObservacoes}`, margem, yAssinatura + 48, { maxWidth: 390 })
      }

      const blob = pdf.output('blob') as Blob
      const nomeSeguro = agenteNumeroFatura.replace(/[^A-Z0-9_-]/gi, '-')
      const nomeArquivo = `agente-carga/${Date.now()}-fatura-${nomeSeguro}.pdf`

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(nomeArquivo, blob, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) throw new Error(erroUpload.message)

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)
      const urlPdf = urlData.publicUrl
      const dadosClienteSalvos = {
        ...dadosClienteFiscal(agenteClienteSelecionado),
        processo: agenteProcesso,
        data_fatura: agenteDataFatura,
        observacoes_agente: agenteObservacoes || '',
        idioma_fatura: idiomaFatura,
        taxa_base_usd: numero(agenteTaxaBaseUsd),
        taxa_base_eur: numero(agenteTaxaBaseEur),
        taxa_final_usd: taxaFinalFaturaAgente('USD'),
        taxa_final_eur: taxaFinalFaturaAgente('EUR'),
        taxa_base_moedas: Object.fromEntries(MOEDAS_ADICIONAIS.map((codigo) => [codigo, numero(agenteTaxasAdicionais[codigo])])),
        datas_cotacao_moedas: { ...agenteDatasAdicionais },
        taxa_final_moedas: Object.fromEntries(MOEDAS_ADICIONAIS.map((codigo) => [codigo, taxaFinalFaturaAgente(codigo)])),
      }

      const payloadFatura: any = {
        embarque_id: agenteEmbarqueId || null,
        usuario_id: agenteUsuarioIds[0] || null,
        numero_fatura: agenteNumeroFatura,
        arquivo_pdf: urlPdf,
        visivel_cliente: agenteVisivelCliente,
        observacoes: [
          `Fatura de agente de carga - processo ${agenteProcesso}.`,
          agenteObservacoes || '',
        ].filter(Boolean).join(' '),
        cliente_faturamento_id: agenteClienteSelecionado.id,
        dados_cliente_faturamento: dadosClienteSalvos,
        itens_fatura: itensValidos.map((item) => ({
          ...item,
          valor_original: numero(item.valor_original),
          valor_brl: numero(item.valor_brl),
          taxa_conversao: taxaFinalFaturaAgente(item.moeda),
          handling_embutido: numero(item.handling_embutido), // HC_HANDLING_EMBUTIDO_FORMAL_V1
        })),
        valor_total: totaisFaturaAgente.totalBrl,
        valor_usd: totaisFaturaAgente.usd,
        taxa_conversao: taxaFinalFaturaAgente('USD'),
        spread: numero(agenteSpread),
        vencimento: agenteVencimento,
        tipo_fatura: 'AGENTE_CARGA',
        fatura_complementar: false,
      }

      let faturaSalva: { id: string } | null = null
      let erroFatura: any = null

      if (faturaAgenteEditando?.id) {
        const resultado = await supabase
          .from('faturas')
          .update(payloadFatura)
          .eq('id', faturaAgenteEditando.id)
          .select('id')
          .single()

        faturaSalva = resultado.data
        erroFatura = resultado.error
      } else {
        const resultado = await supabase
          .from('faturas')
          .insert([payloadFatura])
          .select('id')
          .single()

        faturaSalva = resultado.data
        erroFatura = resultado.error
      }

      if (erroFatura) throw new Error(erroFatura.message)

      if (!faturaSalva?.id) throw new Error('A fatura foi salva sem retornar o identificador.')

      await salvarClientesVinculadosFaturaAgente(faturaSalva.id)

      await salvarFinanceiroFaturaAgente(urlPdf)

      if (!faturaAgenteEditando) {
        for (const clienteId of agenteUsuarioIds) {
          await enviarEmailClienteFatura({
            tipo: 'FATURA_DISPONIVEL',
            fatura: { ...payloadFatura, id: faturaSalva.id, usuario_id: clienteId },
            mensagem: `Nova fatura de agente de carga do processo ${agenteProcesso} disponível no Portal HC Connect.`,
            dados: {
              Documento: 'Fatura de agente de carga',
              Processo: agenteProcesso,
              Vencimento: dataBR(agenteVencimento),
              Valor: moeda(totaisFaturaAgente.totalBrl),
            },
          })
        }
      }

      if (!mostrarPdfNaAbaHC(abaPdf, urlPdf)) {
        alert('Fatura formal salva, mas o navegador bloqueou a abertura do PDF. Use Abrir na listagem.')
      }
      alert(
        faturaAgenteEditando
          ? 'Fatura de agente atualizada, PDF regenerado e Processos Faturados corrigido no mesmo registro.'
          : 'Fatura de agente de carga emitida, salva e lançada em Processos Faturados.'
      )
      limparFaturaAgente()
      await carregar()
    } catch (error: any) {
      fecharAbaPdfHC(abaPdf)
      console.error(error)
      alert(`Erro ao emitir fatura de agente de carga: ${error?.message || error}`)
    } finally {
      setSalvandoFaturaAgente(false)
    }
  }

  function abrirReciboFaturaAgente(fatura: Fatura) {
    setAbaAtiva('COMPROVANTES') // HC_FATURAS_FORMAL_CONSOLIDADA_V2 / HC_ABA_COMPROVANTES_FORMAIS_V1
    setReciboAgenteSelecionado(fatura)
    setReciboAgenteData(
      normalizarData(fatura.data_pagamento) || new Date().toISOString().slice(0, 10)
    )
    setReciboAgenteValor(formatarNumeroInput(numero(fatura.valor_total)))
    setReciboAgenteForma('PIX / Transferência bancária')
    setReciboAgenteObservacoes('')

    setTimeout(() => {
      document.getElementById('recibo_agente_carga')?.scrollIntoView({ behavior: 'smooth' })
    }, 100)
  }

  function limparReciboFaturaAgente() {
    setReciboAgenteSelecionado(null)
    setReciboAgenteData('')
    setReciboAgenteValor('')
    setReciboAgenteForma('PIX / Transferência bancária')
    setReciboAgenteObservacoes('')
  }

  async function salvarFinanceiroReciboAgente(
    fatura: Fatura,
    processo: string,
    urlRecibo: string
  ) {
    const processoNormalizado = normalizarAwb(processo)
    const financeiroAtual = financeiros.find((item) =>
      awbsFinanceiro(item).includes(processoNormalizado)
    ) || null
    const dataRecebimento = normalizarData(reciboAgenteData)
    const valorPago = numero(reciboAgenteValor)

    if (!dataRecebimento) throw new Error('Informe uma data de recebimento válida.')

    const observacoesFinanceiro = [
      financeiroAtual?.observacoes || '',
      `Recibo da fatura de agente ${fatura.numero_fatura || '-'} emitido em ${dataBR(new Date().toISOString())}.`,
      `Recebimento em ${dataBR(dataRecebimento)} no valor de ${moeda(valorPago)}.`,
      `Forma: ${reciboAgenteForma || '-'}.`,
      reciboAgenteContaBancariaId ? `Banco: ${rotuloContaRecibo(contaReciboPorId(reciboAgenteContaBancariaId))}.` : '',
      `Recibo: ${urlRecibo}.`,
      reciboAgenteObservacoes ? `Obs recibo: ${reciboAgenteObservacoes}` : '',
    ].filter(Boolean).join(' | ')

    const payload: any = {
      cliente:
        financeiroAtual?.cliente ||
        fatura.dados_cliente_faturamento?.nome ||
        fatura.dados_cliente_faturamento?.nome_empresa ||
        null,
      awb: processo || null,
      fatura: fatura.numero_fatura || null,
      servico: financeiroAtual?.servico || 'AGENTE DE CARGA',
      valor_cobranca: numero(fatura.valor_total),
      doc_dta: numero(financeiroAtual?.doc_dta),
      debito_terceiro: numero(financeiroAtual?.debito_terceiro),
      valor_compra: numero(financeiroAtual?.valor_compra),
      vencimento_cobranca: normalizarData(fatura.vencimento) || financeiroAtual?.vencimento_cobranca || null,
      recebimento: dataRecebimento,
      mes: financeiroAtual?.mes || normalizarData(fatura.vencimento)?.slice(0, 7) || dataRecebimento.slice(0, 7),
      mes_profit: dataRecebimento.slice(0, 7),
      observacoes: observacoesFinanceiro,
    }
    if (contaReciboEhUuid(reciboAgenteContaBancariaId)) payload.conta_bancaria_id = reciboAgenteContaBancariaId // HC_BANCO_RECIBO_V1

    if (financeiroAtual?.id) {
      const { error } = await gravarFinanceiroComConta(
        (dados) => supabase.from('financeiro_embarques').update(dados).eq('id', financeiroAtual.id),
        payload
      )

      if (error) throw new Error(`Recibo salvo, mas houve erro ao atualizar Processos Faturados: ${error.message}`)
      const { data: { user: usuarioReciboAgente } } = await supabase.auth.getUser()
      await liberarRepasseParceiroAposRecibo(supabase, financeiroAtual.id, usuarioReciboAgente?.id || null)
      return
    }

    const { error } = await gravarFinanceiroComConta(
      (dados) => supabase.from('financeiro_embarques').insert([dados]),
      payload
    )
    if (error) throw new Error(`Recibo salvo, mas houve erro ao lançar em Processos Faturados: ${error.message}`)
  }

  async function idsClientesVinculadosFatura(fatura: Fatura) {
    const { data, error } = await supabase
      .from('fatura_clientes')
      .select('cliente_id')
      .eq('fatura_id', fatura.id)

    if (error) {
      console.log('Não foi possível carregar os clientes vinculados:', error)
    }

    return Array.from(
      new Set(
        [
          ...((data || []).map((item: any) => String(item.cliente_id || ''))),
          String(fatura.usuario_id || ''),
        ].filter(Boolean)
      )
    )
  }

  async function gerarReciboFaturaAgente() {
    if (!reciboAgenteSelecionado) return alert('Selecione uma fatura de agente.')

    const dataRecebimento = normalizarData(reciboAgenteData)
    const valorPago = numero(reciboAgenteValor)
    const processo = String(reciboAgenteSelecionado.dados_cliente_faturamento?.processo || '').trim()

    if (!dataRecebimento) return alert('Informe a data do recebimento.')
    if (valorPago <= 0) return alert('Informe o valor recebido.')
    if (!processo) return alert('A fatura não possui número de processo salvo.')
    if (!reciboAgenteContaBancariaId) return alert((contasBancariasRecibo.length === 0 ? "Nenhuma conta bancária ativa foi carregada. Cadastre a conta em Painel financeiro > Caixa & Fundo e recarregue a página." : "Informe o banco que recebeu o valor.")) // HC_BANCO_RECIBO_OBRIGATORIO_V1

    const abaPdf = reservarAbaPdfHC() // HC_PDF_AUTOABRIR_V1
    setEmitindoReciboAgente(true)

    try {
      const jsPDFModule = await import('jspdf')
      const jsPDF = (jsPDFModule as any).jsPDF || (jsPDFModule as any).default
      if (!jsPDF) throw new Error('Biblioteca de PDF não carregada corretamente.')

      const fatura = reciboAgenteSelecionado
      const dadosCliente = fatura.dados_cliente_faturamento || {}
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' }) as any
      const margem = 42
      const larguraPagina = pdf.internal.pageSize.getWidth()
      const logoBase64 = await carregarImagemBase64Pdf(['/HC-CONSULTORIA-TRANSPARENTE.png', '/logo.png', '/logo-hc.png', '/hc-logo.png', '/icon-512.png', '/icon-192.png'])

      pdf.setDrawColor(25, 25, 25)
      pdf.setLineWidth(1)
      pdf.rect(24, 24, larguraPagina - 48, 748)

      if (logoBase64) {
        try {
          const formatoLogo = logoBase64.includes('image/jpeg') ? 'JPEG' : 'PNG'
          pdf.addImage(logoBase64, formatoLogo, larguraPagina - 142, 48, 88, 58)
        } catch (error) {
          console.log('Logo não pôde ser inserida no recibo de agente:', error)
        }
      }

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(18)
      pdf.text('RECIBO', margem, 62)
      pdf.setFontSize(9)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', margem, 88)
      pdf.setFont('helvetica', 'normal')
      pdf.text('CNPJ 41.456.630/0001-52', margem, 102)
      pdf.text('RUA DOS COMANCHES Nº 131 - BELO HORIZONTE/MG - CEP 31530250', margem, 116)
      pdf.text('E-MAIL: GRUPOHCCONSULTORIA@OUTLOOK.COM', margem, 130)
      pdf.line(margem, 148, larguraPagina - margem, 148)

      pdf.setFillColor(238, 242, 255)
      pdf.rect(margem, 170, larguraPagina - margem * 2, 138, 'FD')
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(9)
      pdf.text('Recebemos de:', margem + 12, 194)
      pdf.text('CNPJ / CPF:', 350, 194)
      pdf.text('Referente à fatura:', margem + 12, 238)
      pdf.text('Processo formal:', 350, 238)
      pdf.text('Data do recebimento:', margem + 12, 282)

      pdf.setFont('helvetica', 'normal')
      pdf.text(pdf.splitTextToSize(String(dadosCliente.nome || dadosCliente.nome_empresa || '-'), 220), 142, 194)
      pdf.text(String(dadosCliente.documento || '-'), 430, 194)
      pdf.text(String(fatura.numero_fatura || '-'), 142, 238)
      pdf.text(processo, 430, 238)
      pdf.text(dataBR(dataRecebimento), 160, 282)

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(13)
      pdf.text('Valor recebido:', margem, 348)
      pdf.setFontSize(24)
      pdf.text(moeda(valorPago), margem + 130, 352)

      pdf.setFontSize(10)
      pdf.text('Valor por extenso:', margem, 394)
      pdf.setFont('helvetica', 'normal')
      pdf.text(pdf.splitTextToSize(valorPorExtensoBRL(valorPago), larguraPagina - margem * 2 - 125), margem + 125, 394)

      pdf.setFont('helvetica', 'bold')
      pdf.text('Forma de recebimento:', margem, 438)
      pdf.setFont('helvetica', 'normal')
      pdf.text(reciboAgenteForma || '-', margem + 130, 438)

      pdf.setFont('helvetica', 'bold')
      pdf.text('Descrição:', margem, 478)
      pdf.setFont('helvetica', 'normal')
      pdf.text(
        pdf.splitTextToSize(
          `Recebimento referente à fatura de agente de carga ${fatura.numero_fatura || '-'}, processo formal ${processo}.`,
          larguraPagina - margem * 2
        ),
        margem,
        496
      )

      if (reciboAgenteObservacoes) {
        pdf.setFont('helvetica', 'bold')
        pdf.text('Observações:', margem, 546)
        pdf.setFont('helvetica', 'normal')
        pdf.text(pdf.splitTextToSize(reciboAgenteObservacoes, larguraPagina - margem * 2), margem, 564)
      }

      const yAssinatura = 660
      pdf.setDrawColor(70, 70, 70)
      pdf.setLineWidth(0.4)
      pdf.line(larguraPagina / 2 - 95, yAssinatura, larguraPagina / 2 + 95, yAssinatura)
      pdf.setFont('times', 'italic')
      pdf.setFontSize(11)
      pdf.text('Marcos Paulo Otero', larguraPagina / 2, yAssinatura - 8, { align: 'center' })
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', larguraPagina / 2, yAssinatura + 16, { align: 'center' })
      pdf.text('CNPJ: 41.456.630/0001-52', larguraPagina / 2, yAssinatura + 30, { align: 'center' })
      pdf.setFontSize(7)
      pdf.text(`Recibo emitido pelo HC Connect em ${dataBR(new Date().toISOString())}`, margem, 744)

      const blob = pdf.output('blob') as Blob
      const identificador = String(fatura.numero_fatura || processo).replace(/[^A-Z0-9_-]/gi, '-')
      const nomeArquivo = `agente-carga/recibos/${fatura.id}/${Date.now()}-recibo-${identificador}.pdf`

      const { error: erroUpload } = await supabase.storage
        .from('faturas')
        .upload(nomeArquivo, blob, {
          cacheControl: '3600',
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) throw new Error(erroUpload.message)

      const { data: urlData } = supabase.storage.from('faturas').getPublicUrl(nomeArquivo)
      const urlRecibo = urlData.publicUrl
      const caminhoAnterior = extrairCaminhoStorage(fatura.recibo_pdf)

      // HC_INTEGRIDADE_DOCUMENTOS_V1: guardar PDF anterior para recuperacao.
      const { error: erroAtualizacao } = await supabase
        .from('faturas')
        .update({
          recibo_pdf: urlRecibo,
          recibo_nome: `Recibo ${fatura.numero_fatura || processo}`,
          data_pagamento: dataRecebimento,
          valor_pago: valorPago,
          recibo_emitido_em: new Date().toISOString(),
          recibo_observacoes: reciboAgenteObservacoes || null,
          status_pagamento: 'PAGO',
          observacao_pagamento: `Recibo de agente emitido em ${dataBR(new Date().toISOString())}. Recebido em ${dataBR(dataRecebimento)}.`,
        })
        .eq('id', fatura.id)

      if (erroAtualizacao) throw new Error(erroAtualizacao.message)

      await salvarFinanceiroReciboAgente(fatura, processo, urlRecibo)

      const clientesDoRecibo = await idsClientesVinculadosFatura(fatura)

      for (const clienteId of clientesDoRecibo) {
        await enviarEmailClienteFatura({
          tipo: 'RECIBO_DISPONIVEL',
          fatura: { ...fatura, recibo_pdf: urlRecibo, usuario_id: clienteId },
          mensagem: `Recibo da fatura de agente de carga do processo ${processo} disponível no Portal HC Connect.`,
          dados: {
            Documento: 'Recibo de agente de carga',
            Processo: processo,
            Recebimento: dataBR(dataRecebimento),
            Valor: moeda(valorPago),
          },
        })
      }

      if (!mostrarPdfNaAbaHC(abaPdf, urlRecibo)) {
        alert('Recibo formal salvo, mas o navegador bloqueou a abertura do PDF. Use Abrir recibo na listagem.')
      }

      // HC: recibo emitido = processo formal finalizado e arquivado automaticamente.
      await arquivarFaturamentoFinalizado(fatura, false)

      alert(
        `Recibo da fatura de agente emitido, recebimento registrado e processo ${processo || '-'} finalizado pela HC.\n\n` +
          'A fatura foi arquivada automaticamente no admin.'
      )

      limparReciboFaturaAgente()
      await carregar()
    } catch (error: any) {
      fecharAbaPdfHC(abaPdf)
      console.error(error)
      alert(`Erro ao emitir recibo da fatura de agente: ${error?.message || error}`)
    } finally {
      setEmitindoReciboAgente(false)
    }
  }

  async function excluirFaturaAgente(fatura: Fatura) {
    const numeroFatura = String(fatura.numero_fatura || 'Sem número')
    const processo = String(fatura.dados_cliente_faturamento?.processo || '').trim()
    const possuiRecibo = !!fatura.recibo_pdf

    const confirmar = confirm(
      `Excluir definitivamente a fatura ${numeroFatura}${processo ? ` do processo ${processo}` : ''}?\n\n` +
        'Esta ação removerá a fatura do portal, os clientes vinculados, o PDF e o lançamento correspondente em Processos Faturados.' +
        (possuiRecibo ? '\nO recibo e o registro de recebimento também serão removidos.' : '') +
        '\n\nEsta ação não pode ser desfeita.'
    )

    if (!confirmar) return

    setExcluindoFaturaAgenteId(fatura.id)

    try {
      const numeroNormalizado = normalizarTexto(fatura.numero_fatura)
      const processoNormalizado = normalizarAwb(processo)

      const idsFinanceiros = financeiros
        .filter((item) => {
          const servico = normalizarTexto(item.servico)
          const pertenceAgente = servico.includes('AGENTE DE CARGA')
          const mesmaFatura =
            !!numeroNormalizado &&
            normalizarTexto(item.fatura || item.numero_fatura) === numeroNormalizado
          const mesmoProcesso =
            !!processoNormalizado && awbsFinanceiro(item).includes(processoNormalizado)

          return pertenceAgente && (mesmaFatura || (!numeroNormalizado && mesmoProcesso))
        })
        .map((item) => item.id)
        .filter(Boolean) as string[]

      if (idsFinanceiros.length > 0) {
        const { error: erroFinanceiro } = await supabase
          .from('financeiro_embarques')
          .delete()
          .in('id', idsFinanceiros)

        if (erroFinanceiro) {
          throw new Error(`Erro ao excluir o lançamento financeiro: ${erroFinanceiro.message}`)
        }
      }

      const { error: erroVinculos } = await supabase
        .from('fatura_clientes')
        .delete()
        .eq('fatura_id', fatura.id)

      if (erroVinculos) {
        throw new Error(`Erro ao excluir os vínculos da fatura: ${erroVinculos.message}`)
      }

      const { error: erroFatura } = await supabase
        .from('faturas')
        .delete()
        .eq('id', fatura.id)

      if (erroFatura) throw new Error(`Erro ao excluir a fatura: ${erroFatura.message}`)

      const caminhos = [
        extrairCaminhoStorage(fatura.arquivo_pdf),
        extrairCaminhoStorage(fatura.recibo_pdf),
      ].filter(Boolean) as string[]

      if (caminhos.length > 0) {
        const { error: erroArquivos } = await supabase.storage.from('faturas').remove(caminhos)
        if (erroArquivos) console.log('Fatura excluída, mas houve erro ao limpar PDFs:', erroArquivos)
      }

      if (faturaAgenteEditando?.id === fatura.id) limparFaturaAgente()
      if (reciboAgenteSelecionado?.id === fatura.id) limparReciboFaturaAgente()

      await carregar()
      alert('Fatura de agente, recibo, vínculos e lançamento financeiro excluídos com sucesso.')
    } catch (error: any) {
      console.error(error)
      alert(error?.message || 'Erro ao excluir a fatura de agente.')
      await carregar()
    } finally {
      setExcluindoFaturaAgenteId(null)
    }
  }

  function documentoClienteAgente(cliente: ClienteFaturamento) {
    const documento = documentoFiscalClienteRecibo(cliente)
    const digitos = documento.replace(/\D/g, '')
    if (digitos.length === 14) return 'CNPJ ' + digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
    if (digitos.length === 11) return 'CPF ' + digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
    return documento === '-' ? 'Sem CNPJ/CPF' : documento
  }

  function clienteFiscalAgenteDoEmbarque(embarque: any): ClienteFaturamento | null {
    // Prioriza o vínculo fiscal explícito. Não adivinha entre importador e exportador.
    const idPrincipal = String(embarque?.cliente_faturamento_id || '').trim()
    if (idPrincipal) return clientesFaturamento.find((cliente) => String(cliente.id) === idPrincipal) || null
    const ids = Array.from(new Set([
      embarque?.importador_cliente_faturamento_id,
      embarque?.exportador_cliente_faturamento_id,
    ].map((id) => String(id || '').trim()).filter(Boolean)))
    if (ids.length > 0) return ids.length === 1
      ? clientesFaturamento.find((cliente) => String(cliente.id) === ids[0]) || null
      : null
    const nomes = [embarque?.cliente_final, embarque?.importador, embarque?.exportador]
      .map(chaveClienteFaturamentoEmbarque).filter(Boolean)
    const candidatos = clientesFaturamento.filter((cliente) =>
      [cliente.nome_empresa, cliente.razao_social, cliente.nome]
        .map(chaveClienteFaturamentoEmbarque).filter(Boolean)
        .some((nome) => nomes.includes(nome))
    )
    return candidatos.length === 1 ? candidatos[0] : null
  }

  function preencherClienteAgenteDoEmbarque(embarque: Embarque) {
    if (faturaAgenteEditando) return
    const cliente = clienteFiscalAgenteDoEmbarque(embarque)
    setAgenteClienteId(cliente?.id || '')
    setAvisoClienteAgente(cliente
      ? `Cliente fiscal selecionado pelo embarque: ${cliente.nome_empresa} — ${documentoClienteAgente(cliente)}.`
      : 'Não foi possível identificar um único cliente fiscal para este embarque. Selecione o cadastro pelo CNPJ/CPF.')
  }

  function renderAbaAgenteCarga(modo: 'EMISSAO' | 'GESTAO' = 'EMISSAO') {
    // HC_FATURAS_FORMAL_CONSOLIDADA_V2: no emissor apenas o formulario de novas faturas.
    const normalizarBusca = (valor: any) => String(valor || '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const termo = normalizarBusca(buscaAgenteAwb)
    const sugestoes = termo ? embarques.filter((item) =>
      item.awb && !normalizarAwb(item.awb).startsWith('AGUARDANDOAWB') &&
      [item.awb, item.referencia_hc, item.referencia_cliente, item.cliente_final, item.importador, item.exportador]
        .some((valor) => normalizarBusca(valor).includes(termo))
    ).sort((a, b) => Number(normalizarBusca(b.awb).startsWith(termo)) - Number(normalizarBusca(a.awb).startsWith(termo))) : []
    return (
      <section className="space-y-6">
        {(modo === 'EMISSAO' || !!faturaAgenteEditando) && (
        <>
        <div id="form_fatura_agente" className="rounded-3xl border border-cyan-800 bg-[#071225] p-6 lg:p-7">
          {faturaAgenteEditando && (
            <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-yellow-500/60 bg-yellow-500/10 p-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm font-black uppercase tracking-wide text-yellow-300">Editando fatura existente</p>
                <p className="mt-1 font-bold text-white">
                  {faturaAgenteEditando.numero_fatura || 'Sem número'} — Processo {faturaAgenteEditando.dados_cliente_faturamento?.processo || '-'}
                </p>
                {faturaAgenteEditando.recibo_pdf && (
                  <p className="mt-1 text-sm text-yellow-200">Esta fatura possui recibo. Reemita-o depois se alterar os valores.</p>
                )}
              </div>
              <button type="button" onClick={limparFaturaAgente} className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-black hover:bg-slate-600">
                Cancelar edição
              </button>
            </div>
          )}
          <p className="text-cyan-400 text-sm font-black uppercase tracking-wide">Emissão multimoeda</p>
          <h2 className="mt-2 text-3xl font-black">Fatura Agente de Carga</h2>
          <p className="mt-2 text-slate-400">Uma fatura por processo, com itens em BRL, USD ou EUR e conversão automática.</p>

          <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-violet-800 bg-violet-950/20 p-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-violet-300">Idioma do PDF</p>
              <p className="mt-1 text-sm font-bold text-slate-300">Selecione Português ou English antes de gerar.</p>
            </div>
            <div className="flex rounded-xl border border-violet-800 bg-[#020817] p-1">
              <button
                type="button"
                onClick={() => setIdiomaFatura('PT')}
                aria-pressed={idiomaFatura === 'PT'}
                className={idiomaFatura === 'PT'
                  ? 'rounded-xl border-2 border-violet-200 bg-violet-600 px-5 py-2.5 font-black text-white shadow-[0_0_0_3px_rgba(167,139,250,0.45)] ring-2 ring-violet-400 transition-all'
                  : 'rounded-xl border-2 border-transparent bg-slate-900/60 px-5 py-2.5 font-black text-slate-400 opacity-75 transition-all hover:bg-slate-800 hover:text-white'}
              >
                {idiomaFatura === 'PT' ? '✓ ' : ''}Português
              </button>
              <button
                type="button"
                onClick={() => setIdiomaFatura('EN')}
                aria-pressed={idiomaFatura === 'EN'}
                className={idiomaFatura === 'EN'
                  ? 'rounded-xl border-2 border-violet-200 bg-violet-600 px-5 py-2.5 font-black text-white shadow-[0_0_0_3px_rgba(167,139,250,0.45)] ring-2 ring-violet-400 transition-all'
                  : 'rounded-xl border-2 border-transparent bg-slate-900/60 px-5 py-2.5 font-black text-slate-400 opacity-75 transition-all hover:bg-slate-800 hover:text-white'}
              >
                {idiomaFatura === 'EN' ? '✓ ' : ''}English
              </button>
            </div>
          </div>

          <CustoTransportadoraAwb key={agenteEmbarqueId || agenteProcesso} awb={agenteProcesso} />

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="relative text-sm font-bold text-slate-300"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSugestoesAgenteAbertas(false)
              }}>
              <label htmlFor="busca-awb-agente">{agenteProcessoManual ? 'AWB / processo manual' : 'Buscar AWB / processo'}</label>
              <input id="busca-awb-agente" autoComplete="off" className="mt-2 w-full"
                value={agenteProcessoManual ? agenteProcesso : buscaAgenteAwb}
                placeholder={agenteProcessoManual ? 'Informe o número completo do processo' : 'Digite AWB, referência ou cliente'}
                onFocus={() => { if (!agenteProcessoManual) setSugestoesAgenteAbertas(true) }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSugestoesAgenteAbertas(false)
                  if (e.key === 'Enter') e.preventDefault()
                }}
                onChange={(e) => {
                  setAgenteEmbarqueId('')
                  if (!faturaAgenteEditando) { setAgenteClienteId(''); setAvisoClienteAgente('') }
                  if (agenteProcessoManual) setAgenteProcesso(e.target.value)
                  else {
                    setBuscaAgenteAwb(e.target.value)
                    setAgenteProcesso('')
                    setSugestoesAgenteAbertas(true)
                  }
                }} />
              {!agenteProcessoManual && sugestoesAgenteAbertas && termo && (
                <div className="absolute left-0 top-[76px] z-40 max-h-72 w-full min-w-[260px] overflow-y-auto rounded-xl border border-cyan-700 bg-[#08142c] shadow-2xl"
                  aria-label="Sugestões de processos">
                  {sugestoes.slice(0, 30).map((item) => (
                    <button key={item.id} type="button" className="block w-full border-b border-slate-700 bg-transparent px-3 py-3 text-left hover:bg-blue-900 focus:bg-blue-900"
                      onClick={() => {
                        setAgenteEmbarqueId(item.id)
                        preencherClienteAgenteDoEmbarque(item)
                        if (!faturaAgenteEditando) preencherItensAgenteDoEmbarque(item) // HC_FORMAL_PUXA_SERVICOS_EMBARQUE_V1
                        setAgenteProcesso(item.awb)
                        setBuscaAgenteAwb(item.awb)
                        setSugestoesAgenteAbertas(false)
                      }}>
                      <span className="block font-black text-cyan-300">{item.awb}</span>
                      <span className="mt-1 block text-xs text-white">{item.cliente_final || item.importador || item.exportador || 'Sem cliente'}</span>
                      <span className="mt-1 block text-xs text-slate-400">{item.referencia_hc || item.referencia_cliente || 'Sem referência'} • {item.transportadora || 'Sem transportadora'}</span>
                    </button>
                  ))}
                  {sugestoes.length === 0 && <p className="p-3 text-xs text-amber-200">Nenhum processo encontrado. Confira o número ou use a opção manual abaixo.</p>}
                  {sugestoes.length > 30 && <p className="p-3 text-xs text-slate-400">Mostrando 30 de {sugestoes.length}. Digite mais caracteres para refinar.</p>}
                </div>
              )}
              <label className="mt-3 flex items-start gap-2 text-xs font-semibold">
                <input type="checkbox" className="mt-0.5" checked={agenteProcessoManual}
                  disabled={!!faturaAgenteEditando?.embarque_id}
                  onChange={(e) => {
                    const manual = e.target.checked
                    setAgenteProcessoManual(manual)
                    if (!faturaAgenteEditando) { setAgenteClienteId(''); setAvisoClienteAgente('') }
                    setAgenteEmbarqueId('')
                    setAgenteProcesso(manual ? buscaAgenteAwb.trim() : '')
                    setSugestoesAgenteAbertas(false)
                  }} />
                Processo não cadastrado — informar manualmente
              </label>
              {agenteProcessoManual
                ? <p className="mt-2 text-xs text-amber-200">A fatura será registrada pelo número informado, sem vínculo com embarque.</p>
                : agenteEmbarqueId
                  ? <p className="mt-2 text-xs text-green-300">AWB selecionado: {agenteProcesso}. Fatura vinculada ao embarque.</p>
                  : <p className="mt-2 text-xs text-slate-400">Digite para buscar e clique no processo desejado.</p>}
            </div>

            <label className="text-sm font-bold text-slate-300">
              Número da fatura
              <div className="mt-2 flex gap-2">
                <input
                  value={agenteNumeroFatura}
                  onChange={(e) => setAgenteNumeroFatura(e.target.value)}
                  placeholder="HC2026080201-26"
                  className="w-full"
                />
                <button
                  type="button"
                  onClick={() => setAgenteNumeroFatura(sugerirNumeroFaturaAgente())}
                  className="rounded-xl bg-slate-700 px-3 text-xs font-black hover:bg-slate-600"
                >
                  Sugerir
                </button>
              </div>
            </label>

            <label className="text-sm font-bold text-slate-300">
              Data da fatura
              <input type="date" value={agenteDataFatura} onChange={(e) => setAgenteDataFatura(e.target.value)} className="mt-2 w-full" />
            </label>

            <label className="text-sm font-bold text-slate-300">
              Vencimento
              <input type="date" value={agenteVencimento} onChange={(e) => setAgenteVencimento(e.target.value)} className="mt-2 w-full" />
            </label>
          </div>

          <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <label className="text-sm font-bold text-slate-300">
              Cliente de faturamento
              <select value={agenteClienteId} onChange={(e) => { setAgenteClienteId(e.target.value); setAvisoClienteAgente('') }} className="mt-2 w-full">
                <option value="">Selecione o cliente fiscal</option>
                {clientesFaturamento.map((cliente) => (
                  <option key={cliente.id} value={cliente.id}>
                    {cliente.codigo_hc ? `${cliente.codigo_hc} - ` : ''}{cliente.nome_empresa} — {documentoClienteAgente(cliente)}
                  </option>
                ))}
              </select>
              {avisoClienteAgente && <span role="status" className={`mt-2 block text-xs ${agenteClienteId ? 'text-green-300' : 'text-amber-200'}`}>{avisoClienteAgente}</span>}
              {agenteClienteSelecionado && <span className="mt-2 block text-xs text-cyan-300">{documentoClienteAgente(agenteClienteSelecionado)}</span>}
            </label>

            <div className="text-sm font-bold text-slate-300">
              <p>Logins do portal que receberão a fatura (opcional)</p>
              <div className="mt-2 max-h-52 space-y-2 overflow-y-auto rounded-xl border border-blue-900 bg-[#020817] p-3">
                {usuariosPortal.length === 0 ? (
                  <p className="text-sm text-slate-500">Nenhum login de cliente disponível.</p>
                ) : usuariosPortal.map((usuario) => {
                  const selecionado = agenteUsuarioIds.includes(usuario.id)

                  return (
                    <label key={usuario.id} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-blue-950/60">
                      <input
                        type="checkbox"
                        checked={selecionado}
                        onChange={(e) => {
                          setAgenteUsuarioIds((atuais) =>
                            e.target.checked
                              ? Array.from(new Set([...atuais, usuario.id]))
                              : atuais.filter((id) => id !== usuario.id)
                          )
                        }}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-white">{usuario.nome || usuario.email}</span>
                        <span className="block text-xs font-semibold text-slate-500">{usuario.email || 'Sem e-mail'}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
              <p className="mt-2 text-xs font-bold text-blue-300">
                {agenteUsuarioIds.length === 0
                  ? 'Nenhum portal vinculado'
                  : `${agenteUsuarioIds.length} cliente${agenteUsuarioIds.length > 1 ? 's' : ''} vinculado${agenteUsuarioIds.length > 1 ? 's' : ''}`}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-blue-900 bg-[#071225] p-6 lg:p-7">
          <h3 className="text-2xl font-black">Câmbio da fatura</h3>
          <p className="mt-1 text-sm text-slate-400">Informe as taxas base. O portal aplicará o spread e usará a taxa final em cada item.</p>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="text-sm font-bold text-slate-300">
              Taxa base USD
              <input
                value={formatarEntradaTaxaBR(agenteTaxaBaseUsd)}
                        inputMode="decimal"
                onChange={(e) => {
                  const valorFormatado = formatarEntradaTaxaBR(e.target.value)
                  setAgenteTaxaBaseUsd(valorFormatado)
                  recalcularItensFaturaAgente(valorFormatado, agenteTaxaBaseEur, agenteSpread)
                }}
                placeholder="Ex.: 5,1005"
                className="mt-2 w-full"
              />
              <span className="mt-1 block text-xs text-green-300">Final: R$ {taxaFinalFaturaAgenteFormatada('USD')}</span>
            </label>

            <label className="text-sm font-bold text-slate-300">
              Taxa base EUR
              <input
                value={formatarEntradaTaxaBR(agenteTaxaBaseEur)}
                        inputMode="decimal"
                onChange={(e) => {
                  const valorFormatado = formatarEntradaTaxaBR(e.target.value)
                  setAgenteTaxaBaseEur(valorFormatado)
                  recalcularItensFaturaAgente(agenteTaxaBaseUsd, valorFormatado, agenteSpread)
                }}
                placeholder="Ex.: 5,8023"
                className="mt-2 w-full"
              />
              <span className="mt-1 block text-xs text-green-300">Final: R$ {taxaFinalFaturaAgenteFormatada('EUR')}</span>
            </label>

            <label className="text-sm font-bold text-slate-300">
              Spread %
              <input
                value={formatarEntradaTaxaBR(agenteSpread)}
                        inputMode="decimal"
                onChange={(e) => {
                  const valorFormatado = formatarEntradaTaxaBR(e.target.value)
                  setAgenteSpread(valorFormatado)
                  recalcularItensFaturaAgente(agenteTaxaBaseUsd, agenteTaxaBaseEur, valorFormatado)
                }}
                placeholder="3"
                className="mt-2 w-full"
              />
            </label>
          </div>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            {MOEDAS_ADICIONAIS.map((codigo) => <label key={codigo} className="text-sm font-bold text-slate-300">
              Taxa base {codigo} (R$ por unidade)
              <input value={formatarEntradaTaxaBR(agenteTaxasAdicionais[codigo], 6)} inputMode="decimal"
                onChange={(e) => atualizarTaxaAgenteAdicional(codigo, e.target.value)} className="mt-2 w-full"
                placeholder="Ex.: 0,800000" />
              <span className="mt-1 block text-xs text-green-300">Final: R$ {taxaFinalFaturaAgenteFormatada(codigo)}</span>
              <span className="block text-xs text-slate-500">{agenteDatasAdicionais[codigo] ? `BCB: ${dataBRSimples(agenteDatasAdicionais[codigo])}` : 'Taxa manual ou aguardando consulta'}</span>
            </label>)}
          </div>
          <button type="button" onClick={() => void consultarCambioFaturaAgente()} disabled={agenteBuscandoCambio}
            className="mt-4 rounded-xl bg-green-600 px-4 py-2 text-sm font-bold disabled:opacity-50">
            {agenteBuscandoCambio ? 'Consultando BCB...' : 'Atualizar câmbio BCB (todas as moedas)'}
          </button>
          {agenteAvisoCambio && <p className="mt-2 text-sm text-amber-200">{agenteAvisoCambio}</p>}
        </div>

        <div className="rounded-3xl border border-blue-900 bg-[#071225] p-5 lg:p-7">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-2xl font-black">Serviços da prestação de contas</h3>
              <p className="mt-1 text-sm text-slate-400">Adicione livremente cada cobrança da fatura.</p>
            </div>
            <button type="button" onClick={adicionarItemFaturaAgente} className="rounded-xl bg-cyan-600 px-4 py-3 font-black hover:bg-cyan-500">+ Adicionar serviço</button>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[1050px] text-sm [&_th]:border-b [&_th]:border-blue-900 [&_th]:p-3 [&_th]:text-left [&_td]:border-b [&_td]:border-blue-900/50 [&_td]:p-3">
              <thead>
                <tr>
                  <th>Descrição</th>
                  <th className="w-[110px]">Moeda</th>
                  <th className="w-[150px]">Valor original</th>
                  <th className="w-[120px]">Taxa final</th>
                  <th className="w-[160px]">Valor R$</th>
                  <th className="w-[150px]" title="Quanto deste item é HANDLING do parceiro (mesma moeda). Não aparece no PDF.">Handling embutido</th>
                  <th>Observação</th>
                  <th className="w-[80px]">Ação</th>
                </tr>
              </thead>
              <tbody>
                {itensFaturaAgente.map((item) => (
                  <tr key={item.id}>
                    <td><input value={item.descricao} onChange={(e) => atualizarItemFaturaAgente(item.id, 'descricao', e.target.value)} placeholder="Ex.: Frete Internacional" className="w-full" /></td>
                    <td>
                      <select value={item.moeda} onChange={(e) => atualizarItemFaturaAgente(item.id, 'moeda', e.target.value)} className="w-full">
                        <option value="BRL">BRL</option>
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="CNY">CNY</option>
                        <option value="HKD">HKD</option>
                      </select>
                    </td>
                    <td><input value={formatarEntradaValorBR(item.valor_original)} inputMode="decimal" onChange={(e) => atualizarItemFaturaAgente(item.id, 'valor_original', e.target.value)} placeholder="0,00" className="w-full" /></td>
                    <td className="font-black text-green-300">{item.moeda === 'BRL' ? '1,0000' : taxaFinalFaturaAgenteFormatada(item.moeda)}</td>
                    <td className="font-black text-green-300">{numero(item.valor_brl) > 0 ? moeda(numero(item.valor_brl)) : '-'}</td>
                    <td>
                      <input
                        value={formatarEntradaValorBR(item.handling_embutido || '')}
                        inputMode="decimal"
                        onChange={(e) => atualizarItemFaturaAgente(item.id, 'handling_embutido', e.target.value)}
                        placeholder={item.moeda + ' 0,00'}
                        className={'w-full ' + (numero(item.handling_embutido) > 0 ? 'border-amber-500' : '')}
                        title="Parte deste item que é HANDLING do parceiro"
                      />
                    </td>
                    <td><input value={item.observacao} onChange={(e) => atualizarItemFaturaAgente(item.id, 'observacao', e.target.value)} placeholder="Opcional" className="w-full" /></td>
                    <td><button type="button" onClick={() => removerItemFaturaAgente(item.id)} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-black hover:bg-red-500">Excluir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <ResumoFiltro titulo="Total EUR" valor={`EUR ${formatarValorSimples(totaisFaturaAgente.eur)}`} detalhe="Moeda original" />
            <ResumoFiltro titulo="Total USD" valor={`USD ${formatarValorSimples(totaisFaturaAgente.usd)}`} detalhe="Moeda original" />
            {MOEDAS_ADICIONAIS.map((codigo) => <ResumoFiltro key={codigo} titulo={`Total ${codigo}`} valor={`${codigo} ${formatarValorSimples(codigo === 'GBP' ? totaisFaturaAgente.gbp : codigo === 'CNY' ? totaisFaturaAgente.cny : totaisFaturaAgente.hkd)}`} detalhe="Moeda original" />)}
            <ResumoFiltro titulo="Itens BRL" valor={moeda(totaisFaturaAgente.brlOriginal)} detalhe="Sem conversão" />
            <ResumoFiltro titulo="Total da fatura" valor={moeda(totaisFaturaAgente.totalBrl)} detalhe="Cobrança final" />
          </div>

          {/* HC_HANDLING_EMBUTIDO_FORMAL_V1 */}
          {(() => {
            const handling = handlingEmbutidoFaturaAgente()
            if (handling.linhas.length === 0) return null
            return (
              <div className="mt-4 rounded-2xl border border-amber-600 bg-amber-950/20 p-4 text-sm">
                <p className="font-black text-amber-300">HANDLING embutido do parceiro: {moeda(handling.totalBrl)} (sem spread)</p>
                <ul className="mt-1 text-slate-300">
                  {handling.linhas.map((linha, indice) => (
                    <li key={indice}>
                      • {linha.moeda} {formatarValorSimples(linha.original)} dentro de <b>{linha.descricao}</b>
                      {linha.semTaxa ? <span className="text-red-300"> — informe a taxa base {linha.moeda}</span> : <> = {moeda(linha.brlSemSpread)}</>}
                      {linha.maiorQueItem ? <span className="text-red-300"> — maior que o valor do item!</span> : null}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-slate-400">O PDF continua mostrando o valor cheio. Ao gerar, esse valor vai para Processos Faturados como débito de terceiro (repasse do parceiro); o spread fica como profit.</p>
              </div>
            )
          })()}
        </div>

        <div className="rounded-3xl border border-green-900 bg-green-950/20 p-6">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
            <div>
              <label className="text-sm font-bold text-slate-300">
                Observações
                <textarea value={agenteObservacoes} onChange={(e) => setAgenteObservacoes(e.target.value)} className="mt-2 min-h-[100px] w-full" placeholder="Opcional" />
              </label>
              <label className="mt-4 flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={agenteVisivelCliente} onChange={(e) => setAgenteVisivelCliente(e.target.checked)} />
                Disponibilizar no portal do cliente
              </label>
            </div>

            <div className="rounded-2xl border border-green-700 bg-[#071225] p-5">
              <p className="text-sm font-black text-slate-400">TOTAL A FATURAR</p>
              <p className="mt-2 text-3xl font-black text-green-300">{moeda(totaisFaturaAgente.totalBrl)}</p>
              <button type="button" onClick={gerarPdfFaturaAgenteCarga} disabled={salvandoFaturaAgente} className="mt-5 w-full rounded-xl bg-green-600 px-4 py-4 font-black hover:bg-green-500 disabled:opacity-60">
                {salvandoFaturaAgente
                  ? faturaAgenteEditando
                    ? 'Salvando alterações...'
                    : 'Gerando e salvando...'
                  : faturaAgenteEditando
                    ? 'Salvar alterações e gerar novo PDF'
                    : 'Gerar PDF e lançar fatura'}
              </button>
            </div>
          </div>
        </div>
        </>
        )}

        {modo === 'GESTAO' && reciboAgenteSelecionado && (
          <div id="recibo_agente_carga" className="rounded-3xl border border-green-700 bg-green-950/20 p-6 lg:p-7">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div>
                <p className="text-green-400 text-sm font-black uppercase tracking-wide">Recibo sem embarque</p>
                <h3 className="mt-2 text-2xl font-black">Recibo da fatura {reciboAgenteSelecionado.numero_fatura || '-'}</h3>
                <p className="mt-1 text-slate-400">Processo formal: {reciboAgenteSelecionado.dados_cliente_faturamento?.processo || '-'}</p>
              </div>
              <button type="button" onClick={limparReciboFaturaAgente} className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-black hover:bg-slate-600">Cancelar</button>
            </div>

            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="text-sm font-bold text-slate-300">
                Data do recebimento
                <input type="date" value={reciboAgenteData} onChange={(e) => setReciboAgenteData(e.target.value)} className="mt-2 w-full" />
              </label>
              <label className="text-sm font-bold text-slate-300">
                Valor recebido
                <input value={formatarEntradaValorBR(reciboAgenteValor)} inputMode="decimal" onChange={(e) => setReciboAgenteValor(formatarEntradaValorBR(e.target.value))} placeholder="0,00" className="mt-2 w-full" />
              </label>
              <label className="text-sm font-bold text-slate-300">
                Forma de recebimento
                <input value={reciboAgenteForma} onChange={(e) => setReciboAgenteForma(e.target.value)} className="mt-2 w-full" />
              </label>
              <label className="text-sm font-bold text-slate-300">
                Banco que recebeu <span className="text-red-400">*</span> {/* HC_BANCO_RECIBO_V1 */}
                <select value={reciboAgenteContaBancariaId} onChange={(e) => setReciboAgenteContaBancariaId(e.target.value)} className="mt-2 w-full">
                  <option value="">Selecione o banco/conta</option>
                  {contasBancariasRecibo.map((conta) => (
                    <option key={conta.id} value={conta.id}>{rotuloContaRecibo(conta)}</option>
                  ))}
                </select>
                {erroContasRecibo ? <p className="mt-1 text-[11px] text-amber-300">Mostrando bancos padrão da HC (contas do Caixa & Fundo não carregaram: {erroContasRecibo}).</p> : null}
              </label>
            </div>

            <label className="mt-4 block text-sm font-bold text-slate-300">
              Observações
              <textarea value={reciboAgenteObservacoes} onChange={(e) => setReciboAgenteObservacoes(e.target.value)} className="mt-2 min-h-[90px] w-full" placeholder="Opcional" />
            </label>

            <div className="mt-5 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-green-800 bg-[#071225] p-4">
              <div>
                <p className="text-xs font-black uppercase text-slate-400">Valor do recibo</p>
                <p className="mt-1 text-2xl font-black text-green-300">{moeda(numero(reciboAgenteValor))}</p>
              </div>
              <button type="button" onClick={gerarReciboFaturaAgente} disabled={emitindoReciboAgente} className="rounded-xl bg-green-600 px-6 py-4 font-black hover:bg-green-500 disabled:opacity-60">
                {emitindoReciboAgente ? 'Gerando recibo...' : 'Gerar PDF do recibo'}
              </button>
            </div>
          </div>
        )}

        {modo === 'GESTAO' && (
        <div id="historico_faturas_formais" className="rounded-3xl border border-blue-900 bg-[#071225] p-6">
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-2xl font-black">Faturas formais / agente de carga</h3>
              <p className="mt-1 text-sm text-slate-400">Gestão das faturas emitidas, inclusive processos sem embarque associado. O emissor fica reservado para novas faturas.</p>
            </div>
            <input
              value={buscaFormalConsolidada}
              onChange={(e) => setBuscaFormalConsolidada(e.target.value)}
              placeholder="Buscar fatura, processo ou cliente formal"
              aria-label="Buscar faturas formais"
              className="w-full md:max-w-[380px]"
            />
          </div>
          <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
            {faturasFormaisFiltradas.length === 0 ? (
              <p className="text-slate-400">Nenhuma fatura de agente de carga emitida.</p>
            ) : faturasFormaisFiltradas.map((fatura) => (
              <div key={fatura.id} className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-blue-900 bg-[#020817] p-4">
                <div>
                  <p className="font-black">{fatura.numero_fatura || 'Sem número'} - Processo {fatura.dados_cliente_faturamento?.processo || '-'}</p>
                  <p className="text-sm text-slate-400">{fatura.dados_cliente_faturamento?.nome || '-'} • {moeda(fatura.valor_total)} • Venc. {dataBR(fatura.vencimento)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => editarFaturaAgente(fatura)} className="rounded-xl bg-yellow-600 px-4 py-2 text-sm font-black hover:bg-yellow-500">
                    Editar formal
                  </button>
                  {fatura.arquivo_pdf && <Link href={fatura.arquivo_pdf} target="_blank" className="rounded-xl bg-blue-600 px-4 py-2 text-center text-sm font-black hover:bg-blue-500">Abrir fatura</Link>}
                  {fatura.recibo_pdf && <Link href={fatura.recibo_pdf} target="_blank" className="rounded-xl bg-green-700 px-4 py-2 text-center text-sm font-black hover:bg-green-600">Abrir recibo</Link>}
                  <button type="button" onClick={() => abrirReciboFaturaAgente(fatura)} className="rounded-xl bg-green-600 px-4 py-2 text-sm font-black hover:bg-green-500">
                    {fatura.recibo_pdf ? 'Reemitir recibo' : 'Emitir recibo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => excluirFaturaAgente(fatura)}
                    disabled={excluindoFaturaAgenteId === fatura.id}
                    className="rounded-xl bg-red-700 px-4 py-2 text-sm font-black hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {excluindoFaturaAgenteId === fatura.id ? 'Excluindo...' : 'Excluir fatura e financeiro'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
        )}
      </section>
    )
  }

  function selecionarTipoCentralEmissao(tipo: 'FRETE' | 'IMPOSTOS' | 'FORMAL') {
    if (tipo === 'FORMAL') limparFaturaAgente() // HC_FATURAS_FORMAL_CONSOLIDADA_V2: nova emissao nao edita fatura existente.
    setAbaAtiva('EMISSOR')
    setTipoCentralEmissao(tipo)

    if (tipo === 'FORMAL') {
      return
    }

    setEmissorTipoFatura(tipo)
  }

  function renderSeletorCentralEmissao() {
    const opcoes = [
      {
        tipo: 'FRETE' as const,
        icone: '🧾',
        titulo: 'Fatura principal',
        descricao: 'Frete e serviços da operação. Atualiza o PDF principal do embarque.',
        detalhe: 'Frete / serviços',
      },
      {
        tipo: 'IMPOSTOS' as const,
        icone: '🧮',
        titulo: 'Fatura complementar',
        descricao: 'Impostos, DOC, DTA e cobranças complementares sem substituir a principal.',
        detalhe: 'Impostos / DOC / DTA',
      },
      {
        tipo: 'FORMAL' as const,
        icone: '📦',
        titulo: 'Fatura formal / Agente de carga',
        descricao: 'Emissão multimoeda para processos formais e operações com agente de carga.',
        detalhe: 'BRL / USD / EUR',
      },
    ]

    return (
      <section className="mb-6 rounded-3xl border border-blue-900 bg-[#071225] p-5 lg:p-6">
        <div className="mb-5">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-blue-400">
            Central de emissão
          </p>
          <h2 className="mt-1 text-2xl font-black">Escolha o tipo de fatura</h2>
          <p className="mt-1 text-sm text-slate-400">
            Selecione primeiro o tipo de emissão. O formulário abaixo se adapta automaticamente.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          {opcoes.map((opcao) => {
            const ativo = tipoCentralEmissao === opcao.tipo

            return (
              <button
                key={opcao.tipo}
                type="button"
                onClick={() => selecionarTipoCentralEmissao(opcao.tipo)}
                className={
                  ativo
                    ? 'rounded-2xl border border-blue-400 bg-blue-950/50 p-5 text-left shadow-[0_0_0_1px_rgba(59,130,246,0.30),0_0_28px_rgba(37,99,235,0.12)]'
                    : 'rounded-2xl border border-blue-900 bg-[#020817] p-5 text-left transition hover:border-blue-700 hover:bg-[#07162d]'
                }
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-950 text-2xl">
                      {opcao.icone}
                    </div>

                    <div>
                      <p className={ativo ? 'font-black text-blue-300' : 'font-black text-white'}>
                        {opcao.titulo}
                      </p>
                      <p className="mt-1 text-sm leading-5 text-slate-400">
                        {opcao.descricao}
                      </p>
                    </div>
                  </div>

                  <span
                    className={
                      ativo
                        ? 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-blue-300 bg-blue-600 text-xs text-white'
                        : 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-600 text-transparent'
                    }
                  >
                    ✓
                  </span>
                </div>

                <div className="mt-4">
                  <span className="rounded-full bg-blue-950 px-3 py-1 text-xs font-bold text-blue-300">
                    {opcao.detalhe}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    )
  }

  function renderAbaEmissor() {
    const embarque = emissorEmbarqueSelecionado
    const cliente = emissorClienteSelecionado
    const financeiro = embarque ? financeiroDoEmbarque(embarque) : null
    const dadosCliente = cliente ? dadosClienteFiscal(cliente) : null
    const usuarioPortal =
      emissorUsuarioSelecionado

    const calculoReemissao =
      calculoReemissaoAtual()

    const faturaRegeracaoTela =
      regeracaoPdfFaturaId
        ? faturas.find(
            (item) =>
              item.id ===
              regeracaoPdfFaturaId
          ) || null
        : null

    const valorRegeracaoTela =
      numero(
        faturaRegeracaoTela?.valor_total
      )

    return (
      <section id="emissor_fatura" className="space-y-6">

      <div className="rounded-3xl border border-violet-800 bg-violet-950/20 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-violet-300">Idioma do PDF</p>
            <h3 className="mt-1 text-xl font-black">Idioma da fatura</h3>
            <p className="mt-1 text-sm text-slate-400">English traduz todo o conteúdo padrão do PDF sem alterar valores ou cálculos.</p>
          </div>
          <div className="flex rounded-2xl border border-violet-800 bg-[#020817] p-1">
            <button
                type="button"
                onClick={() => setIdiomaFatura('PT')}
                aria-pressed={idiomaFatura === 'PT'}
                className={idiomaFatura === 'PT'
                  ? 'rounded-xl border-2 border-violet-200 bg-violet-600 px-5 py-2.5 font-black text-white shadow-[0_0_0_3px_rgba(167,139,250,0.45)] ring-2 ring-violet-400 transition-all'
                  : 'rounded-xl border-2 border-transparent bg-slate-900/60 px-5 py-2.5 font-black text-slate-400 opacity-75 transition-all hover:bg-slate-800 hover:text-white'}
              >
                {idiomaFatura === 'PT' ? '✓ ' : ''}Português
              </button>
            <button
                type="button"
                onClick={() => setIdiomaFatura('EN')}
                aria-pressed={idiomaFatura === 'EN'}
                className={idiomaFatura === 'EN'
                  ? 'rounded-xl border-2 border-violet-200 bg-violet-600 px-5 py-2.5 font-black text-white shadow-[0_0_0_3px_rgba(167,139,250,0.45)] ring-2 ring-violet-400 transition-all'
                  : 'rounded-xl border-2 border-transparent bg-slate-900/60 px-5 py-2.5 font-black text-slate-400 opacity-75 transition-all hover:bg-slate-800 hover:text-white'}
              >
                {idiomaFatura === 'EN' ? '✓ ' : ''}English
              </button>
          </div>
        </div>
      </div>

      {reemissaoFaturaId ? (
        <div className="rounded-3xl border-2 border-orange-600 bg-orange-950/20 p-6">
          <p className="text-xs font-black uppercase tracking-widest text-orange-300">
            Reemissão de fatura vencida
          </p>

          <h3 className="mt-2 text-2xl font-black">
            Aplicar multa e juros
          </h3>

          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4">
            <InfoPacote
              label="Valor original"
              valor={
                moeda(
                  calculoReemissao.valorBase
                )
              }
              destaque
            />

            <InfoPacote
              label="Vencimento original"
              valor={
                dataBR(
                  reemissaoVencimentoOriginal
                )
              }
            />

            <InfoPacote
              label="Dias em atraso"
              valor={
                `${calculoReemissao.diasAtraso} dia(s)`
              }
            />

            <InfoPacote
              label="Novo total"
              valor={
                moeda(
                  calculoReemissao.total
                )
              }
              destaque
            />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="text-sm font-black text-orange-100">
              Multa %
              <input
                value={reemissaoMulta}
                inputMode="decimal"
                onChange={(e) =>
                  setReemissaoMulta(
                    formatarEntradaTaxaBR(
                      e.target.value
                    )
                  )
                }
                className="mt-2 w-full"
              />
            </label>

            <label className="text-sm font-black text-orange-100">
              Juros ao mês %
              <input
                value={reemissaoJurosMensal}
                inputMode="decimal"
                onChange={(e) =>
                  setReemissaoJurosMensal(
                    formatarEntradaTaxaBR(
                      e.target.value
                    )
                  )
                }
                className="mt-2 w-full"
              />
            </label>

            <label className="text-sm font-black text-orange-100">
              Novo vencimento
              <input
                type="date"
                value={emissorVencimento}
                onChange={(e) =>
                  setEmissorVencimento(
                    e.target.value
                  )
                }
                className="mt-2 w-full"
              />
            </label>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            <InfoPacote
              label="Multa"
              valor={
                moeda(
                  calculoReemissao.valorMulta
                )
              }
            />

            <InfoPacote
              label="Juros de mora"
              valor={
                moeda(
                  calculoReemissao.valorJuros
                )
              }
            />
          </div>

          <p className="mt-4 rounded-xl border border-orange-800 bg-[#020817] p-3 text-xs font-bold text-orange-200">
            Juros simples pró-rata:
            valor original × juros mensal × dias em atraso ÷ 30.
            Os juros são calculados somente até hoje.
            O novo vencimento não gera juros futuros antecipados.
          </p>
        </div>
      ) : null}

      {regeracaoPdfFaturaId ? (
        <div className="rounded-3xl border-2 border-cyan-600 bg-cyan-950/20 p-6">
          <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
            Regeneração de PDF
          </p>

          <h3 className="mt-2 text-2xl font-black">
            Gerar novamente sem alterar a cobrança
          </h3>

          <p className="mt-3 text-sm font-bold text-cyan-100">
            Nenhum novo juro será calculado.
            O Financeiro não será alterado.
            O sistema apenas substituirá o PDF atual
            por uma nova versão com o layout vigente.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <InfoPacote
              label="Fatura"
              valor={
                faturaRegeracaoTela?.numero_fatura ||
                '-'
              }
            />

            <InfoPacote
              label="Valor mantido"
              valor={
                moeda(
                  valorRegeracaoTela
                )
              }
              destaque
            />

            <InfoPacote
              label="Vencimento mantido"
              valor={
                dataBR(
                  faturaRegeracaoTela?.vencimento
                )
              }
            />
          </div>
        </div>
      ) : null}

      <div data-tipo-fatura-emissor="true" className="mb-6 rounded-3xl border border-yellow-700 bg-yellow-950/20 p-5">
        <p className="text-sm font-black uppercase tracking-widest text-yellow-300">
          Tipo da emissão
        </p>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label>Tipo da fatura</label>
            <select
              value={emissorTipoFatura}
              onChange={(e) => {
                const tipo = e.target.value as 'FRETE' | 'IMPOSTOS'
                setEmissorTipoFatura(tipo)
                setTipoCentralEmissao(tipo)
              }}
            >
              <option value="FRETE">Fatura principal - Frete / serviços</option>
              <option value="IMPOSTOS">Complementar - Impostos / DOC / DTA</option>
            </select>
          </div>

          <div className="rounded-2xl border border-yellow-800 bg-[#020817] p-4 text-sm text-yellow-100">
            {emissorTipoFatura === 'IMPOSTOS'
              ? 'A fatura complementar será salva como ANEXO EXTRA. O PDF principal não será substituído.'
              : 'A fatura principal atualiza o PDF principal do embarque.'}
          </div>
        </div>
      </div>

        <div className="rounded-3xl border border-blue-900 bg-[#071225] p-6 lg:p-7">
          <div className="mb-6 flex flex-col lg:flex-row justify-between gap-5">
            <div>
              <p className="text-blue-400 font-black mb-2">Emissor de faturas</p>
              <h2 className="text-3xl font-black">Emitir fatura vinculada ao AWB</h2>
              <p className="mt-2 text-slate-400">
                Primeiro selecione o embarque e o cliente fiscal. O login do cliente é opcional: você pode emitir agora e vincular depois.
              </p>
            </div>

            <button
              type="button"
              onClick={limparEmissor}
              className="h-fit rounded-2xl bg-slate-700 px-5 py-3 font-black hover:bg-slate-600"
            >
              Limpar emissão
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <div className="rounded-2xl border border-blue-900 bg-[#020817] p-5">
              <h3 className="text-xl font-black mb-4">1. Puxar embarque</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                <input
                  value={buscaEmissorAwb}
                  onChange={(e) => setBuscaEmissorAwb(e.target.value)}
                  placeholder="Buscar por AWB, cliente, referência..."
                  className="w-full"
                />

                <select
                  value={filtroStatusEmissor}
                  onChange={(e) => setFiltroStatusEmissor(e.target.value)}
                  className="w-full"
                >
                  <option value="TODOS">Status: todos</option>
                  {statusDisponiveisEmissor.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={emissorEmbarqueId}
                onChange={(e) => selecionarEmbarqueEmissor(e.target.value)}
                className="w-full"
              >
                <option value="">
                  {embarquesDisponiveisEmissor.length === 0 ? 'Nenhum AWB encontrado' : 'Selecione o AWB'}
                </option>
                {embarquesDisponiveisEmissor.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.awb || 'Sem AWB'} - {item.status_operacional || 'Sem status'} - {item.cliente_final || item.importador || 'Cliente não informado'}
                  </option>
                ))}
              </select>

              <p className="mt-2 text-xs text-slate-500">
                Use o campo de busca e o filtro de status para localizar o embarque. Mostrando até 120 resultados.
              </p>

              {embarque ? (
                <div className="mt-4 grid grid-cols-1 gap-3 text-sm">
                  <InfoPacote label="AWB / HAWB" valor={embarque.awb || '-'} destaque />
                  <CustoTransportadoraAwb key={embarque.id} awb={embarque.awb} />
                  <InfoPacote label="Cliente embarque" valor={embarque.cliente_final || embarque.importador || '-'} />
                  <InfoPacote label="Exportador" valor={embarque.exportador || '-'} />
                  <InfoPacote label="Importador" valor={embarque.importador || '-'} />
                  <InfoPacote label="Serviço" valor={embarque.servico || '-'} />
                  <InfoPacote label="Transportadora" valor={embarque.transportadora || '-'} />
                  <InfoPacote label="Origem / destino" valor={`${embarque.origem || '-'} → ${embarque.destino || '-'}`} />
                  <InfoPacote label="Valor base encontrado" valor={moedaFechada(embarque, financeiro)} destaque />
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">Selecione um embarque para carregar os dados.</p>
              )}
            </div>

            <div className="rounded-2xl border border-blue-900 bg-[#020817] p-5">
              <h3 className="text-xl font-black mb-4">2. Cliente para faturamento</h3>

              <input
                value={buscaClienteEmissor}
                onChange={(e) => setBuscaClienteEmissor(e.target.value)}
                placeholder="Buscar cliente fiscal por nome, CNPJ, CPF ou código..."
                className="mb-3 w-full"
              />

              <select
                value={emissorClienteId}
                onChange={(e) => selecionarClienteFaturamentoEmissor(e.target.value)}
                className="w-full"
              >
                <option value="">
                  {clientesFaturamentoEmissor.length === 0 ? 'Nenhum cliente encontrado' : 'Selecione o cliente fiscal'}
                </option>
                {clientesFaturamentoEmissor.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.codigo_hc ? `${item.codigo_hc} - ` : ''}{item.nome_empresa} - {item.cnpj || item.cpf || 'sem documento'}
                  </option>
                ))}
              </select>

              <p className="mt-2 text-xs text-slate-500">
                {buscandoClientesEmissor
                  ? 'Buscando no banco de dados...'
                  : clientesFaturamentoEmissor.length === 0
                    ? 'Nenhum cliente encontrado. Tente buscar pelo CNPJ somente com números ou pelo nome.'
                    : 'Mostrando até 120 cadastros. A busca agora consulta também o banco de dados.'}
              </p>

              <ImportarFichaCnpjEmissor
                onClientePronto={async (cliente) => {
                  const termoCliente = String(
                    cliente.cnpj ||
                    cliente.cpf ||
                    cliente.nome_empresa ||
                    ''
                  ).trim()

                  // Atualiza a lista do emissor usando a rotina que a página já possui.
                  if (termoCliente) {
                    setBuscaClienteEmissor(termoCliente)
                    await buscarClientesFaturamentoEmissor(termoCliente)
                  }

                  // Seleciona o cadastro recém-criado (ou já existente)
                  // e mantém a regra atual de vencimento do emissor.
                  setEmissorClienteId(String(cliente.id))
                  setEmissorVencimento(
                    vencimentoPadraoCliente(cliente as ClienteFaturamento)
                  )
                }}
              />

              <div className="mt-4 rounded-2xl border border-blue-900 bg-[#071225] p-4">
                <label className="text-sm font-black text-slate-300">
                  Login do cliente no portal (opcional)
                  <input
                    value={buscaUsuarioEmissor}
                    onChange={(e) => setBuscaUsuarioEmissor(e.target.value)}
                    placeholder="Buscar login por nome ou e-mail..."
                    className="mt-2 mb-3 w-full"
                  />

                  <select
                    value={emissorUsuarioId}
                    onChange={(e) => setEmissorUsuarioId(e.target.value)}
                    className="w-full"
                  >
                    <option value="">Sem login vinculado no momento</option>
                    {usuariosPortalEmissor.map((usuario) => (
                      <option key={usuario.id} value={usuario.id}>
                        {(usuario.nome || usuario.email || 'Cliente sem nome')} - {usuario.email || 'sem e-mail'}
                      </option>
                    ))}
                  </select>
                </label>

                {usuarioPortal ? (
                  <p className="mt-3 text-xs text-green-300">
                    Esta fatura ficará vinculada ao login: <strong>{usuarioPortal.email || usuarioPortal.nome}</strong>
                  </p>
                ) : (
                  <p className="mt-3 text-xs text-yellow-300">
                    Login opcional. Se o cliente ainda não fez cadastro, emita a fatura normalmente. Depois, ao vincular o login ao AWB, esta fatura aparecerá no portal se estiver visível para o cliente.
                  </p>
                )}
              </div>

              <div className="mt-4 rounded-2xl border border-emerald-900 bg-emerald-950/10 p-4">
                <label className="text-sm font-black text-emerald-200">
                  Parceiro / Despachante do repasse
                  <input
                    value={emissorDespachante}
                    onChange={(e) => {
                      setEmissorDespachante(e.target.value)
                      setEmissorParceiroEditadoManualmente(true)
                    }}
                    placeholder="Ex.: SKYSEA"
                    className="mt-2 w-full"
                  />
                </label>

                <p className="mt-2 text-xs text-emerald-300">
                  Campo interno. Não aparece no PDF da fatura. Será salvo em Processos Faturados para identificar quem recebe o repasse/profit de terceiros.
                </p>

                {emissorParceiroHistorico.sugestao && !emissorParceiroEditadoManualmente && (
                  <p className="mt-2 text-xs text-emerald-300">
                    Parceiro preenchido automaticamente {emissorParceiroHistorico.origem}.
                  </p>
                )}
                {emissorParceiroHistorico.opcoes.length > 1 && (
                  <div className="mt-3 rounded-xl border border-amber-700 bg-amber-950/20 p-3">
                    <p className="mb-2 text-xs font-semibold text-amber-200">
                      Existem diferentes parceiros no historico. Selecione o correto antes de emitir:
                    </p>
                    <select
                      className="w-full"
                      value={emissorParceiroHistorico.opcoes.includes(emissorDespachante) ? emissorDespachante : ''}
                      onChange={(e) => {
                        setEmissorDespachante(e.target.value)
                        setEmissorParceiroEditadoManualmente(true)
                      }}
                    >
                      <option value="">Selecionar parceiro...</option>
                      {emissorParceiroHistorico.opcoes.map((nome) => (
                        <option key={nome} value={nome}>{nome}</option>
                      ))}
                    </select>
                  </div>
                )}
                {emissorParceiroEditadoManualmente && emissorParceiroHistorico.sugestao && (
                  <button
                    type="button"
                    className="mt-2 text-xs font-semibold text-emerald-300 underline"
                    onClick={() => {
                      setEmissorDespachante(emissorParceiroHistorico.sugestao)
                      setEmissorParceiroEditadoManualmente(false)
                    }}
                  >
                    Restaurar sugestao do historico
                  </button>
                )}
              </div>

              {dadosCliente ? (
                <div className="mt-4 grid grid-cols-1 gap-3 text-sm">
                  <InfoPacote label="Cobrança para" valor={dadosCliente.nome} destaque />
                  <InfoPacote label="CNPJ / CPF" valor={dadosCliente.documento} />
                  <InfoPacote label="Endereço" valor={dadosCliente.endereco} />
                  <InfoPacote label="Cidade / Estado" valor={`${dadosCliente.cidade || '-'} / ${dadosCliente.estado || '-'}`} />
                  <InfoPacote label="CEP" valor={dadosCliente.cep} />
                  <InfoPacote label="Inscrição estadual" valor={dadosCliente.inscricao_estadual || 'ISENTO'} />
                  <InfoPacote label="Inscrição municipal" valor={dadosCliente.inscricao_municipal || '-'} />
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">Selecione o cadastro fiscal que sairá na fatura.</p>
              )}
            </div>

            <div className="rounded-2xl border border-blue-900 bg-[#020817] p-5">
              <h3 className="text-xl font-black mb-4">3. Dados da fatura</h3>

              <div className="grid grid-cols-1 gap-3">
                <div className="rounded-2xl border border-blue-900 bg-[#071225] p-4">
                  <label className="text-sm font-black text-slate-300">
                    Tipo da fatura
                    <select
                      value={emissorTipoFatura}
                      onChange={(e) => {
                const tipo = e.target.value as 'FRETE' | 'IMPOSTOS'
                setEmissorTipoFatura(tipo)
                setTipoCentralEmissao(tipo)
              }}
                      className="mt-2 w-full"
                    >
                      <option value="FRETE">Frete / serviços</option>
                      <option value="IMPOSTOS">Impostos / DOC / DTA - complementar</option>
                    </select>
                  </label>

                  {emissorTipoFatura === 'IMPOSTOS' ? (
                    <p className="mt-2 rounded-xl border border-yellow-700 bg-yellow-950/20 px-3 py-2 text-xs font-bold text-yellow-200">
                      Esta opção cria uma NOVA fatura complementar, não substitui a fatura de frete existente e soma o valor em Processos Faturados + DOC/DTA/Impostos.
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">
                      Fatura principal de frete/serviços do processo.
                    </p>
                  )}
                </div>

                <input
                  value={emissorNumeroFatura}
                  onChange={(e) => setEmissorNumeroFatura(e.target.value)}
                  placeholder="Número da fatura"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm font-bold text-slate-300">
                    Data do embarque
                    <input
                      type="date"
                      value={emissorDataEmbarque}
                      onChange={(e) => {
                        const data = e.target.value
                        setEmissorDataEmbarque(data)

                        const ehDhl = normalizarTexto(
                          emissorEmbarqueSelecionado?.transportadora || ''
                        ).includes('DHL')

                        if (!ehDhl) return

                        if (!data) {
                          setEmissorPtaxDhlMesAnterior('')
                          setEmissorDataPtaxDhlMesAnterior('')
                          setEmissorTaxaConversao('')
                          setEmissorAvisoCambio(
                            'Informe a Data do embarque para buscar a PTAX DHL do mês anterior.'
                          )
                          return
                        }

                        setEmissorDataPtaxDhlMesAnterior(
                          sugestaoPtaxDhlMesAnterior(data).data
                        )
                        void carregarCambioAutomaticoEmissor(
                          'PTAX_DHL_MES_ANTERIOR',
                          true,
                          data
                        )
                      }}
                      className="mt-2 w-full"
                    />
                    <span className="mt-2 block text-xs font-normal text-slate-500">
                      Na DHL, esta data define automaticamente qual mês de PTAX deve ser usado.
                    </span>
                  </label>

                  <label className="text-sm font-bold text-slate-300">
                    Vencimento
                    <input
                      type="date"
                      value={emissorVencimento}
                      onChange={(e) => setEmissorVencimento(e.target.value)}
                      className="mt-2 w-full"
                    />
                    <span className="mt-2 block text-xs font-normal text-slate-500">
                      {ehClienteDorfKetal(emissorClienteSelecionado)
                        ? 'Dorf Ketal: padrão de 21 dias. A data continua editável.'
                        : 'Padrão HC: 7 dias. A data continua editável para prazo menor ou diferente.'}
                    </span>
                  </label>
                </div>

                <div className="rounded-2xl border border-blue-900 bg-[#071225] p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-blue-300">Base cambial da fatura</p>

                  <select
                    value={emissorTipoCambio}
                    onChange={(e) => {
                      const tipo = e.target.value
                      const valor =
                        tipo === 'PTAX_DHL_MES_ANTERIOR'
                          ? emissorPtaxDhlMesAnterior
                          : tipo === 'DOLAR_VENDA_DIA'
                            ? emissorDolarVendaDia
                            : emissorTaxaConversao

                      setEmissorTipoCambio(tipo)
                      if (valor) recalcularItensPorTaxa(valor)
                    }}
                    className="mt-3 w-full"
                  >
                    <option value="DOLAR_VENDA_DIA">Dólar fechamento venda do dia</option>
                    <option value="PTAX_DHL_MES_ANTERIOR">DHL: último PTAX do mês anterior</option>
                    <option value="MANUAL">Taxa manual</option>
                  </select>

                  <div className="mt-3 grid grid-cols-1 gap-3">
                    <label className="text-sm font-bold text-slate-300">
                      Dólar fechamento venda do dia
                      <input
                        value={formatarEntradaTaxaBR(emissorDolarVendaDia)}
                        inputMode="decimal"
                        onChange={(e) => {
                          const valorFormatado = formatarEntradaTaxaBR(e.target.value)
                          setEmissorDolarVendaDia(valorFormatado)
                          if (emissorTipoCambio === 'DOLAR_VENDA_DIA') recalcularItensPorTaxa(valorFormatado)
                        }}
                        placeholder="Ex.: 5,1743"
                        className="mt-2 w-full"
                      />
                    </label>

                    <label className="text-sm font-bold text-slate-300">
                      Euro venda do dia (BCB)
                      <input
                        value={formatarEntradaTaxaBR(emissorEuroVendaDia)}
                        inputMode="decimal"
                        onChange={(e) => {
                          const valorFormatado =
                            formatarEntradaTaxaBR(
                              e.target.value
                            )

                          setEmissorEuroVendaDia(
                            valorFormatado
                          )

                          recalcularItensPorTaxaEur(
                            valorFormatado
                          )
                        }}
                        placeholder="Ex.: 6,1200"
                        className="mt-2 w-full"
                      />

                      <span className="mt-2 block text-xs font-normal text-slate-500">
                        {emissorDataEuroVendaDia
                          ? `Banco Central: ${dataBRSimples(emissorDataEuroVendaDia)}`
                          : 'Clique em Atualizar câmbio BCB para consultar o euro venda do dia.'}
                      </span>
                    </label>

                    <label className="text-sm font-bold text-slate-300">
                      PTAX DHL mês anterior
                      <div className="mt-2 grid grid-cols-1 md:grid-cols-[1fr_1.2fr] gap-2">
                        <input
                          type="date"
                          value={emissorDataPtaxDhlMesAnterior}
                          onChange={(e) => setEmissorDataPtaxDhlMesAnterior(e.target.value)}
                        />
                        <input
                          value={formatarEntradaTaxaBR(emissorPtaxDhlMesAnterior)}
                        inputMode="decimal"
                          onChange={(e) => {
                            const valorFormatado = formatarEntradaTaxaBR(e.target.value)
                            setEmissorPtaxDhlMesAnterior(valorFormatado)
                            if (emissorTipoCambio === 'PTAX_DHL_MES_ANTERIOR') recalcularItensPorTaxa(valorFormatado)
                          }}
                          placeholder="Ex.: 5,0569"
                        />
                      </div>
                    </label>

                    <label className="text-sm font-bold text-slate-300">
                      Taxa base USD usada na fatura
                      <input
                        value={formatarEntradaTaxaBR(emissorTaxaConversao)}
                        inputMode="decimal"
                        onChange={(e) => {
                          setEmissorTipoCambio('MANUAL')
                          recalcularItensPorTaxa(e.target.value)
                        }}
                        placeholder="Ex.: 5,0569"
                        className="mt-2 w-full"
                      />
                    </label>

                    <label className="text-sm font-bold text-slate-300">
                      Taxa base EUR usada na fatura
                      <input
                        value={formatarEntradaTaxaBR(emissorTaxaBaseEur)}
                        inputMode="decimal"
                        onChange={(e) => recalcularItensPorTaxaEur(e.target.value)}
                        placeholder="Ex.: 6,1200"
                        className="mt-2 w-full"
                      />
                      <span className="mt-2 block text-xs font-normal text-slate-500">
                        Preenchida automaticamente pelo euro venda do dia do Banco Central. Continua editável; o spread é aplicado sobre esta base.
                      </span>
                    </label>
                    {MOEDAS_ADICIONAIS.map((codigo) => (
                      <label key={codigo} className="text-sm font-bold text-slate-300">
                        Taxa base {codigo} usada na fatura
                        <input value={formatarEntradaTaxaBR(emissorTaxasAdicionais[codigo], 6)} inputMode="decimal"
                          onChange={(e) => recalcularItensPorTaxaAdicional(codigo, e.target.value)}
                          placeholder="R$ por 1 unidade" className="mt-2 w-full" />
                        <span className="mt-2 block text-xs font-normal text-slate-500">
                          {emissorDatasAdicionais[codigo] ? `BCB: ${dataBRSimples(emissorDatasAdicionais[codigo])}` : 'Aguardando BCB ou preenchimento manual'}
                        </span>
                      </label>
                    ))}
                  </div>

                  <div className="mt-3 grid grid-cols-1 md:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => aplicarTaxaCambio('DOLAR_VENDA_DIA', emissorDolarVendaDia)}
                      className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-black hover:bg-blue-500"
                    >
                      Usar dólar venda dia
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        recalcularItensPorTaxaEur(
                          emissorEuroVendaDia
                        )
                      }
                      disabled={!emissorEuroVendaDia}
                      className="rounded-xl bg-cyan-600 px-3 py-2 text-xs font-black hover:bg-cyan-500 disabled:opacity-60"
                    >
                      Usar euro venda dia
                    </button>

                    <button
                      type="button"
                      onClick={() => aplicarTaxaCambio('PTAX_DHL_MES_ANTERIOR', emissorPtaxDhlMesAnterior)}
                      className="rounded-xl bg-yellow-600 px-3 py-2 text-xs font-black hover:bg-yellow-500"
                    >
                      Usar PTAX DHL mês anterior
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        carregarCambioAutomaticoEmissor(
                          emissorTipoCambio,
                          true,
                          emissorDataEmbarque
                        )
                      }
                      disabled={carregandoCambioEmissor}
                      className="rounded-xl bg-green-600 px-3 py-2 text-xs font-black hover:bg-green-500 disabled:opacity-60"
                    >
                      {carregandoCambioEmissor ? 'Buscando câmbio...' : 'Atualizar câmbio BCB'}
                    </button>
                  </div>

                  {emissorAvisoCambio && (
                    <p className="mt-3 rounded-xl border border-blue-900 bg-[#020817] px-3 py-2 text-xs font-bold text-blue-200">
                      {emissorAvisoCambio}
                    </p>
                  )}

                  <p className="mt-3 text-xs text-slate-400">
                    Regra DHL: a Data do embarque define a referência. O sistema consulta o Banco Central e aplica o último PTAX válido do mês imediatamente anterior ao envio.
                  </p>
                </div>

                <label className="text-sm font-bold text-slate-300">
                  Spread %
                  <input
                    value={formatarEntradaTaxaBR(emissorSpread)}
                        inputMode="decimal"
                    onChange={(e) => recalcularItensPorSpread(e.target.value)}
                    placeholder="3"
                    className="mt-2 w-full"
                  />
                </label>

                <div className="rounded-2xl border border-green-900 bg-green-950/20 p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-slate-400">Taxas finais com spread</p>
                  <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {MOEDAS_ADICIONAIS.map((codigo) => <div key={codigo}>
                      <p className="text-xs font-black text-blue-300">{codigo} → BRL</p>
                      <p className="text-xl font-black text-green-300">R$ {taxaConversaoItemFaturaFormatada(codigo)}</p>
                    </div>)}
                    <div>
                      <p className="text-xs font-black text-blue-300">USD → BRL</p>
                      <p className="text-xl font-black text-green-300">R$ {taxaConversaoItemFaturaFormatada('USD')}</p>
                    </div>
                    <div>
                      <p className="text-xs font-black text-blue-300">EUR → BRL</p>
                      <p className="text-xl font-black text-green-300">R$ {taxaConversaoItemFaturaFormatada('EUR')}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    USD mantém a regra atual de câmbio/DHL. EUR, GBP, CNY e HKD usam o câmbio de venda mais recente do Banco Central (editável). BRL não sofre conversão.
                  </p>
                </div>

                <label className="flex items-center gap-2 rounded-2xl border border-blue-900 bg-[#071225] px-4 py-3 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={emissorVisivelCliente}
                    onChange={(e) => setEmissorVisivelCliente(e.target.checked)}
                  />
                  Disponibilizar para o cliente
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-blue-900 bg-[#071225] p-5 lg:p-7">
          <div className="mb-5 flex flex-col lg:flex-row justify-between gap-4">
            <div>
              <h3 className="text-2xl font-black">4. Serviços da cobrança</h3>
              <p className="text-slate-400 text-sm">
                Marque os serviços que entram na fatura. Ao selecionar o AWB, os itens salvos no embarque são carregados automaticamente; o total vai para Processos Faturados.
              </p>
            </div>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 text-right">
              <div className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
                <p className="text-xs text-slate-500 font-black">TOTAL USD</p>
                <p className="text-xl font-black text-blue-300">USD {formatarValorSimples(totaisEmissor.totalUSD)}</p>
              </div>
              <div className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
                <p className="text-xs text-slate-500 font-black">TOTAL EUR</p>
                <p className="text-xl font-black text-blue-300">EUR {formatarValorSimples(totaisEmissor.totalEUR)}</p>
              </div>
              {MOEDAS_ADICIONAIS.map((codigo) => <div key={codigo} className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
                <p className="text-xs text-slate-500 font-black">TOTAL {codigo}</p>
                <p className="text-xl font-black text-blue-300">{codigo} {formatarValorSimples(codigo === 'GBP' ? totaisEmissor.totalGBP : codigo === 'CNY' ? totaisEmissor.totalCNY : totaisEmissor.totalHKD)}</p>
              </div>)}
              <div className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
                <p className="text-xs text-slate-500 font-black">TOTAL BRL ORIGINAL</p>
                <p className="text-xl font-black text-blue-300">BRL {formatarValorSimples(totaisEmissor.totalBRLOriginal)}</p>
              </div>
              <div className="rounded-2xl border border-green-900 bg-green-950/20 p-4">
                <p className="text-xs text-slate-500 font-black">TOTAL FATURA R$</p>
                <p className="text-xl font-black text-green-300">{moeda(totaisEmissor.totalBRL)}</p>
              </div>
            </div>
          </div>

          {/* HC_VALOR_FECHADO_LINHA_UNICA_V1 */}
          <div className="mb-4 rounded-2xl border border-amber-700/60 bg-amber-950/10 p-4">
            <p className="font-black text-amber-300">Valor fechado com o cliente (opcional)</p>
            <p className="mt-1 text-xs text-slate-400">
              Lance os custos (frete, DUE, seguro...) e informe o valor fechado: o HANDLING é calculado pela diferença e segue como débito de terceiro.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs font-bold text-slate-300">
                Valor fechado (USD)
                <input
                  value={formatarEntradaValorBR(emissorValorFechado)}
                  inputMode="decimal"
                  onChange={(e) => setEmissorValorFechado(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); calcularHandlingPeloValorFechado() } }}
                  placeholder="0,00"
                  className="mt-1 block w-[160px]"
                />
              </label>
              <button type="button" onClick={calcularHandlingPeloValorFechado} className="rounded-xl bg-amber-600 px-4 py-2 font-bold hover:bg-amber-500">
                Calcular HANDLING
              </button>
              <label className="flex items-center gap-2 text-sm font-bold text-slate-200">
                <input type="checkbox" checked={emissorPdfLinhaUnica} onChange={(e) => setEmissorPdfLinhaUnica(e.target.checked)} />
                Gerar PDF com valor fechado (uma linha só)
              </label>
              {emissorPdfLinhaUnica && (
                <label className="text-xs font-bold text-slate-300">
                  Descrição no PDF
                  <input
                    value={emissorDescricaoLinhaUnica}
                    onChange={(e) => setEmissorDescricaoLinhaUnica(e.target.value)}
                    className="mt-1 block w-[260px]"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[1150px] border-collapse text-sm [&_th]:border-b [&_th]:border-blue-900 [&_th]:px-3 [&_th]:py-3 [&_th]:text-left [&_th]:font-black [&_th]:text-slate-300 [&_td]:border-b [&_td]:border-blue-900/50 [&_td]:px-3 [&_td]:py-3">
              <thead>
                <tr>
                  <th className="w-[80px]">Usar</th>
                  <th>Serviço</th>
                  <th className="w-[120px]">Moeda</th>
                  <th className="w-[170px]">Valor original</th>
                  <th className="w-[180px]">Valor R$</th>
                  <th>Observação</th>
                </tr>
              </thead>
              <tbody>
                {itensFatura.map((item) => (
                  <tr key={item.id} className={item.selecionado ? 'bg-blue-600/10' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        checked={item.selecionado}
                        onChange={(e) => atualizarItemFatura(item.id, 'selecionado', e.target.checked)}
                      />
                    </td>
                    <td className="font-black text-slate-200">{item.descricao}</td>
                    <td>
                      <select
                        value={normalizarMoedaItemFatura(item.moeda)}
                        onChange={(e) => atualizarItemFatura(item.id, 'moeda', e.target.value)}
                        className="w-full"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                        <option value="CNY">CNY</option>
                        <option value="HKD">HKD</option>
                        <option value="BRL">BRL</option>
                      </select>
                    </td>
                    <td>
                      <input
                        value={formatarEntradaValorBR(item.valor_usd)}
                        inputMode="decimal"
                        onChange={(e) => atualizarItemFatura(item.id, 'valor_usd', e.target.value)}
                        placeholder="0,00"
                        className="w-full"
                      />
                    </td>
                    <td>
                      <input
                        value={formatarEntradaValorBR(item.valor_brl)}
                        inputMode="decimal"
                        onChange={(e) => atualizarItemFatura(item.id, 'valor_brl', e.target.value)}
                        placeholder="0,00"
                        className="w-full"
                      />
                    </td>
                    <td>
                      <input
                        value={item.observacao}
                        onChange={(e) => atualizarItemFatura(item.id, 'observacao', e.target.value)}
                        placeholder="Opcional"
                        className="w-full"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* HC_EDICAO_COMPLETA_FATURA_V1 */}
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              id="novo-servico-emissor"
              placeholder="Outro serviço (ex.: PALETIZAÇÃO, ARMAZENAGEM)"
              className="min-w-[280px] flex-1"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarServicoLivreEmissor() } }}
            />
            <button type="button" onClick={adicionarServicoLivreEmissor} className="rounded-xl bg-blue-700 px-4 py-2 font-bold hover:bg-blue-600">
              Adicionar serviço
            </button>
          </div>

          {edicaoCompletaFatura && (
            <div className="mt-4 rounded-2xl border border-amber-600 bg-amber-950/20 p-4 text-sm">
              <p className="font-black text-amber-300">Editando a fatura {edicaoCompletaFatura.numero || ''} por completo</p>
              <p className="mt-1 text-slate-300">
                Itens, valores e câmbio foram carregados da fatura salva
                {edicaoCompletaFatura.taxa > 0 ? ` (câmbio final ${edicaoCompletaFatura.taxa.toFixed(4).replace('.', ',')}, spread ${String(edicaoCompletaFatura.spread).replace('.', ',')}%)` : ''}.
                Ao gerar, o PDF é substituído (o anterior fica no histórico) e o valor da cobrança no Financeiro é atualizado.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-blue-900 bg-[#071225] p-6 lg:p-7">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <h3 className="text-2xl font-black mb-3">5. Observações e emissão</h3>
              <textarea
                value={emissorObservacoes}
                onChange={(e) => setEmissorObservacoes(e.target.value)}
                placeholder="Observações internas ou detalhes que devem constar no histórico da fatura"
                className="min-h-[110px] w-full"
              />

              <div className="mt-4 rounded-2xl border border-yellow-500/40 bg-yellow-500/10 p-4 text-sm text-yellow-100">
                Ao emitir, o sistema salva o PDF em Faturas clientes, vincula ao AWB e lança o total em Financeiro &gt; Processos Faturados. O login do cliente é opcional; se ainda não existir, vincule depois para a fatura aparecer no portal.
              </div>
            </div>

            <div className="rounded-2xl border border-green-900 bg-green-950/20 p-5">
              <p className="text-slate-400 text-sm font-black">
                {regeracaoPdfFaturaId
                  ? 'Regeneração do PDF'
                  : reemissaoFaturaId
                    ? 'Resumo da reemissão'
                    : 'Resumo final'}
              </p>

              <h3 className="mt-2 text-4xl font-black text-green-300">
                {moeda(
                  regeracaoPdfFaturaId
                    ? valorRegeracaoTela
                    : reemissaoFaturaId
                      ? calculoReemissao.total
                      : totaisEmissor.totalBRL
                )}
              </h3>

              <p className="mt-2 text-sm text-slate-400">
                {valorPorExtensoBRL(
                  regeracaoPdfFaturaId
                    ? valorRegeracaoTela
                    : reemissaoFaturaId
                      ? calculoReemissao.total
                      : totaisEmissor.totalBRL
                )}
              </p>

              <button
                type="button"
                onClick={gerarPdfFaturaHC}
                disabled={
                  salvandoEmissao ||
                  (
                    !!reemissaoFaturaId &&
                    calculoReemissao.total <= 0
                  ) ||
                  (
                    !!regeracaoPdfFaturaId &&
                    valorRegeracaoTela <= 0
                  )
                }
                className={
                  regeracaoPdfFaturaId
                    ? 'mt-5 w-full rounded-2xl bg-cyan-600 px-5 py-4 font-black hover:bg-cyan-500 disabled:opacity-60'
                    : reemissaoFaturaId
                      ? 'mt-5 w-full rounded-2xl bg-orange-600 px-5 py-4 font-black hover:bg-orange-500 disabled:opacity-60'
                      : 'mt-5 w-full rounded-2xl bg-blue-600 px-5 py-4 font-black hover:bg-blue-500 disabled:opacity-60'
                }
              >
                {salvandoEmissao
                  ? (
                      regeracaoPdfFaturaId
                        ? 'Regenerando PDF...'
                        : reemissaoFaturaId
                          ? 'Reemitindo...'
                          : 'Gerando e salvando...'
                    )
                  : (
                      regeracaoPdfFaturaId
                        ? 'Regenerar PDF sem alterar Financeiro'
                        : reemissaoFaturaId
                          ? 'Gerar reemissão com juros'
                          : 'Gerar PDF e lançar fatura'
                    )}
              </button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <main className="w-full max-w-none p-6 lg:p-8 text-white">
      <div className="mb-8 flex flex-col lg:flex-row justify-between gap-6">
        <div>
          <p className="text-blue-400 font-bold mb-2">Documentos do cliente</p>
          <h1 className="text-5xl font-black mb-2">Faturas</h1>
          {carregandoDados && (
            <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-blue-950 px-3 py-1 text-sm font-bold text-blue-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-blue-400" />
              Carregando faturas e embarques...
            </p>
          )}
          <p className="text-slate-400 text-lg">
            Anexe faturas e recibos em PDF. Para faturar, consulte o valor fechado, cotação, documentos do embarque e status financeiro.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 h-fit">
          <button
            onClick={() => selecionarTipoCentralEmissao('FRETE')}
            className="bg-blue-600 hover:bg-blue-500 px-6 py-4 rounded-2xl font-bold"
          >
            Emitir nova fatura
          </button>

          <button
            onClick={() => setAbaAtiva('LOTE_COURIER')}
            className="bg-blue-600 hover:bg-blue-500 px-6 py-4 rounded-2xl font-bold"
          >
            Faturar em lote (Courier)
          </button>

          <button
            onClick={() => selecionarTipoCentralEmissao('FORMAL')}
            className="bg-cyan-600 hover:bg-cyan-500 px-6 py-4 rounded-2xl font-bold"
          >
            Emitir fatura formal
          </button>

          <button
            onClick={() => setAbaAtiva('RECIBO')}
            className="bg-green-600 hover:bg-green-500 px-6 py-4 rounded-2xl font-bold"
          >
            Emitir recibo
          </button>
        </div>
      </div>

      <div className="mb-8 flex flex-wrap gap-3 rounded-3xl border border-blue-900 bg-[#071225] p-3">
        <button
          type="button"
          onClick={() => setAbaAtiva('FATURAS')}
          className={
            abaAtiva === 'FATURAS'
              ? 'rounded-2xl bg-blue-600 px-5 py-3 font-black text-white shadow-[0_0_25px_rgba(37,99,235,0.25)]'
              : 'rounded-2xl bg-[#020817] px-5 py-3 font-black text-slate-300 hover:bg-blue-600/20 hover:text-white'
          }
        >
          🧾 Faturas clientes
        </button>

        <button
          type="button"
          onClick={() => selecionarTipoCentralEmissao(tipoCentralEmissao)}
          className={
            abaAtiva === 'EMISSOR'
              ? 'rounded-2xl bg-blue-600 px-5 py-3 font-black text-white shadow-[0_0_25px_rgba(37,99,235,0.25)]'
              : 'rounded-2xl bg-[#020817] px-5 py-3 font-black text-slate-300 hover:bg-blue-600/20 hover:text-white'
          }
        >
          🧮 Emitir nova fatura
        </button>

        <button type="button" onClick={() => setAbaAtiva('LOTE_COURIER')} className={abaAtiva === 'LOTE_COURIER' ? 'rounded-2xl bg-blue-600 px-5 py-3 font-black text-white' : 'rounded-2xl bg-[#020817] px-5 py-3 font-black text-slate-300 hover:bg-blue-600/20 hover:text-white'}>Faturamento em lote</button>

        <button
          type="button"
          onClick={() => setAbaAtiva('RECIBO')}
          className={
            abaAtiva === 'RECIBO'
              ? 'rounded-2xl bg-green-600 px-5 py-3 font-black text-white shadow-[0_0_25px_rgba(22,163,74,0.25)]'
              : 'rounded-2xl bg-[#020817] px-5 py-3 font-black text-slate-300 hover:bg-green-600/20 hover:text-white'
          }
        >
          ✅ Emitir recibo
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('COMPROVANTES')}
          className={
            abaAtiva === 'COMPROVANTES'
              ? 'rounded-2xl bg-purple-600 px-5 py-3 font-black text-white shadow-[0_0_25px_rgba(147,51,234,0.25)]'
              : 'rounded-2xl bg-[#020817] px-5 py-3 font-black text-slate-300 hover:bg-purple-600/20 hover:text-white'
          }
        >
          📎 Comprovantes e faturas formais
        </button>
      </div>

      {abaAtiva === 'LOTE_COURIER' ? (
        <FaturamentoLoteCourier embarques={embarques} faturas={faturas} financeiros={financeiros} clientes={clientesFaturamento} usuariosPortal={usuariosPortal} contas={contasBancariasRecibo} carregando={carregandoDados} atualizar={carregar} notificar={enviarEmailClienteFatura} />
      ) : abaAtiva === 'EMISSOR' ? (
        <>
          {renderSeletorCentralEmissao()}
          {tipoCentralEmissao === 'FORMAL'
            ? renderAbaAgenteCarga('EMISSAO')
            : renderAbaEmissor()}
        </>
      ) : abaAtiva === 'AGENTE_CARGA' ? (
        <>
          {renderSeletorCentralEmissao()}
          {renderAbaAgenteCarga('EMISSAO')}
        </>
      ) : abaAtiva === 'RECIBO' ? (
        renderAbaRecibos()
      ) : abaAtiva === 'COMPROVANTES' ? (
        <>
          {renderPainelComprovantes()}
          {renderAbaAgenteCarga('GESTAO')}
        </>
      ) : (
        <>
      <section className="grid grid-cols-1 md:grid-cols-5 gap-5 mb-8">
        <Card
          titulo="Com fatura"
          valor={totalComFatura}
          detalhe="PDF anexado"
          icone="🧾"
          ativo={filtroDocumento === 'COM_FATURA' && filtroArquivamento === 'ATIVAS'}
          onClick={() => aplicarFiltroRapido({ documento: 'COM_FATURA', arquivamento: 'ATIVAS' })}
        />

        <Card
          titulo="Sem fatura"
          valor={totalSemFatura}
          detalhe="Pendente de anexo"
          icone="📄"
          ativo={filtroDocumento === 'SEM_FATURA' && filtroArquivamento === 'ATIVAS'}
          onClick={() => aplicarFiltroRapido({ documento: 'SEM_FATURA', arquivamento: 'ATIVAS' })}
        />

        <Card
          titulo="Visíveis"
          valor={totalVisiveis}
          detalhe="Cliente pode acessar"
          icone="👁️"
          ativo={filtroDocumento === 'VISIVEL' && filtroArquivamento === 'ATIVAS'}
          onClick={() => aplicarFiltroRapido({ documento: 'VISIVEL', arquivamento: 'ATIVAS' })}
        />

        <Card
          titulo="Com recibo"
          valor={totalRecibos}
          detalhe="Recibo anexado"
          icone="✅"
          ativo={filtroDocumento === 'COM_RECIBO' && filtroArquivamento === 'ATIVAS'}
          onClick={() => aplicarFiltroRapido({ documento: 'COM_RECIBO', arquivamento: 'ATIVAS' })}
        />

        <Card
          titulo="Arquivadas"
          valor={totalFaturasArquivadas}
          detalhe="Ocultas do admin"
          icone="🗄️"
          ativo={filtroArquivamento === 'ARQUIVADAS'}
          onClick={() => aplicarFiltroRapido({ arquivamento: 'ARQUIVADAS' })}
        />
      </section>


      {embarqueSelecionado && (
        <section id="form_fatura" className="border border-blue-900 rounded-3xl bg-[#071225] p-7 mb-8">
          <div className="flex flex-col lg:flex-row justify-between gap-5 mb-7">
            <div>
              <p className="text-blue-400 font-bold mb-2">
                {faturaDoEmbarque(embarqueSelecionado.id) ? 'Editar fatura' : 'Anexar fatura'}
              </p>
              <h2 className="text-2xl font-black">AWB {embarqueSelecionado.awb}</h2>
              <p className="text-slate-400 text-sm">
                {embarqueSelecionado.cliente_final || embarqueSelecionado.importador || 'Cliente não informado'} • {embarqueSelecionado.transportadora || '-'}
              </p>
            </div>

            <div className="flex flex-wrap gap-3 h-fit">
              {faturaDoEmbarque(embarqueSelecionado.id) && (
                <button
                  type="button"
                  onClick={() => abrirEdicaoCompletaFatura(embarqueSelecionado, faturaDoEmbarque(embarqueSelecionado.id) as Fatura)}
                  className="bg-amber-600 hover:bg-amber-500 px-5 py-3 rounded-2xl font-bold"
                  title="Abre o emissor com os itens, valores e câmbio desta fatura para alterar tudo e gerar o PDF de novo"
                >
                  Editar fatura completa (itens e valores)
                </button>
              )}
              <button
                onClick={limparFormulario}
                className="bg-slate-700 hover:bg-slate-600 px-5 py-3 rounded-2xl font-bold h-fit"
              >
                Cancelar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <input
              value={numeroFatura}
              onChange={(e) => setNumeroFatura(e.target.value)}
              placeholder="Número da fatura"
            />

            <input
              id="pdf_fatura"
              type="file"
              accept="application/pdf"
              onChange={(e) => setArquivoPdf(e.target.files?.[0] || null)}
              className="cursor-pointer"
            />

            <label className="flex items-center gap-2 bg-[#020817] border border-blue-900 rounded-2xl px-4">
              <input
                type="checkbox"
                checked={visivelCliente}
                onChange={(e) => setVisivelCliente(e.target.checked)}
              />
              Visível para cliente
            </label>

            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Observações internas"
              className="md:col-span-3 min-h-[90px]"
            />

            <div className="md:col-span-3 border border-yellow-500/40 bg-yellow-500/10 rounded-2xl p-4 text-yellow-200 text-sm">
              Vencimento e pagamento não são editados aqui. Atualize essas informações em Financeiro &gt; Processos Faturados.
            </div>

            <div className="md:col-span-3 rounded-xl border border-amber-500/50 bg-amber-950/30 p-3 text-xs text-amber-200">
              Segurança: ao anexar uma fatura pronta, confira AWB/HAWB e valor no PDF. Se divergirem dos dados do processo, o envio será bloqueado.
            </div>
            <button
              onClick={salvarFatura}
              disabled={salvando}
              className="md:col-span-3 bg-blue-600 hover:bg-blue-500 rounded-2xl font-bold disabled:opacity-60 py-4"
            >
              {salvando ? 'Salvando...' : 'Salvar fatura'}
            </button>
          </div>
        </section>
      )}


      {renderFormularioRecibo()}

      <section id="tabela_faturas" className="w-full border border-blue-900 rounded-3xl bg-[#071225] p-5 lg:p-7">
        <div className="flex flex-col lg:flex-row justify-between gap-5 mb-7">
          <div>
            <h2 className="text-2xl font-black">Faturas por embarque</h2>
            <p className="text-slate-400 text-sm">
              Esta tela mostra o pacote do embarque para faturamento e usa a mesma base de Financeiro &gt; Processos Faturados.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3 w-full lg:max-w-[1380px]">
            <select value={filtroDocumento} onChange={(e) => setFiltroDocumento(e.target.value)}>
              <option value="TODOS">Documentos: todos</option>
              <option value="COM_FATURA">Com fatura</option>
              <option value="SEM_FATURA">Sem fatura</option>
              <option value="COM_RECIBO">Com recibo</option>
              <option value="SEM_RECIBO">Com fatura sem recibo</option>
              <option value="COM_COMPROVANTE">Com comprovante</option>
              <option value="SEM_COMPROVANTE">Sem comprovante</option>
              <option value="VISIVEL">Visível para cliente</option>
              <option value="OCULTO">Oculto do cliente</option>
            </select>

            <select
              value={filtroStatusEmbarque}
              onChange={(e) => setFiltroStatusEmbarque(e.target.value)}
            >
              <option value="TODOS">Status embarque: todos</option>
              {statusDisponiveis.map((status) => (
                <option key={status} value={status || ''}>
                  {status}
                </option>
              ))}
            </select>

            <select value={filtroPagamento} onChange={(e) => setFiltroPagamento(e.target.value)}>
              <option value="TODOS">Pagamento: todos</option>
              <option value="PAGO">Pago no financeiro</option>
              <option value="ATRASADO">Vencido no financeiro</option>
              <option value="EM_ABERTO">Em aberto no financeiro</option>
              <option value="SEM_FINANCEIRO">Não lançado no financeiro</option>
              <option value="SEM_FATURA">Sem fatura</option>
            </select>

            <select value={filtroArquivamento} onChange={(e) => setFiltroArquivamento(e.target.value)}>
              <option value="ATIVAS">Arquivamento: ativas</option>
              <option value="ARQUIVADAS">Arquivamento: arquivadas</option>
              <option value="TODAS">Arquivamento: todas</option>
            </select>

            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por AWB, cliente, fatura..."
              className="w-full xl:col-span-2"
            />

            <button
              type="button"
              onClick={limparFiltros}
              className="bg-slate-700 hover:bg-slate-600 px-4 py-3 rounded-xl font-bold"
            >
              Limpar filtros
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
          <ResumoFiltro titulo="Filtrados" valor={embarquesFiltrados.length} detalhe="embarques na tela" />
          <ResumoFiltro titulo="Pagos" valor={totalPagos} detalhe="recebimento no financeiro" />
          <ResumoFiltro titulo="Vencidos" valor={totalAtrasados} detalhe="vencimento passou" />
          <ResumoFiltro titulo="Em aberto" valor={totalEmAberto} detalhe="sem recebimento" />
          <ResumoFiltro titulo="Sem financeiro" valor={totalSemFinanceiro} detalhe="AWB não lançado" />
        </div>

        <div className="mb-5 rounded-2xl border border-blue-900 bg-[#071225] p-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <p className="font-black text-white">Ações em lote</p>
              <p className="mt-1 text-sm text-slate-400">
                {faturasSelecionadasLote.length} selecionada(s) • {faturasElegiveisArquivamentoLote.length} fatura(s) ativa(s) nos filtros atuais
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={alternarTodasFaturasElegiveisLote}
                disabled={idsElegiveisArquivamentoLote.length === 0 || arquivandoFaturasLote}
                className="rounded-xl border border-blue-700 bg-blue-950/40 px-4 py-3 font-black text-blue-200 hover:bg-blue-900/50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {todasElegiveisSelecionadas
                  ? 'Desmarcar elegíveis'
                  : `Selecionar elegíveis (${idsElegiveisArquivamentoLote.length})`}
              </button>

              <button
                type="button"
                onClick={() => arquivarFaturasEmLote(faturasSelecionadasLote, 'SELECAO')}
                disabled={faturasSelecionadasLote.length === 0 || arquivandoFaturasLote}
                className="rounded-xl bg-yellow-600 px-4 py-3 font-black text-white hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {arquivandoFaturasLote ? 'Arquivando...' : `🗄️ Arquivar selecionadas (${faturasSelecionadasLote.length})`}
              </button>

              {filtroArquivamento !== 'ARQUIVADAS' ? (
                <button
                  type="button"
                  onClick={() => arquivarFaturasEmLote(idsElegiveisArquivamentoLote, 'FILTRADAS')}
                  disabled={idsElegiveisArquivamentoLote.length === 0 || arquivandoFaturasLote}
                  className="rounded-xl bg-green-700 px-4 py-3 font-black text-white hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ✅ Arquivar todas filtradas ({idsElegiveisArquivamentoLote.length})
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          {/* HC_TABELA_FATURAS_COMPACTA_V1: 17 colunas viraram 10 para caber na tela sem letra miúda. */}
          <table className="hc-tabela-faturas w-full min-w-[1200px] border-collapse text-sm [&_th]:border-b [&_th]:border-blue-900 [&_th]:px-3 [&_th]:py-3 [&_th]:text-left [&_th]:font-black [&_th]:text-slate-300 [&_td]:px-3 [&_td]:py-4 [&_td]:align-middle">
            <thead>
              <tr>
                <th className="w-[54px]">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas as faturas ativas exibidas"
                    checked={todasElegiveisSelecionadas}
                    onChange={alternarTodasFaturasElegiveisLote}
                    disabled={idsElegiveisArquivamentoLote.length === 0 || arquivandoFaturasLote}
                  />
                </th>
                <th>Processo</th>
                <th>Valor</th>
                <th>Fatura nº</th>
                <th>Cliente / acesso</th>
                <th>Fatura</th>
                <th>Recibo</th>
                <th>Comprovante</th>
                <th>Pagamento</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {embarquesFiltrados.map((embarque) => {
                const fatura = faturaDoEmbarque(embarque.id)
                const faturaAgente = faturaAgenteDoEmbarque(embarque)

                const faturaReciboExibicao =
                  fatura?.recibo_pdf
                    ? fatura
                    : faturaAgente?.recibo_pdf
                      ? faturaAgente
                      : null

                const financeiro = financeiroDoEmbarque(embarque)

                const pagamento = statusPagamentoExibicao(
                  financeiro,
                  fatura,
                  faturaAgente
                )

                const comprovante = statusComprovanteFatura(fatura)
                const faturaElegivelLote =
                  faturaElegivelArquivamentoDoEmbarque(embarque)
                const documentos = documentosDoEmbarque(embarque.id)
                const cotacoes = cotacoesDoEmbarque(embarque.id)
                const pacoteAberto = pacoteAbertoId === embarque.id
                const usuariosVinculados =
                  usuariosVinculadosFatura(
                    embarque,
                    fatura
                  )

                return (
                  <Fragment key={embarque.id}>
                    <tr className="border-b border-blue-900/60 hover:bg-[#0b1730] transition">
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar fatura do AWB ${embarque.awb || '-'}`}
                          checked={!!faturaElegivelLote?.id && faturasSelecionadasLote.includes(faturaElegivelLote.id)}
                          disabled={!faturaElegivelLote?.id || arquivandoFaturasLote}
                          onChange={() => {
                            if (faturaElegivelLote?.id) alternarSelecaoFaturaLote(faturaElegivelLote.id)
                          }}
                        />
                      </td>
                      <td className="min-w-[230px]">
                        <p className="font-black text-blue-400 whitespace-nowrap">{embarque.awb || '-'}</p>
                        <p className="mt-1 font-bold">{embarque.cliente_final || embarque.importador || '-'}</p>
                        <p className="text-slate-400 text-xs mt-1">
                          {embarque.transportadora || '-'} • {embarque.servico || '-'}
                        </p>
                        <p className="text-slate-500 text-xs">
                          {embarque.origem || '-'} → {embarque.destino || '-'}
                        </p>
                        <div className="mt-2">
                          <StatusBadge status={embarque.status_operacional || '-'} />
                        </div>
                      </td>
                      <td>
                        <strong className="text-green-400">{moedaFechada(embarque, financeiro)}</strong>
                        <p className="text-slate-500 text-xs mt-1">
                          {embarque.moeda_cobranca || embarque.moeda || 'BRL'}
                          {embarque.taxa_conversao ? ` • tx ${embarque.taxa_conversao}` : ''}
                          {embarque.spread ? ` • spread ${embarque.spread}%` : ''}
                        </p>
                        <div className="mt-2 flex flex-col gap-1">
                          <span className={cotacoes.length > 0 ? 'text-green-400 font-black' : 'text-yellow-400 font-black'}>
                            {cotacoes.length > 0 ? `${cotacoes.length} cotação(ões)` : 'Sem cotação'}
                          </span>
                          <span className="text-slate-400 text-xs">{documentos.length} documento(s)</span>
                        </div>
                      </td>
                      <td>
                        <strong>{fatura?.numero_fatura || faturaAgente?.numero_fatura || '-'}</strong>
                        {fatura?.arquivado_admin && (
                          <p className="mt-1 inline-flex rounded-full border border-slate-500 bg-slate-600/20 px-2 py-1 text-[10px] font-black text-slate-300">
                            🗄️ Arquivada
                          </p>
                        )}
                        <p className="mt-1 text-xs text-slate-400">Venc. {dataBR(normalizarData(vencimentoFinanceiro(financeiro)))}</p>
                        <p className={'text-xs ' + (fatura?.visivel_cliente ? 'text-green-400' : 'text-slate-500')}>
                          {fatura?.visivel_cliente ? 'Visível ao cliente' : 'Oculta do cliente'}
                        </p>
                        {(() => {
                          const imp = situacaoImpostoEmbarque(embarque)
                          if (!imp) return null
                          const faturasImp = imp.impostos.map((i) => (i.transportadora ? i.transportadora + ' ' : '') + i.numero).join(', ')
                          return (
                            <div
                              className={'mt-2 max-w-[220px] rounded-lg border px-2 py-1 text-[11px] font-bold ' + (imp.lancado ? 'border-green-600 bg-green-500/10 text-green-300' : 'border-red-500 bg-red-500/15 text-red-300')}
                              title={'Fatura(s) de impostos da transportadora: ' + faturasImp}
                            >
                              {imp.lancado ? '✓ Possui fatura de impostos — já cobrada do cliente' : '⚠ Possui fatura de impostos — NÃO lançada para o cliente'}
                              <div className="mt-0.5 font-normal text-slate-300">
                                {faturasImp} • {imp.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                              </div>
                            </div>
                          )
                        })()}
                      </td>

                      <td className="min-w-[210px]">
                        {usuariosVinculados.length > 0 ? (
                          <div className="flex flex-col gap-2">
                            {usuariosVinculados.map((usuario) => (
                              <div
                                key={usuario.id}
                                className="rounded-xl border border-blue-900 bg-[#020817] px-3 py-2"
                              >
                                <p className="font-black text-blue-300">
                                  {usuario.nome}
                                </p>

                                {usuario.email ? (
                                  <p className="mt-1 break-all text-[10px] text-slate-400">
                                    {usuario.email}
                                  </p>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="font-bold text-yellow-400">
                            Sem login vinculado
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => abrirGerenciadorVinculos(embarque, fatura)}
                          className="mt-2 w-full rounded-xl border border-cyan-700 bg-cyan-900/30 px-3 py-2 text-xs font-black text-cyan-200 hover:bg-cyan-800/40"
                        >
                          Gerenciar vínculos
                        </button>

                        <div className="mt-2">
                        {!fatura?.id || usuariosVinculados.length === 0 ? null : (
                          <div className="flex flex-col gap-2">
                            {usuariosVinculados.map((usuario) => {
                              const visualizacao =
                                visualizacaoFaturaUsuario(
                                  fatura.id,
                                  usuario.id
                                )

                              return (
                                <div
                                  key={
                                    fatura.id +
                                    '-' +
                                    usuario.id
                                  }
                                  className={
                                    visualizacao
                                      ? 'rounded-xl border border-green-700 bg-green-950/20 px-3 py-2'
                                      : 'rounded-xl border border-yellow-700 bg-yellow-950/20 px-3 py-2'
                                  }
                                >
                                  <p
                                    className={
                                      visualizacao
                                        ? 'font-black text-green-300'
                                        : 'font-black text-yellow-300'
                                    }
                                  >
                                    {visualizacao
                                      ? '✅ Visualizada'
                                      : '⏳ Ainda não visualizou'}
                                  </p>

                                  <p className="mt-1 text-[10px] text-slate-300">
                                    {usuario.nome}
                                  </p>

                                  {visualizacao ? (
                                    <>
                                      <p className="mt-1 text-[10px] text-slate-400">
                                        Última:{' '}
                                        {dataHoraVisualizacaoAdmin(
                                          visualizacao.ultima_visualizacao_em
                                        )}
                                      </p>

                                      <p className="text-[10px] text-slate-500">
                                        {Number(
                                          visualizacao.visualizacoes || 0
                                        )}{' '}
                                        acesso(s)
                                      </p>
                                    </>
                                  ) : null}
                                </div>
                              )
                            })}
                          </div>
                        )}
                        </div>
                      </td>

                      <td className="min-w-[180px]">
                        {fatura?.arquivo_pdf ? (
                          <div className="grid grid-cols-2 gap-1">
                            <Link
                              href={fatura.arquivo_pdf}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block rounded-lg bg-blue-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-blue-500"
                            >
                              Abrir
                            </Link>

                            <button
                              type="button"
                              onClick={() => imprimirPdf(fatura.arquivo_pdf)}
                              className="rounded-lg bg-slate-700 px-3 py-2 text-center text-xs font-black text-white hover:bg-slate-600"
                            >
                              Imprimir
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                salvarPdf(
                                  fatura.arquivo_pdf,
                                  nomeArquivoPdf('Fatura', fatura.numero_fatura || embarque.awb)
                                )
                              }
                              className="rounded-lg bg-emerald-700 px-3 py-2 text-center text-xs font-black text-white hover:bg-emerald-600"
                            >
                              Salvar PDF
                            </button>

                            {pagamento.status === 'ATRASADO' &&
                            !fatura.arquivado_admin ? (
                              <button
                                type="button"
                                onClick={() =>
                                  abrirReemissaoComJuros(
                                    embarque,
                                    fatura,
                                    financeiro
                                  )
                                }
                                className="rounded-lg bg-orange-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-orange-500"
                              >
                                Reemitir c/ juros
                              </button>
                            ) : null}

                            {!fatura.arquivado_admin ? (
                              <button
                                type="button"
                                onClick={() =>
                                  abrirRegeracaoPdf(
                                    embarque,
                                    fatura
                                  )
                                }
                                className="rounded-lg bg-cyan-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-cyan-500"
                              >
                                Regerar PDF
                              </button>
                            ) : null}

                            <label className="inline-block cursor-pointer rounded-lg bg-purple-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-purple-500">
                              {enviandoArquivoExtra === `${fatura.id}-FATURA_EXTRA` ? 'Enviando...' : 'Anexar PDF'}
                              <input
                                type="file"
                                accept="application/pdf"
                                disabled={!!enviandoArquivoExtra}
                                onChange={(e) => anexarArquivoExtraFatura(fatura, 'FATURA_EXTRA', e.target.files?.[0] || null)}
                                className="hidden"
                              />
                            </label>

                            {documentosPacoteAdmin(embarque, fatura).length > 0 ? (
                              <span className="rounded-lg border border-purple-500/50 bg-purple-600/10 px-2 py-1 text-center text-[10px] font-black text-purple-200">
                                + {documentosPacoteAdmin(embarque, fatura).length} documento(s)
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => abrirEmissaoFaturaDireta(embarque)}
                              className="inline-flex rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white hover:bg-blue-500"
                            >
                              Emitir fatura
                            </button>

                                {documentosComplementaresDoEmbarque(embarque, fatura).length > 0 ? (
                                  <div className="mt-2 flex flex-col gap-1">
                                    {documentosComplementaresDoEmbarque(embarque, fatura).map((doc: any) => (
                                      <div
                                        key={doc.id || doc.url}
                                        className="rounded-2xl border border-yellow-700 bg-yellow-950/20 p-3"
                                      >
                                        <div className="mb-3">
                                          <p className="text-xs font-black uppercase tracking-widest text-yellow-300">
                                            {labelDocumentoPacoteFatura(doc)}
                                          </p>
                                          <p className="mt-1 text-xs text-slate-300">
                                            Origem: {origemDocumentoPacoteFatura(doc)} • Data: {dataDocumentoPacoteFatura(doc)} • Valor: {valorDocumentoPacoteFatura(doc)}
                                          </p>
                                          {doc.nome ? (
                                            <p className="mt-1 text-xs text-slate-400">{doc.nome}</p>
                                          ) : null}
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                          <a
                                            href={doc.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="rounded-lg bg-blue-600 px-3 py-2 text-center text-[11px] font-black text-white hover:bg-blue-500"
                                          >
                                            Abrir
                                          </a>

                                          {reciboComplementarDoDocumento(doc)?.url ? (
                                            <a
                                              href={reciboComplementarDoDocumento(doc)?.url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="rounded-lg bg-green-700 px-3 py-2 text-center text-[11px] font-black text-white hover:bg-green-600"
                                            >
                                              Abrir recibo
                                            </a>
                                          ) : null}


                                          {reciboComplementarDoDocumento(doc)?.url ? (
                                            <button
                                              type="button"
                                              onClick={() => removerDocumentoAdmin({ ...reciboComplementarDoDocumento(doc), origem: 'fatura_arquivos' })}
                                              className="rounded-lg bg-red-700 px-3 py-2 text-center text-[11px] font-black text-white hover:bg-red-600"
                                            >Remover recibo complementar</button>
                                          ) : null}

                                          <button
                                            type="button"
                                            onClick={() =>
                                              abrirEmissaoReciboComplementar(
                                                embarque,
                                                doc
                                              )
                                            }
                                            className="rounded-lg bg-green-600 px-3 py-2 text-center text-[11px] font-black text-white hover:bg-green-500"
                                          >
                                            {reciboComplementarDoDocumento(doc)
                                              ? 'Reemitir recibo comp.'
                                              : 'Emitir recibo comp.'}
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => removerDocumentoAdmin(doc)}
                                            disabled={removendoArquivoExtra === doc.id}
                                            className="rounded-lg bg-red-600 px-3 py-2 text-center text-[11px] font-black text-white hover:bg-red-500 disabled:opacity-60"
                                          >
                                            {removendoArquivoExtra === doc.id ? 'Removendo...' : 'Remover'}
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : null}

                                  <button
                                    onClick={() => abrirEmissaoFaturaComplementar(embarque)}
                                    className="rounded-xl bg-yellow-600 px-4 py-3 text-xs font-black text-white hover:bg-yellow-500"
                                  >
                                    Emitir complementar
                                  </button>

                            <button
                              type="button"
                              onClick={() => abrirFormulario(embarque)}
                              className="inline-flex rounded-lg bg-purple-600 px-3 py-2 text-xs font-black text-white hover:bg-purple-500"
                            >
                              Anexar PDF pronto
                            </button>

                            {(!fatura?.arquivo_pdf || fatura?.arquivado_admin) ? (
                              <button
                                type="button"
                                data-acao="arquivar-sem-fatura"
                                onClick={() => alternarArquivamentoFaturamento(embarque, fatura)}
                                className={
                                  fatura?.arquivado_admin
                                    ? 'rounded-lg bg-slate-700 px-3 py-2 text-xs font-black text-white hover:bg-slate-600'
                                    : 'rounded-lg bg-yellow-600 px-3 py-2 text-xs font-black text-white hover:bg-yellow-500'
                                }
                              >
                                {fatura?.arquivado_admin ? 'Restaurar' : 'Arquivar'}
                              </button>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td>
                        {faturaReciboExibicao?.recibo_pdf ? (
                          <div className="flex flex-col gap-2">
                            <Link
                              href={faturaReciboExibicao.recibo_pdf}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block rounded-lg bg-green-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-green-500"
                            >
                              Abrir
                            </Link>

                            <button
                              type="button"
                              onClick={() =>
                                imprimirPdf(
                                  faturaReciboExibicao.recibo_pdf
                                )
                              }
                              className="rounded-lg bg-slate-700 px-3 py-2 text-center text-xs font-black text-white hover:bg-slate-600"
                            >
                              Imprimir
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                salvarPdf(
                                  faturaReciboExibicao.recibo_pdf,
                                  nomeArquivoPdf(
                                    'Recibo',
                                    faturaReciboExibicao.numero_fatura ||
                                      embarque.awb
                                  )
                                )
                              }
                              className="rounded-lg bg-emerald-700 px-3 py-2 text-center text-xs font-black text-white hover:bg-emerald-600"
                            >
                              Salvar PDF
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  faturaAgente &&
                                  faturaReciboExibicao.id === faturaAgente.id
                                ) {
                                  abrirReciboFaturaAgente(faturaAgente)
                                  return
                                }

                                abrirEmissaoRecibo(embarque)
                              }}
                              className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-black text-white hover:bg-slate-600"
                            >
                              Reemitir
                            </button>
                            {fatura?.recibo_pdf && faturaReciboExibicao?.id === fatura.id ? (
                              <button
                                type="button"
                                onClick={() => cancelarReciboPrincipal(fatura, embarque.awb)}
                                disabled={cancelandoReciboId === fatura.id}
                                className="rounded-lg border border-red-600 bg-red-950/50 px-3 py-2 text-xs font-black text-red-200 hover:bg-red-900 disabled:opacity-60"
                              >
                                {cancelandoReciboId === fatura.id ? 'Cancelando...' : 'Cancelar recibo'}
                              </button>
                            ) : null}
                          </div>
                        ) : faturaAgente?.arquivo_pdf ? (
                          <button
                            type="button"
                            onClick={() =>
                              abrirReciboFaturaAgente(faturaAgente)
                            }
                            className="inline-flex rounded-lg bg-green-600 px-3 py-2 text-xs font-black text-white hover:bg-green-500"
                          >
                            Emitir
                          </button>
                        ) : fatura?.arquivo_pdf ? (
                          <button
                            type="button"
                            onClick={() =>
                              abrirEmissaoRecibo(embarque)
                            }
                            className="inline-flex rounded-lg bg-green-600 px-3 py-2 text-xs font-black text-white hover:bg-green-500"
                          >
                            Emitir
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              abrirEmissaoFaturaDireta(embarque)
                            }
                            className="inline-flex rounded-lg bg-slate-700 px-3 py-2 text-xs font-black text-white hover:bg-slate-600"
                            title="Para emitir recibo, primeiro é necessário emitir a fatura deste AWB."
                          >
                            Emitir fatura
                          </button>
                        )}
                      </td>
                      <td>
                        <div className="flex flex-col gap-2">
                          <span className={`inline-flex flex-col rounded-xl border px-2 py-1 text-[11px] font-black ${comprovante.classe}`}>
                            <span>{comprovante.label}</span>
                            <span className="opacity-80 font-bold">{comprovante.detalhe}</span>
                          </span>

                          {fatura?.comprovante_pagamento && (
                            <Link
                              href={fatura.comprovante_pagamento}
                              target="_blank"
                              className="inline-block rounded-lg bg-purple-600 px-3 py-2 text-center text-xs font-black text-white hover:bg-purple-500"
                            >
                              Abrir comprovante
                            </Link>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-2">
                          <span className={`inline-flex flex-col rounded-xl border px-2 py-1 text-[11px] font-black ${pagamento.classe}`}>
                            <span>{pagamento.label}</span>
                            {financeiro ? (
                              <span className="opacity-80 font-bold">{pagamento.detalhe}</span>
                            ) : null}
                          </span>

                          {faturamentoEstaFinalizado(fatura, financeiro) ? (
                            <span className="inline-flex rounded-xl border border-green-500 bg-green-600/20 px-2 py-1 text-[10px] font-black text-green-300">
                              Faturamento finalizado
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <button
                            onClick={() => setPacoteAbertoId(pacoteAberto ? null : embarque.id)}
                            className="bg-purple-600 hover:bg-purple-500 px-3 py-2 rounded-lg text-xs font-black"
                          >
                            {pacoteAberto ? 'Fechar' : 'Pacote'}
                          </button>

                          {faturaAgente?.id && (
                            <button
                              type="button"
                              onClick={() => editarFaturaAgente(faturaAgente)}
                              className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-black text-white hover:bg-cyan-600"
                            >
                              Editar formal
                            </button>
                          )}

                          <Link
                            href={`/admin/embarques/${embarque.id}`}
                            className="bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg text-xs font-black"
                          >
                            Ver embarque
                          </Link>

                          <button
                            onClick={() => (fatura ? abrirFormulario(embarque) : abrirEmissaoFaturaDireta(embarque))}
                            className="bg-blue-600 hover:bg-blue-500 px-3 py-2 rounded-lg text-xs font-black"
                          >
                            {fatura ? 'Editar' : 'Emitir fatura'}
                          </button>

                          {!fatura && (
                            <button
                              type="button"
                              onClick={() => abrirFormulario(embarque)}
                              className="bg-purple-600 hover:bg-purple-500 px-3 py-2 rounded-lg text-xs font-black"
                            >
                              Anexar PDF pronto
                            </button>
                          )}

                          {fatura?.arquivo_pdf && (
                            <button
                              type="button"
                              onClick={() => abrirEmissaoRecibo(embarque)}
                              className="bg-green-600 hover:bg-green-500 px-3 py-2 rounded-lg text-xs font-black"
                            >
                              {fatura?.recibo_pdf ? 'Reemitir recibo' : 'Emitir recibo'}
                            </button>
                          )}

                          {faturamentoEstaFinalizado(fatura, financeiro) && !fatura?.arquivado_admin && (
                            <button
                              type="button"
                              onClick={() => finalizarFaturamentoDaTabela(embarque, fatura, financeiro)}
                              className="bg-emerald-700 hover:bg-emerald-600 px-3 py-2 rounded-lg text-xs font-black"
                            >
                              Finalizar
                            </button>
                          )}

                          {fatura && (
                            <button onClick={() => alternarVisibilidade(fatura)} className="bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg text-xs font-black">
                              {fatura.visivel_cliente ? 'Ocultar' : 'Mostrar'}
                            </button>
                          )}

                          {fatura && (
                            <button
                              onClick={() => alternarArquivamentoFaturamento(embarque, fatura)}
                              className={
                                fatura.arquivado_admin
                                  ? 'bg-green-700 hover:bg-green-600 px-3 py-2 rounded-lg text-xs font-black'
                                  : 'bg-slate-700 hover:bg-slate-600 px-3 py-2 rounded-lg text-xs font-black'
                              }
                            >
                              {fatura?.arquivado_admin ? 'Restaurar' : 'Arquivar'}
                            </button>
                          )}

                          {fatura?.arquivo_pdf && (
                            <button
                              onClick={() => removerFatura(embarque)}
                              disabled={removendoFatura === embarque.id}
                              className="bg-red-600 hover:bg-red-500 px-3 py-2 rounded-lg text-xs font-black disabled:opacity-60"
                            >
                              {removendoFatura === embarque.id ? 'Removendo...' : 'Remover'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {pacoteAberto && (
                      <tr className="border-b border-blue-900/80 bg-[#020817]">
                        <td colSpan={10} className="p-5">
                          <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
                            <div className="rounded-2xl border border-blue-900 bg-[#071225] p-5">
                              <h3 className="text-xl font-black mb-4 text-blue-300">Dados para faturar</h3>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                <InfoPacote label="Cliente" valor={embarque.cliente_final || embarque.importador || '-'} />
                                <InfoPacote label="Exportador" valor={embarque.exportador || '-'} />
                                <InfoPacote label="Importador" valor={embarque.importador || '-'} />
                                <InfoPacote label="Referência cliente" valor={embarque.referencia_cliente || '-'} />
                                <InfoPacote label="Referência HC" valor={embarque.referencia_hc || '-'} />
                                <InfoPacote label="Transportadora" valor={embarque.transportadora || '-'} />
                                <InfoPacote label="Serviço" valor={embarque.servico || '-'} />
                                <InfoPacote label="Peso taxado" valor={embarque.peso_taxado ? `${embarque.peso_taxado} kg` : '-'} />
                              </div>
                            </div>

                            <div className="rounded-2xl border border-green-900 bg-green-950/10 p-5">
                              <h3 className="text-xl font-black mb-4 text-green-300">Valor fechado / financeiro</h3>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                <InfoPacote label="Valor fechado" valor={moedaFechada(embarque, financeiro)} destaque />
                                <InfoPacote label="Moeda" valor={embarque.moeda_cobranca || embarque.moeda || 'BRL'} />
                                <InfoPacote label="Taxa conversão" valor={embarque.taxa_conversao || '-'} />
                                <InfoPacote label="Spread" valor={embarque.spread ? `${embarque.spread}%` : '-'} />
                                <InfoPacote label="Vencimento financeiro" valor={dataBR(normalizarData(vencimentoFinanceiro(financeiro)))} />
                                <InfoPacote
                                  label="Recebimento"
                                  valor={dataBR(
                                    normalizarData(recebimentoFinanceiro(financeiro)) ||
                                    normalizarData(faturaReciboExibicao?.data_pagamento) ||
                                    normalizarData(faturaReciboExibicao?.recibo_emitido_em)
                                  )}
                                />
                                <InfoPacote
                                  label="Ligação financeira"
                                  valor={financeiro ? 'Encontrado em Processos Faturados' : `Não encontrado para AWB ${embarque.awb || '-'}`}
                                />
                              </div>
                            </div>

                            <div className="rounded-2xl border border-yellow-500/40 bg-yellow-500/10 p-5">
                              <h3 className="text-xl font-black mb-4 text-yellow-300">Comprovante do cliente</h3>

                              {fatura?.comprovante_pagamento ? (
                                <div className="space-y-3 text-sm">
                                  <InfoPacote label="Status" valor={fatura.status_pagamento || 'COMPROVANTE ENVIADO'} destaque />
                                  <InfoPacote label="Enviado em" valor={dataBR(fatura.data_comprovante)} />
                                  <InfoPacote label="Observação HC" valor={fatura.observacao_pagamento || '-'} />

                                  <Link
                                    href={fatura.comprovante_pagamento}
                                    target="_blank"
                                    className="block rounded-xl bg-purple-600 px-4 py-3 text-center text-sm font-black text-white hover:bg-purple-500"
                                  >
                                    Abrir comprovante anexado
                                  </Link>
                                </div>
                              ) : (
                                <p className="text-slate-500">Nenhum comprovante enviado pelo cliente para esta fatura.</p>
                              )}
                            </div>

                            <div className="rounded-2xl border border-purple-900 bg-purple-950/10 p-5">
                              <h3 className="text-xl font-black mb-4 text-purple-300">Cotação e documentos</h3>

                              {documentos.length === 0 ? (
                                <p className="text-slate-500">Nenhum documento anexado neste embarque.</p>
                              ) : (
                                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                                  {documentos.map((doc) => {
                                    const url = urlDocumento(doc)
                                    const ehCotacao = documentoEhCotacao(doc)

                                    return url ? (
                                      <Link
                                        key={doc.id}
                                        href={url}
                                        target="_blank"
                                        className={
                                          ehCotacao
                                            ? 'block rounded-xl border border-green-700 bg-green-950/20 p-3 hover:bg-green-950/40'
                                            : 'block rounded-xl border border-blue-900 bg-[#020817] p-3 hover:bg-blue-950/30'
                                        }
                                      >
                                        <p className={ehCotacao ? 'font-black text-green-300' : 'font-black text-blue-300'}>
                                          {ehCotacao ? '💰 Cotação - ' : '📎 '}
                                          {nomeDocumento(doc)}
                                        </p>
                                        <p className="text-slate-500 text-xs mt-1">{dataBR(doc.criado_em)}</p>
                                      </Link>
                                    ) : (
                                      <div key={doc.id} className="rounded-xl border border-blue-900 bg-[#020817] p-3">
                                        <p className="font-black text-slate-300">📎 {nomeDocumento(doc)}</p>
                                        <p className="text-slate-500 text-xs mt-1">Documento sem URL pública</p>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          </div>

                          {fatura ? (
                            <div className="mt-5 rounded-2xl border border-purple-900 bg-purple-950/10 p-5">
                              <div className="mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                                <div>
                                  <h3 className="text-xl font-black text-purple-300">Pacote de documentos do AWB</h3>
                                  <p className="text-sm text-slate-400">
                                    Mostra tudo que o cliente enxerga: fatura principal, fatura complementar, boleto, recibo, comprovante e demais anexos.
                                  </p>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  {['BOLETO', 'FATURA_EXTRA', 'FATURA_COMPLEMENTAR', 'OUTRO'].map((tipo) => (
                                    <label key={tipo} className="cursor-pointer rounded-xl bg-purple-600 px-4 py-3 text-xs font-black text-white hover:bg-purple-500">
                                      {enviandoArquivoExtra === `${fatura.id}-${tipo}` ? 'Enviando...' : `Anexar ${labelTipoArquivoFatura(tipo)}`}
                                      <input
                                        type="file"
                                        accept="application/pdf,image/png,image/jpeg"
                                        disabled={!!enviandoArquivoExtra}
                                        onChange={(e) => anexarArquivoExtraFatura(fatura, tipo, e.target.files?.[0] || null)}
                                        className="hidden"
                                      />
                                    </label>
                                  ))}
                                </div>
                              </div>

                              {documentosPacoteAdmin(embarque, fatura).length === 0 ? (
                                <p className="text-sm text-slate-500">Nenhum arquivo adicional anexado.</p>
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                                  {documentosPacoteAdmin(embarque, fatura).map((arquivo) => (
                                    <div key={arquivo.id} className="rounded-xl border border-purple-900 bg-[#020817] p-4">
                                      <p className="text-xs font-black uppercase tracking-wide text-purple-300">{labelTipoArquivoFatura(arquivo.tipo)}</p>
                                      <p className="mt-1 truncate text-sm font-bold text-slate-200">{arquivo.nome || 'Arquivo'}</p>
                                      <p className="mt-1 text-xs text-slate-500">{dataBR(arquivo.criado_em)}</p>
                                      <div className="mt-3 flex gap-2">
                                        <Link href={arquivo.url} target="_blank" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white hover:bg-blue-500">
                                          Abrir
                                        </Link>
                                        <button
                                          type="button"
                                          onClick={() => removerDocumentoAdmin(arquivo)}
                                          disabled={removendoArquivoExtra === arquivo.id}
                                          className="rounded-lg bg-red-600 px-3 py-2 text-xs font-black text-white hover:bg-red-500 disabled:opacity-60"
                                        >
                                          {removendoArquivoExtra === arquivo.id ? 'Removendo...' : 'Remover'}
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>

          {embarquesFiltrados.length === 0 && (
            <div className="border border-blue-900 bg-[#020817] rounded-2xl p-6 text-center text-slate-400 mt-6">
              Nenhum embarque encontrado.
            </div>
          )}
        </div>
      </section>
        </>
      )}

      {gerenciandoVinculos && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-cyan-800 bg-[#071225] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-300">Acesso ao portal</p>
                <h2 className="mt-2 text-2xl font-black text-white">Gerenciar vínculos</h2>
                <p className="mt-1 text-sm font-semibold text-slate-400">
                  AWB {gerenciandoVinculos.embarque.awb || '-'} • selecione um ou mais logins e defina o principal.
                </p>
              </div>
              <button type="button" onClick={() => setGerenciandoVinculos(null)} disabled={salvandoVinculos} className="rounded-xl bg-slate-700 px-4 py-2 font-black text-white">✕</button>
            </div>

            <input
              value={buscaVinculoPortal}
              onChange={(e) => setBuscaVinculoPortal(e.target.value)}
              placeholder="Buscar usuário por nome ou e-mail..."
              className="mt-5 w-full rounded-xl border border-blue-900 bg-[#020817] px-4 py-3 font-bold text-white"
            />

            <div className="mt-4 space-y-2">
              {usuariosPortalFiltradosVinculo.map((usuario) => {
                const marcado = vinculosSelecionados.includes(String(usuario.id))
                const principal = vinculoPrincipal === String(usuario.id)
                return (
                  <div key={usuario.id} className="flex flex-col gap-3 rounded-2xl border border-blue-900 bg-[#020817] p-4 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex min-w-0 cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={marcado} onChange={() => alternarVinculoPortal(String(usuario.id))} />
                      <span className="min-w-0">
                        <span className="block truncate font-black text-white">{usuario.nome || 'Usuário'}</span>
                        <span className="block truncate text-xs text-slate-400">{usuario.email || '-'}</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={!marcado}
                      onClick={() => setVinculoPrincipal(String(usuario.id))}
                      className={principal
                        ? 'rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white'
                        : 'rounded-xl border border-slate-700 px-3 py-2 text-xs font-black text-slate-300 disabled:opacity-40'}
                    >
                      {principal ? 'Principal' : 'Definir principal'}
                    </button>
                  </div>
                )
              })}
              {usuariosPortalFiltradosVinculo.length === 0 && <p className="rounded-xl bg-[#020817] p-4 text-sm font-bold text-slate-500">Nenhum login encontrado.</p>}
            </div>

            <div className="mt-5 rounded-2xl border border-blue-900 bg-blue-950/20 p-4 text-sm font-semibold text-slate-300">
              {vinculosSelecionados.length} login(s) selecionado(s). Remover todos deixa a fatura/embarque sem acesso de cliente.
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setGerenciandoVinculos(null)} disabled={salvandoVinculos} className="rounded-xl bg-slate-700 px-5 py-3 font-black text-white">Cancelar</button>
              <button type="button" onClick={salvarGerenciadorVinculos} disabled={salvandoVinculos} className="rounded-xl bg-cyan-600 px-5 py-3 font-black text-white hover:bg-cyan-500 disabled:opacity-50">
                {salvandoVinculos ? 'Salvando...' : 'Salvar vínculos'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function novoItemFaturaAgente(): ItemFaturaAgente {
  return {
    id: `agente-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    descricao: '',
    moeda: 'USD',
    valor_original: '',
    valor_brl: '',
    observacao: '',
  }
}

function itensPadraoFatura(): ItemFaturaServico[] {
  return [
    { id: 'valor_compra', descricao: 'VALOR DE COMPRA', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'area_remota', descricao: 'ÁREA REMOTA', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'manuseio_formal', descricao: 'MANUSEIO FORMAL', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'delivery_fee_doc', descricao: 'DELIVERY FEE DOC', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'desconto', descricao: 'DESCONTO', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'dgr', descricao: 'DGR', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'tarifa_carga_nao_empilhavel', descricao: 'TARIFA ADICIONAL P/ CARGA NÃO EMPILHÁVEL', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'dta', descricao: 'DTA', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'outras_taxas', descricao: 'OUTRAS TAXAS', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'due_dre', descricao: 'DUE / DRE', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'frete', descricao: 'FRETE', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'frete_fedex', descricao: 'FRETE FEDEX', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'handling', descricao: 'HANDLING', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'impostos', descricao: 'IMPOSTOS', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'impostos_brl', descricao: 'IMPOSTOS R$', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'divergencia_peso', descricao: 'DIVERGÊNCIA DE PESO', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'oversize_piece', descricao: 'OVERSIZE PIECE', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'seguro', descricao: 'SEGURO', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'taxa_alta_demanda', descricao: 'TAXA DE ALTA DEMANDA', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'entrega_fora_area', descricao: 'ENTREGA FORA DA ÁREA', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
    { id: 'coberta_nivel_b', descricao: 'COBERTA NÍVEL B', selecionado: false, valor_usd: '', valor_brl: '', observacao: '' },
  ]
}

function dadosClienteFiscal(cliente: ClienteFaturamento) {
  return {
    id: cliente.id,
    codigo_hc: cliente.codigo_hc || null,
    nome: cliente.nome_empresa || '',
    contato: cliente.nome_contato || cliente.contato || null,
    documento: cliente.cnpj || cliente.cpf || '',
    endereco: cliente.endereco || '',
    cidade: cliente.cidade || '',
    estado: cliente.estado || '',
    cep: cliente.cep || '',
    email: cliente.email || null,
    inscricao_estadual: cliente.inscricao_estadual || null,
    inscricao_municipal: cliente.inscricao_municipal || null,
  }
}

function formatarNumeroInput(valor: number) {
  if (!Number.isFinite(valor)) return ''
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatarValorSimples(valor: number) {
  return Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function valorPorExtensoBRL(valorOriginal: number) {
  const valor = Math.max(0, Math.round(Number(valorOriginal || 0) * 100) / 100)
  const reais = Math.floor(valor)
  const centavos = Math.round((valor - reais) * 100)

  const partes: string[] = []

  if (reais === 0) {
    partes.push('zero real')
  } else {
    partes.push(`${numeroPorExtenso(reais)} ${reais === 1 ? 'real' : 'reais'}`)
  }

  if (centavos > 0) {
    partes.push(`${numeroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  }

  return partes.join(' e ')
}

function valorPorExtensoUSDEn(valorOriginal: number) {
  const valor = Math.max(0, Math.round(Number(valorOriginal || 0) * 100) / 100)
  const dolares = Math.floor(valor)
  const centavos = Math.round((valor - dolares) * 100)

  const partes: string[] = []
  partes.push(`${numeroPorExtensoEn(dolares)} US ${dolares === 1 ? 'dollar' : 'dollars'}`)

  if (centavos > 0) {
    partes.push(`${numeroPorExtensoEn(centavos)} ${centavos === 1 ? 'cent' : 'cents'}`)
  }

  return partes.join(' and ')
}

function numeroPorExtensoEn(numero: number): string {
  const n = Math.max(0, Math.floor(Number(numero || 0)))
  if (n === 0) return 'zero'

  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  const teens = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

  function below1000(value: number): string {
    const parts: string[] = []
    const hundreds = Math.floor(value / 100)
    const rest = value % 100

    if (hundreds > 0) parts.push(`${ones[hundreds]} hundred`)

    if (rest >= 10 && rest <= 19) {
      parts.push(teens[rest - 10])
    } else {
      const ten = Math.floor(rest / 10)
      const one = rest % 10
      if (ten > 1) parts.push(tens[ten])
      if (one > 0) parts.push(ones[one])
    }

    return parts.join(' ')
  }

  const millions = Math.floor(n / 1000000)
  const thousands = Math.floor((n % 1000000) / 1000)
  const rest = n % 1000
  const parts: string[] = []

  if (millions > 0) parts.push(`${below1000(millions)} million`)
  if (thousands > 0) parts.push(`${below1000(thousands)} thousand`)
  if (rest > 0) parts.push(below1000(rest))

  return parts.join(' ')
}

function numeroPorExtenso(numero: number): string {
  const unidades = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove']
  const especiais = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
  const dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
  const centenas = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

  function ate999(n: number): string {
    if (n === 0) return ''
    if (n === 100) return 'cem'

    const c = Math.floor(n / 100)
    const d = Math.floor((n % 100) / 10)
    const u = n % 10
    const partes: string[] = []

    if (c > 0) partes.push(centenas[c])

    const resto = n % 100
    if (resto >= 10 && resto <= 19) {
      partes.push(especiais[resto - 10])
    } else {
      if (d > 1) partes.push(dezenas[d])
      if (u > 0) partes.push(unidades[u])
    }

    return partes.filter(Boolean).join(' e ')
  }

  if (numero === 0) return 'zero'
  if (numero < 1000) return ate999(numero)

  const milhoes = Math.floor(numero / 1000000)
  const milhares = Math.floor((numero % 1000000) / 1000)
  const resto = numero % 1000
  const partes: string[] = []

  if (milhoes > 0) {
    partes.push(`${numeroPorExtenso(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`)
  }

  if (milhares > 0) {
    if (milhares === 1) partes.push('mil')
    else partes.push(`${ate999(milhares)} mil`)
  }

  if (resto > 0) {
    partes.push(ate999(resto))
  }

  return partes.join(resto > 0 && (resto < 100 || numero < 100000) ? ' e ' : ', ')
}

function ResumoFiltro({ titulo, valor, detalhe }: any) {
  return (
    <div className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">{titulo}</p>
      <p className="mt-2 text-2xl font-black text-white">{valor}</p>
      <p className="mt-1 text-xs text-slate-500">{detalhe}</p>
    </div>
  )
}

function InfoPacote({ label, valor, destaque = false }: any) {
  return (
    <div className="rounded-xl border border-blue-900 bg-[#020817] p-3">
      <p className="text-slate-500 text-xs mb-1">{label}</p>
      <p className={destaque ? 'font-black text-green-400 break-words' : 'font-bold text-slate-200 break-words'}>
        {valor || '-'}
      </p>
    </div>
  )
}

function Card({ titulo, valor, detalhe, icone, ativo = false, onClick }: any) {
  const classe = ativo
    ? 'border-blue-400 bg-blue-600/25 ring-2 ring-blue-500 shadow-[0_0_25px_rgba(37,99,235,0.25)]'
    : 'border-blue-900 bg-[#071225] hover:border-blue-400 hover:bg-blue-600/10'

  const conteudo = (
    <div className="flex justify-between items-start gap-4">
      <div>
        <p className={ativo ? 'text-white font-black' : 'text-slate-300 font-bold'}>{titulo}</p>
        <h2 className="text-5xl font-black mt-4 text-white">{valor}</h2>
        <p className={ativo ? 'text-blue-100 mt-2' : 'text-slate-400 mt-2'}>{detalhe}</p>
      </div>

      <div className="text-4xl">{icone}</div>
    </div>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`text-left w-full border rounded-3xl p-6 transition cursor-pointer ${classe}`}
      >
        {conteudo}
      </button>
    )
  }

  return <div className={`border rounded-3xl p-6 ${classe}`}>{conteudo}</div>
}
