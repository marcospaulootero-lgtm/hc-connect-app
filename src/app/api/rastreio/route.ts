import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

const supabase = createClient(supabaseUrl, supabaseServiceKey)

const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

type TransportadoraRastreio = 'DHL' | 'FEDEX'

type IdentificacaoRastreio = {
  transportadora: TransportadoraRastreio | ''
  awb: string
  aviso: string
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : ''

    if (!token) {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
    }

    // O botão administrativo usa o access token do usuário.
    // O rastreio automático usa o CRON_SECRET. Ambos entram no MESMO motor abaixo.
    const cronSecret = process.env.CRON_SECRET
    const chamadaAutomatica = Boolean(cronSecret && token === cronSecret)

    if (!chamadaAutomatica) {
      const {
        data: { user },
        error: erroAuth,
      } = await supabaseAuth.auth.getUser(token)

      if (erroAuth || !user?.id) {
        return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
      }

      const { data: perfil, error: erroPerfil } = await supabase
        .from('perfis')
        .select('tipo_acesso, ativo')
        .eq('id', user.id)
        .maybeSingle()

      if (
        erroPerfil ||
        !perfil ||
        perfil.ativo === false ||
        String(perfil.tipo_acesso || '').toLowerCase() !== 'admin'
      ) {
        return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
      }
    }

    const body = await req.json()
    const embarqueId = body.embarque_id

    if (!embarqueId) {
      return NextResponse.json({ error: 'Informe o ID do embarque.' }, { status: 400 })
    }

    const { data: embarque, error: erroEmbarque } = await supabase
      .from('embarques')
      .select('*')
      .eq('id', embarqueId)
      .single()

    if (erroEmbarque || !embarque) {
      return NextResponse.json({ error: 'Embarque não encontrado.' }, { status: 404 })
    }

    const identificacao = identificarTransportadoraRastreio(
      embarque.transportadora,
      embarque.awb
    )

    if (!identificacao.awb) {
      return NextResponse.json({ error: 'Este embarque não possui AWB válido.' }, { status: 400 })
    }

    if (identificacao.transportadora === 'DHL') {
      return await rastrearDHL(embarque, identificacao.awb, identificacao.aviso)
    }

    if (identificacao.transportadora === 'FEDEX') {
      return await rastrearFedEx(embarque, identificacao.awb, identificacao.aviso)
    }

    return NextResponse.json(
      {
        error: 'Transportadora não suportada para rastreio automático.',
        detalhes:
          'Cadastre a transportadora como DHL ou FedEx. Se deixar vazio, o sistema tenta identificar por 10 dígitos para DHL ou 12 dígitos para FedEx.',
      },
      { status: 400 }
    )
  } catch (error: any) {
    console.log('ERRO GERAL RASTREIO:', error)

    return NextResponse.json(
      {
        error: 'Erro interno ao atualizar rastreio.',
        detalhes: error?.message || String(error),
      },
      { status: 500 }
    )
  }
}

function dataColetaPelaTimelineSalva(eventos: any[]) {
  const texto = (evento: any) => removerAcentos(String(evento?.status || '') + ' ' + String(evento?.descricao || ''))
  const validos = eventos.filter((evento: any) => evento?.data_evento && !ehEntregue(texto(evento)))
  const coleta = validos
    .filter((evento: any) => ehColetado(texto(evento)))
    .sort((a: any, b: any) => new Date(a.data_evento).getTime() - new Date(b.data_evento).getTime())[0]
  if (coleta) return coleta.data_evento
  const fisico = validos
    .filter((evento: any) => ehMovimentoFisicoConfirmado(texto(evento)))
    .sort((a: any, b: any) => new Date(a.data_evento).getTime() - new Date(b.data_evento).getTime())[0]
  return fisico?.data_evento || null
}

async function rastrearDhlPelaTimelineSalva(
  embarque: any,
  awb: string,
  avisoValidacao = ''
) {
  /*
    Nao consulta a DHL.

    Usa somente a timeline da transportadora
    ja armazenada em rastreios_embarques.
  */

  const {
    data: eventosSalvos,
    error: erroTimeline,
  } = await supabase
    .from('rastreios_embarques')
    .select(
      'id, awb, transportadora, status, descricao, localizacao, data_evento'
    )
    .eq(
      'embarque_id',
      embarque.id
    )

  if (erroTimeline) {
    console.log(
      'ERRO AO LER TIMELINE DHL SALVA:',
      erroTimeline
    )

    return null
  }

  const eventos =
    Array.isArray(eventosSalvos)
      ? eventosSalvos
          .filter((evento: any) => {
            const transportadora =
              removerAcentos(
                String(
                  evento?.transportadora || ''
                )
              ).toUpperCase()

            return (
              !transportadora ||
              transportadora.includes('DHL')
            )
          })
          .sort((a: any, b: any) => {
            const dataA =
              new Date(
                a?.data_evento || 0
              ).getTime()

            const dataB =
              new Date(
                b?.data_evento || 0
              ).getTime()

            return dataB - dataA
          })
      : []

  if (eventos.length === 0) {
    console.log(
      'DHL FALLBACK: nenhuma timeline salva para',
      awb
    )

    return null
  }

  function textoDoEvento(evento: any) {
    return (
      String(evento?.status || '') +
      ' | ' +
      String(evento?.descricao || '')
    )
  }

  /*
    Entregue e terminal.

    Mesmo se o campo status estiver errado,
    a descricao pode provar a entrega.

    Exemplo real:
      status = Aguardando coleta
      descricao = Envio entregue
  */
  const eventoEntrega =
    eventos.find((evento: any) => {
      return (
        normalizarStatus(
          textoDoEvento(evento)
        ) === 'Entregue'
      )
    })

  const eventoEscolhido =
    eventoEntrega ||
    eventos[0]

  if (!eventoEscolhido) {
    return null
  }

  const textoEvento =
    textoDoEvento(
      eventoEscolhido
    )

  const statusInferido =
    normalizarStatusPelaDescricao(
      eventoEscolhido?.descricao,
      'DHL'
    ) ||
    normalizarStatus(
      String(
        eventoEscolhido?.status ||
        textoEvento
      )
    )

  /*
    Corrige tambem o evento contraditorio
    ja salvo na timeline.
  */
  if (
    eventoEscolhido?.id &&
    String(
      eventoEscolhido?.status || ''
    ) !== statusInferido
  ) {
    const {
      error: erroCorrigirEvento,
    } = await supabase
      .from('rastreios_embarques')
      .update({
        status: statusInferido,
      })
      .eq(
        'id',
        eventoEscolhido.id
      )

    if (erroCorrigirEvento) {
      console.log(
        'AVISO AO CORRIGIR EVENTO DA TIMELINE:',
        erroCorrigirEvento
      )
    }
  }

  /*
    Passa pelo mesmo salvamento normal.
    Assim embarques, datas e timeline
    continuam seguindo as regras existentes.
  */
  const statusNormalizado =
    await salvarRastreio({
      embarque,
      awb,
      transportadora: 'DHL',

      status:
        textoEvento,

      descricao:
        eventoEscolhido?.descricao ||
        eventoEscolhido?.status ||
        'Evento recuperado da timeline DHL salva',

      local:
        eventoEscolhido?.localizacao ||
        null,

      dataEvento:
        eventoEscolhido?.data_evento ||
        new Date().toISOString(),

      // HC_FALLBACK_COLETA_TIMELINE_V1: sem data gravada, usa o primeiro evento físico salvo
      // (coleta/partida/processado), nunca o de entrega.
      dataColeta:
        embarque?.data_coleta ||
        embarque?.data_envio ||
        dataColetaPelaTimelineSalva(eventos) ||
        null,

      avisoValidacao:
        [
          avisoValidacao,
          'DHL limitada. Status recuperado da timeline salva no HC Connect.',
        ]
          .filter(Boolean)
          .join(' '),
    })

  console.log(
    'DHL FALLBACK TIMELINE SALVA:',
    {
      awb,
      statusNormalizado,
      eventosEncontrados:
        eventos.length,
      entregaEncontrada:
        Boolean(eventoEntrega),
      dataEvento:
        eventoEscolhido?.data_evento ||
        null,
    }
  )

  return NextResponse.json({
    sucesso: true,
    transportadora: 'DHL',
    awb,
    status: statusNormalizado,

    descricao:
      eventoEscolhido?.descricao ||
      eventoEscolhido?.status ||
      'Timeline DHL salva',

    local:
      eventoEscolhido?.localizacao ||
      null,

    data_evento:
      eventoEscolhido?.data_evento ||
      null,

    fallback_timeline: true,
    origem_status:
      'TIMELINE_DHL_SALVA',

    aviso:
      'A DHL limitou novas consultas. O HC Connect utilizou a timeline DHL ja armazenada.',
  })
}
async function rastrearDHL(embarque: any, awb: string, avisoValidacao = '') {
  const dhlApiKey = process.env.DHL_API_KEY

  if (!dhlApiKey) {
    return NextResponse.json({ error: 'DHL_API_KEY não configurada na Vercel.' }, { status: 400 })
  }

  const url = `https://api-eu.dhl.com/track/shipments?trackingNumber=${encodeURIComponent(awb)}`

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'DHL-API-Key': dhlApiKey,
      Accept: 'application/json',
    },
    cache: 'no-store',
  })

  const corpoRespostaDhl =
    await response.text()

  let data: any = {}

  try {
    data = corpoRespostaDhl
      ? JSON.parse(corpoRespostaDhl)
      : {}
  } catch {
    data = {
      raw: corpoRespostaDhl,
    }
  }

  if (!response.ok) {
    const textoErroDhl =
      removerAcentos(
        String(response.status) +
        ' ' +
        corpoRespostaDhl +
        ' ' +
        JSON.stringify(data || {})
      ).toLowerCase()

    const bloqueioTemporarioDhl =
      response.status === 429 ||
      textoErroDhl.includes(
        'too many requests'
      ) ||
      textoErroDhl.includes(
        'rate limit'
      ) ||
      textoErroDhl.includes(
        'request limit'
      ) ||
      textoErroDhl.includes(
        'defined time period'
      ) ||
      textoErroDhl.includes(
        'exceeded'
      ) ||
      textoErroDhl.includes(
        'excesso de requisicoes'
      )

    if (bloqueioTemporarioDhl) {
      console.log(
        'DHL LIMITADA - USANDO TIMELINE SALVA:',
        awb
      )

      const fallback =
        await rastrearDhlPelaTimelineSalva(
          embarque,
          awb,
          avisoValidacao
        )

      if (fallback) {
        return fallback
      }
    }

    return NextResponse.json(
      {
        error:
          bloqueioTemporarioDhl
            ? 'A DHL limitou novas consultas e nao existe timeline salva suficiente para determinar o status.'
            : 'Não foi possível consultar o rastreio DHL.',

        detalhes:
          corpoRespostaDhl ||
          JSON.stringify(data),
      },
      { status: response.status }
    )
  }

  const shipmentsDhl =
    Array.isArray(data?.shipments)
      ? data.shipments
      : []

  const shipment =
    selecionarShipmentDhlPorEmbarque(
      shipmentsDhl,
      embarque
    )

  if (!shipment) {
    return NextResponse.json(
      { error: 'Nenhuma remessa DHL encontrada para este AWB.', detalhes: JSON.stringify(data) },
      { status: 404 }
    )
  }

  const eventos = Array.isArray(shipment?.events) ? shipment.events : []
  const eventoAtual = eventoMaisRecenteDHL(eventos)
  const dataColeta = encontrarDataColetaDHL(eventos)

  const descricaoOriginal =
    shipment?.status?.description ||
    eventoAtual?.description ||
    shipment?.status?.status ||
    shipment?.status?.statusCode ||
    'Sem descrição'

  const descricao = traduzirDescricao(descricaoOriginal, 'DHL')

  const local =
    shipment?.status?.location?.address?.addressLocality ||
    eventoAtual?.location?.address?.addressLocality ||
    null

  const dataEvento =
    shipment?.status?.timestamp ||
    eventoAtual?.timestamp ||
    new Date().toISOString()

  /*
    Entregue é status terminal.

    Para os demais estados usamos o status ATUAL da DHL,
    evitando que eventos antigos de fiscalização/liberação
    contaminem o estado operacional atual.

    Porém, se existir uma entrega confirmada no histórico,
    ela não pode ser ignorada mesmo que o resumo atual da
    API não traga a descrição de entrega.
  */
  const eventoEntregaDhl = eventos.find((evento: any) => {
    const texto = removerAcentos(
      `${evento?.description || ''} ${evento?.status || ''} ${evento?.statusCode || ''} ${evento?.typeCode || ''}`
    )

    return ehEntregue(texto)
  })

  const entregaConfirmadaDhl =
    Boolean(eventoEntregaDhl)

  const textosStatus = [
    entregaConfirmadaDhl
      ? 'delivered'
      : null,
    shipment?.status?.description,
    shipment?.status?.status,
    shipment?.status?.statusCode,
    eventoAtual?.description,
    eventoAtual?.typeCode,
  ]

  const statusNormalizado = await salvarRastreio({
    embarque,
    awb,
    transportadora: 'DHL',
    status:
      textosStatus.filter(Boolean).join(' | ') ||
      descricao,

    descricao:
      entregaConfirmadaDhl
        ? 'Envio entregue'
        : descricao,

    local:
      entregaConfirmadaDhl
        ? eventoEntregaDhl?.location?.address?.addressLocality ||
          local
        : local,

    dataEvento:
      entregaConfirmadaDhl
        ? eventoEntregaDhl?.timestamp ||
          dataEvento
        : dataEvento,

    dataColeta,
    avisoValidacao,
  })

  return NextResponse.json({
    sucesso: true,
    transportadora: 'DHL',
    awb,
    status: statusNormalizado,

    descricao:
      entregaConfirmadaDhl
        ? 'Envio entregue'
        : descricao,

    local:
      entregaConfirmadaDhl
        ? eventoEntregaDhl?.location?.address?.addressLocality ||
          local
        : local,

    data_evento:
      entregaConfirmadaDhl
        ? eventoEntregaDhl?.timestamp ||
          dataEvento
        : dataEvento,

    data_coleta: dataColeta,
    aviso: avisoValidacao || null,
  })
}

async function rastrearFedEx(embarque: any, awb: string, avisoValidacao = '') {
  const clientId = process.env.FEDEX_CLIENT_ID
  const clientSecret = process.env.FEDEX_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      {
        error:
          'FedEx não configurada. Cadastre FEDEX_CLIENT_ID e FEDEX_CLIENT_SECRET na Vercel.',
      },
      { status: 400 }
    )
  }

  const tokenResponse = await fetch('https://apis.fedex.com/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
    cache: 'no-store',
  })

  const tokenData = await tokenResponse.json()

  if (!tokenResponse.ok) {
    return NextResponse.json(
      {
        error: 'Erro ao autenticar na FedEx.',
        detalhes: JSON.stringify(tokenData),
      },
      { status: tokenResponse.status }
    )
  }

  const accessToken = tokenData.access_token

  const trackResponse = await fetch('https://apis.fedex.com/track/v1/trackingnumbers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      includeDetailedScans: true,
      trackingInfo: [
        {
          trackingNumberInfo: {
            trackingNumber: awb,
          },
        },
      ],
    }),
    cache: 'no-store',
  })

  const data = await trackResponse.json()

  if (!trackResponse.ok) {
    return NextResponse.json(
      {
        error: 'Não foi possível consultar o rastreio FedEx.',
        detalhes: JSON.stringify(data),
      },
      { status: trackResponse.status }
    )
  }

  const resultado = data?.output?.completeTrackResults?.[0]?.trackResults?.[0]

  if (!resultado) {
    return NextResponse.json(
      {
        error: 'Nenhuma remessa FedEx encontrada para este AWB.',
        detalhes: JSON.stringify(data),
      },
      { status: 404 }
    )
  }

  const eventos = Array.isArray(resultado?.scanEvents) ? resultado.scanEvents : []
  const ultimoEvento = eventoMaisRecenteFedEx(eventos)
  const dataColeta = encontrarDataColetaFedEx(eventos)

  const descricaoOriginal =
    ultimoEvento?.eventDescription ||
    resultado?.latestStatusDetail?.description ||
    'Sem descrição'

  const descricao = traduzirDescricao(descricaoOriginal, 'FEDEX')

  const local =
    ultimoEvento?.scanLocation?.city ||
    resultado?.latestStatusDetail?.scanLocation?.city ||
    null

  const dataEvento =
    ultimoEvento?.date ||
    resultado?.dateAndTimes?.[0]?.dateTime ||
    new Date().toISOString()

  /*
    Mesma proteção terminal usada na DHL:
    eventos antigos não definem o status atual,
    exceto quando comprovam ENTREGA.
  */
  const eventoEntregaFedEx = eventos.find((evento: any) => {
    const texto = removerAcentos(
      `${evento?.eventDescription || ''} ${evento?.eventType || ''} ${evento?.derivedStatus || ''}`
    )

    return ehEntregue(texto)
  })

  const entregaConfirmadaFedEx =
    Boolean(eventoEntregaFedEx)

  const textosStatus = [
    entregaConfirmadaFedEx
      ? 'delivered'
      : null,
    resultado?.latestStatusDetail?.description,
    resultado?.latestStatusDetail?.code,
    resultado?.latestStatusDetail?.ancillaryDetails?.[0]?.reason,
    resultado?.latestStatusDetail?.ancillaryDetails?.[0]?.reasonDescription,
    resultado?.derivedStatus,
    resultado?.statusByLocale,
    ultimoEvento?.eventDescription,
    ultimoEvento?.eventType,
    ultimoEvento?.derivedStatus,
  ]

  const statusNormalizado = await salvarRastreio({
    embarque,
    awb,
    transportadora: 'FEDEX',

    status:
      textosStatus.filter(Boolean).join(' | ') ||
      descricao,

    descricao:
      entregaConfirmadaFedEx
        ? 'Envio entregue'
        : descricao,

    local:
      entregaConfirmadaFedEx
        ? eventoEntregaFedEx?.scanLocation?.city ||
          local
        : local,

    dataEvento:
      entregaConfirmadaFedEx
        ? eventoEntregaFedEx?.date ||
          dataEvento
        : dataEvento,

    dataColeta,
    avisoValidacao,
  })

  return NextResponse.json({
    sucesso: true,
    transportadora: 'FEDEX',
    awb,
    status: statusNormalizado,

    descricao:
      entregaConfirmadaFedEx
        ? 'Envio entregue'
        : descricao,

    local:
      entregaConfirmadaFedEx
        ? eventoEntregaFedEx?.scanLocation?.city ||
          local
        : local,

    data_evento:
      entregaConfirmadaFedEx
        ? eventoEntregaFedEx?.date ||
          dataEvento
        : dataEvento,

    data_coleta: dataColeta,
    aviso: avisoValidacao || null,
  })
}

function normalizarAwb(valor: any) {
  return String(valor || '').replace(/\D/g, '')
}

function timestampDhlSeguro(
  valor: any
) {
  if (!valor) {
    return null
  }

  const timestamp =
    new Date(valor).getTime()

  return Number.isFinite(timestamp)
    ? timestamp
    : null
}

function intervaloShipmentDhl(
  shipment: any
) {
  const eventos =
    Array.isArray(
      shipment?.events
    )
      ? shipment.events
      : []

  const timestamps =
    [
      shipment?.status?.timestamp,

      ...eventos.map(
        (evento: any) =>
          evento?.timestamp
      ),
    ]
      .map(timestampDhlSeguro)
      .filter(
        (
          valor
        ): valor is number =>
          typeof valor === 'number'
      )

  if (
    timestamps.length === 0
  ) {
    return {
      inicio: null,
      fim: null,
    }
  }

  return {
    inicio: Math.min(
      ...timestamps
    ),

    fim: Math.max(
      ...timestamps
    ),
  }
}

function selecionarShipmentDhlPorEmbarque(
  shipments: any[],
  embarque: any
) {
  if (
    !Array.isArray(shipments) ||
    shipments.length === 0
  ) {
    return null
  }

  if (shipments.length === 1) {
    return shipments[0]
  }

  /*
    A DHL pode reutilizar um tracking number.

    Portanto, nunca devemos assumir que
    shipments[0] pertence ao processo atual.

    Primeiro tentamos relacionar a remessa
    com a data real do embarque no HC.
  */
  const referencia =
    timestampDhlSeguro(
      embarque?.data_envio
    ) ??
    timestampDhlSeguro(
      embarque?.criado_em
    ) ??
    timestampDhlSeguro(
      embarque?.created_at
    )

  const candidatos =
    shipments.map(
      (
        shipment: any,
        indice: number
      ) => {
        const intervalo =
          intervaloShipmentDhl(
            shipment
          )

        return {
          shipment,
          indice,

          inicio:
            intervalo.inicio,

          fim:
            intervalo.fim,
        }
      }
    )

  if (referencia !== null) {
    const referenciaSegura: number =
      referencia

    function distancia(
      candidato: any
    ) {
      if (
        candidato.inicio === null ||
        candidato.fim === null
      ) {
        return Number.MAX_SAFE_INTEGER
      }

      /*
        A data do nosso embarque está dentro
        da própria timeline DHL.
      */
      if (
        referenciaSegura >= candidato.inicio &&
        referenciaSegura <= candidato.fim
      ) {
        return 0
      }

      if (
        referenciaSegura < candidato.inicio
      ) {
        return (
          candidato.inicio - referenciaSegura
        )
      }

      return (
        referenciaSegura - candidato.fim
      )
    }

    candidatos.sort(
      (a: any, b: any) => {
        const diferenca =
          distancia(a) -
          distancia(b)

        if (diferenca !== 0) {
          return diferenca
        }

        /*
          Empate:
          prefere a timeline mais recente.
        */
        return (
          (b.fim || 0) -
          (a.fim || 0)
        )
      }
    )

    const escolhido =
      candidatos[0]

    console.log(
      'DHL shipment selecionado',
      {
        awb:
          embarque?.awb ||
          null,

        quantidade_retornada:
          shipments.length,

        referencia_embarque:
          embarque?.data_envio ||
          embarque?.criado_em ||
          embarque?.created_at ||
          null,

        shipment_indice:
          escolhido?.indice,

        inicio_timeline:
          escolhido?.inicio
            ? new Date(
                escolhido.inicio
              ).toISOString()
            : null,

        fim_timeline:
          escolhido?.fim
            ? new Date(
                escolhido.fim
              ).toISOString()
            : null,
      }
    )

    return (
      escolhido?.shipment ||
      shipments[0]
    )
  }

  /*
    Em processo antigo sem data de referência,
    escolhe a remessa cuja timeline é mais recente.
  */
  candidatos.sort(
    (a: any, b: any) =>
      (b.fim || 0) -
      (a.fim || 0)
  )

  return (
    candidatos[0]
      ?.shipment ||
    shipments[0]
  )
}

function eventoMaisRecenteDHL(eventos: any[]) {
  return [...(eventos || [])]
    .filter((evento) => evento?.timestamp)
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() -
        new Date(a.timestamp).getTime()
    )[0] || eventos?.[0]
}

function eventoMaisRecenteFedEx(eventos: any[]) {
  return [...(eventos || [])]
    .filter((evento) => evento?.date)
    .sort(
      (a, b) =>
        new Date(b.date).getTime() -
        new Date(a.date).getTime()
    )[0] || eventos?.[0]
}

function identificarTransportadoraRastreio(transportadora: any, awb: any): IdentificacaoRastreio {
  const awbOriginal = String(awb || '').trim()
  const textoAwbOriginal = removerAcentos(awbOriginal).toUpperCase()

  if (textoAwbOriginal.startsWith('AGUARDANDO AWB')) {
    return {
      transportadora: '',
      awb: '',
      aviso: 'AWB ainda não informado.',
    }
  }

  const textoTransportadora = removerAcentos(String(transportadora || '')).toUpperCase()
  const awbLimpo = normalizarAwb(awbOriginal)

  if (textoTransportadora.includes('DHL')) {
    return {
      transportadora: 'DHL',
      awb: awbLimpo,
      aviso:
        awbLimpo.length !== 10
          ? 'AWB DHL normalmente possui 10 dígitos. Confira o número informado.'
          : '',
    }
  }

  if (textoTransportadora.includes('FEDEX') || textoTransportadora.includes('FED EX')) {
    return {
      transportadora: 'FEDEX',
      awb: awbLimpo,
      aviso:
        awbLimpo.length !== 12
          ? 'AWB FedEx normalmente possui 12 dígitos no padrão usado pela HC. Confira o número informado.'
          : '',
    }
  }

  if (awbLimpo.length === 10) {
    return {
      transportadora: 'DHL',
      awb: awbLimpo,
      aviso: 'Transportadora identificada automaticamente pelo AWB de 10 dígitos.',
    }
  }

  if (awbLimpo.length === 12) {
    return {
      transportadora: 'FEDEX',
      awb: awbLimpo,
      aviso: 'Transportadora identificada automaticamente pelo AWB de 12 dígitos.',
    }
  }

  return {
    transportadora: '',
    awb: awbLimpo,
    aviso: 'Não foi possível identificar a transportadora pelo AWB.',
  }
}

function encontrarDataColetaDHL(eventos: any[]) {
  const eventoColeta = eventos.find((evento) => {
    const texto = removerAcentos(
      `${evento?.description || ''} ${evento?.status || ''} ${evento?.statusCode || ''} ${evento?.typeCode || ''}`
    )

    return ehColetado(texto)
  })

  if (eventoColeta?.timestamp) return eventoColeta.timestamp

  // Algumas respostas DHL não retornam um evento explícito de pickup, mesmo quando
  // já existem eventos que comprovam posse/movimentação física do volume.
  // Nesses casos, usa o primeiro evento físico conhecido como referência operacional.
  const eventosFisicos = eventos
    .filter((evento) => {
      const texto = removerAcentos(
        `${evento?.description || ''} ${evento?.status || ''} ${evento?.statusCode || ''} ${evento?.typeCode || ''}`
      )
      return ehMovimentoFisicoConfirmado(texto) && evento?.timestamp
    })
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())

  return eventosFisicos[0]?.timestamp || null
}

function encontrarDataColetaFedEx(eventos: any[]) {
  const eventoColeta = eventos.find((evento) => {
    const texto = removerAcentos(
      `${evento?.eventDescription || ''} ${evento?.eventType || ''} ${evento?.derivedStatus || ''}`
    )

    return ehColetado(texto)
  })

  if (eventoColeta?.date) return eventoColeta.date

  // A FedEx também pode não devolver o pickup explícito em alguns históricos.
  // Se houver movimentação física inequívoca, usa o primeiro scan físico conhecido.
  const eventosFisicos = eventos
    .filter((evento) => {
      const texto = removerAcentos(
        `${evento?.eventDescription || ''} ${evento?.eventType || ''} ${evento?.derivedStatus || ''}`
      )
      return ehMovimentoFisicoConfirmado(texto) && evento?.date
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

  return eventosFisicos[0]?.date || null
}

function removerAcentos(texto: string) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function traduzirDescricao(descricao: string, transportadora?: TransportadoraRastreio) {
  const original = String(descricao || '').trim()
  const d = removerAcentos(original)

  if (!original) return 'Sem descrição'

  if (ehEntregue(d)) return 'Envio entregue'

  if (ehSaiuParaEntrega(d)) {
    return 'A remessa saiu para entrega'
  }

  if (ehBrokerOuLiberado(d)) {
    return 'A remessa será liberada e entregue pelo despachante aduaneiro'
  }

  if (ehFiscalizacao(d)) {
    return 'Envio em processo de liberação'
  }

  if (ehColetado(d)) {
    return 'Envio recolhido'
  }

  if (ehTransito(d)) {
    if (transportadora === 'FEDEX') return original
    if (d.includes('processed') || d.includes('processado')) return 'Processado na unidade DHL'
    if (d.includes('arrived') || d.includes('chegou')) return 'Chegou nas instalações da DHL'
    if (d.includes('departed') || d.includes('partiu')) return 'A remessa partiu de uma instalação da DHL'
    return original
  }

  if (ehEtiquetaGerada(d)) {
    return 'Etiqueta criada. Aguardando coleta pela transportadora'
  }

  return original
}

function normalizarStatus(status: string) {
  const s = removerAcentos(status)

  if (ehEntregue(s)) return 'Entregue'
  if (ehSaiuParaEntrega(s) || ehBrokerOuLiberado(s)) return 'Liberado'
  if (ehFiscalizacao(s)) return 'Fiscalização'
  if (ehTransito(s)) return 'Em trânsito'
  if (ehColetado(s)) return 'Coletado'
  if (ehEtiquetaGerada(s)) return 'Aguardando coleta'

  return 'Aguardando coleta'
}

function ehEntregue(s: string) {
  const texto = removerAcentos(s)

  const naoEntregue =
    texto.includes('nao foi entregue') ||
    texto.includes('not delivered') ||
    texto.includes('not yet delivered') ||
    texto.includes('not yet handed over') ||
    texto.includes('ainda nao foi entregue')

  if (naoEntregue) return false

  const codigoFedExEntregue = /(^|[\s|,;:/-])dl([\s|,;:/-]|$)/.test(texto)

  return (
    texto === 'entregue' ||
    texto === 'envio entregue' ||
    texto === 'delivered' ||
    codigoFedExEntregue ||
    texto.includes('shipment delivered') ||
    texto.includes('proof of delivery') ||
    texto.includes('delivered to consignee') ||
    texto.includes('delivered to recipient') ||
    texto.includes('signed for') ||
    texto.includes('delivery completed') ||
    texto.includes('entrega realizada') ||
    texto.includes('entrega concluida') ||
    texto.includes('entregue ao destinatario') ||
    texto.includes('comprovante de entrega')
  )
}

function ehSaiuParaEntrega(s: string) {
  return (
    s.includes('out for delivery') ||
    s.includes('with delivery courier') ||
    s.includes('with courier') ||
    s.includes('saiu com o mensageiro para entrega') ||
    s.includes('mensageiro para entrega') ||
    s.includes('saiu para entrega')
  )
}

function ehBrokerOuLiberado(s: string) {
  return (
    s.includes('shipment will be cleared and delivered by broker') ||
    s.includes('cleared and delivered by broker') ||
    s.includes('customs broker') ||
    s.includes('broker') ||
    s.includes('despachante aduaneiro') ||
    s.includes('despachante') ||
    s.includes('aduaneiro') ||
    s.includes('available for delivery') ||
    s.includes('released') ||
    s.includes('liberado') ||
    s.includes('liberada') ||
    s.includes('clearance complete') ||
    s.includes('clearance processing complete') ||
    s.includes('liberacao concluida') ||
    s.includes('liberacao aduaneira concluida')
  )
}

function ehFiscalizacao(s: string) {
  return (
    s.includes('clearance event') ||
    s.includes('customs status updated') ||
    s.includes('clearance') ||
    s.includes('customs') ||
    s.includes('fiscal') ||
    s.includes('desembaraco') ||
    s.includes('processo de liberacao') ||
    s.includes('em processo de liberacao') ||
    s.includes('envio em proceso de liberacao') ||
    s.includes('envio em processo de liberacao')
  )
}

function ehTransito(s: string) {
  return (
    s.includes('on the way') ||
    s.includes('shipment is on hold') ||
    s.includes('on hold') ||
    s.includes('we have your package') ||
    s.includes('estamos com seu pacote') ||
    s.includes('delivery updated') ||
    s.includes('shipment information sent to fedex') === false && s.includes('transit') ||
    s.includes('transito') ||
    s.includes('in transit') ||
    s.includes('processed') ||
    s.includes('processado') ||
    s.includes('depart') ||
    s.includes('partiu') ||
    s.includes('arrived') ||
    s.includes('arrival') ||
    s.includes('chegou') ||
    s.includes('movement') ||
    s.includes('facility') ||
    s.includes('sort facility') ||
    s.includes('hub') ||
    s.includes('origin facility') ||
    s.includes('destination facility') ||
    s.includes('left fedex') ||
    s.includes('at fedex') ||
    s.includes('fedex hub') ||
    s.includes('instalacoes da dhl') ||
    s.includes('instalacao da dhl') ||
    s.includes('instalacao do dhl')
  )
}

function ehColetado(s: string) {
  const texto = removerAcentos(s)

  const pickupReal =
    texto.includes('picked up') ||
    texto.includes('shipment picked up') ||
    texto.includes('collected') ||
    texto.includes('coletado') ||
    texto.includes('coleta realizada') ||
    texto.includes('envio recolhido') ||
    texto.includes('remessa recolhida') ||
    texto === 'pu' ||
    texto.includes(' pu ')

  const pickupAgendadoOuPendente =
    texto.includes('pickup scheduled') ||
    texto.includes('pickup requested') ||
    texto.includes('pickup pending') ||
    texto.includes('scheduled pickup') ||
    texto.includes('coleta agendada') ||
    texto.includes('aguardando coleta')

  return pickupReal && !pickupAgendadoOuPendente
}

function ehEtiquetaGerada(s: string) {
  return (
    s.includes('shipment information received') ||
    s.includes('shipping information received') ||
    s.includes('shipment information sent to fedex') ||
    s.includes('label created') ||
    s.includes('label generated') ||
    s.includes('etiqueta') ||
    s.includes('gerou a etiqueta') ||
    s.includes('remessa ainda nao foi entregue') ||
    s.includes('nao foi entregue fisicamente') ||
    s.includes('not yet handed over') ||
    s.includes('not yet been handed over') ||
    s.includes('not yet received') ||
    s.includes('has not been handed over') ||
    s.includes('aguardando coleta') ||
    s.includes('pre-shipment')
  )
}

function ehMovimentoFisicoConfirmado(s: string) {
  const texto = removerAcentos(s)

  if (ehColetado(texto)) return true

  return (
    texto.includes('departed') ||
    texto.includes('partiu') ||
    texto.includes('processed') ||
    texto.includes('processado') ||
    texto.includes('arrived at') ||
    texto.includes('arrival at') ||
    texto.includes('chegou') ||
    texto.includes('in transit') ||
    texto.includes('em transito') ||
    texto.includes('on the way') ||
    texto.includes('a caminho do destino') ||
    texto.includes('at fedex location') ||
    texto.includes('at local fedex facility') ||
    texto.includes('fedex facility') ||
    texto.includes('fedex hub') ||
    texto.includes('origin facility') ||
    texto.includes('destination facility') ||
    texto.includes('instalacoes da dhl') ||
    texto.includes('instalacao da dhl') ||
    texto.includes('instalacao do dhl')
  )
}


/*
  REGRA CENTRAL DO RASTREIO HC

  A descricao real do evento da transportadora
  e a fonte primaria do status operacional.

  O campo tecnico "status" fica apenas como fallback
  quando a descricao nao puder ser classificada.

  Isso impede contradicoes como:

    status:    Aguardando coleta
    descricao: Envio entregue

  que obrigatoriamente deve resultar em:

    Entregue
*/
function normalizarStatusPelaDescricao(
  descricao: any,
  transportadora?: any
) {
  const texto =
    removerAcentos(
      String(
        descricao || ''
      ).trim()
    )

  if (!texto) {
    return null
  }

  const transportadoraNormalizada =
    String(
      transportadora || ''
    )
      .trim()
      .toUpperCase()

  /*
    Na DHL existem descricoes como:

    "A remessa sera liberada e entregue
     pelo despachante aduaneiro"

    Isso NAO significa entrega final.

    Por isso a regra de broker/liberacao
    precisa vir antes da regra de entrega.
  */
  if (
    transportadoraNormalizada.includes('DHL') &&
    ehBrokerOuLiberado(texto)
  ) {
    return 'Liberado'
  }

  /*
    Entrega real tem prioridade absoluta.
  */
  if (ehEntregue(texto)) {
    return 'Entregue'
  }

  if (
    ehSaiuParaEntrega(texto) ||
    ehBrokerOuLiberado(texto)
  ) {
    return 'Liberado'
  }

  if (ehFiscalizacao(texto)) {
    return 'Fiscalização'
  }

  if (ehTransito(texto)) {
    return 'Em trânsito'
  }

  if (ehColetado(texto)) {
    return 'Coletado'
  }

  if (ehEtiquetaGerada(texto)) {
    return 'Aguardando coleta'
  }

  /*
    Descricao existente, mas ainda desconhecida.

    Nao inventamos um status.

    O chamador podera usar o campo tecnico
    da transportadora como fallback.
  */
  return null
}

async function salvarRastreio({
  embarque,
  awb,
  transportadora,
  status,
  descricao,
  local,
  dataEvento,
  dataColeta,
  avisoValidacao,
}: any) {
  const statusPelaDescricao =
    normalizarStatusPelaDescricao(
      descricao,
      transportadora
    )

  const statusPeloCampo =
    normalizarStatus(
      String(status || '')
    )

  /*
    PRIORIDADE:

    1. descricao real da transportadora;
    2. campo tecnico status, somente como fallback.
  */
  let statusDetectado =
    statusPelaDescricao ||
    statusPeloCampo

  const statusAtualAntes =
    normalizarStatus(
      String(
        embarque.status_operacional ||
        ''
      )
    )

  // Regra operacional HC:
  // etiqueta/pré-envio sem evidência física = Aguardando coleta.
  // Porém, eventos atuais como "departed", "processed", "arrived" ou scans em
  // instalações DHL/FedEx comprovam que a transportadora já recebeu/movimentou o volume,
  // mesmo quando a API não devolve um evento explícito de pickup.
  const movimentoFisicoConfirmado = Boolean(dataColeta) || ehMovimentoFisicoConfirmado(status)

  if (!movimentoFisicoConfirmado && ['Coletado', 'Em trânsito'].includes(statusDetectado)) {
    statusDetectado = 'Aguardando coleta'
  }

  // O status operacional acompanha o estado ATUAL informado pela transportadora.
  // Fiscalização/Liberado podem naturalmente voltar para Em trânsito após o desembaraço.
  // Entregue continua terminal.
  let statusNormalizado = statusAtualAntes === 'Entregue' ? 'Entregue' : statusDetectado

  /*
    NAO REGRESSAO PARA PRE-COLETA

    Depois que existe evidência física de coleta/movimentação
    OU o embarque já alcançou um status pós-coleta,
    "Aguardando coleta" deixa de ser um estado possível.

    Isso protege contra descrições novas/desconhecidas da transportadora,
    por exemplo "Shipment is on hold", que jamais podem devolver
    um volume já coletado para a etapa de pré-coleta.
  */
  const statusJaPosColeta = [
    'Coletado',
    'Em trânsito',
    'Fiscalização',
    'Liberado',
    'Entregue',
  ].includes(statusAtualAntes)

  if (statusDetectado === 'Aguardando coleta') {
    if (movimentoFisicoConfirmado) {
      statusNormalizado =
        statusJaPosColeta
          ? statusAtualAntes
          : 'Coletado'
    } else if (statusJaPosColeta) {
      statusNormalizado =
        statusAtualAntes
    } else {
      statusNormalizado =
        'Aguardando coleta'
    }
  }

  /*
  NAO REGRESSAO TERMINAL

  Entregue e definitivo.

  Se o processo ja estava Entregue,
  nenhuma resposta posterior pode rebaixar
  seu status.

  Da mesma forma, se a descricao atual
  comprovar entrega, nenhuma regra posterior
  pode substituir Entregue.
*/
  if (
    statusAtualAntes === 'Entregue' ||
    statusDetectado === 'Entregue'
  ) {
    statusNormalizado =
      'Entregue'
  }

  const mudouStatus = statusNormalizado !== statusAtualAntes

  const dadosAtualizar: any = {
    status_operacional: statusNormalizado,
    ultima_atualizacao: new Date().toISOString(),
    proxima_tentativa_rastreio: null,
  }

  // Se ainda não houve coleta, remove data de envio gravada por classificação incorreta anterior.
  if (statusNormalizado === 'Aguardando coleta' && !dataColeta && statusAtualAntes !== 'Entregue') {
    dadosAtualizar.data_envio = null
  }

  if (statusNormalizado === 'Entregue') {
    dadosAtualizar.data_entrega = new Date(dataEvento || new Date()).toISOString().split('T')[0]
  }

  // Data de envio = data da coleta física. Nunca usar data de etiqueta/status como substituta.
  // A mesma evidência também é persistida em data_coleta para fortalecer
  // a regra de não regressão e os fallbacks futuros.
  if (dataColeta) {
    const dataColetaISO = new Date(dataColeta).toISOString().split('T')[0]

    dadosAtualizar.data_envio = dataColetaISO
    dadosAtualizar.data_coleta = dataColetaISO
  }

  const { error: erroUpdate } = await supabase
    .from('embarques')
    .update(dadosAtualizar)
    .eq('id', embarque.id)

  if (erroUpdate) {
    throw new Error(`Erro ao atualizar embarque: ${erroUpdate.message}`)
  }

  const { data: rastreioExistente } = await supabase
    .from('rastreios_embarques')
    .select('id')
    .eq('embarque_id', embarque.id)
    .eq('awb', awb)
    .eq('status', statusNormalizado)
    .eq('descricao', descricao)
    .eq('data_evento', dataEvento)
    .maybeSingle()

  if (!rastreioExistente) {
    const { error: erroInsert } = await supabase.from('rastreios_embarques').insert({
      embarque_id: embarque.id,
      awb,
      transportadora,
      status: statusNormalizado,
      descricao,
      localizacao: local,
      data_evento: dataEvento,
    })

    if (erroInsert) {
      throw new Error(`Erro ao salvar rastreio: ${erroInsert.message}`)
    }
  }

  if (mudouStatus || !rastreioExistente) {
    await supabase.from('timeline_embarques').insert({
      embarque_id: embarque.id,
      status: statusNormalizado,
      descricao: avisoValidacao
        ? `Rastreio atualizado: ${descricao}. Aviso: ${avisoValidacao}`
        : `Rastreio atualizado: ${descricao}`,
    })
  }

  return statusNormalizado
}
