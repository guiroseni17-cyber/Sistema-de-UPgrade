const STORAGE_KEY_CACHE = 'conexao_iphone_cache_v4';
const STORAGE_KEY_RASCUNHO = 'conexao_iphone_rascunho_v4';
const MSG_RASCUNHO = '✏️ Alterações locais não publicadas neste aparelho. Para valer para todos: Tabela de Preços → Exportar JSON e substituir o precos.json.';

let tabelaEntrada = {};
let precoPorEstado = {};
let jurosTab = {};
let comboValor = 600;
let precosCompartilhados = null; // cópia oficial lida do precos.json

function escaparHtml(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function limparNome(n) {
    return String(n).replace(/['"`<>\\]/g, '').trim();
}

function sanitizarPrecos(d) {
    d = d || {};
    const num = v => Math.max(0, parseFloat(v) || 0);
    const out = { versao: String(d.versao || ''), comboValor: num(d.comboValor ?? 600), jurosTab: {}, precoPorEstado: {}, tabelaEntrada: {} };
    Object.entries(d.jurosTab || {}).forEach(([k, v]) => { out.jurosTab[parseInt(k)] = num(v); });
    Object.entries(d.precoPorEstado || {}).forEach(([m, est]) => {
        const nome = limparNome(m);
        if (nome) out.precoPorEstado[nome] = { 'Novo (Lacrado)': num(est?.['Novo (Lacrado)']), 'Semi-novo': num(est?.['Semi-novo']) };
    });
    Object.entries(d.tabelaEntrada || {}).forEach(([m, t]) => {
        const nome = limparNome(m);
        if (nome) out.tabelaEntrada[nome] = { A: num(t?.A), B: num(t?.B), bateria: num(t?.bateria), tela: num(t?.tela), tampa: num(t?.tampa) };
    });
    return out;
}

function aplicarPrecos(d) {
    tabelaEntrada = d.tabelaEntrada;
    precoPorEstado = d.precoPorEstado;
    jurosTab = d.jurosTab;
    comboValor = d.comboValor;
    const r = document.getElementById('rotuloComboValor');
    if (r) r.textContent = comboValor.toLocaleString('pt-BR');
}

function lerJSONStorage(chave) {
    try { return JSON.parse(localStorage.getItem(chave)); } catch (e) { return null; }
}

function mostrarAvisoPrecos(texto, tipo) {
    const el = document.getElementById('avisoPrecos');
    if (!el) return;
    el.textContent = texto || '';
    el.className = 'aviso-precos ' + (tipo || '');
    el.style.display = texto ? 'block' : 'none';
}

async function carregarPrecos() {
    let aviso = '', tipo = '';
    try {
        const resp = await fetch('precos.json', { cache: 'no-store' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        precosCompartilhados = sanitizarPrecos(await resp.json());
        try { localStorage.setItem(STORAGE_KEY_CACHE, JSON.stringify(precosCompartilhados)); } catch (e) {}
    } catch (e) {
        const cache = lerJSONStorage(STORAGE_KEY_CACHE);
        if (cache) {
            precosCompartilhados = sanitizarPrecos(cache);
            aviso = '⚠️ Não consegui abrir o precos.json. Usando a última tabela salva neste aparelho (versão ' + (precosCompartilhados.versao || '?') + '). Confira os preços antes de enviar.';
            tipo = 'alerta';
        } else {
            precosCompartilhados = sanitizarPrecos({});
            aviso = '⛔ Não consegui carregar os preços (precos.json). Abra o sistema por um endereço web ou servidor local, e não direto pelo arquivo.';
            tipo = 'erro';
        }
    }
    aplicarPrecos(sanitizarPrecos(precosCompartilhados));

    const rasc = lerJSONStorage(STORAGE_KEY_RASCUNHO);
    if (rasc && rasc.baseVersao === precosCompartilhados.versao) {
        aplicarPrecos(sanitizarPrecos(rasc.dados));
        aviso = MSG_RASCUNHO; tipo = 'info';
    } else if (rasc) {
        try { localStorage.removeItem(STORAGE_KEY_RASCUNHO); } catch (e) {}
    }
    mostrarAvisoPrecos(aviso, tipo);
}

// Alterações feitas no editor ficam só neste aparelho até o precos.json ser atualizado
function salvarTabelasStorage() {
    try {
        localStorage.setItem(STORAGE_KEY_RASCUNHO, JSON.stringify({
            baseVersao: precosCompartilhados?.versao || '',
            dados: { versao: precosCompartilhados?.versao || '', comboValor, jurosTab, precoPorEstado, tabelaEntrada }
        }));
        mostrarAvisoPrecos(MSG_RASCUNHO, 'info');
        const status = document.getElementById('statusSalvarTabela');
        if (status) status.textContent = '✓ Alteração salva neste aparelho (ainda não publicada para a equipe).';
    } catch (e) {}
}

let modeloVendaSelecionado = "";
let modeloEntradaSelecionado = "";
let ultimoModeloAdicionado = "";
let famVendaAtiva = "";
let famEntradaAtiva = "";
let pixReversoCalculado = 0;
const historicoSessao = [];

function normalizarBusca(texto) {
    return (texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function formatarMoedaBR(valor) {
    return (Number.isFinite(valor) ? valor : 0).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function renderizarGridVenda() {
    const estado = document.getElementById('estadoCompra').value;
    document.getElementById('badgeEstadoVenda').innerText = estado;

    const termo = document.getElementById('buscaVenda').value;
    const tokens = normalizarBusca(termo).split(/\s+/).filter(Boolean);
    const grid = document.getElementById('gridModelosVenda');

    const modelosFiltrados = Object.keys(precoPorEstado).filter(m => {
        const matchFam = !famVendaAtiva || m.startsWith(famVendaAtiva + ' ') || m === famVendaAtiva;
        const alvo = normalizarBusca(`iphone ${m}`);
        const matchTokens = tokens.every(t => alvo.includes(t));
        return matchFam && matchTokens;
    });

    if (tokens.length > 0 && modelosFiltrados.length === 1 && modeloVendaSelecionado !== modelosFiltrados[0]) {
        modeloVendaSelecionado = modelosFiltrados[0];
    }

    if (modelosFiltrados.length === 0) {
        grid.innerHTML = `<div style="grid-column:1/-1; font-size:12px; color:var(--text-muted); padding:12px;">Nenhum modelo encontrado para "${escaparHtml(termo)}".</div>`;
        return;
    }

    grid.innerHTML = modelosFiltrados.map(m => {
        const preco = precoPorEstado[m]?.[estado] || 0;
        const ativo = modeloVendaSelecionado === m;
        return `
            <button type="button" class="model-tile ${ativo ? 'selected' : ''} ${preco <= 0 ? 'no-price' : ''}" onclick="selecionarModeloVenda('${m.replace(/'/g, "\\'")}')">
                <span class="tile-name">iPhone ${m}</span>
                <span class="tile-price ${preco <= 0 ? 'muted' : ''}">
                    ${preco > 0 ? 'R$ ' + formatarMoedaBR(preco) : 'Sem preço (' + estado + ')'}
                </span>
            </button>
        `;
    }).join('');
}

function selecionarModeloVenda(modelo) {
    modeloVendaSelecionado = (modeloVendaSelecionado === modelo) ? '' : modelo;
    renderizarGridVenda();
    atualizarValores();
}

function renderizarGridEntrada() {
    const termo = document.getElementById('buscaEntrada').value;
    const tokens = normalizarBusca(termo).split(/\s+/).filter(Boolean);
    const grid = document.getElementById('gridModelosEntrada');

    const modelosFiltrados = Object.keys(tabelaEntrada).filter(m => {
        const matchFam = !famEntradaAtiva || m.startsWith(famEntradaAtiva + ' ') || m === famEntradaAtiva;
        const alvo = normalizarBusca(`iphone ${m}`);
        const matchTokens = tokens.every(t => alvo.includes(t));
        return matchFam && matchTokens;
    });

    if (tokens.length > 0 && modelosFiltrados.length === 1 && modeloEntradaSelecionado !== modelosFiltrados[0]) {
        modeloEntradaSelecionado = modelosFiltrados[0];
        atualizarCondicoes();
        return;
    }

    const cardNenhum = (!famEntradaAtiva && tokens.length === 0) ? `
        <button type="button" class="model-tile ${modeloEntradaSelecionado === '' ? 'selected-trade' : ''}" onclick="selecionarModeloEntrada('')">
            <span class="tile-name">Nenhum aparelho</span>
            <span class="tile-price muted">Apenas PIX / Cartão</span>
        </button>
    ` : '';

    grid.innerHTML = cardNenhum + modelosFiltrados.map(m => {
        const valA = tabelaEntrada[m]?.A || 0;
        const ativo = modeloEntradaSelecionado === m;
        return `
            <button type="button" class="model-tile ${ativo ? 'selected-trade' : ''}" onclick="selecionarModeloEntrada('${m.replace(/'/g, "\\'")}')">
                <span class="tile-name">iPhone ${m}</span>
                <span class="tile-price trade-price">R$ ${formatarMoedaBR(valA)}</span>
            </button>
        `;
    }).join('');
}

function selecionarModeloEntrada(modelo) {
    modeloEntradaSelecionado = (modeloEntradaSelecionado === modelo) ? '' : modelo;
    renderizarGridEntrada();
    atualizarCondicoes();
}

function atualizarCondicoes() {
    const container = document.getElementById('condicoes');
    container.innerHTML = "";

    if (!modeloEntradaSelecionado || !tabelaEntrada[modeloEntradaSelecionado]) {
        container.style.display = "none";
        atualizarValores();
        return;
    }

    container.style.display = "grid";
    const dados = tabelaEntrada[modeloEntradaSelecionado];
    container.innerHTML = `
        <label class="check-pill"><input type="checkbox" class="penalidade" value="${dados.B}"> Cat. B (-R$${dados.B})</label>
        <label class="check-pill"><input type="checkbox" class="penalidade" value="${dados.bateria}"> Bateria (-R$${dados.bateria})</label>
        <label class="check-pill"><input type="checkbox" class="penalidade" value="${dados.tela}"> Tela (-R$${dados.tela})</label>
        <label class="check-pill"><input type="checkbox" class="penalidade" value="${dados.tampa}"> Tampa (-R$${dados.tampa})</label>
    `;

    container.querySelectorAll('input').forEach(cb => cb.addEventListener('change', atualizarValores));
    atualizarValores();
}

function getPrecoModelo() {
    const estado = document.getElementById('estadoCompra').value;
    return precoPorEstado[modeloVendaSelecionado]?.[estado] || 0;
}

function calcularPenalidades() {
    let total = 0;
    document.querySelectorAll('.penalidade:checked').forEach(cb => total += parseFloat(cb.value));
    return total;
}

function calcularAcessorios() {
    let total = 0;
    let lista = [];
    document.querySelectorAll('.acessorio:checked').forEach(cb => {
        total += parseFloat(cb.value);
        lista.push(cb.dataset.nome);
    });
    return { total, lista };
}

function calcularParcelaComJuros(valorTotal, qtdParcelas) {
    if (qtdParcelas <= 1) return valorTotal;
    const taxa = jurosTab[qtdParcelas] || 12;
    return (valorTotal * (1 + taxa / 100)) / qtdParcelas;
}

function getEntradaEfetivaAtual() {
    const valorBaseEntrada = modeloEntradaSelecionado ? (tabelaEntrada[modeloEntradaSelecionado]?.A || 0) : 0;
    const penalidades = calcularPenalidades();
    const ajusteEntrada = parseFloat(document.getElementById('variacao').value) || 0;
    const entradaEfetiva = valorBaseEntrada > 0 ? Math.max(0, valorBaseEntrada - penalidades + ajusteEntrada) : 0;
    return { modeloEntrada: modeloEntradaSelecionado, valorBaseEntrada, penalidades, ajusteEntrada, entradaEfetiva };
}

function taxaDoPrazo(n) {
    if (n <= 1) return 0;
    return jurosTab[n] ?? 12;
}

function calcularReversoPrazo(saldoAntesPix, parcelaAlvo, n) {
    const taxa = taxaDoPrazo(n);
    const saldoFinanciavelMax = (parcelaAlvo * n) / (1 + taxa / 100);
    const pix = Math.max(0, Math.ceil(saldoAntesPix - saldoFinanciavelMax));
    const financiado = Math.max(0, saldoAntesPix - pix);
    const parcelaReal = (financiado * (1 + taxa / 100)) / n;
    return { n, pix, financiado, parcelaReal };
}

function aplicarReversoPrazo(n) {
    const saldo = ultimoSaldoReverso;
    const parcelaAlvo = parseFloat(document.getElementById('parcelaAlvo').value) || 0;
    if (parcelaAlvo <= 0 || saldo <= 0) return;
    document.getElementById('prazoAlvo').value = n;
    document.getElementById('entradaPix').value = calcularReversoPrazo(saldo, parcelaAlvo, n).pix;
    document.getElementById('forma').value = n;
    atualizarValores();
}

let ultimoSaldoReverso = 0;

function atualizarCalculoReverso(saldoAntesPix) {
    const parcelaAlvo = parseFloat(document.getElementById('parcelaAlvo').value) || 0;
    const prazoAlvo = parseInt(document.getElementById('prazoAlvo').value) || 18;
    const box = document.getElementById('resultadoReverso');
    const tabela = document.getElementById('tabelaReverso');
    ultimoSaldoReverso = saldoAntesPix;

    if (parcelaAlvo <= 0 || saldoAntesPix <= 0) {
        box.style.display = 'none';
        tabela.style.display = 'none';
        pixReversoCalculado = 0;
        return;
    }

    const r = calcularReversoPrazo(saldoAntesPix, parcelaAlvo, prazoAlvo);
    pixReversoCalculado = r.pix;

    box.style.display = 'flex';
    const textoEl = document.getElementById('textoReverso');
    if (r.pix === 0) {
        textoEl.innerHTML = `Em ${prazoAlvo}x já cabe na parcela!`;
    } else {
        textoEl.innerHTML = `PIX necessário: <strong>R$ ${formatarMoedaBR(r.pix)}</strong> (${prazoAlvo}x de R$ ${formatarMoedaBR(parcelaAlvo)})`;
    }

    let linhas = '';
    for (let n = 1; n <= 18; n++) {
        const x = calcularReversoPrazo(saldoAntesPix, parcelaAlvo, n);
        const cabe = x.pix === 0;
        linhas += `<tr class="${n === prazoAlvo ? 'sel' : ''}" onclick="aplicarReversoPrazo(${n})" title="Clique para aplicar ${n}x">
            <td>${n}x</td>
            <td class="${cabe ? 'ok' : ''}">${cabe ? 'Já cabe' : 'R$ ' + formatarMoedaBR(x.pix)}</td>
            <td>R$ ${formatarMoedaBR(x.parcelaReal)}</td>
        </tr>`;
    }
    tabela.innerHTML = `<table>
        <thead><tr><th>Prazo</th><th>PIX necessário</th><th>Parcela final</th></tr></thead>
        <tbody>${linhas}</tbody></table>
        <div class="reverse-hint">Parcela alvo: R$ ${formatarMoedaBR(parcelaAlvo)} · clique numa linha para aplicar PIX + prazo</div>`;
    tabela.style.display = 'block';
}

function atualizarValores() {
    const precoVenda = getPrecoModelo();
    document.getElementById('heroModeloNome').innerText = modeloVendaSelecionado ? `iPhone ${modeloVendaSelecionado}` : 'Nenhum selecionado';

    const { modeloEntrada, valorBaseEntrada, penalidades, ajusteEntrada, entradaEfetiva } = getEntradaEfetivaAtual();

    const resumoAvaliacao = document.getElementById('resumoAvaliacao');
    if (valorBaseEntrada > 0) {
        resumoAvaliacao.style.display = "flex";
        let detalhes = `Base: R$ ${formatarMoedaBR(valorBaseEntrada)}`;
        if (penalidades > 0) detalhes += ` | Avarias: -R$ ${formatarMoedaBR(penalidades)}`;
        if (ajusteEntrada !== 0) {
            detalhes += ` | Ajuste: ${ajusteEntrada > 0 ? '+' : '-'}R$ ${formatarMoedaBR(Math.abs(ajusteEntrada))}`;
        }
        document.getElementById('detalhesAvaliacao').innerText = detalhes;
        document.getElementById('valorPagoAvaliacao').innerText = `Pago: R$ ${formatarMoedaBR(entradaEfetiva)}`;
        document.getElementById('tagTrocaAtiva').innerText = `${modeloEntrada} (-R$ ${formatarMoedaBR(entradaEfetiva)})`;
    } else {
        resumoAvaliacao.style.display = "none";
        document.getElementById('tagTrocaAtiva').innerText = 'Sem troca';
    }

    const entradaPix = Math.max(0, parseFloat(document.getElementById('entradaPix').value) || 0);
    const desconto = Math.max(0, parseFloat(document.getElementById('desconto').value) || 0);
    const parcelas = parseInt(document.getElementById('forma').value) || 1;
    const acessorios = calcularAcessorios();

    const saldoAntesPix = Math.max(0, (precoVenda + acessorios.total) - entradaEfetiva - desconto);
    atualizarCalculoReverso(saldoAntesPix);

    const valorFinal = Math.max(0, saldoAntesPix - entradaPix);
    const valorParcela = calcularParcelaComJuros(valorFinal, parcelas);

    document.getElementById('displayFinal').innerText = valorFinal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.getElementById('displayParcela').innerText = `Ou ${parcelas}x de ${valorParcela.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;

    if (modeloVendaSelecionado && precoVenda <= 0) {
        document.getElementById('displayFinal').innerText = 'Sem preço';
        document.getElementById('displayParcela').innerText = `Este modelo não tem preço em "${document.getElementById('estadoCompra').value}". Troque o estado ou cadastre o preço.`;
        document.getElementById('textoSimulacao').value = '';
        document.getElementById('textoNotaInterna').value = '';
        atualizarComparador();
        return;
    }
    gerarTextos(precoVenda, entradaEfetiva, modeloEntrada, entradaPix, desconto, valorFinal, parcelas, valorParcela, acessorios.lista);
    atualizarComparador();
}

function separarModeloEGB(modeloRaw) {
    const matchGB = modeloRaw.match(/\b(\d+\s*(?:GB|TB))\b/i);
    const gb = matchGB ? matchGB[1].toUpperCase().replace(/\s+/g, '') : '';
    const nomeLimpo = modeloRaw
        .replace(/\b\d+\s*(?:GB|TB)\b/i, '')
        .replace(/\s+-\s+/g, ' - ')
        .replace(/\s{2,}/g, ' ')
        .trim();

    return { nomeModelo: `iPhone ${nomeLimpo}`, gb };
}

function gerarTextos(preco, entrada, modeloEntrada, entradaPix, desc, total, parcs, vParc, acessorios) {
    const estado = document.getElementById('estadoCompra').value;

    if (!modeloVendaSelecionado) {
        document.getElementById('textoSimulacao').value = "";
        document.getElementById('textoNotaInterna').value = "";
        return;
    }

    const { nomeModelo, gb } = separarModeloEGB(modeloVendaSelecionado);
    const garantiaTexto = estado === 'Semi-novo' ? '3 Meses Pela Loja' : '1 Ano de Garantia Apple';
    const obsTroca = entrada > 0 ? ' (Considerando seu aparelho na troca)' : '';

    const valor12x = calcularParcelaComJuros(total, 12);
    const valor18x = calcularParcelaComJuros(total, 18);

    let texto = `📱 MODELO: ${nomeModelo}\n`;
    texto += `🫙 GB: ${gb}\n`;
    texto += `💡ESTADO: ${estado}\n`;
    if (acessorios.length > 0) {
        texto += `🔌 INCLUSO: ${acessorios.join(', ')}\n`;
    }
    if (entradaPix > 0) {
        texto += `📲 ENTRADA PIX: R$ ${formatarMoedaBR(entradaPix)}\n`;
    }
    texto += `💵 PIX/DINHEIRO: R$ ${formatarMoedaBR(total)}${obsTroca}\n`;
    texto += `🛡️Garantia: ${garantiaTexto}\n`;
    texto += `💳 Parcelamento:\n`;
    if (parcs > 1 && parcs !== 12 && parcs !== 18) {
        texto += `💳 ${parcs}× de R$ ${formatarMoedaBR(vParc)}\n`;
    }
    texto += `💳 12× de R$ ${formatarMoedaBR(valor12x)}\n`;
    texto += `💳 18× de R$ ${formatarMoedaBR(valor18x)}`;

    if (document.getElementById('incluirUpsellCombo').checked) {
        const totalComCombo = total + comboValor;
        const parc18ComCombo = calcularParcelaComJuros(totalComCombo, 18);
        const diferencaMensal18x = Math.max(0, parc18ComCombo - valor18x);

        texto += `\n\n🛡️ *OPÇÃO COMBO PROTEÇÃO COMPLETA:*\n`;
        texto += `(Fonte Original 20W + Kit Capa/Película + Blindagem)\n`;
        texto += `💳 18× de R$ ${formatarMoedaBR(parc18ComCombo)} (apenas +R$ ${formatarMoedaBR(diferencaMensal18x)}/mês)`;
    }

    const infoEntradaNota = entrada > 0
        ? ` | Troca: iPhone ${modeloEntrada} (R$ ${formatarMoedaBR(entrada)})`
        : '';

    document.getElementById('textoSimulacao').value = texto;
    document.getElementById('textoNotaInterna').value = `Modelo: ${nomeModelo} ${gb} | Estado: ${estado}${infoEntradaNota} | Garantia: ${garantiaTexto}`;
}

function registrarHistorico(texto) {
    if (!texto || historicoSessao[0] === texto) return;
    historicoSessao.unshift(texto);
    if (historicoSessao.length > 15) historicoSessao.pop();
    document.getElementById('badgeHistorico').innerText = historicoSessao.length;
    renderizarHistorico();
}

function renderizarHistorico() {
    const container = document.getElementById('listaHistorico');
    if (historicoSessao.length === 0) {
        container.innerHTML = `<p style="font-size:13px; color:var(--text-muted); margin:0;">Nenhuma proposta copiada ainda.</p>`;
        return;
    }
    container.innerHTML = historicoSessao.map((item, idx) => `
        <div class="hist-card">
            <pre>${escaparHtml(item)}</pre>
            <button type="button" class="btn-mini" onclick="copiarHistorico(${idx}, this)">Copiar</button>
        </div>
    `).join('');
}

function copiarHistorico(idx, btn) {
    navigator.clipboard?.writeText(historicoSessao[idx]);
    const orig = btn.innerText;
    btn.innerText = '✓ Copiado';
    setTimeout(() => btn.innerText = orig, 1400);
}

function limparHistorico() {
    historicoSessao.length = 0;
    document.getElementById('badgeHistorico').innerText = '0';
    renderizarHistorico();
}

async function copiarTexto(idElemento, botao, mensagemSucesso) {
    const textarea = document.getElementById(idElemento);
    if (!textarea.value) return;
    let copiou = false;
    try {
        await navigator.clipboard.writeText(textarea.value);
        copiou = true;
    } catch (e) {
        textarea.select();
        try { copiou = document.execCommand('copy'); } catch (e2) {}
    }
    if (copiou) {
        registrarHistorico(textarea.value);
    } else {
        textarea.select();
        mensagemSucesso = 'Selecionado: use Ctrl+C';
    }

    const textoOriginal = botao.innerText;
    const bgOriginal = botao.style.background;
    botao.innerText = mensagemSucesso;
    botao.style.background = 'var(--emerald)';
    botao.style.color = '#052e16';
    setTimeout(() => {
        botao.innerText = textoOriginal;
        botao.style.background = bgOriginal;
        botao.style.color = '';
    }, 1600);
}

/* Atalho de teclado '/' para focar na busca de venda */
document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        const busca = document.getElementById('buscaVenda');
        if (busca) busca.focus();
    }
});

/* State Switch */
document.querySelectorAll('.state-opt').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.state-opt').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('estadoCompra').value = btn.dataset.estado;
        renderizarGridVenda();
        atualizarValores();
    });
});

/* Chips Venda & Entrada */
document.querySelectorAll('#chipsVenda .gen-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        document.querySelectorAll('#chipsVenda .gen-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        famVendaAtiva = chip.dataset.fam;
        renderizarGridVenda();
        atualizarValores();
    });
});

document.querySelectorAll('#chipsEntrada .gen-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        document.querySelectorAll('#chipsEntrada .gen-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        famEntradaAtiva = chip.dataset.fam;
        renderizarGridEntrada();
    });
});

document.getElementById('buscaVenda').addEventListener('input', () => {
    renderizarGridVenda();
    atualizarValores();
});

document.getElementById('buscaEntrada').addEventListener('input', renderizarGridEntrada);

document.getElementById('btnAplicarPixReverso').addEventListener('click', () => {
    document.getElementById('entradaPix').value = pixReversoCalculado;
    document.getElementById('forma').value = document.getElementById('prazoAlvo').value;
    atualizarValores();
});

['variacao', 'entradaPix', 'desconto', 'parcelaAlvo'].forEach(id => document.getElementById(id).addEventListener('input', atualizarValores));
['forma', 'prazoAlvo', 'incluirUpsellCombo'].forEach(id => document.getElementById(id).addEventListener('change', atualizarValores));
document.querySelectorAll('.acessorio').forEach(cb => cb.addEventListener('change', atualizarValores));

document.getElementById('resetButton').addEventListener('click', () => {
    modeloVendaSelecionado = '';
    modeloEntradaSelecionado = '';
    famVendaAtiva = '';
    famEntradaAtiva = '';
    document.getElementById('buscaVenda').value = '';
    document.getElementById('buscaEntrada').value = '';
    document.querySelectorAll('#chipsVenda .gen-chip').forEach(c => c.classList.toggle('active', c.dataset.fam === ''));
    document.querySelectorAll('#chipsEntrada .gen-chip').forEach(c => c.classList.toggle('active', c.dataset.fam === ''));
    document.getElementById('variacao').value = 0;
    document.getElementById('entradaPix').value = 0;
    document.getElementById('desconto').value = 0;
    document.getElementById('parcelaAlvo').value = '';
    document.getElementById('forma').value = '1';
    document.querySelectorAll('#view-upgrade input[type="checkbox"]').forEach(cb => cb.checked = false);
    renderizarGridVenda();
    renderizarGridEntrada();
    atualizarCondicoes();
});

/* Top Pill Navigation */
document.querySelectorAll('.pill-tab').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.pill-tab').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.view-section').forEach(v => v.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.view;
        document.getElementById(target).classList.add('active');
        if (target === 'view-tabela') { renderizarEditorTabela(); renderizarConfig(); }
    });
});

/* Calculadora de Parcelas */
const parcelasMarcadas = new Set([12, 18]);

function calcularValorParcelaSimples(valor, qtdParcelas) {
    if (valor <= 0) return 0;
    if (qtdParcelas === 1) return valor;
    const taxa = jurosTab[qtdParcelas] || 0;
    return (valor * (1 + taxa / 100)) / qtdParcelas;
}

function renderizarCheckboxesParcelas() {
    const valor = parseFloat(document.getElementById('valorParcelamento').value) || 0;
    const container = document.getElementById('listaCheckboxesParcelas');
    container.innerHTML = '';

    for (let i = 1; i <= 18; i++) {
        const marcada = parcelasMarcadas.has(i);
        const vParc = calcularValorParcelaSimples(valor, i);

        const label = document.createElement('label');
        label.className = `parcela-item ${marcada ? 'active' : ''}`;
        label.innerHTML = `
            <span style="display:flex; align-items:center; gap:6px; font-weight:700;">
                <input type="checkbox" value="${i}" ${marcada ? 'checked' : ''} style="accent-color:var(--indigo);">
                ${i}x
            </span>
            <span style="font-family:'JetBrains Mono', monospace; font-weight:700; font-size:11.5px;">R$ ${formatarMoedaBR(vParc)}</span>
        `;

        const cb = label.querySelector('input');
        cb.addEventListener('change', () => {
            if (cb.checked) {
                parcelasMarcadas.add(i);
                label.classList.add('active');
            } else {
                parcelasMarcadas.delete(i);
                label.classList.remove('active');
            }
            atualizarTextoParcelas();
        });

        container.appendChild(label);
    }
    atualizarTextoParcelas();
}

function atualizarTextoParcelas() {
    const valor = parseFloat(document.getElementById('valorParcelamento').value) || 0;
    const ordenadas = Array.from(parcelasMarcadas).sort((a, b) => a - b);

    document.getElementById('qtdParcelasMarcadas').innerText =
        `${ordenadas.length} ${ordenadas.length === 1 ? 'marcada' : 'marcadas'}`;

    if (valor <= 0) {
        document.getElementById('textoParcelamento').value = '';
        return;
    }

    let texto = `Somente\nR$ ${formatarMoedaBR(valor)} à vista`;
    if (ordenadas.length > 0) {
        const itens = ordenadas.map(p => `${p}x ${formatarMoedaBR(calcularValorParcelaSimples(valor, p))}`);
        texto += `\n💳 Ou ${itens.join(' | ')}`;
    }
    document.getElementById('textoParcelamento').value = texto;
}

function setParcelasSelecionadas(lista) {
    parcelasMarcadas.clear();
    lista.forEach(p => parcelasMarcadas.add(p));
    renderizarCheckboxesParcelas();
}

function limparCalculadoraParcelas() {
    document.getElementById('valorParcelamento').value = '';
    renderizarCheckboxesParcelas();
}

document.getElementById('valorParcelamento').addEventListener('input', renderizarCheckboxesParcelas);

/* Comparador de 2 Opções */
function popularSelectsComparador() {
    const modelos = Object.keys(precoPorEstado);
    ['compModeloA', 'compModeloB'].forEach((id, index) => {
        const sel = document.getElementById(id);
        const est = document.getElementById(index === 0 ? 'compEstadoA' : 'compEstadoB').value;
        const valAtual = sel.value;
        sel.innerHTML = `<option value="">Selecione...</option>` + modelos.map(m => {
            const p = precoPorEstado[m]?.[est] || 0;
            return `<option value="${m}">${m} ${p > 0 ? '— R$ ' + formatarMoedaBR(p) : '(Sem preço)'}</option>`;
        }).join('');
        if (valAtual) sel.value = valAtual;
    });
}

function atualizarComparador() {
    const modA = document.getElementById('compModeloA').value;
    const estA = document.getElementById('compEstadoA').value;
    const modB = document.getElementById('compModeloB').value;
    const estB = document.getElementById('compEstadoB').value;
    const { entradaEfetiva, modeloEntrada } = getEntradaEfetivaAtual();

    const montarBloco = (titulo, mod, est) => {
        if (!mod) return '';
        const p = precoPorEstado[mod]?.[est] || 0;
        const dif = Math.max(0, p - entradaEfetiva);
        const { nomeModelo, gb } = separarModeloEGB(mod);
        return `${titulo}: *${nomeModelo} ${gb}* (${est})\n💵 Pix/Dinheiro: R$ ${formatarMoedaBR(dif)}\n💳 12× de R$ ${formatarMoedaBR(calcularParcelaComJuros(dif, 12))} | 18× de R$ ${formatarMoedaBR(calcularParcelaComJuros(dif, 18))}`;
    };

    const partes = [montarBloco('1️⃣ OPÇÃO 1', modA, estA), montarBloco('2️⃣ OPÇÃO 2', modB, estB)].filter(Boolean);
    if (partes.length === 0) {
        document.getElementById('textoComparador').value = 'Selecione dois modelos ao lado para gerar o comparativo...';
        return;
    }

    let cabecalho = entradaEfetiva > 0
        ? `📲 *Comparativo considerando seu iPhone ${modeloEntrada} na troca:*\n\n`
        : `📲 *Comparativo de Opções:*\n\n`;

    document.getElementById('textoComparador').value = cabecalho + partes.join('\n\n') + `\n\n🚀 Qual das duas opções faz mais sentido para você?`;
}

['compEstadoA', 'compEstadoB'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
        popularSelectsComparador();
        atualizarComparador();
    });
});
['compModeloA', 'compModeloB'].forEach(id => {
    document.getElementById(id).addEventListener('change', atualizarComparador);
});

/* Editor de Tabela de Preços */
function renderizarEditorTabela() {
    const modo = document.getElementById('modoEditorTabela').value;
    const filtro = normalizarBusca(document.getElementById('filtroEditorTabela').value);
    const table = document.getElementById('tabelaEditorContainer');

    if (modo === 'venda') {
        const modelos = Object.keys(precoPorEstado).filter(m => !filtro || normalizarBusca(m).includes(filtro));
        table.innerHTML = `
            <thead>
                <tr>
                    <th>Modelo</th>
                    <th>Novo (Lacrado) R$</th>
                    <th>Semi-novo R$</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                ${modelos.map(m => `
                    <tr class="${m === ultimoModeloAdicionado ? 'row-new' : ''}">
                        <td><strong>iPhone ${m}</strong></td>
                        <td><input type="number" step="0.01" value="${precoPorEstado[m]['Novo (Lacrado)'] || 0}" onchange="editarPrecoVenda('${m}', 'Novo (Lacrado)', this.value)"></td>
                        <td><input type="number" step="0.01" value="${precoPorEstado[m]['Semi-novo'] || 0}" onchange="editarPrecoVenda('${m}', 'Semi-novo', this.value)"></td>
                        <td><button type="button" class="btn-del-row" title="Remover modelo" onclick="removerModelo('venda', '${m}')">🗑 Remover</button></td>
                    </tr>
                `).join('')}
            </tbody>
        `;
    } else {
        const modelos = Object.keys(tabelaEntrada).filter(m => !filtro || normalizarBusca(m).includes(filtro));
        table.innerHTML = `
            <thead>
                <tr>
                    <th>Modelo Entrada</th>
                    <th>Base Cat. A</th>
                    <th>Cat. B</th>
                    <th>Bateria</th>
                    <th>Tela</th>
                    <th>Tampa</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                ${modelos.map(m => `
                    <tr class="${m === ultimoModeloAdicionado ? 'row-new' : ''}">
                        <td><strong>iPhone ${m}</strong></td>
                        <td><input type="number" step="1" value="${tabelaEntrada[m].A || 0}" onchange="editarPrecoTroca('${m}', 'A', this.value)"></td>
                        <td><input type="number" step="1" value="${tabelaEntrada[m].B || 0}" onchange="editarPrecoTroca('${m}', 'B', this.value)"></td>
                        <td><input type="number" step="1" value="${tabelaEntrada[m].bateria || 0}" onchange="editarPrecoTroca('${m}', 'bateria', this.value)"></td>
                        <td><input type="number" step="1" value="${tabelaEntrada[m].tela || 0}" onchange="editarPrecoTroca('${m}', 'tela', this.value)"></td>
                        <td><input type="number" step="1" value="${tabelaEntrada[m].tampa || 0}" onchange="editarPrecoTroca('${m}', 'tampa', this.value)"></td>
                        <td><button type="button" class="btn-del-row" title="Remover modelo" onclick="removerModelo('troca', '${m}')">🗑 Remover</button></td>
                    </tr>
                `).join('')}
            </tbody>
        `;
    }
}

function editarPrecoVenda(modelo, estado, novoValor) {
    precoPorEstado[modelo][estado] = Math.max(0, parseFloat(novoValor) || 0);
    salvarTabelasStorage();
    renderizarGridVenda();
    popularSelectsComparador();
    atualizarValores();
}

function editarPrecoTroca(modelo, campo, novoValor) {
    tabelaEntrada[modelo][campo] = Math.max(0, parseFloat(novoValor) || 0);
    salvarTabelasStorage();
    renderizarGridEntrada();
    atualizarCondicoes();
}

function exportarTabelaJSON() {
    const agora = new Date();
    const dados = { versao: agora.toISOString(), atualizadoEm: agora.toLocaleString('pt-BR'), comboValor, jurosTab, precoPorEstado, tabelaEntrada };
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'precos.json';
    a.click();
    URL.revokeObjectURL(url);
}

function recarregarTelasDeTabela() {
    renderizarGridVenda();
    renderizarGridEntrada();
    popularSelectsComparador();
    renderizarEditorTabela();
    renderizarConfig();
    atualizarCondicoes();
    atualizarValores();
    renderizarCheckboxesParcelas();
}

document.getElementById('inputImportarJSON').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const bruto = JSON.parse(ev.target.result);
            const novo = sanitizarPrecos(bruto);
            aplicarPrecos({
                precoPorEstado: bruto.precoPorEstado ? novo.precoPorEstado : precoPorEstado,
                tabelaEntrada: bruto.tabelaEntrada ? novo.tabelaEntrada : tabelaEntrada,
                jurosTab: bruto.jurosTab ? novo.jurosTab : jurosTab,
                comboValor: bruto.comboValor != null ? novo.comboValor : comboValor
            });
            salvarTabelasStorage();
            recarregarTelasDeTabela();
        } catch (err) {
            alert('Arquivo JSON inválido.');
        }
    };
    reader.readAsText(file);
    e.target.value = '';
});

function restaurarTabelaPadrao() {
    if (!confirm('Descartar as alterações deste aparelho e voltar aos preços oficiais da equipe (precos.json)?')) return;
    try { localStorage.removeItem(STORAGE_KEY_RASCUNHO); } catch (e) {}
    aplicarPrecos(sanitizarPrecos(precosCompartilhados));
    mostrarAvisoPrecos('', '');
    recarregarTelasDeTabela();
}

/* Taxas de parcelamento e combo (editáveis) */
function renderizarConfig() {
    const box = document.getElementById('painelConfig');
    if (!box) return;
    let campos = '';
    for (let n = 2; n <= 18; n++) {
        campos += `<label class="cfg-item"><span>${n}x</span><input type="number" step="0.1" min="0" value="${jurosTab[n] ?? 0}" data-parc="${n}"> %</label>`;
    }
    box.innerHTML = `
        <div class="add-head">
            <span class="add-title">💳 Taxas de parcelamento e Combo</span>
            <span style="font-size:11px; color:var(--text-muted);">Juros total por prazo (%) e valor do Combo Proteção</span>
        </div>
        <div class="cfg-grid">${campos}</div>
        <label class="cfg-item"><span>Combo Proteção (R$)</span><input type="number" step="10" min="0" id="cfgCombo" value="${comboValor}"></label>`;
    box.querySelectorAll('input[data-parc]').forEach(inp => inp.addEventListener('change', () => {
        jurosTab[inp.dataset.parc] = Math.max(0, parseFloat(inp.value) || 0);
        aplicarConfigAlterada();
    }));
    box.querySelector('#cfgCombo').addEventListener('change', (ev) => {
        comboValor = Math.max(0, parseFloat(ev.target.value) || 0);
        aplicarConfigAlterada();
    });
}

function aplicarConfigAlterada() {
    aplicarPrecos({ tabelaEntrada, precoPorEstado, jurosTab, comboValor });
    salvarTabelasStorage();
    atualizarValores();
    renderizarCheckboxesParcelas();
}

/* Adicionar / Remover Modelos */

function normalizarNomeModelo(nome) {
    return (nome || '')
        .replace(/^\s*iphone\s*/i, '')
        .replace(/['"`<>\\]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
}

function geracaoModelo(nome) {
    const n = parseInt(String(nome).split(' ')[0], 10);
    return Number.isFinite(n) ? n : Infinity;
}

// Insere o modelo junto dos demais da mesma geração (ex: 16 PRO 512GB entra depois dos outros 16)
function inserirModeloOrdenado(tabela, nome, dados) {
    const chaves = Object.keys(tabela);
    const ger = geracaoModelo(nome);
    let pos = chaves.length;
    for (let i = 0; i < chaves.length; i++) {
        if (geracaoModelo(chaves[i]) > ger) { pos = i; break; }
    }
    const nova = {};
    chaves.slice(0, pos).forEach(k => nova[k] = tabela[k]);
    nova[nome] = dados;
    chaves.slice(pos).forEach(k => nova[k] = tabela[k]);
    return nova;
}

function lerValorCampo(id) {
    return Math.max(0, parseFloat(document.getElementById(id).value) || 0);
}

function mostrarMsgNovoModelo(texto, tipo) {
    const el = document.getElementById('msgNovoModelo');
    el.textContent = texto;
    el.className = 'add-msg ' + tipo;
}

function atualizarTudoAposMudancaTabela() {
    salvarTabelasStorage();
    renderizarGridVenda();
    renderizarGridEntrada();
    popularSelectsComparador();
    renderizarEditorTabela();
    atualizarCondicoes();
    atualizarValores();
}

function sincronizarGruposNovoModelo() {
    document.getElementById('grupoNovoVenda').classList.toggle('disabled', !document.getElementById('novoIncluirVenda').checked);
    document.getElementById('grupoNovoTroca').classList.toggle('disabled', !document.getElementById('novoIncluirTroca').checked);
}

['novoIncluirVenda', 'novoIncluirTroca'].forEach(id => {
    document.getElementById(id).addEventListener('change', sincronizarGruposNovoModelo);
});

// Ao trocar a tabela exibida, pré-marca a tabela correspondente no formulário
document.getElementById('modoEditorTabela').addEventListener('change', (e) => {
    document.getElementById('novoIncluirVenda').checked = e.target.value === 'venda';
    document.getElementById('novoIncluirTroca').checked = e.target.value === 'troca';
    sincronizarGruposNovoModelo();
});

document.getElementById('formNovoModelo').addEventListener('submit', (e) => {
    e.preventDefault();
    const nome = normalizarNomeModelo(document.getElementById('novoModeloNome').value);
    const incluirVenda = document.getElementById('novoIncluirVenda').checked;
    const incluirTroca = document.getElementById('novoIncluirTroca').checked;

    if (!nome) return mostrarMsgNovoModelo('Informe o nome do modelo.', 'err');
    if (!incluirVenda && !incluirTroca) return mostrarMsgNovoModelo('Marque ao menos uma tabela (Venda ou Troca).', 'err');

    const jaExiste = [];
    if (incluirVenda && precoPorEstado[nome]) jaExiste.push('Venda');
    if (incluirTroca && tabelaEntrada[nome]) jaExiste.push('Troca');
    if (jaExiste.length) {
        return mostrarMsgNovoModelo(`"iPhone ${nome}" já existe na tabela de ${jaExiste.join(' e ')}. Edite o preço direto na lista abaixo.`, 'err');
    }

    if (incluirVenda) {
        precoPorEstado = inserirModeloOrdenado(precoPorEstado, nome, {
            'Novo (Lacrado)': lerValorCampo('novoPrecoNovo'),
            'Semi-novo': lerValorCampo('novoPrecoSemi')
        });
    }
    if (incluirTroca) {
        tabelaEntrada = inserirModeloOrdenado(tabelaEntrada, nome, {
            A: lerValorCampo('novoTrocaA'),
            B: lerValorCampo('novoTrocaB'),
            bateria: lerValorCampo('novoTrocaBateria'),
            tela: lerValorCampo('novoTrocaTela'),
            tampa: lerValorCampo('novoTrocaTampa')
        });
    }

    ultimoModeloAdicionado = nome;
    // Mostra a tabela onde o modelo entrou e limpa o filtro para ele aparecer
    const modoSelect = document.getElementById('modoEditorTabela');
    if (modoSelect.value === 'venda' && !incluirVenda) modoSelect.value = 'troca';
    if (modoSelect.value === 'troca' && !incluirTroca) modoSelect.value = 'venda';
    document.getElementById('filtroEditorTabela').value = '';

    atualizarTudoAposMudancaTabela();

    const onde = [incluirVenda ? 'Venda' : '', incluirTroca ? 'Troca' : ''].filter(Boolean).join(' e ');
    mostrarMsgNovoModelo(`✓ iPhone ${nome} adicionado em ${onde}.`, 'ok');

    document.getElementById('novoModeloNome').value = '';
    document.querySelectorAll('#formNovoModelo input[type="number"]').forEach(inp => inp.value = 0);
    document.getElementById('novoModeloNome').focus();

    const linhaNova = document.querySelector('#tabelaEditorContainer tr.row-new');
    if (linhaNova) linhaNova.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

function removerModelo(tabela, modelo) {
    const nomeTabela = tabela === 'venda' ? 'Venda' : 'Avaliação de Troca';
    if (!confirm(`Remover "iPhone ${modelo}" da tabela de ${nomeTabela}?`)) return;
    if (tabela === 'venda') {
        delete precoPorEstado[modelo];
        if (modeloVendaSelecionado === modelo) modeloVendaSelecionado = '';
    } else {
        delete tabelaEntrada[modelo];
        if (modeloEntradaSelecionado === modelo) modeloEntradaSelecionado = '';
    }
    if (ultimoModeloAdicionado === modelo) ultimoModeloAdicionado = '';
    atualizarTudoAposMudancaTabela();
}

document.getElementById('filtroEditorTabela').addEventListener('input', renderizarEditorTabela);
document.getElementById('modoEditorTabela').addEventListener('change', renderizarEditorTabela);

// Inicialização
(async function iniciar() {
    await carregarPrecos();
    renderizarGridVenda();
    renderizarGridEntrada();
    popularSelectsComparador();
    atualizarValores();
    renderizarCheckboxesParcelas();
    renderizarConfig();
})();
