-- 🗑️ Botón Descartar de la tabla de consultas (MANDI e IND comparten la tabla).
alter table inbox.consultas_mandi drop constraint consultas_mandi_estado_check,
  add constraint consultas_mandi_estado_check check (estado in ('ABIERTA','RESPONDIDA','DESCARTADA'));
