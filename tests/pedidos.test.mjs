import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extrairPedidos,
  CODE128,
  code128Simbolos,
  code128Barras,
  criarLista,
  contarPassados,
  passarAtual,
  posicaoNaEmpresa,
} from '../js/pedidos.js';

const nums = (texto) => extrairPedidos(texto).grupos.flatMap((g) => g.numeros);

test('extrai um número de venda por linha, na ordem', () => {
  const r = extrairPedidos('2000009876543210\n2000009876543211\r\n2000009876543212');
  assert.deepEqual(r.grupos, [{ empresa: '', numeros: ['2000009876543210', '2000009876543211', '2000009876543212'] }]);
  assert.equal(r.repetidos, 0);
  assert.deepEqual(r.ignoradas, []);
});

test('aceita #, vírgulas, espaços e número no meio da frase', () => {
  const r = extrairPedidos('Venda #2000009876543210\n2000009876543211, 2000009876543212; 2000009876543213.');
  assert.equal(r.total, 4);
  assert.equal(r.grupos[0].numeros[0], '2000009876543210');
  assert.equal(r.grupos[0].numeros[3], '2000009876543213');
});

test('reconhece os pedidos de 5 dígitos do Bling', () => {
  assert.deepEqual(nums('48213\n48214\n48215'), ['48213', '48214', '48215']);
  assert.deepEqual(nums('48213, 48214 48215'), ['48213', '48214', '48215']);
  assert.deepEqual(nums('48213,48214'), ['48213', '48214']);
  assert.deepEqual(nums('Pedido nº 48213'), ['48213']);
  assert.deepEqual(nums('00482'), ['00482']);
});

test('não confunde preço nem SKU com pedido de 5 dígitos', () => {
  assert.deepEqual(nums('48213 R$ 1234,56 15/12/2026'), ['48213']);
  assert.deepEqual(nums('1 - SGR-0501\n2 - TC70\n1 - AMQD-0501-DA'), []);
});

test('remove repetidos e conta quantos eram', () => {
  const r = extrairPedidos('2000009876543210\n2000009876543210\n2000009876543211');
  assert.equal(r.total, 2);
  assert.equal(r.repetidos, 1);
});

test('ignora datas, preços e itens de lista', () => {
  const r = extrairPedidos('*FERCRIS* — 15/12/2026\n15-12-2026\nR$ 1.234,00\n2 - TC70\n2000009876543210');
  assert.deepEqual(r.grupos, [{ empresa: 'FERCRIS', numeros: ['2000009876543210'] }]);
  assert.equal(r.ignoradas.length, 3);
});

test('aceita número de pedido com letras', () => {
  assert.deepEqual(nums('241215ABC7XY'), ['241215ABC7XY']);
});

test('texto vazio não quebra', () => {
  assert.deepEqual(extrairPedidos(''), { grupos: [], total: 0, repetidos: 0, ignoradas: [] });
  assert.deepEqual(nums(null), []);
});

test('tabela do Code 128: 107 símbolos únicos com a largura certa', () => {
  assert.equal(CODE128.length, 107);
  assert.equal(new Set(CODE128).size, 107);
  CODE128.forEach((p, i) => {
    const soma = [...p].reduce((s, d) => s + Number(d), 0);
    assert.equal(soma, i === 106 ? 13 : 11, `símbolo ${i}`);
  });
});

test('número par usa só o conjunto C', () => {
  // 105 (início C), 12, 34, verificador (105 + 12 + 68) % 103 = 82, fim
  assert.deepEqual(code128Simbolos('1234'), [105, 12, 34, 82, 106]);
});

test('número ímpar começa no conjunto B e troca para o C', () => {
  const s = code128Simbolos('12345');
  assert.deepEqual(s.slice(0, 5), [104, 17, 99, 23, 45]);
  assert.equal(s[5], (104 + 17 + 99 * 2 + 23 * 3 + 45 * 4) % 103);
});

test('número de venda de 16 dígitos cabe em 123 módulos', () => {
  const { barras, total } = code128Barras('2000009876543210');
  assert.equal(total, 123);
  assert.equal(barras[0].x, 0);
  const ultima = barras[barras.length - 1];
  assert.equal(ultima.x + ultima.largura, total);
});

test('Code 128 recusa caractere fora do ASCII', () => {
  assert.throws(() => code128Simbolos('VENDÁ123'));
  assert.throws(() => code128Simbolos(''));
});

test('passarAtual avança, dá a volta e avisa quando acaba', () => {
  const l = criarLista([{ empresa: 'X', numeros: ['a', 'b', 'c'] }]);
  l.atual = 1;
  assert.equal(passarAtual(l), true);
  assert.equal(l.atual, 2);
  assert.equal(passarAtual(l), true);
  assert.equal(l.atual, 0);
  assert.equal(passarAtual(l), false);
  assert.equal(contarPassados(l), 3);
});

const LISTA_REAL = `FERCRIS
45876
45972
45969
45967
45960
45956
45952
45946
45941
45935
45933
45929
45924
45917
45916
45911
45910
45906`;

test('lista real do WhatsApp: empresa sem asteriscos e 18 pedidos', () => {
  const r = extrairPedidos(LISTA_REAL);
  assert.equal(r.grupos.length, 1);
  assert.equal(r.grupos[0].empresa, 'FERCRIS');
  assert.equal(r.total, 18);
  assert.equal(r.grupos[0].numeros[0], '45876');
  assert.equal(r.grupos[0].numeros[17], '45906');
  assert.deepEqual(r.ignoradas, []);
});

test('duas empresas ficam separadas, e o mesmo número vale nas duas', () => {
  const r = extrairPedidos(LISTA_REAL + '\n\nCERCAL\n45876\n12001\n12001');
  assert.deepEqual(r.grupos.map((g) => [g.empresa, g.numeros.length]), [['FERCRIS', 18], ['CERCAL', 2]]);
  assert.equal(r.repetidos, 1);
  const l = criarLista(r.grupos);
  assert.equal(l.itens.length, 20);
  assert.deepEqual(posicaoNaEmpresa(l, 0), { emp: 'FERCRIS', pos: 1, total: 18 });
  assert.deepEqual(posicaoNaEmpresa(l, 19), { emp: 'CERCAL', pos: 2, total: 2 });
});

test('saudação antes da lista não vira empresa', () => {
  const r = extrairPedidos('Bom dia\nFERCRIS\n45876');
  assert.deepEqual(r.grupos, [{ empresa: 'FERCRIS', numeros: ['45876'] }]);
  assert.deepEqual(r.ignoradas, ['Bom dia']);
});
