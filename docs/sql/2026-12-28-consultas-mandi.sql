-- Aplicada el 28-dic-2026 como migración `consultas_mandi` (registro de Supabase).
-- 🙋 Lo que Mandi (la ronda) le preguntó a Rodrigo y sigue sin resolverse.
-- La tabla INFORMA; se responde siempre por WhatsApp. Código corrido, no por día.
create sequence if not exists inbox.consultas_c_seq start 700;
create sequence if not exists inbox.consultas_p_seq start 200;
create table if not exists inbox.consultas_mandi (
  cuenta        text not null,
  codigo        text not null,
  tipo          text not null check (tipo in ('CONSULTA','PAGO')),
  estado        text not null default 'ABIERTA' check (estado in ('ABIERTA','RESPONDIDA')),
  cliente       text,
  celular       text,
  canal         text,
  pedido_id     text,
  detalle       text,
  pregunta      text not null,
  foto_url      text,
  wa_message_id text,          -- el WhatsApp que le llegó a Rodrigo (null = no salió)
  motivo        text,          -- respondida pero trabada: qué falta
  respuesta     text,          -- qué decidió Rodrigo
  creada_en     timestamptz not null default now(),
  cerrada_en    timestamptz,
  primary key (cuenta, codigo)
);
alter table inbox.consultas_mandi enable row level security;
create index if not exists consultas_mandi_abiertas_idx on inbox.consultas_mandi (cuenta, creada_en) where estado = 'ABIERTA';

create or replace function inbox.codigo_consulta() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.codigo is null or new.codigo = '' then
    new.codigo := case when new.tipo = 'PAGO' then 'P' || nextval('inbox.consultas_p_seq')
                       else 'C' || nextval('inbox.consultas_c_seq') end;
  end if;
  return new;
end $$;
drop trigger if exists consultas_mandi_codigo on inbox.consultas_mandi;
create trigger consultas_mandi_codigo before insert on inbox.consultas_mandi
  for each row execute function inbox.codigo_consulta();

grant select, insert, update on inbox.consultas_mandi to service_role;
grant usage on sequence inbox.consultas_c_seq, inbox.consultas_p_seq to service_role;
revoke all on inbox.consultas_mandi from anon, authenticated;

-- 29-dic-2026, migración `consultas_mandi_motivo_en`. Cuándo se trabó: una
-- respuesta POSTERIOR vuelve a sacar la tarjeta de la página.
alter table inbox.consultas_mandi add column if not exists motivo_en timestamptz;
