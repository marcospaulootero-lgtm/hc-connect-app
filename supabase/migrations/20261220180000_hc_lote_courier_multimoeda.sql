-- HC lote detalhado: mesma validação e atomicidade do lote original, com serviços, moedas, PTAX e spread por AWB.
begin;
set local lock_timeout = '5s';
create function public.hc_fatura_lote_courier_detalhado_disponivel() returns boolean language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select public.hc_fatura_lote_courier_disponivel() $$;
create function public.hc_fatura_lote_courier_emitir_v2(
  p_numero text, p_cliente text, p_vencimento date, p_pdf text,
  p_itens jsonb, p_observacoes text, p_visivel boolean, p_idioma text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_cliente public.clientes_faturamento%rowtype;
  v_emb public.embarques%rowtype;
  v_fin public.financeiro_embarques%rowtype;
  v_fatura public.faturas%rowtype;
  v_item jsonb;
  v_itens jsonb := '[]'::jsonb;
  v_awbs text[] := '{}'::text[];
  v_acessos text[];
  v_acessos_base text[];
  v_usuario public.embarques.usuario_id%type;
  v_fin_id text;
  v_valor numeric;
  v_total numeric := 0;
  v_quantidade integer;
  v_dados jsonb;
  v_numero text := btrim(coalesce(p_numero, ''));
  v_awb text;
  v_servico text;
  v_grupo text;
  v_grupo_base text;
  v_cambio jsonb;
  v_servicos jsonb;
  v_linha jsonb;
  v_taxa jsonb;
  v_moeda text;
  v_desc text;
  v_spread numeric;
  v_taxa_base numeric;
  v_taxa_final numeric;
  v_original numeric;
  v_brl numeric;
  v_manual boolean;
  v_handling numeric;
  v_handling_brl numeric;
  v_soma_linhas numeric;
  v_soma_usd numeric := 0;
  v_spread_geral numeric;
  v_taxa_geral numeric;
  v_despachante text;
  v_resumo_interno text;
  v_taxa_data date;
  v_data_emb date;
  v_tipo_cambio text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.perfis where id = auth.uid() and upper(tipo_acesso::text) = 'ADMIN' and ativo is true
  ) then raise exception 'Apenas administradores podem faturar em lote.'; end if;
  if p_idioma is null or p_idioma not in ('PT','EN') then raise exception 'Idioma inválido.'; end if;
  if v_numero = '' or length(v_numero) > 80 or p_vencimento is null
      or p_pdf is null or p_pdf not like 'https://%/storage/v1/object/public/faturas/lote-courier/%' then
    raise exception 'Número, vencimento e PDF válidos são obrigatórios.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Itens inválidos.'; end if;
  if jsonb_array_length(p_itens) < 2 or jsonb_array_length(p_itens) > 100 then
    raise exception 'Selecione de 2 a 100 AWBs.';
  end if;
  if (select count(distinct i->>'embarque_id') from jsonb_array_elements(p_itens) i) <> jsonb_array_length(p_itens) then
    raise exception 'Existem embarques repetidos ou sem identificação.';
  end if;

  -- Serializa emissões/baixas e impede que uma emissão individual concorrente duplique os AWBs.
  lock table public.faturas in share row exclusive mode;
  lock table public.financeiro_embarques in share row exclusive mode;
  select * into v_cliente from public.clientes_faturamento where id::text = p_cliente and ativo is true;
  if not found then raise exception 'Cliente fiscal ativo não localizado.'; end if;
  if exists(select 1 from public.faturas where upper(btrim(coalesce(numero_fatura,''))) = upper(v_numero))
     or exists(select 1 from public.financeiro_embarques where upper(btrim(coalesce(fatura::text,''))) = upper(v_numero)) then
    raise exception 'Número de fatura já utilizado.';
  end if;

  perform set_config('hc.fatura_lote_courier', 'emitir', true);
  for v_item in select value from jsonb_array_elements(p_itens) order by value->>'embarque_id' loop
    select * into v_emb from public.embarques where id::text = v_item->>'embarque_id' for update;
    if not found then raise exception 'Embarque não localizado.'; end if;
    v_awb := regexp_replace(upper(coalesce(v_emb.awb::text,'')), '[^A-Z0-9]', '', 'g');
    if v_awb = '' or v_awb = any(v_awbs) then raise exception 'AWB vazio ou duplicado: %', v_emb.awb; end if;
    v_awbs := array_append(v_awbs, v_awb);
    if v_item->>'awb' is distinct from v_emb.awb::text or
       coalesce(v_item->>'transportadora','') is distinct from coalesce(v_emb.transportadora::text,'') or
       coalesce(v_item->>'referencia_cliente','') is distinct from coalesce(v_emb.referencia_cliente::text,'') then
      raise exception 'AWB % foi atualizado durante a emissão. Atualize e confira antes de emitir.', v_emb.awb;
    end if;
    v_servico := upper(coalesce(v_emb.servico::text, ''));
    if v_servico ~ 'FORMAL|AGENTE|MAR[IÍ]TIM|A[EÉ]REO' or
       v_servico not like '%COURIER%' then
      raise exception 'AWB % não é Courier elegível.', v_emb.awb;
    end if;
    v_grupo := case when btrim(coalesce(v_emb.cliente_final,'')) <> '' then 'NOME:' || upper(btrim(v_emb.cliente_final))
      when v_emb.usuario_id is not null then 'LOGIN:' || v_emb.usuario_id::text else null end;
    if v_grupo is null then raise exception 'AWB % sem identificação de cliente operacional.', v_emb.awb; end if;
    if v_grupo_base is null then v_grupo_base := v_grupo;
    elsif v_grupo_base <> v_grupo then raise exception 'Selecione AWBs do mesmo cliente operacional.'; end if;
    if coalesce(to_jsonb(v_emb)->>'cliente_faturamento_id','') <> '' then
      if to_jsonb(v_emb)->>'cliente_faturamento_id' <> v_cliente.id::text then
        raise exception 'AWB % pertence a outro cliente fiscal.', v_emb.awb;
      end if;
    end if;

    -- Só agrupa embarques com o mesmo universo de destinatários autorizados.
    select coalesce(array_agg(x order by x), '{}'::text[]) into v_acessos
      from (select distinct cliente_id::text as x from public.embarque_clientes where embarque_id = v_emb.id and cliente_id is not null
            union select v_emb.usuario_id::text where v_emb.usuario_id is not null) q;
    if v_acessos_base is null then
      v_acessos_base := v_acessos;
      v_usuario := v_emb.usuario_id;
    elsif v_acessos_base is distinct from v_acessos then
      raise exception 'Os AWBs não compartilham os mesmos acessos ao portal. Revise os vínculos dos clientes.';
    end if;

    if coalesce(v_emb.faturado,false) or coalesce(v_emb.pago,false) or exists(select 1 from public.faturas f where f.embarque_id = v_emb.id
       or (f.dados_cliente_faturamento::jsonb->>'hc_lote_courier' = 'true'
         and f.itens_fatura::jsonb @> jsonb_build_array(jsonb_build_object('embarque_id',v_emb.id::text)))) then
      raise exception 'AWB % já tem uma fatura ou pertence a outro lote.', v_emb.awb;
    end if;
    if jsonb_typeof(v_item->'valor_brl') is distinct from 'number' then raise exception 'Valor inválido para AWB %.', v_emb.awb; end if;
    v_valor := (v_item->>'valor_brl')::numeric;
    if v_valor <= 0 or v_valor > 999999999 or v_valor <> round(v_valor,2) then
      raise exception 'Informe o valor positivo em reais, com até 2 casas decimais, para AWB %.', v_emb.awb;
    end if;

    -- O total recebido pelo servidor é conferido contra as linhas originais e taxas por AWB.
    if jsonb_typeof(v_item->'servicos') is distinct from 'array' or jsonb_typeof(v_item->'cambio') is distinct from 'object' then
      raise exception 'Serviços e câmbio obrigatórios no AWB %.',v_emb.awb; end if;
    if jsonb_array_length(v_item->'servicos') not between 1 and 100 then raise exception 'Quantidade inválida de serviços no AWB %.',v_emb.awb; end if;
    v_cambio := v_item->'cambio';
    if jsonb_typeof(v_cambio->'spread') is distinct from 'number' or jsonb_typeof(v_cambio->'taxas') is distinct from 'object' then
      raise exception 'Spread ou taxas inválidos no AWB %.',v_emb.awb; end if;
    v_spread := (v_cambio->>'spread')::numeric;
    if v_spread < 0 or v_spread > 100 or v_spread <> round(v_spread,4) then raise exception 'Spread inválido no AWB %.',v_emb.awb; end if;
    v_tipo_cambio := v_cambio->>'tipo';
    if v_tipo_cambio is null or v_tipo_cambio not in ('DOLAR_VENDA_DIA','PTAX_DHL_MES_ANTERIOR','MANUAL') then
      raise exception 'Base cambial inválida no AWB %.',v_emb.awb; end if;
    v_data_emb := nullif(v_cambio->>'data_embarque','')::date;
    v_despachante := nullif(btrim(left(coalesce(v_item->>'despachante',''),200)),'');
    v_servicos := '[]'::jsonb; v_soma_linhas := 0; v_handling := 0; v_handling_brl := 0; v_resumo_interno := '';
    for v_linha in select value from jsonb_array_elements(v_item->'servicos') loop
      v_desc := btrim(coalesce(v_linha->>'descricao',''));
      v_moeda := v_linha->>'moeda';
      if v_desc='' or length(v_desc)>300 or upper(v_desc) like '%VALOR DE COMPRA%' or upper(v_desc) like '%PRESTAÇÃO DE CONTAS%'
         or upper(v_desc) like '%PRESTACAO DE CONTAS%' then raise exception 'Serviço interno ou inválido no AWB %.',v_emb.awb; end if;
      if v_moeda is null or v_moeda not in ('BRL','USD','EUR','GBP','CNY','HKD') then raise exception 'Moeda inválida no AWB %.',v_emb.awb; end if;
      if jsonb_typeof(v_linha->'valor_original') is distinct from 'number' or jsonb_typeof(v_linha->'valor_brl') is distinct from 'number'
         or jsonb_typeof(v_linha->'manual_brl') is distinct from 'boolean' then raise exception 'Valor de serviço inválido no AWB %.',v_emb.awb; end if;
      v_original := (v_linha->>'valor_original')::numeric; v_brl := (v_linha->>'valor_brl')::numeric;
      if v_original=0 or abs(v_original)>999999999 or abs(v_brl)>999999999 or v_original<>round(v_original,2) or v_brl<>round(v_brl,2) then
        raise exception 'Valor original/BRL inválido no AWB %.',v_emb.awb; end if;
      if upper(v_desc) like '%DESCONTO%' and (v_original>0 or v_brl>0) then raise exception 'Desconto precisa ser negativo no AWB %.',v_emb.awb; end if;
      if v_moeda='BRL' then v_taxa_base:=1; v_taxa_final:=1;
      else
        v_taxa := v_cambio->'taxas'->v_moeda;
        if jsonb_typeof(v_taxa->'base') is distinct from 'number' then raise exception 'Taxa % ausente no AWB %.',v_moeda,v_emb.awb; end if;
        v_taxa_base := (v_taxa->>'base')::numeric;
        if v_taxa_base<=0 or v_taxa_base>100000 or round(v_taxa_base,6)<>v_taxa_base then raise exception 'Taxa % inválida no AWB %.',v_moeda,v_emb.awb; end if;
        if v_taxa->>'fonte' not in ('Manual','BCB venda','BCB PTAX DHL') or coalesce(v_taxa->>'fonte','')='' then raise exception 'Fonte cambial inválida no AWB %.',v_emb.awb; end if;
        v_taxa_data := nullif(v_taxa->>'data','')::date;
        if v_taxa->>'fonte'<>'Manual' and v_taxa_data is null then raise exception 'Data de cotação ausente no AWB %.',v_emb.awb; end if;
        if v_moeda='USD' and v_tipo_cambio='PTAX_DHL_MES_ANTERIOR' and (v_data_emb is null or v_taxa->>'fonte'<>'BCB PTAX DHL' or
           date_trunc('month',v_taxa_data)::date <> (date_trunc('month',v_data_emb)-interval '1 month')::date) then
           raise exception 'PTAX DHL deve pertencer ao mês anterior ao embarque %.',v_emb.awb; end if;
        v_taxa_final := v_taxa_base*(1+v_spread/100);
      end if;
      v_manual := (v_linha->>'manual_brl')::boolean;
      if v_manual then
        if length(btrim(coalesce(v_linha->>'motivo_manual','')))=0 or length(v_linha->>'motivo_manual')>500 then raise exception 'Justifique o ajuste manual do AWB %.',v_emb.awb; end if;
        v_resumo_interno:=concat_ws(' | ',nullif(v_resumo_interno,''),'Ajuste '||v_desc||': '||left(v_linha->>'motivo_manual',500));
      elsif v_brl <> round(v_original*v_taxa_final,2) then
        raise exception 'Conversão divergente (% no AWB %). Atualize os valores.',v_desc,v_emb.awb; end if;
      if upper(v_desc) like '%HANDLING%' then
        v_handling:=v_handling+v_original*v_taxa_base; v_handling_brl:=v_handling_brl+v_brl;
      end if;
      v_soma_linhas:=v_soma_linhas+v_brl;
      if v_moeda='USD' then v_soma_usd:=v_soma_usd+v_original; end if;
      v_servicos:=v_servicos||jsonb_build_array(jsonb_build_object('descricao',v_desc,'moeda',v_moeda,'valor_original',v_original,
        'valor_usd',case when v_moeda='USD' then v_original else 0 end,'valor_brl',v_brl,'taxa_base',v_taxa_base,'taxa_conversao',v_taxa_final,
        'manual_brl',v_manual,'motivo_manual',null,'observacao',left(coalesce(v_linha->>'observacao',''),1000)));
    end loop;
    if v_soma_linhas<>v_valor then raise exception 'Soma dos serviços não confere no AWB %.',v_emb.awb; end if;
    if coalesce((v_item->>'pdf_linha_unica')::boolean,false) and
       ((select count(distinct x->>'moeda') from jsonb_array_elements(v_servicos) x)<>1 or btrim(coalesce(v_item->>'descricao_pdf',''))='') then
       raise exception 'PDF em uma linha exige moeda única e descrição no AWB %.',v_emb.awb; end if;
    if v_handling>0 then
      v_resumo_interno:=concat_ws(' | ',nullif(v_resumo_interno,''),'HANDLING sem spread: R$ '||round(v_handling,2)||'; spread handling R$ '||greatest(0,round(v_handling_brl-v_handling,2)));
    end if;
    v_resumo_interno:=concat_ws(' | ',nullif(v_resumo_interno,''),'Câmbio: '||v_tipo_cambio||'; spread '||v_spread||'%; Serviços: '||
      (select string_agg((x->>'descricao')||': '||(x->>'moeda')||' '||(x->>'valor_original')||' (BRL '||(x->>'valor_brl')||')',' | ') from jsonb_array_elements(v_servicos) x));

    select count(*) into v_quantidade from public.financeiro_embarques
      where embarque_id = v_emb.id or exists (
          select 1 from unnest(array[financeiro_embarques.awb::text, to_jsonb(financeiro_embarques)->>'numero_awb',
             to_jsonb(financeiro_embarques)->>'hawb', to_jsonb(financeiro_embarques)->>'h_awb']) a
          where regexp_replace(upper(coalesce(a,'')), '[^A-Z0-9]', '', 'g') = v_awb
        );
    if v_quantidade > 1 then raise exception 'Existem lançamentos financeiros duplicados para AWB %. Concilie antes.', v_emb.awb; end if;
    if v_quantidade = 1 then
      select * into v_fin from public.financeiro_embarques
        where embarque_id = v_emb.id or exists (
          select 1 from unnest(array[financeiro_embarques.awb::text, to_jsonb(financeiro_embarques)->>'numero_awb',
             to_jsonb(financeiro_embarques)->>'hawb', to_jsonb(financeiro_embarques)->>'h_awb']) a
          where regexp_replace(upper(coalesce(a,'')), '[^A-Z0-9]', '', 'g') = v_awb
        ) for update;
      if (v_fin.embarque_id is not null and v_fin.embarque_id <> v_emb.id) or
         upper(coalesce(v_fin.servico::text,'')) ~ 'FORMAL|AGENTE|MAR[IÍ]TIM|A[EÉ]REO' or
         coalesce(btrim(v_fin.recebimento::text),'') <> '' or coalesce(btrim(v_fin.fatura::text),'') <> '' then
        raise exception 'AWB % já possui cobrança/recebimento, processo formal ou vínculo diferente no Financeiro.', v_emb.awb;
      end if;
      update public.financeiro_embarques set
        embarque_id = v_emb.id, cliente = v_cliente.nome_empresa, awb = v_emb.awb,
        fatura = v_numero, valor_cobranca = v_valor, vencimento_cobranca = p_vencimento,
        despachante = coalesce(v_despachante,despachante), debito_terceiro = case when v_handling>0 then round(v_handling,2) else debito_terceiro end,
        mes = to_char(p_vencimento,'YYYY-MM'),
        observacoes = concat_ws(' | ', nullif(observacoes,''), 'Faturamento consolidado Courier ' || v_numero, v_resumo_interno)
      where id = v_fin.id returning id::text into v_fin_id;
    else
      insert into public.financeiro_embarques
        (embarque_id, cliente, awb, fatura, transportadora, servico, valor_cobranca, valor_compra, doc_dta, debito_terceiro, despachante,
         vencimento_cobranca, mes, mes_profit, observacoes)
      values (v_emb.id, v_cliente.nome_empresa, v_emb.awb, v_numero, v_emb.transportadora, v_emb.servico, v_valor,
         0, 0, greatest(0,round(v_handling,2)), v_despachante, p_vencimento, to_char(p_vencimento,'YYYY-MM'), '',
         concat_ws(' | ','Faturamento consolidado Courier ' || v_numero,v_resumo_interno))
      returning id::text into v_fin_id;
    end if;
    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'embarque_id',v_emb.id::text,'financeiro_id',v_fin_id,'awb',v_emb.awb::text,
      'transportadora',coalesce(v_emb.transportadora::text,''),'referencia_cliente',coalesce(v_emb.referencia_cliente::text,''),
      'descricao',case when coalesce((v_item->>'pdf_linha_unica')::boolean,false) then left(v_item->>'descricao_pdf',300) else 'Frete e serviços Courier' end,
      'moeda','BRL','valor_original',v_valor,'valor_brl',v_valor,'valor_usd',0,'taxa_conversao',1,
      'servicos',v_servicos,'cambio',v_cambio,'pdf_linha_unica',coalesce((v_item->>'pdf_linha_unica')::boolean,false),'descricao_pdf',left(coalesce(v_item->>'descricao_pdf',''),300)
    ));
    update public.embarques set faturado=true, status_faturamento='FATURA ENVIADA', data_fatura_enviada=now() where id=v_emb.id;
    v_total := v_total + v_valor;
  end loop;

  select case when count(distinct (i->'cambio'->>'spread')::numeric)=1 then min((i->'cambio'->>'spread')::numeric) else null end
    into v_spread_geral from jsonb_array_elements(v_itens) i;
  select case when count(*)=0 then 1 when count(distinct (s->>'taxa_conversao')::numeric)=1 then min((s->>'taxa_conversao')::numeric) else null end
    into v_taxa_geral from jsonb_array_elements(v_itens) i cross join lateral jsonb_array_elements(i->'servicos') s where s->>'moeda'='USD';
  v_dados := jsonb_build_object('hc_lote_courier',true,'id',v_cliente.id,'nome',v_cliente.nome_empresa,
    'codigo_hc',v_cliente.codigo_hc,'documento',coalesce(nullif(v_cliente.cnpj,''), v_cliente.cpf),
    'endereco',v_cliente.endereco,'cidade',v_cliente.cidade,'estado',v_cliente.estado,'cep',v_cliente.cep,'email',v_cliente.email,
    'idioma_fatura',p_idioma,'grupo_operacional',v_grupo_base,'hc_lote_detalhado',true,
    'inscricao_estadual',v_cliente.inscricao_estadual,'inscricao_municipal',v_cliente.inscricao_municipal);
  insert into public.faturas (embarque_id, usuario_id, cliente_faturamento_id, numero_fatura, arquivo_pdf,
    visivel_cliente, observacoes, dados_cliente_faturamento, itens_fatura, valor_total, valor_usd,
    taxa_conversao, spread, vencimento, tipo_fatura, fatura_complementar, valor_impostos, moeda)
  values (null, v_usuario, v_cliente.id, v_numero, p_pdf, coalesce(p_visivel,false) and cardinality(v_acessos_base)>0,
    nullif(p_observacoes,''), v_dados, v_itens, v_total, v_soma_usd, v_taxa_geral, v_spread_geral, p_vencimento, 'FRETE', false, 0, 'BRL')
  returning * into v_fatura;
  -- Vínculos próprios da fatura, independentes do embarque âncora.
  insert into public.fatura_clientes(fatura_id, cliente_id)
    select v_fatura.id, x::uuid from unnest(v_acessos_base) x
    where x is distinct from v_usuario::text
    on conflict do nothing;
  perform set_config('hc.fatura_lote_courier','',true);
  return jsonb_build_object('id',v_fatura.id,'total',v_total,'usuario_id',v_usuario,'visivel_cliente',v_fatura.visivel_cliente);
end $$;


revoke all on function public.hc_fatura_lote_courier_detalhado_disponivel() from public, anon;
revoke all on function public.hc_fatura_lote_courier_emitir_v2(text,text,date,text,jsonb,text,boolean,text) from public, anon;
grant execute on function public.hc_fatura_lote_courier_detalhado_disponivel() to authenticated;
grant execute on function public.hc_fatura_lote_courier_emitir_v2(text,text,date,text,jsonb,text,boolean,text) to authenticated;
commit;