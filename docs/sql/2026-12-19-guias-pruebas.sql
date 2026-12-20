-- 🚚 GUÍAS: el check de cada pendiente (nombre, celular, cédula, dirección) contra
-- el cliente más parecido del CRM. Lo arma lib/guias-pruebas.js y lo pintan el
-- inbox y el calendario de guías del CRM. Solo agrega una columna que puede ir vacía.
alter table inbox.guias_servientrega add column if not exists pruebas jsonb;
comment on column inbox.guias_servientrega.pruebas is
  'Check de la guía contra los clientes más parecidos: [{cliente, celular, pedido, checks:[{dato, estado, texto}]}]';
