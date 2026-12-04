import test from 'node:test'
import assert from 'node:assert'
import { telefonoDeCelular, celularLegible, celularesEnChat, claveVinculo } from '../lib/social-vinculo.js'

test('normaliza las formas en que se escribe un celular', () => {
  for (const x of ['0991234567', '991234567', '+593 99 123 4567', '593-99-123-4567', '593991234567', '099.123.4567'])
    assert.strictEqual(telefonoDeCelular(x), '593991234567', x)
})

test('rechaza lo que no es un celular de Ecuador', () => {
  for (const x of ['', null, '022345678', '12025550143', '0891234567', '1712345678', 'abc'])
    assert.strictEqual(telefonoDeCelular(x), '', String(x))
})

test('celular legible', () => {
  assert.strictEqual(celularLegible('593991234567'), '099 123 4567')
})

test('detecta el celular que escribió el cliente, el más reciente primero', () => {
  const msgs = [
    { from: 'user', text: 'hola mi número es 0987654321' },
    { from: 'agent', text: 'nuestro WhatsApp es 0999999999' },
    { from: 'user', text: 'mejor escríbeme al +593 99 123 4567 porfa' },
    { from: 'user', text: 'repito 0991234567' },
  ]
  assert.deepStrictEqual(celularesEnChat(msgs), ['593991234567', '593987654321'])
})

test('no saca un celular del medio de una cédula ni de un número largo', () => {
  const msgs = [{ from: 'user', text: 'cédula 1712345678, pedido 199123456789, depósito 98765432' }]
  assert.deepStrictEqual(celularesEnChat(msgs), [])
})

test('sin mensajes no revienta', () => {
  assert.deepStrictEqual(celularesEnChat(undefined), [])
  assert.deepStrictEqual(celularesEnChat([{ from: 'user' }]), [])
})

test('clave del vínculo', () => {
  assert.strictEqual(claveVinculo('ig', '123'), 'IG:123')
})
