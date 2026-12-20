-- HC_FATURAMENTO_LOTE_COURIER_V1
-- Executar UMA vez no SQL Editor do Supabase. Não cria faturas nem altera registros existentes.
-- Uma linha em faturas (embarque_id NULL), itens_fatura contém os vínculos individuais.
-- A emissão e a baixa são transações indivisíveis; as funções exigem perfil ADMIN.
begin;
set local lock_timeout = '5s';

create or replace function public.hc_fatura_lote_courier_disponivel()
returns boolean language sql stable security invoker set search_path = pg_catalog, public, pg_temp
as $$ select exists(select 1 from public.perfis where id = auth.uid() and upper(tipo_acesso::text) = 'ADMIN' and ativo is true) $$;

create or replace function public.hc_fatura_lote_courier_emitir(
  p_numero text, p_cliente text, p_vencimento date, p_pdf text,
  p_itens jsonb, p_observacoes text, p_visivel boolean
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
begin
  if auth.uid() is null or not exists (
    select 1 from public.perfis where id = auth.uid() and upper(tipo_acesso::text) = 'ADMIN' and ativo is true
  ) then raise exception 'Apenas administradores podem faturar em lote.'; end if;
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
        mes = to_char(p_vencimento,'YYYY-MM'),
        observacoes = concat_ws(' | ', nullif(observacoes,''), 'Faturamento consolidado Courier ' || v_numero)
      where id = v_fin.id returning id::text into v_fin_id;
    else
      insert into public.financeiro_embarques
        (embarque_id, cliente, awb, fatura, transportadora, servico, valor_cobranca, valor_compra, doc_dta, debito_terceiro,
         vencimento_cobranca, mes, mes_profit, observacoes)
      values (v_emb.id, v_cliente.nome_empresa, v_emb.awb, v_numero, v_emb.transportadora, v_emb.servico, v_valor,
         0, 0, 0, p_vencimento, to_char(p_vencimento,'YYYY-MM'), '',
         'Faturamento consolidado Courier ' || v_numero)
      returning id::text into v_fin_id;
    end if;
    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'embarque_id',v_emb.id::text,'financeiro_id',v_fin_id,'awb',v_emb.awb::text,
      'transportadora',coalesce(v_emb.transportadora::text,''),'referencia_cliente',coalesce(v_emb.referencia_cliente::text,''),
      'descricao','Frete e serviços Courier','moeda','BRL','valor_original',v_valor,'valor_brl',v_valor,'valor_usd',0,'taxa_conversao',1
    ));
    update public.embarques set faturado=true, status_faturamento='FATURA ENVIADA', data_fatura_enviada=now() where id=v_emb.id;
    v_total := v_total + v_valor;
  end loop;

  v_dados := jsonb_build_object('hc_lote_courier',true,'id',v_cliente.id,'nome',v_cliente.nome_empresa,
    'codigo_hc',v_cliente.codigo_hc,'documento',coalesce(nullif(v_cliente.cnpj,''), v_cliente.cpf),
    'endereco',v_cliente.endereco,'cidade',v_cliente.cidade,'estado',v_cliente.estado,'cep',v_cliente.cep,'email',v_cliente.email,
    'idioma_fatura','PT','grupo_operacional',v_grupo_base);
  insert into public.faturas (embarque_id, usuario_id, cliente_faturamento_id, numero_fatura, arquivo_pdf,
    visivel_cliente, observacoes, dados_cliente_faturamento, itens_fatura, valor_total, valor_usd,
    taxa_conversao, spread, vencimento, tipo_fatura, fatura_complementar, valor_impostos, moeda)
  values (null, v_usuario, v_cliente.id, v_numero, p_pdf, coalesce(p_visivel,false) and cardinality(v_acessos_base)>0,
    nullif(p_observacoes,''), v_dados, v_itens, v_total, 0, 1, 0, p_vencimento, 'FRETE', false, 0, 'BRL')
  returning * into v_fatura;
  -- Vínculos próprios da fatura, independentes do embarque âncora.
  insert into public.fatura_clientes(fatura_id, cliente_id)
    select v_fatura.id, x::uuid from unnest(v_acessos_base) x
    where x is distinct from v_usuario::text
    on conflict do nothing;
  perform set_config('hc.fatura_lote_courier','',true);
  return jsonb_build_object('id',v_fatura.id,'total',v_total,'usuario_id',v_usuario,'visivel_cliente',v_fatura.visivel_cliente);
end $$;

create or replace function public.hc_fatura_lote_courier_baixar(
  p_fatura text, p_data date, p_valor numeric, p_recibo text, p_forma text, p_conta text, p_banco text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_fatura public.faturas%rowtype;
  v_fin public.financeiro_embarques%rowtype;
  v_item jsonb;
  v_ids jsonb := '[]'::jsonb;
  v_total numeric := 0;
  v_quantos integer := 0;
begin
  if auth.uid() is null or not exists (
    select 1 from public.perfis where id = auth.uid() and upper(tipo_acesso::text) = 'ADMIN' and ativo is true
  ) then raise exception 'Apenas administradores podem baixar faturamento em lote.'; end if;
  if p_data is null or p_data > current_date or p_recibo is null or p_recibo not like 'https://%/storage/v1/object/public/faturas/lote-courier/%' then
    raise exception 'Informe a data real do pagamento e o PDF do recibo.';
  end if;
  if nullif(p_conta,'') is not null and not exists(select 1 from public.financeiro_contas_bancarias where id::text=p_conta and ativo is true) then raise exception 'Conta bancária inválida.'; end if;
  lock table public.faturas in share row exclusive mode;
  lock table public.financeiro_embarques in share row exclusive mode;
  select * into v_fatura from public.faturas where id::text = p_fatura for update;
  if not found or v_fatura.dados_cliente_faturamento::jsonb->>'hc_lote_courier' is distinct from 'true' then
    raise exception 'Fatura em lote não localizada.';
  end if;
  if v_fatura.data_pagamento is not null or v_fatura.recibo_pdf is not null or upper(coalesce(v_fatura.status_pagamento::text,'')) in ('PAGO','CONFIRMADO','PAGAMENTO CONFIRMADO') then
    raise exception 'Esta fatura já está baixada.';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor,2) <> round(v_fatura.valor_total::numeric,2) then
    raise exception 'O valor recebido deve ser igual ao total da fatura; pagamentos parciais exigem conferência.';
  end if;
  perform set_config('hc.fatura_lote_courier','baixar',true);
  for v_item in select value from jsonb_array_elements(v_fatura.itens_fatura::jsonb) loop
    v_quantos := v_quantos + 1;
    select * into v_fin from public.financeiro_embarques where id::text = v_item->>'financeiro_id' for update;
    if not found or v_fin.embarque_id::text is distinct from v_item->>'embarque_id'
       or v_fin.fatura::text is distinct from v_fatura.numero_fatura::text
       or coalesce(btrim(v_fin.recebimento::text),'') <> ''
       or round(v_fin.valor_cobranca::numeric,2) is distinct from (v_item->>'valor_brl')::numeric then
      raise exception 'Financeiro divergente para AWB %. Nenhuma baixa será realizada.', v_item->>'awb';
    end if;
    v_total := v_total + (v_item->>'valor_brl')::numeric;
    update public.financeiro_embarques set recebimento = p_data, status='Pago', mes_profit = to_char(p_data,'YYYY-MM'),
      observacoes = concat_ws(' | ', nullif(observacoes,''), 'Recebimento de lote ' || v_fatura.numero_fatura || ' em ' || p_data::text ||
        '. Forma: ' || coalesce(nullif(p_forma,''),'Não informada') || '. Banco: ' || coalesce(nullif(p_banco,''),'Não informado'))
    where id = v_fin.id;
    if nullif(p_conta,'') is not null and exists (
      select 1 from information_schema.columns where table_schema='public' and table_name='financeiro_embarques' and column_name='conta_bancaria_id'
    ) then
      if not exists(select 1 from public.financeiro_contas_bancarias where id::text=p_conta and ativo is true) then raise exception 'Conta bancária inválida.'; end if;
      execute 'update public.financeiro_embarques set conta_bancaria_id=$1::uuid where id::text=$2' using p_conta,v_fin.id::text;
    end if;
    update public.embarques set pago=true, recibo_enviado=true, data_pagamento=p_data, data_recibo_enviado=now(),
      status_faturamento='FINALIZADO' where id=v_fin.embarque_id;
    v_ids := v_ids || jsonb_build_array(v_fin.id::text);
  end loop;
  if v_quantos < 2 or v_total <> round(v_fatura.valor_total::numeric,2) then raise exception 'Total ou vínculos do lote inconsistentes.'; end if;
  update public.faturas set recibo_pdf=p_recibo, recibo_nome='Recibo '||numero_fatura,
    data_pagamento=p_data, valor_pago=p_valor, recibo_emitido_em=now(), status_pagamento='PAGO', status_financeiro='Pago',
    observacao_pagamento='Recebimento consolidado conferido em '||p_data::text||'.',
    arquivado_admin=true, arquivado_admin_em=now(), arquivado_admin_por=auth.uid()
  where id=v_fatura.id;
  perform set_config('hc.fatura_lote_courier','',true);
  return jsonb_build_object('id',v_fatura.id,'financeiro_ids',v_ids);
end $$;

-- Impede operações legadas de editar ou cobrar individualmente um AWB em lote.
-- O fluxo AGENTE_CARGA não é modificado.
create or replace function public.hc_fatura_lote_courier_proteger_fatura()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_old_lote boolean := false; v_new_lote boolean := false;
begin
  if TG_OP <> 'INSERT' then v_old_lote := coalesce(old.dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true',false); end if;
  if TG_OP <> 'DELETE' then v_new_lote := coalesce(new.dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true',false); end if;
  if TG_OP = 'DELETE' then
    if v_old_lote then raise exception 'Fatura em lote: não exclua pelo fluxo individual.'; end if;
    return old;
  end if;
  if v_new_lote and not v_old_lote and coalesce(current_setting('hc.fatura_lote_courier',true),'') <> 'emitir' then
    raise exception 'Use a emissão de faturamento em lote.';
  end if;
  if v_old_lote then
    -- A política legada de UPDATE é ampla; para clientes apenas comprovante próprio, enquanto em aberto.
    if auth.uid() is not null and not public.hc_fatura_lote_courier_disponivel() then
      if old.data_pagamento is not null or old.recibo_pdf is not null or
         (to_jsonb(new) - array['comprovante_pagamento','data_comprovante','status_pagamento','observacao_pagamento','atualizado_em'])
         is distinct from (to_jsonb(old) - array['comprovante_pagamento','data_comprovante','status_pagamento','observacao_pagamento','atualizado_em'])
         or upper(coalesce(new.status_pagamento,'')) not in ('COMPROVANTE ENVIADO','AGUARDANDO PAGAMENTO') then
        raise exception 'Cliente só pode enviar comprovante da fatura em aberto.';
      end if;
    end if;
    if not v_new_lote or new.itens_fatura::jsonb is distinct from old.itens_fatura::jsonb
       or new.numero_fatura is distinct from old.numero_fatura or new.valor_total is distinct from old.valor_total
       or new.embarque_id is distinct from old.embarque_id or new.usuario_id is distinct from old.usuario_id
       or new.cliente_faturamento_id is distinct from old.cliente_faturamento_id or new.arquivo_pdf is distinct from old.arquivo_pdf
       or new.vencimento is distinct from old.vencimento or new.tipo_fatura is distinct from old.tipo_fatura
       or new.dados_cliente_faturamento::jsonb is distinct from old.dados_cliente_faturamento::jsonb then
      raise exception 'Não é permitido editar individualmente a fatura consolidada.';
    end if;
    if coalesce(current_setting('hc.fatura_lote_courier',true),'') <> 'baixar' and (
      new.recibo_pdf is distinct from old.recibo_pdf or new.data_pagamento is distinct from old.data_pagamento
      or new.valor_pago is distinct from old.valor_pago or
      (upper(coalesce(new.status_pagamento::text,'')) in ('PAGO','CONFIRMADO','PAGAMENTO CONFIRMADO') and new.status_pagamento is distinct from old.status_pagamento)
    ) then raise exception 'Baixe o recebimento pela tela Faturamento em lote.'; end if;
  elsif not v_new_lote and new.embarque_id is not null and upper(coalesce(new.tipo_fatura::text,'FRETE')) <> 'AGENTE_CARGA' then
    if exists(select 1 from public.faturas f where f.dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true'
      and f.itens_fatura::jsonb @> jsonb_build_array(jsonb_build_object('embarque_id',new.embarque_id::text))) then
      raise exception 'Este AWB já pertence a uma fatura consolidada Courier.';
    end if;
  end if;
  return new;
end $$;

create or replace function public.hc_fatura_lote_courier_proteger_financeiro()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_vinculado boolean;
begin
  if coalesce(current_setting('hc.fatura_lote_courier',true),'') in ('emitir','baixar') then
    if TG_OP='DELETE' then return old; else return new; end if;
  end if;
  if TG_OP='INSERT' then
    -- Protege contra criação de uma segunda cobrança de frete para o MESMO embarque.
    if exists(select 1 from public.faturas f where f.dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true'
      and (f.itens_fatura::jsonb @> jsonb_build_array(jsonb_build_object('embarque_id',new.embarque_id::text))
        or exists(select 1 from jsonb_array_elements(f.itens_fatura) i where regexp_replace(upper(coalesce(i->>'awb','')),'[^A-Z0-9]','','g') = regexp_replace(upper(coalesce(new.awb,'')),'[^A-Z0-9]','','g'))))
      and upper(coalesce(new.servico::text,'')) !~ 'FORMAL|AGENTE|MAR[IÍ]TIM|A[EÉ]REO' then
      raise exception 'AWB já faturado em lote. Não crie outro lançamento de frete.';
    end if;
    return new;
  end if;
  select exists(select 1 from public.faturas f where f.dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true'
    and f.itens_fatura::jsonb @> jsonb_build_array(jsonb_build_object('financeiro_id',old.id::text))) into v_vinculado;
  if not v_vinculado then if TG_OP='DELETE' then return old; else return new; end if; end if;
  if auth.uid() is not null and not public.hc_fatura_lote_courier_disponivel() then raise exception 'Apenas administradores podem alterar financeiro do lote.'; end if;
  if TG_OP='DELETE' then raise exception 'Financeiro vinculado a uma fatura em lote não pode ser excluído individualmente.'; end if;
  if new.valor_cobranca is distinct from old.valor_cobranca or new.recebimento is distinct from old.recebimento
     or new.fatura is distinct from old.fatura or new.embarque_id is distinct from old.embarque_id
     or new.awb is distinct from old.awb or new.vencimento_cobranca is distinct from old.vencimento_cobranca then
    raise exception 'Cobrança/recebimento vinculado a uma fatura em lote. Use a tela Faturamento em lote.';
  end if;
  return new; -- Custos reais (compra, DTA, terceiros) continuam editáveis.
end $$;

drop trigger if exists hc_fatura_lote_courier_proteger_fatura on public.faturas;
create trigger hc_fatura_lote_courier_proteger_fatura before insert or update or delete on public.faturas
for each row execute function public.hc_fatura_lote_courier_proteger_fatura();
drop trigger if exists hc_fatura_lote_courier_proteger_financeiro on public.financeiro_embarques;
create trigger hc_fatura_lote_courier_proteger_financeiro before insert or update or delete on public.financeiro_embarques
for each row execute function public.hc_fatura_lote_courier_proteger_financeiro();

-- Índice parcial só para os novos lotes, não altera a lógica de faturas antigas.
create index if not exists hc_fatura_lote_courier_itens_idx on public.faturas using gin ((itens_fatura::jsonb))
  where dados_cliente_faturamento::jsonb->>'hc_lote_courier'='true';

revoke all on function public.hc_fatura_lote_courier_disponivel() from public, anon;
revoke all on function public.hc_fatura_lote_courier_emitir(text,text,date,text,jsonb,text,boolean) from public, anon;
revoke all on function public.hc_fatura_lote_courier_baixar(text,date,numeric,text,text,text,text) from public, anon;
revoke all on function public.hc_fatura_lote_courier_proteger_fatura() from public, anon, authenticated;
revoke all on function public.hc_fatura_lote_courier_proteger_financeiro() from public, anon, authenticated;
grant execute on function public.hc_fatura_lote_courier_disponivel() to authenticated;
grant execute on function public.hc_fatura_lote_courier_emitir(text,text,date,text,jsonb,text,boolean) to authenticated;
grant execute on function public.hc_fatura_lote_courier_baixar(text,date,numeric,text,text,text,text) to authenticated;
-- Políticas restritivas só para faturas novas em lote (não alteram as permissões das faturas antigas).
create policy hc_lote_courier_select on public.faturas as restrictive for select to authenticated
using (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true'
  or public.hc_fatura_lote_courier_disponivel()
  or (visivel_cliente is true and (usuario_id=auth.uid() or exists(select 1 from public.fatura_clientes fc where fc.fatura_id=faturas.id and fc.cliente_id=auth.uid()))));
create policy hc_lote_courier_update on public.faturas as restrictive for update to authenticated
using (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true'
  or public.hc_fatura_lote_courier_disponivel()
  or (visivel_cliente is true and (usuario_id=auth.uid() or exists(select 1 from public.fatura_clientes fc where fc.fatura_id=faturas.id and fc.cliente_id=auth.uid()))))
with check (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true'
  or public.hc_fatura_lote_courier_disponivel()
  or (visivel_cliente is true and (usuario_id=auth.uid() or exists(select 1 from public.fatura_clientes fc where fc.fatura_id=faturas.id and fc.cliente_id=auth.uid()))));
create policy hc_lote_courier_anon_select on public.faturas as restrictive for select to anon
using (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true');
create policy hc_lote_courier_anon_update on public.faturas as restrictive for update to anon
using (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true')
with check (coalesce(dados_cliente_faturamento->>'hc_lote_courier','false') <> 'true');
-- Mantém o padrão legado de URL pública, mas não permite listar, modificar ou apagar
-- os PDFs consolidados por terceiros através da API de Storage.
create policy hc_lote_courier_storage on storage.objects as restrictive for all to authenticated
using (bucket_id <> 'faturas' or name not like 'lote-courier/%' or public.hc_fatura_lote_courier_disponivel())
with check (bucket_id <> 'faturas' or name not like 'lote-courier/%' or public.hc_fatura_lote_courier_disponivel());
commit;
