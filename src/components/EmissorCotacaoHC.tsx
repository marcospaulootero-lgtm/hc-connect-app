'use client'

import { useMemo, useState } from 'react'
import { jsPDF } from 'jspdf'
import { supabase } from '@/lib/supabaseClient'
import { formatarEntradaTaxaBR, formatarEntradaValorBR, numeroValorBR } from '@/lib/valorContabil'


// HC_OBSERVACOES_DHL_V1: condições comerciais, sem expor custos de compra negociados.
const OBSERVACOES_DHL_PADRAO_ANTERIOR = "Valores sujeitos à confirmação do peso real, peso volumétrico (C x L x A / 5.000), dimensões e características de cada volume na conferência da DHL.\nPodem incidir sobretaxas de combustível, demanda, coleta ou entrega em área remota, endereço residencial e correção de endereço, conforme rota e condições vigentes.\nManuseio adicional: dimensões excedentes, embalagem irregular, peso elevado, sobrepeso e volumes não empilháveis, quando aplicáveis. A partir de 01/01/2027, a referência do novo tarifário para dimensão é maior lado acima de 100 cm ou segundo maior lado acima de 80 cm; por peso real, entre 25 e 70 kg; sobrepeso acima de 70 kg. Para embarques anteriores, consultar as regras vigentes.\nMercadorias perigosas, baterias de lítio, gelo seco e outros produtos sujeitos a manuseio especial dependem de aceitação e poderão gerar custos adicionais.\nConforme a operação, poderão incidir despesas de entrega de documentos, desembaraço, armazenagem, DTA, despacho de exportação, anuências, licenças, impostos, antecipação de tributos e serviços administrativos.\nSeguro, GoGreen Plus e demais serviços opcionais serão considerados conforme contratação e condições aplicáveis.\nValores adicionais não discriminados nesta proposta poderão ser apurados após a coleta, conferência ou desembaraço, conforme efetiva incidência e condições comerciais aplicáveis. Encargos já incluídos na composição da cotação não serão cobrados em duplicidade."
const OBSERVACOES_DHL_PADRAO = "Tarifas adicionais de referência DHL em USD, aplicáveis a partir de 01/01/2027, somente quando incidentes. Embarques anteriores seguem as condições vigentes na coleta.\nManuseio adicional por dimensão: USD 24,00 por peça (maior lado acima de 100 cm ou segundo maior lado acima de 80 cm).\nManuseio adicional por embalagem irregular: USD 24,00 por peça.\nManuseio adicional por peso: USD 24,00 por peça com peso real entre 25 e 70 kg.\nSobrepeso: USD 120,00 por peça com peso real acima de 70 kg. As taxas de manuseio por dimensão, embalagem e peso não se aplicam a peças já sujeitas à taxa de sobrepeso.\nVolume não empilhável: USD 370,50 por peça.\nÁrea remota (tarifa geral): USD 0,65/kg, mínimo USD 31,50, por coleta ou entrega aplicável. Outras modalidades podem ter valores distintos.\nEndereço residencial: USD 6,50; correção de endereço: USD 18,50; alteração de conta no faturamento: USD 16,00 por remessa.\nReembalagem: USD 6,00 por pacote; coleta dedicada: USD 0,65/kg, mínimo USD 38,00.\nCarga perigosa: USD 130,00; baterias de lítio: USD 8,00; gelo seco: USD 16,00; quantidade em exceção (DGR): USD 13,00 por remessa, mediante aceitação e quando aplicável.\nEntrega de documentos (ED): USD 60,00 (referência publicada); desembaraço formal: USD 190,00; DTA administrativo: USD 74,00; remoção DTA: USD 7,50/kg.\nDespacho de exportação (DU-E): USD 33,00; anuência express: USD 55,00; licença de importação: USD 76,00; habilitação Radar: USD 12,00.\nSingle Clearance: USD 13,50; processamento de liberação: USD 4,50; Post Clearance Modification: USD 77,50; Clearance Paperwork: USD 74,50, por remessa quando aplicável.\nReversão de impostos e taxas (DTP): 2% sobre encargos fiscais, mínimo USD 21,00. Antecipação de tributos: 2%, mínimo USD 23,50, quando aplicável.\nCombustível, demanda, armazenagem, impostos, seguro, GoGreen Plus e demais serviços: conforme rota, contratação e tarifas vigentes.\nPeso faturável sujeito à conferência DHL: maior entre peso real e volumétrico de cada peça (C x L x A / 5.000). Valores de referência sujeitos à confirmação da incidência, vigência e condições comerciais da HC. Não haverá duplicidade de encargos já incluídos na cotação."

function normalizarObservacoesDhl(valor: unknown): string {
  return typeof valor === 'string' && valor.trim() && valor.trim() !== OBSERVACOES_DHL_PADRAO_ANTERIOR.trim() ? valor : OBSERVACOES_DHL_PADRAO
}


// HC_OBSERVACOES_FEDEX_V1 — guias públicos Brasil, páginas 23 a 28.
const OBSERVACOES_FEDEX_2026 = "Tarifas adicionais públicas FedEx Brasil 2026, em USD, vigência geral 05/01/2026. Aplicáveis somente quando incidentes, conforme serviço, rota e data de embarque.\nManuseio adicional - dimensão: USD 80,00 por pacote. Critérios: lado maior acima de 121 cm, segundo lado acima de 76 cm, comprimento + 2 x largura + 2 x altura acima do limite publicado (226 cm / 105 polegadas: medidas divergentes no guia, confirmar com a FedEx), ou volume cúbico acima de 169.901 cm³. Peso mínimo faturável 18 kg (critérios atualizados em 12/01/2026).\nManuseio adicional - peso real acima de 25 kg: USD 15,00 por pacote. Embalagem não padronizada (madeira, metal, plástico, cilindros, etc.): USD 15,00 por pacote.\nExcesso de tamanho: USD 95,00 por pacote, se comprimento acima de 243 cm, comprimento + circunferência acima de 330 cm, volume cúbico acima de 283.168 cm³ ou peso real acima de 50 kg. Confirmar peso mínimo e regras de incidência combinada com a FedEx.\nPacote não autorizado: USD 280,00 por pacote, quando ultrapassar 274 cm no maior lado, 419 cm de comprimento + circunferência ou 68 kg reais. Aceitação sujeita à FedEx.\nFreight: dimensão acima de 157 cm no maior lado: USD 105,00 por unidade de carga/palete; não empilhável: USD 225,00 por unidade de carga/palete.\nCarga não autorizada: USD 460,00 por unidade de carga/palete quando ultrapassar 302 cm no maior lado, 762 cm de comprimento + circunferência ou 1.995 kg reais. A carga pode ser recusada; a taxa não garante aceitação.\nColeta/entrega internacional fora da área (CEP): camada A USD 4,00 por remessa; camada B USD 37,00 ou USD 1,00/kg, o maior; camada C USD 45,00 ou USD 1,00/kg, o maior.\nCorreção de endereço: USD 22,00; cobrança sem conta válida: USD 22,00; serviço aos sábados: USD 62,00 por remessa.\nCobrança de terceiros (quando aplicável): 3,50% do custo total da remessa.\nCarga perigosa acessível: USD 150,00 ou USD 2,00/kg, o maior; inacessível: USD 122,00 ou USD 2,00/kg, o maior. Gelo seco: USD 9,00; flores/plantas: USD 20,00 por remessa. Sujeitos à aceitação.\nInternational Broker Select (seleção de despachante): USD 15,00 por remessa ou USD 2,00/kg, o maior, quando incidente.\nAssinatura direta/adulto: USD 6,00; indireta: USD 3,00 por pacote.\nValor declarado para transporte: USD 1,20 por USD 100 declarados, com franquia dos primeiros USD 100 ou USD 20/kg, o maior, sujeito aos limites do serviço.\nPriority Alert: pacote/remessa USD 32,00 ou USD 1,50/kg; Freight USD 225,00 ou USD 0,60/kg, o maior em cada caso.\nPriority Alert Plus: pacote/remessa USD 40,00 ou USD 1,60/kg; Freight USD 295,00 ou USD 0,70/kg, o maior em cada caso.\nOn-Demand Care: pacote/remessa USD 140,00 ou USD 6,00/kg; Freight USD 550,00 ou USD 1,40/kg, o maior em cada caso.\nCombustível (atualização semanal), alta temporada, impostos, armazenagem e serviços auxiliares de liberação (Ancillaries): conforme tarifas vigentes, país e efetiva incidência. Não há valor universal de desembaraço no guia.\nPeso e dimensões sujeitos à conferência da FedEx; valores públicos de referência, sem acréscimo automático ao total ALL IN. Condições de repasse conforme proposta da HC; não haverá cobrança duplicada de encargos já incluídos."
const OBSERVACOES_FEDEX_2027 = "Tarifas adicionais públicas FedEx Brasil 2027, em USD, vigência geral 04/01/2027. Aplicáveis somente quando incidentes, conforme serviço, rota e data de embarque.\nManuseio adicional - dimensão: USD 85,00 por remessa. Critérios: lado maior acima de 121 cm, segundo lado acima de 76 cm, comprimento + 2 x largura + 2 x altura acima do limite publicado (226 cm / 105 polegadas: medidas divergentes no guia, confirmar com a FedEx), ou volume cúbico acima de 169.901 cm³. Peso mínimo faturável 18 kg; a partir de 18/01/2027, 23 kg conforme novo guia.\nManuseio adicional - peso real acima de 25 kg: USD 16,00 por remessa. Embalagem não padronizada (madeira, metal, plástico, cilindros, etc.): USD 16,00 por remessa.\nExcesso de tamanho: USD 100,00 por remessa, se comprimento acima de 243 cm, comprimento + circunferência acima de 330 cm, volume cúbico acima de 283.168 cm³ ou peso real acima de 50 kg. Confirmar peso mínimo e regras de incidência combinada com a FedEx.\nPacote não autorizado: USD 280,00 por remessa, quando ultrapassar 274 cm no maior lado, 419 cm de comprimento + circunferência ou 68 kg reais. Aceitação sujeita à FedEx.\nFreight: dimensão acima de 157 cm no maior lado: USD 110,00 por unidade de carga/palete; não empilhável: USD 236,00 por unidade de carga/palete.\nCarga não autorizada: USD 460,00 por unidade de carga/palete quando ultrapassar 302 cm no maior lado, 762 cm de comprimento + circunferência ou 1.995 kg reais. A carga pode ser recusada; a taxa não garante aceitação.\nColeta/entrega internacional fora da área (CEP): camada A USD 4,35 por remessa; camada B USD 38,50 ou USD 1,00/kg, o maior; camada C USD 48,00 ou USD 1,00/kg, o maior.\nCorreção de endereço: USD 23,00; cobrança sem conta válida: USD 23,00; serviço aos sábados: USD 65,00 por remessa.\nCobrança de terceiros (quando aplicável): 4,00% do custo total da remessa.\nCarga perigosa acessível: USD 158,00 ou USD 2,00/kg, o maior; inacessível: USD 130,00 ou USD 2,00/kg, o maior. Gelo seco: USD 10,00; flores/plantas: USD 21,00 por remessa. Sujeitos à aceitação.\nInternational Broker Select (seleção de despachante): USD 55,00 por remessa, quando incidente.\nAssinatura direta/adulto: USD 7,00; indireta: USD 4,00 por remessa.\nValor declarado para transporte: USD 1,20 por USD 100 declarados, com franquia dos primeiros USD 100 ou USD 20/kg, o maior, sujeito aos limites do serviço.\nPriority Alert: pacote/remessa USD 35,00 ou USD 1,50/kg; Freight USD 240,00 ou USD 0,60/kg, o maior em cada caso.\nPriority Alert Plus: pacote/remessa USD 42,00 ou USD 1,60/kg; Freight USD 310,00 ou USD 0,70/kg, o maior em cada caso.\nOn-Demand Care: pacote/remessa USD 147,00 ou USD 7,00/kg; Freight USD 580,00 ou USD 1,40/kg, o maior em cada caso.\nA partir de 18/01/2027: documentação em papel USD 25,00 por remessa; entrega residencial USD 5,00 por remessa ou USD 100,00 por unidade de carga, conforme modalidade.\nCombustível (atualização semanal), alta temporada, impostos, armazenagem e serviços auxiliares de liberação (Ancillaries): conforme tarifas vigentes, país e efetiva incidência. Não há valor universal de desembaraço no guia.\nPeso e dimensões sujeitos à conferência da FedEx; valores públicos de referência, sem acréscimo automático ao total ALL IN. Condições de repasse conforme proposta da HC; não haverá cobrança duplicada de encargos já incluídos."
function padraoObservacoesFedex(): string {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  return hoje >= '2027-01-04' ? OBSERVACOES_FEDEX_2027 : OBSERVACOES_FEDEX_2026
}
function normalizarObservacoesFedex(valor: unknown): string {
  return typeof valor === 'string' && valor.trim() ? valor : padraoObservacoesFedex()
}

type ModeloCotacao = 'DHL_IMPORTACAO_FORMAL' | 'FEDEX_EXPORTACAO'

type Props = {
  cotacao: any
  referenciaHC: string
  onPdfSalvo: () => Promise<void> | void
  enviarEmailCotacao: (cotacaoAtualizada: any) => Promise<boolean>
}

type VolumeCalculado = {
  index: number
  quantidade: number
  comprimento: number
  largura: number
  altura: number
  pesoRealUnitario: number
  pesoDimensionalUnitario: number
  maiorPesoUnitario: number
  pesoRealTotal: number
  pesoDimensionalTotal: number
  maiorPesoTotal: number
}

type FormEmissor = {
  cliente: string
  contato: string
  origem: string
  destino: string
  aod: string
  transito: string
  validade: string
  moedaMercadoria: string
  valorMercadoria: string
  percentualSeguro: string
  seguroMinimo: string
  usarSeguroManual: boolean
  seguroManual: string
  semSeguro: boolean
  frete: string
  sobretaxa: string
  areaRemota: string
  dta: string
  deliveryDocFee: string
  dimensaoExcedente: string
  pesoExcedente: string
  volumeExcedente: string
  emissaoDue: string
  impostosDestino: string
  descricaoMercadoria: string
  observacoesComerciais: string
  observacoesDhl: string
  observacoesFedex: string
}

function numero(valor: any) {
  return numeroValorBR(valor)
}

function dinheiro(valor: any) {
  return `USD ${numero(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function dinheiroMoeda(valor: any, moeda = 'USD') {
  return `${String(moeda || 'USD').toUpperCase()} ${numero(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function objetoSeguro(valor: any) {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor

  if (typeof valor === 'string') {
    try {
      const convertido = JSON.parse(valor)
      if (convertido && typeof convertido === 'object' && !Array.isArray(convertido)) {
        return convertido
      }
    } catch {}
  }

  return {}
}

function kg(valor: any) {
  return `${numero(valor).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kg`
}

function arredondarMeioKg(valor: number) {
  return Math.ceil((Number(valor) || 0) / 0.5) * 0.5
}

function modeloInicial(cotacao: any): ModeloCotacao {
  const dadosEmissor = objetoSeguro(cotacao?.dados_emissor)
  const modeloSalvo = String((dadosEmissor as any)?.modelo || '').toUpperCase()

  if (modeloSalvo.includes('FEDEX')) return 'FEDEX_EXPORTACAO'

  const texto = JSON.stringify({
    transportadoras: cotacao?.transportadoras_consulta,
    servico: cotacao?.servico,
    tipo: cotacao?.tipo_operacao,
  }).toUpperCase()

  if (texto.includes('FEDEX') || texto.includes('EXPORT')) return 'FEDEX_EXPORTACAO'

  return 'DHL_IMPORTACAO_FORMAL'
}

function nomeModelo(modelo: ModeloCotacao) {
  if (modelo === 'FEDEX_EXPORTACAO') return 'FedEx - Exportação'
  return 'DHL - Importação Formal'
}

export default function EmissorCotacaoHC({
  cotacao,
  referenciaHC,
  onPdfSalvo,
  enviarEmailCotacao,
}: Props) {
  const [modelo, setModelo] = useState<ModeloCotacao>(() => modeloInicial(cotacao))
  const [gerando, setGerando] = useState(false)
  const cotacaoDhl = modelo === 'DHL_IMPORTACAO_FORMAL'
  const cotacaoFedex = modelo === 'FEDEX_EXPORTACAO'

  const [form, setForm] = useState<FormEmissor>({
    cliente: cotacao?.empresa_solicitante || cotacao?.cliente_final || cotacao?.solicitante_nome || '',
    contato: cotacao?.responsavel_solicitante || cotacao?.solicitante_nome || cotacao?.solicitante_email || '',
    origem: cotacao?.origem || '',
    destino: cotacao?.destino || '',
    aod: '',
    transito: '',
    validade: '7 dias',
    moedaMercadoria: cotacao?.moeda || 'USD',
    valorMercadoria: cotacao?.valor_mercadoria ? String(cotacao.valor_mercadoria) : '',
    percentualSeguro: '0.60',
    seguroMinimo: '13.20',
    usarSeguroManual: false,
    seguroManual: '',
    semSeguro: false,
    frete: '',
    sobretaxa: '',
    areaRemota: '',
    dta: '',
    deliveryDocFee: '',
    dimensaoExcedente: '',
    pesoExcedente: '',
    volumeExcedente: '',
    emissaoDue: '',
    impostosDestino: '',
    descricaoMercadoria: cotacao?.descricao_mercadoria || '',
    observacoesComerciais: cotacao?.observacoes || '',
    observacoesDhl: normalizarObservacoesDhl(objetoSeguro(objetoSeguro(cotacao?.dados_emissor)?.form)?.observacoesDhl),
    observacoesFedex: normalizarObservacoesFedex(objetoSeguro(objetoSeguro(cotacao?.dados_emissor)?.form)?.observacoesFedex),
  })

  function atualizar(campo: keyof FormEmissor, valor: string | boolean) {
    setForm((atual) => ({
      ...atual,
      [campo]: valor,
    }))
  }

  const volumes = useMemo(() => {
    const lista = Array.isArray(cotacao?.volumes) ? cotacao.volumes : []

    return lista.map((volume: any, index: number): VolumeCalculado => {
      const quantidade = Math.max(numero(volume.quantidade || volume.qtd || 1), 1)
      const comprimento = numero(volume.comprimento_cm || volume.comprimento || volume.comp)
      const largura = numero(volume.largura_cm || volume.largura || volume.larg)
      const altura = numero(volume.altura_cm || volume.altura || volume.alt)
      const pesoRealUnitario = numero(volume.peso_kg || volume.peso || volume.peso_real)

      const pesoDimensionalUnitario = (comprimento * largura * altura) / 5000
      const maiorPesoUnitario = Math.max(pesoRealUnitario, pesoDimensionalUnitario)

      return {
        index,
        quantidade,
        comprimento,
        largura,
        altura,
        pesoRealUnitario,
        pesoDimensionalUnitario,
        maiorPesoUnitario,
        pesoRealTotal: pesoRealUnitario * quantidade,
        pesoDimensionalTotal: pesoDimensionalUnitario * quantidade,
        maiorPesoTotal: maiorPesoUnitario * quantidade,
      }
    })
  }, [cotacao?.volumes])

  const resumoPesos = useMemo(() => {
    const volumesTotal = volumes.reduce((acc: number, item: VolumeCalculado) => acc + item.quantidade, 0)
    const pesoBruto = volumes.reduce((acc: number, item: VolumeCalculado) => acc + item.pesoRealTotal, 0)
    const pesoDimensional = volumes.reduce((acc: number, item: VolumeCalculado) => acc + item.pesoDimensionalTotal, 0)
    const pesoTaxado = volumes.reduce((acc: number, item: VolumeCalculado) => acc + item.maiorPesoTotal, 0)

    return {
      volumesTotal,
      pesoBruto: arredondarMeioKg(pesoBruto),
      pesoDimensional: arredondarMeioKg(pesoDimensional),
      pesoTaxado: arredondarMeioKg(pesoTaxado),
    }
  }, [volumes])

  const valores = useMemo(() => {
    const valorMercadoria = numero(form.valorMercadoria)
    const percentualSeguro = numero(form.percentualSeguro)
    const seguroMinimo = numero(form.seguroMinimo)
    const seguroManual = numero(form.seguroManual)

    const seguroAutomatico =
      modelo === 'FEDEX_EXPORTACAO'
        ? valorMercadoria * 0.013
        : Math.max(valorMercadoria * (percentualSeguro / 100), seguroMinimo)

    const seguro = form.semSeguro
      ? 0
      : form.usarSeguroManual
        ? seguroManual
        : seguroAutomatico

    const frete = numero(form.frete)
    const sobretaxa = numero(form.sobretaxa)
    const areaRemota = numero(form.areaRemota)
    const dta = numero(form.dta)
    const deliveryDocFee = numero(form.deliveryDocFee)
    const dimensaoExcedente = numero(form.dimensaoExcedente)
    const pesoExcedente = numero(form.pesoExcedente)
    const volumeExcedente = numero(form.volumeExcedente)
    const emissaoDue = numero(form.emissaoDue)
    const impostosDestino = numero(form.impostosDestino)

    const totalDhl =
      frete +
      sobretaxa +
      seguro +
      areaRemota +
      dta +
      deliveryDocFee +
      dimensaoExcedente +
      pesoExcedente

    const totalFedex =
      frete +
      sobretaxa +
      seguro +
      emissaoDue +
      areaRemota +
      volumeExcedente +
      pesoExcedente +
      impostosDestino

    return {
      seguro,
      frete,
      sobretaxa,
      areaRemota,
      dta,
      deliveryDocFee,
      dimensaoExcedente,
      pesoExcedente,
      volumeExcedente,
      emissaoDue,
      impostosDestino,
      total: modelo === 'DHL_IMPORTACAO_FORMAL' ? totalDhl : totalFedex,
    }
  }, [form, modelo])

  const dadosEmissorSalvos: any = objetoSeguro(cotacao?.dados_emissor)
  const formSalvo: any = objetoSeguro(dadosEmissorSalvos?.form)

  const itensEnvioSalvos = Array.isArray(dadosEmissorSalvos?.itensEnvio)
    ? dadosEmissorSalvos.itensEnvio
        .map((item: any) => ({
          nome: String(item?.descricao || item?.servico || item?.nome || '').trim(),
          moeda: String(item?.moeda || formSalvo?.moeda || cotacao?.moeda || 'USD').toUpperCase(),
          valor: numero(item?.valor),
          observacao: String(item?.observacao || '').trim(),
        }))
        .filter((item: any) => item.nome && item.valor !== 0)
    : []

  const itensAgenteSalvos = Array.isArray(dadosEmissorSalvos?.itensAgente)
    ? dadosEmissorSalvos.itensAgente
        .filter((item: any) => item?.usar)
        .map((item: any) => ({
          nome: String(item?.servico || item?.descricao || item?.nome || '').trim(),
          moeda: String(item?.moeda || formSalvo?.moeda || cotacao?.moeda || 'USD').toUpperCase(),
          valor: numero(item?.valor),
          observacao: String(item?.observacao || '').trim(),
        }))
        .filter((item: any) => item.nome && item.valor !== 0)
    : []

  const modeloSalvoTexto = String(dadosEmissorSalvos?.modelo || '').toUpperCase()

  const itensSalvos: Array<{
    nome: string
    moeda: string
    valor: number
    observacao?: string
  }> =
    modeloSalvoTexto.includes('AGENTE') && itensAgenteSalvos.length > 0
      ? itensAgenteSalvos
      : itensEnvioSalvos.length > 0
        ? itensEnvioSalvos
        : itensAgenteSalvos


  const seguroSalvo = numero(dadosEmissorSalvos?.valores?.seguro)

  const totaisSalvos = itensSalvos.reduce<Record<string, number>>((acc, item) => {
    acc[item.moeda] = (acc[item.moeda] || 0) + item.valor
    return acc
  }, {})

  if (seguroSalvo > 0) {
    totaisSalvos.USD = (totaisSalvos.USD || 0) + seguroSalvo
  }

  const textoTotalSalvo = Object.entries(totaisSalvos)
    .filter(([, total]) => Number(total) !== 0)
    .map(([moeda, total]) => dinheiroMoeda(total, moeda))
    .join(' • ')

  const temDadosComerciaisSalvos =
    Object.keys(formSalvo).length > 0 &&
    (
      itensSalvos.length > 0 ||
      seguroSalvo > 0 ||
      numero(dadosEmissorSalvos?.valores?.total) > 0
    )

  if (temDadosComerciaisSalvos) {
    return (
      <section className="card mb-8">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.22em] text-blue-400">
              Valores salvos na cotação
            </p>
            <h2 className="mt-2 text-3xl font-black">
              Proposta comercial registrada
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Estes valores são lidos diretamente do registro salvo da cotação e serão usados na conversão para embarque.
            </p>
          </div>

          <div className="rounded-2xl border border-green-600/60 bg-green-600/10 p-4 text-right">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">
              Total all in
            </p>
            <p className="mt-1 text-2xl font-black text-green-400">
              {textoTotalSalvo ||
                dinheiroMoeda(
                  dadosEmissorSalvos?.valores?.total || 0,
                  formSalvo?.moeda || cotacao?.moeda || 'USD'
                )}
            </p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <ResumoCotacao
            titulo="Modelo"
            valor={String(dadosEmissorSalvos?.modelo || nomeModelo(modelo)).replaceAll('_', ' ')}
            detalhe="Modelo salvo"
          />
          <ResumoCotacao
            titulo="Transportadora"
            valor={formSalvo?.transportadora || '-'}
            detalhe="Selecionada na cotação"
          />
          <ResumoCotacao
            titulo="Origem"
            valor={formSalvo?.origem || cotacao?.origem || '-'}
            detalhe="Rota da proposta"
          />
          <ResumoCotacao
            titulo="Destino"
            valor={formSalvo?.destino || cotacao?.destino || '-'}
            detalhe="Rota da proposta"
          />
        </div>

        <div className="mb-6 rounded-3xl border border-blue-900 bg-[#020817] p-5">
          <h3 className="mb-4 text-xl font-black">Serviços e valores</h3>

          {itensSalvos.length === 0 && seguroSalvo <= 0 ? (
            <p className="text-slate-400">Nenhum item financeiro detalhado foi salvo.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {itensSalvos.map((item, index) => (
                <div
                  key={`${item.nome}-${index}`}
                  className="rounded-2xl border border-blue-900 bg-[#071225] p-4"
                >
                  <p className="text-xs font-black uppercase tracking-widest text-slate-500">
                    Serviço
                  </p>
                  <p className="mt-2 font-black text-white">{item.nome}</p>
                  <p className="mt-3 text-2xl font-black text-green-300">
                    {dinheiroMoeda(item.valor, item.moeda)}
                  </p>
                  {item.observacao ? (
                    <p className="mt-2 text-xs text-slate-500">{item.observacao}</p>
                  ) : null}
                </div>
              ))}

              {seguroSalvo > 0 ? (
                <div className="rounded-2xl border border-blue-900 bg-[#071225] p-4">
                  <p className="text-xs font-black uppercase tracking-widest text-slate-500">
                    Serviço
                  </p>
                  <p className="mt-2 font-black text-white">Seguro</p>
                  <p className="mt-3 text-2xl font-black text-green-300">
                    {dinheiroMoeda(seguroSalvo, 'USD')}
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <a
            href={`/admin/cotacoes/nova?editar=${cotacao.id}`}
            className="rounded-xl bg-blue-600 px-5 py-3 font-black text-white hover:bg-blue-500"
          >
            Editar cotação
          </a>

          {cotacao?.pdf_cotacao_url ? (
            <a
              href={cotacao.pdf_cotacao_url}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl bg-slate-700 px-5 py-3 font-black text-white hover:bg-slate-600"
            >
              Abrir PDF salvo
            </a>
          ) : null}
        </div>
      </section>
    )
  }

  function nomeArquivoPdf() {
    const base = referenciaHC || cotacao?.referencia_hc || cotacao?.referencia_cliente || cotacao?.id || 'cotacao-hc'
    const sufixo = modelo === 'DHL_IMPORTACAO_FORMAL' ? 'dhl-importacao-formal' : 'fedex-exportacao'

    return `${base}-${sufixo}.pdf`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .replace(/_+/g, '_')
  }

  function montarPdf() {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const LIMITE_CONTEUDO = 268
    const Y_INICIAL_NOVA_PAGINA = 20
    const Y_RODAPE = 286
    const ALTURA_LINHA_INFO = 5

    let y = 12
    let rodapeInseridoNaPaginaAtual = false

    function adicionarPaginaConteudo() {
      inserirRodapePdf()
      doc.addPage()
      y = Y_INICIAL_NOVA_PAGINA
      rodapeInseridoNaPaginaAtual = false
    }

    function novaPagina(altura = 8) {
      if (y + altura > LIMITE_CONTEUDO) {
        adicionarPaginaConteudo()
      }
    }

    function secao(titulo: string) {
      novaPagina(14)
      doc.setFillColor(7, 18, 37)
      doc.rect(14, y, 182, 9, 'F')
      doc.setTextColor(255, 255, 255)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10)
      doc.text(titulo, 17, y + 6)
      y += 13
    }

    function info(label: string, valor: any) {
      const linhas = doc.splitTextToSize(String(valor || '-'), 120) as string[]
      let indiceLinha = 0
      let continuacao = false

      while (indiceLinha < linhas.length) {
        novaPagina(8)

        const linhasQueCabem = Math.max(
          1,
          Math.floor((LIMITE_CONTEUDO - y) / ALTURA_LINHA_INFO) + 1
        )
        const trecho = linhas.slice(indiceLinha, indiceLinha + linhasQueCabem)

        doc.setTextColor(71, 85, 105)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.text(continuacao ? `${label} (cont.)` : label, 14, y)

        doc.setTextColor(15, 23, 42)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.text(trecho, 68, y)

        y += Math.max(6, trecho.length * ALTURA_LINHA_INFO)
        indiceLinha += trecho.length

        if (indiceLinha < linhas.length) {
          adicionarPaginaConteudo()
          continuacao = true
        }
      }
    }

    function inserirRodapePdf() {
      if (rodapeInseridoNaPaginaAtual) return

      doc.setTextColor(100, 116, 139)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.text(
        'Cotação sujeita à confirmação de peso, dimensões, documentos, disponibilidade de rota e regras da transportadora.',
        14,
        Y_RODAPE
      )
      doc.text('HC Consultoria - portal.hcbhz.com', 196, Y_RODAPE, { align: 'right' })

      rodapeInseridoNaPaginaAtual = true
    }

    // Tópicos em largura integral, com recuo curto e quebra de página.
    function topicoPdf(texto: string) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      const linhas = doc.splitTextToSize(texto, 174) as string[]
      if (!linhas.length) return
      novaPagina(6)
      for (let i = 0; i < linhas.length; i++) {
        novaPagina(5)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(15, 23, 42)
        if (i === 0) doc.text('•', 15, y)
        doc.text(linhas[i], 19, y)
        y += 4.2
      }
      y += 1.5
    }

    function valor(label: string, numeroValor: any) {
      novaPagina(7)
      doc.setTextColor(15, 23, 42)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.text(label, 118, y)

      doc.setFont('helvetica', 'bold')
      doc.text(dinheiro(numeroValor), 190, y, { align: 'right' })
      y += 6
    }

    doc.setFillColor(2, 8, 23)
    doc.rect(0, 0, 210, 28, 'F')

    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.text('HC CONSULTORIA', 14, 13)

    doc.setFontSize(10)
    doc.text('COTAÇÃO COMERCIAL', 14, 21)

    doc.setFontSize(12)
    doc.text(nomeModelo(modelo).toUpperCase(), 196, 15, { align: 'right' })
    doc.setFontSize(9)
    doc.text(new Date().toLocaleDateString('pt-BR'), 196, 22, { align: 'right' })

    y = 38

    secao('DADOS DA COTAÇÃO')
    info('Referência HC', referenciaHC || cotacao?.referencia_hc || '-')
    info('Empresa solicitante', form.cliente || '-')
    info('Solicitante / responsável', form.contato || '-')
    info('E-mail do cliente', cotacao?.solicitante_email || '-')
    info('Origem', form.origem || '-')
    info('Destino', form.destino || '-')
    info('AOD / Formalização', form.aod || '-')
    info('Trânsito estimado', form.transito || '-')
    info('Validade', form.validade || '-')

    secao('PESOS E VOLUMES')
    info('Quantidade de volumes', resumoPesos.volumesTotal || '-')
    info('Peso bruto', kg(resumoPesos.pesoBruto))
    info('Peso dimensional', kg(resumoPesos.pesoDimensional))
    info('Peso taxado', kg(resumoPesos.pesoTaxado))

    if (volumes.length > 0) {
      novaPagina(14)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(15, 23, 42)
      doc.setFontSize(8)
      doc.text('Qtd', 14, y)
      doc.text('Comp.', 30, y)
      doc.text('Larg.', 50, y)
      doc.text('Alt.', 70, y)
      doc.text('Peso real', 90, y)
      doc.text('Peso dim.', 120, y)
      doc.text('Maior peso', 150, y)
      y += 5
      doc.line(14, y, 196, y)
      y += 5

      volumes.forEach((volume: VolumeCalculado) => {
        novaPagina(7)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.text(String(volume.quantidade), 14, y)
        doc.text(`${volume.comprimento} cm`, 30, y)
        doc.text(`${volume.largura} cm`, 50, y)
        doc.text(`${volume.altura} cm`, 70, y)
        doc.text(kg(volume.pesoRealUnitario), 90, y)
        doc.text(kg(volume.pesoDimensionalUnitario), 120, y)
        doc.text(kg(volume.maiorPesoUnitario), 150, y)
        y += 6
      })
    }

    secao('VALORES DO ENVIO')
    info(
      'Valor mercadoria',
      `${form.moedaMercadoria || 'USD'} ${numero(form.valorMercadoria).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    )

    valor('Frete', valores.frete)
    valor('Sobretaxa emergencial', valores.sobretaxa)
    valor('Seguro', valores.seguro)

    if (modelo === 'DHL_IMPORTACAO_FORMAL') {
      valor('Área remota', valores.areaRemota)
      valor('DTA', valores.dta)
      valor('Delivery doc fee', valores.deliveryDocFee)
      valor('Dimensão excedente', valores.dimensaoExcedente)
      valor('Peso excedente', valores.pesoExcedente)
    } else {
      valor('Emissão de DUE', valores.emissaoDue)
      valor('Área remota', valores.areaRemota)
      valor('Volume excedente', valores.volumeExcedente)
      valor('Peso excedente', valores.pesoExcedente)
      valor('Impostos no destino', valores.impostosDestino)
    }

    novaPagina(16)
    doc.setFillColor(219, 234, 254)
    doc.rect(114, y, 82, 12, 'F')
    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text('TOTAL ALL IN USD', 118, y + 8)
    doc.text(dinheiro(valores.total), 192, y + 8, { align: 'right' })
    y += 18

    secao('MERCADORIA E OBSERVAÇÕES')
    info('Descrição', form.descricaoMercadoria || '-')
    info('Observações comerciais', form.observacoesComerciais || cotacao?.observacoes || '-')

    if (cotacaoDhl) {
      const linhasDhl = normalizarObservacoesDhl(form.observacoesDhl).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean)
      secao('OBSERVAÇÕES - TARIFAS ADICIONAIS DHL')
      for (const linha of linhasDhl) {
        topicoPdf(linha)
      }
    }

    if (cotacaoFedex) {
      const linhasFedex = normalizarObservacoesFedex(form.observacoesFedex).split(/\r?\n/).map(linha => linha.trim()).filter(Boolean)
      secao('OBSERVAÇÕES - TARIFAS ADICIONAIS FEDEX')
      for (const linha of linhasFedex) topicoPdf(linha)
    }

    inserirRodapePdf()

    return doc
  }

  function baixarPdf() {
    montarPdf().save(nomeArquivoPdf())
  }

  function itensEnvioAtual() {
    const itens = [
      { descricao: 'Frete Internacional', valor: valores.frete },
      { descricao: 'Sobretaxa emergencial', valor: valores.sobretaxa },
      { descricao: 'Área remota', valor: valores.areaRemota },
      { descricao: 'Peso excedente', valor: valores.pesoExcedente },
      { descricao: 'DTA', valor: valores.dta },
      { descricao: 'Delivery doc fee', valor: valores.deliveryDocFee },
      { descricao: 'Dimensão excedente', valor: valores.dimensaoExcedente },
      { descricao: 'Volume excedente', valor: valores.volumeExcedente },
      { descricao: 'Emissão de DUE', valor: valores.emissaoDue },
      { descricao: 'Impostos no destino', valor: valores.impostosDestino },
    ]

    return itens
      .filter((item) => numero(item.valor) !== 0)
      .map((item, index) => ({
        id: `detalhe-cotacao-${cotacao?.id || 'novo'}-${index}`,
        descricao: item.descricao,
        moeda: 'USD',
        valor: String(item.valor),
        observacao: '',
      }))
  }

  async function salvarPdf(enviarEmail: boolean) {
    if (!cotacao?.id) return

    setGerando(true)

    try {
      const doc = montarPdf()
      const blob = doc.output('blob') as Blob
      const arquivo = new File([blob], nomeArquivoPdf(), { type: 'application/pdf' })
      const nomeStorage = `${cotacao.id}-${Date.now()}-${arquivo.name}`

      const { error: erroUpload } = await supabase.storage
        .from('cotacoes')
        .upload(nomeStorage, arquivo, {
          upsert: true,
          contentType: 'application/pdf',
        })

      if (erroUpload) {
        console.log(erroUpload)
        alert('Erro ao salvar PDF gerado.')
        setGerando(false)
        return
      }

      const { data: publicUrl } = supabase.storage
        .from('cotacoes')
        .getPublicUrl(nomeStorage)

      const dadosEmissorAtuais: any = objetoSeguro(cotacao?.dados_emissor)

      const { data: cotacaoAtualizada, error: erroUpdate } = await supabase
        .from('cotacoes')
        .update({
          pdf_cotacao_url: publicUrl.publicUrl,
          pdf_nome: arquivo.name,
          referencia_hc: referenciaHC || cotacao.referencia_hc || null,
          peso_real: resumoPesos.pesoBruto || cotacao.peso_real || cotacao.peso || null,
          peso_taxado: resumoPesos.pesoTaxado || cotacao.peso_taxado || cotacao.peso || null,
          status: 'COTAÇÃO DISPONÍVEL',
          dados_emissor: {
            ...dadosEmissorAtuais,
            modelo,
            form: {
              ...objetoSeguro(dadosEmissorAtuais?.form),
              empresa_solicitante: form.cliente || null,
              solicitante_nome: form.contato || null,
              responsavel_solicitante: form.contato || null,
              referencia_hc: referenciaHC || cotacao.referencia_hc || null,
              referencia_cliente: cotacao.referencia_cliente || null,
              servico: cotacao.servico || cotacao.tipo_operacao || null,
              transportadora: modelo === 'FEDEX_EXPORTACAO' ? 'FedEx' : 'DHL',
              origem: form.origem || null,
              destino: form.destino || null,
              aod: form.aod || null,
              transito: form.transito || null,
              validade: form.validade || null,
              moeda: form.moedaMercadoria || cotacao.moeda || 'USD',
              valor_mercadoria: form.valorMercadoria || null,
              percentualSeguro: form.percentualSeguro,
              seguroMinimo: form.seguroMinimo,
              usarSeguroManual: form.usarSeguroManual,
              seguroManual: form.seguroManual,
              semSeguro: form.semSeguro,
              frete: form.frete,
              sobretaxa: form.sobretaxa,
              areaRemota: form.areaRemota,
              dta: form.dta,
              deliveryDocFee: form.deliveryDocFee,
              dimensaoExcedente: form.dimensaoExcedente,
              pesoExcedente: form.pesoExcedente,
              volumeExcedente: form.volumeExcedente,
              emissaoDue: form.emissaoDue,
              impostosDestino: form.impostosDestino,
              descricao_mercadoria: form.descricaoMercadoria || null,
              observacoes: form.observacoesComerciais || null,
              observacoesDhl: form.observacoesDhl,
              observacoesFedex: form.observacoesFedex,
            },
            volumes: Array.isArray(cotacao.volumes) ? cotacao.volumes : [],
            itensEnvio: itensEnvioAtual(),
            resumo: {
              quantidadeVolumes: resumoPesos.volumesTotal,
              pesoReal: resumoPesos.pesoBruto,
              pesoDimensional: resumoPesos.pesoDimensional,
              pesoTaxado: resumoPesos.pesoTaxado,
            },
            valores,
            atualizado_em: new Date().toISOString(),
          },
        })
        .eq('id', cotacao.id)
        .select()
        .single()

      if (erroUpdate) {
        console.log(erroUpdate)
        alert('PDF salvo, mas houve erro ao atualizar a cotação.')
        setGerando(false)
        return
      }

      if (enviarEmail) {
        await enviarEmailCotacao(cotacaoAtualizada)
      }

      await onPdfSalvo()
      alert(enviarEmail ? 'PDF gerado, salvo e enviado ao cliente.' : 'PDF gerado e salvo na cotação.')
    } catch (error) {
      console.log(error)
      alert('Erro ao gerar PDF da cotação.')
    } finally {
      setGerando(false)
    }
  }

  return (
    <section className="card mb-8">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.22em] text-blue-400">
            Emissor de Cotação HC
          </p>

          <h2 className="mt-2 text-3xl font-black">
            Gerar resposta em PDF
          </h2>

          <p className="mt-1 text-sm text-slate-400">
            Escolha o modelo DHL ou FedEx, calcule peso dimensional e gere o PDF da resposta.
          </p>
        </div>

        <div className="rounded-2xl border border-blue-900 bg-[#020817] p-4 text-right">
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">
            Total all in
          </p>
          <p className="mt-1 text-3xl font-black text-green-400">
            {dinheiro(valores.total)}
          </p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-4">
        <ResumoCotacao titulo="Volumes" valor={resumoPesos.volumesTotal || '-'} detalhe="Informados pelo cliente" />
        <ResumoCotacao titulo="Peso bruto" valor={kg(resumoPesos.pesoBruto)} detalhe="Arredondado 0,5 kg" />
        <ResumoCotacao titulo="Peso dimensional" valor={kg(resumoPesos.pesoDimensional)} detalhe="C x L x A / 5000" />
        <ResumoCotacao titulo="Peso taxado" valor={kg(resumoPesos.pesoTaxado)} detalhe="Maior peso" />
      </div>

      <div className="mb-6 rounded-3xl border border-blue-900 bg-[#020817] p-5">
        <h3 className="mb-4 text-xl font-black">Modelo e dados da cotação</h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-black uppercase tracking-widest text-slate-400">
              Modelo
            </span>

            <select
              value={modelo}
              onChange={(e) => setModelo(e.target.value as ModeloCotacao)}
              className="w-full rounded-xl border border-blue-900 bg-[#071225] px-4 py-3 font-bold text-white outline-none"
            >
              <option value="DHL_IMPORTACAO_FORMAL">DHL - Importação Formal</option>
              <option value="FEDEX_EXPORTACAO">FedEx - Exportação</option>
            </select>
          </label>

          <CampoCotacao label="Cliente" value={form.cliente} onChange={(v) => atualizar('cliente', v)} />
          <CampoCotacao label="Contato / e-mail" value={form.contato} onChange={(v) => atualizar('contato', v)} />
          <CampoCotacao label="Origem" value={form.origem} onChange={(v) => atualizar('origem', v)} />
          <CampoCotacao label="Destino" value={form.destino} onChange={(v) => atualizar('destino', v)} />
          <CampoCotacao label="AOD / Formalização" value={form.aod} onChange={(v) => atualizar('aod', v)} />
          <CampoCotacao label="Trânsito estimado" value={form.transito} onChange={(v) => atualizar('transito', v)} />
          <CampoCotacao label="Validade" value={form.validade} onChange={(v) => atualizar('validade', v)} />
        </div>
      </div>

      <div className="mb-6 rounded-3xl border border-blue-900 bg-[#020817] p-5">
        <h3 className="mb-4 text-xl font-black">Seguro da carga</h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <CampoCotacao label="Moeda mercadoria" value={form.moedaMercadoria} onChange={(v) => atualizar('moedaMercadoria', v)} />
          <CampoCotacao label="Valor mercadoria" type="money" value={form.valorMercadoria} onChange={(v) => atualizar('valorMercadoria', v)} />
          <CampoCotacao label="Percentual seguro %" type="decimal" value={form.percentualSeguro} onChange={(v) => atualizar('percentualSeguro', v)} />
          <CampoCotacao label="Mínimo seguro USD" type="money" value={form.seguroMinimo} onChange={(v) => atualizar('seguroMinimo', v)} />
          <CampoCotacao label="Seguro manual USD" type="money" value={form.seguroManual} onChange={(v) => atualizar('seguroManual', v)} />

          <CheckboxCotacao label="Usar seguro manual" checked={form.usarSeguroManual} onChange={(v) => atualizar('usarSeguroManual', v)} />
          <CheckboxCotacao label="Sem seguro" checked={form.semSeguro} onChange={(v) => atualizar('semSeguro', v)} />
          <ResumoCotacao titulo="Seguro final" valor={dinheiro(valores.seguro)} detalhe="Calculado/editável" />
        </div>
      </div>

      <div className="mb-6 rounded-3xl border border-blue-900 bg-[#020817] p-5">
        <h3 className="mb-4 text-xl font-black">Valores do envio</h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <CampoCotacao label="Frete USD" type="money" value={form.frete} onChange={(v) => atualizar('frete', v)} />
          <CampoCotacao label="Sobretaxa emergencial USD" type="money" value={form.sobretaxa} onChange={(v) => atualizar('sobretaxa', v)} />
          <CampoCotacao label="Área remota USD" type="money" value={form.areaRemota} onChange={(v) => atualizar('areaRemota', v)} />
          <CampoCotacao label="Peso excedente USD" type="money" value={form.pesoExcedente} onChange={(v) => atualizar('pesoExcedente', v)} />

          {modelo === 'DHL_IMPORTACAO_FORMAL' ? (
            <>
              <CampoCotacao label="DTA USD" type="money" value={form.dta} onChange={(v) => atualizar('dta', v)} />
              <CampoCotacao label="Delivery doc fee USD" type="money" value={form.deliveryDocFee} onChange={(v) => atualizar('deliveryDocFee', v)} />
              <CampoCotacao label="Dimensão excedente USD" type="money" value={form.dimensaoExcedente} onChange={(v) => atualizar('dimensaoExcedente', v)} />
            </>
          ) : (
            <>
              <CampoCotacao label="Emissão de DUE USD" type="money" value={form.emissaoDue} onChange={(v) => atualizar('emissaoDue', v)} />
              <CampoCotacao label="Volume excedente USD" type="money" value={form.volumeExcedente} onChange={(v) => atualizar('volumeExcedente', v)} />
              <CampoCotacao label="Impostos no destino USD" type="money" value={form.impostosDestino} onChange={(v) => atualizar('impostosDestino', v)} />
            </>
          )}
        </div>
      </div>

      <div className="mb-6 rounded-3xl border border-blue-900 bg-[#020817] p-5">
        <h3 className="mb-4 text-xl font-black">Observações no PDF</h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CampoTextoCotacao label="Descrição da mercadoria" value={form.descricaoMercadoria} onChange={(v) => atualizar('descricaoMercadoria', v)} />
          <CampoTextoCotacao label="Observações comerciais" value={form.observacoesComerciais} onChange={(v) => atualizar('observacoesComerciais', v)} />
        </div>
            {cotacaoFedex && (
              <div className="mt-4 rounded-2xl border border-purple-500/50 bg-purple-950/20 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-purple-200">Observações - Tarifas adicionais FedEx</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="rounded-lg border border-purple-700 px-3 py-1 text-xs font-bold text-purple-200" onClick={() => atualizar('observacoesFedex', OBSERVACOES_FEDEX_2026)}>Carregar padrão 2026</button>
                    <button type="button" className="rounded-lg border border-purple-700 px-3 py-1 text-xs font-bold text-purple-200" onClick={() => atualizar('observacoesFedex', OBSERVACOES_FEDEX_2027)}>Carregar padrão 2027</button>
                  </div>
                </div>
                <textarea aria-label="Observações - Tarifas adicionais FedEx" value={form.observacoesFedex} onChange={e => atualizar('observacoesFedex', e.target.value)} className="min-h-[260px] w-full rounded-lg border border-purple-800 bg-slate-950 p-3 text-sm text-slate-200" />
                <p className="mt-2 text-xs text-slate-400">Selecione o ano conforme a coleta prevista. O padrão inicial segue a data atual (2027 a partir de 04/01). Os botões substituem o texto; edite os valores e condições antes de gerar o PDF. Não altera o total ALL IN. Campo vazio utiliza o padrão vigente.</p>
              </div>
            )}
            {cotacaoDhl && (
              <div className="mt-4 rounded-2xl border border-amber-500/50 bg-amber-950/20 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-amber-200">Observações - Tarifas adicionais DHL</p>
                  <button type="button" className="rounded-lg border border-amber-700 px-3 py-1 text-xs font-bold text-amber-200" onClick={() => atualizar('observacoesDhl', OBSERVACOES_DHL_PADRAO)}>Restaurar texto padrão</button>
                </div>
                <textarea aria-label="Observações - Tarifas adicionais DHL" value={form.observacoesDhl} onChange={e => atualizar('observacoesDhl', e.target.value)} className="min-h-[220px] w-full rounded-lg border border-amber-800 bg-slate-950 p-3 text-sm text-slate-200" />
                <p className="mt-2 text-xs text-slate-400">Editável por cotação. Aparece no PDF e não altera o total do frete. Se o campo ficar vazio, o PDF utilizará o texto padrão.</p>
              </div>
            )}

      </div>

      <div className="flex flex-wrap gap-4">
        <button type="button" onClick={baixarPdf} className="rounded-xl bg-slate-700 px-5 py-3 font-bold hover:bg-slate-600">
          Baixar prévia PDF
        </button>

        <button
          type="button"
          onClick={() => salvarPdf(false)}
          disabled={gerando}
          className="rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500 disabled:opacity-60"
        >
          {gerando ? 'Gerando PDF...' : 'Salvar PDF na cotação'}
        </button>

        <button
          type="button"
          onClick={() => salvarPdf(true)}
          disabled={gerando}
          className="rounded-xl bg-green-700 px-5 py-3 font-bold hover:bg-green-600 disabled:opacity-60"
        >
          {gerando ? 'Enviando...' : 'Salvar PDF e enviar ao cliente'}
        </button>
      </div>
    </section>
  )
}

function CampoCotacao({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (valor: string) => void
  type?: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-black uppercase tracking-widest text-slate-400">{label}</span>
      <input
        type={type === 'money' || type === 'decimal' ? 'text' : type}
        inputMode={type === 'money' || type === 'decimal' ? 'decimal' : undefined}
        step={type === 'number' ? '0.01' : undefined}
        value={
          type === 'money'
            ? formatarEntradaValorBR(value)
            : type === 'decimal'
              ? formatarEntradaTaxaBR(value)
              : value || ''
        }
        onChange={(e) =>
          onChange(
            type === 'money'
              ? formatarEntradaValorBR(e.target.value)
              : type === 'decimal'
                ? formatarEntradaTaxaBR(e.target.value)
                : e.target.value
          )
        }
        className="w-full rounded-xl border border-blue-900 bg-[#071225] px-4 py-3 font-bold text-white outline-none focus:border-blue-500"
      />
    </label>
  )
}

function CampoTextoCotacao({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (valor: string) => void
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-black uppercase tracking-widest text-slate-400">{label}</span>
      <textarea
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[110px] w-full rounded-xl border border-blue-900 bg-[#071225] px-4 py-3 font-bold text-white outline-none focus:border-blue-500"
      />
    </label>
  )
}

function CheckboxCotacao({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (valor: boolean) => void
}) {
  return (
    <label className="flex min-h-[76px] items-center gap-3 rounded-xl border border-blue-900 bg-[#071225] px-4 py-3">
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5" />
      <span className="text-sm font-black text-white">{label}</span>
    </label>
  )
}

function ResumoCotacao({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string
  valor: any
  detalhe: string
}) {
  return (
    <div className="rounded-2xl border border-blue-900 bg-[#071225] p-4">
      <p className="text-xs font-black uppercase tracking-widest text-slate-500">{titulo}</p>
      <p className="mt-2 text-2xl font-black text-white">{valor}</p>
      <p className="mt-1 text-xs font-bold text-slate-500">{detalhe}</p>
    </div>
  )
}
