// Aba Pedidos: reconhecer números de venda e gerar o Code 128.
// Módulo puro, sem DOM — testável em Node.

// Tira os números de venda de um texto colado, separados por empresa:
//   FERCRIS
//   45876
//   45972
// O nome pode vir com asteriscos e data. Os números podem estar um por linha,
// separados por espaço/vírgula, com "#" na frente ou no meio de uma frase.
export function extrairPedidos(texto) {
  const grupos = [];
  const ignoradas = [];
  let repetidos = 0;
  let empresa = '';
  let cabecalho = null; // nome lido que ainda não teve nenhum número embaixo

  for (const bruta of String(texto || '').split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    const numeros = numerosDaLinha(linha);

    if (!numeros.length) {
      const nome = nomeDeEmpresa(linha);
      if (!nome) { ignoradas.push(linha); continue; }
      if (cabecalho) ignoradas.push(cabecalho);
      cabecalho = linha;
      empresa = nome;
      continue;
    }

    cabecalho = null;
    let grupo = grupos.find((g) => g.empresa === empresa);
    if (!grupo) grupos.push((grupo = { empresa, numeros: [] }));
    for (const n of numeros) {
      // Só é repetido dentro da mesma empresa: são contas separadas no ERP.
      if (grupo.numeros.includes(n)) repetidos++;
      else grupo.numeros.push(n);
    }
  }
  if (cabecalho) ignoradas.push(cabecalho);
  return { grupos, total: grupos.reduce((s, g) => s + g.numeros.length, 0), repetidos, ignoradas };
}

function numerosDaLinha(linha) {
  const semPrecos = linha.replace(/(^|\s)[\d.]+,\d{2}(?=\s|$)/g, ' ');
  return semPrecos
    .split(/[\s,;|]+/)
    .map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))
    .filter(pareceNumeroDeVenda);
}

// Linha só com um nome curto, tirando asteriscos e data.
function nomeDeEmpresa(linha) {
  const nome = linha
    .replace(/\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?/g, '')
    .replace(/\*/g, '')
    .replace(/[\s:–—-]+$/, '')
    .trim();
  return /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ&. ]{1,29}$/.test(nome) ? nome.toUpperCase() : '';
}

// Os pedidos do Bling têm normalmente 5 dígitos. Só com números, 4 já bastam;
// misturado com letras exige mais, para não confundir com SKU (SGR-0501).
function pareceNumeroDeVenda(n) {
  if (/^\d{4,40}$/.test(n)) return true;
  if (!/^[A-Za-z0-9-]{6,40}$/.test(n)) return false;
  if (/^\d{1,4}-\d{1,2}-\d{1,4}$/.test(n)) return false; // data
  return n.replace(/\D/g, '').length >= 5;
}

// Larguras (barra, espaço, barra…) de cada símbolo do Code 128.
export const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232 2331112'
).split(' ');

const PARA_C = 99;
const INICIO_B = 104;
const INICIO_C = 105;
const FIM = 106;

// Sequência de símbolos. Números vão de dois em dois dígitos (conjunto C),
// o que deixa as barras mais largas e fáceis de ler na tela.
export function code128Simbolos(texto) {
  const t = String(texto);
  if (!t || /[^\x20-\x7e]/.test(t)) throw new Error('Texto não suportado pelo Code 128');
  const s = [];
  if (/^\d{2,}$/.test(t)) {
    let i = 0;
    if (t.length % 2) {
      s.push(INICIO_B, t.charCodeAt(0) - 32, PARA_C);
      i = 1;
    } else {
      s.push(INICIO_C);
    }
    for (; i < t.length; i += 2) s.push(Number(t.slice(i, i + 2)));
  } else {
    s.push(INICIO_B);
    for (const ch of t) s.push(ch.charCodeAt(0) - 32);
  }
  const soma = s.reduce((acc, v, i) => acc + v * (i || 1), 0);
  s.push(soma % 103, FIM);
  return s;
}

// Barras prontas para desenhar: posição e largura em módulos.
export function code128Barras(texto) {
  const barras = [];
  let x = 0;
  for (const simbolo of code128Simbolos(texto)) {
    [...CODE128[simbolo]].forEach((largura, i) => {
      if (i % 2 === 0) barras.push({ x, largura: Number(largura) });
      x += Number(largura);
    });
  }
  return { barras, total: x };
}

// ---------- Lista de pedidos a passar ----------
export function criarLista(grupos) {
  return { atual: 0, itens: grupos.flatMap((g) => g.numeros.map((n) => ({ n, emp: g.empresa, ok: false }))) };
}

// Posição do pedido dentro da empresa dele.
export function posicaoNaEmpresa(lista, i) {
  const emp = lista.itens[i].emp;
  const daEmpresa = lista.itens.filter((p) => p.emp === emp);
  return { emp, pos: daEmpresa.indexOf(lista.itens[i]) + 1, total: daEmpresa.length };
}

export function contarPassados(lista) {
  return lista.itens.filter((i) => i.ok).length;
}

// Marca o pedido aberto como passado e vai para o próximo pendente (dando a
// volta na lista). Retorna false quando não sobra nenhum.
export function passarAtual(lista) {
  const total = lista.itens.length;
  lista.itens[lista.atual].ok = true;
  for (let d = 1; d < total; d++) {
    const i = (lista.atual + d) % total;
    if (!lista.itens[i].ok) {
      lista.atual = i;
      return true;
    }
  }
  return false;
}
