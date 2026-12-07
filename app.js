if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const STORAGE_KEY = "if_tae_radar_state_v1";

const DEFAULT_STATE = {
  config: {
    geminiKey: "",
    whatsapp: "",
    email: "",
    urlQuestoes: "https://www.tecconcursos.com.br/questoes/concursos",
    ghUser: "",
    ghRepo: "",
    ghPath: "data/estudos-backup.json",
    ghToken: ""
  },
  sessoes: [], // { id, data, materia, topico, segundos }
  revisoes: [], // { id, materia, topico, etapa, dataPrevista, concluida }
  questoesStats: { acertos: 0, erros: 0, total: 0, porMateria: {} },
  cadernoErros: [], // { id, materia, assunto, enunciado, gabarito, comentario, data, revisado }
  questoesExternas: [], // { id, materia, assunto, enunciado, gabarito, comentario, data }
  notas: [], // { id, titulo, materia, conteudo, data }
  topicosEdital: [
    "Direito Administrativo — Regime Jurídico Único (Lei 8.112/90)",
    "Legislação Institucional — Plano de Carreira TAE nos IFs (Lei 11.091/05)",
    "Direito Administrativo — Licitações e Contratos (Lei 14.133/21)",
    "Direito Administrativo — Atos, Poderes e Organização Administrativa",
    "Direito Constitucional — Administração Pública (Art. 37 a 41) e Direitos Fundamentais",
    "Língua Portuguesa — Sintaxe, Concordância, Regência, Crase e Interpretação",
    "Raciocínio Lógico — Proposições, Equivalências, Lógica Argumentativa e Análise Combinatória",
    "Informática — Ferramentas de Escritório, Redes, Segurança da Informação e Administração Pública Digital"
  ],
  indiceCicloAtual: 0,
  numeroCiclo: 1,
  ultimaAnaliseEdital: "",
  cacheAnalises: {}
};

let state = loadState();
let timerSeconds = 0;
let timerInterval = null;
let chartHorasInstance = null;
let chartDesempenhoInstance = null;
let chartPizzaInstance = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const qStats = parsed.questoesStats || {};
    const total = qStats.total || 0;
    const acertos = qStats.acertos || 0;
    const erros = typeof qStats.erros === "number" ? qStats.erros : Math.max(0, total - acertos);

    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      config: { ...DEFAULT_STATE.config, ...(parsed.config || {}) },
      questoesStats: {
        acertos,
        erros,
        total,
        porMateria: qStats.porMateria || {}
      },
      cadernoErros: parsed.cadernoErros || [],
      questoesExternas: parsed.questoesExternas || [],
      cacheAnalises: parsed.cacheAnalises || {}
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  updateStatusBadges();
}

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function formatHMS(totalSec) {
  const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function hashText(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function navigateToTab(tabName) {
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  });
  if (tabName === "dashboard") renderDashboard();
  if (tabName === "resumos") renderNotas();
  if (tabName === "planejador") renderCicloCoeso();
  if (tabName === "questoes") renderSecaoQuestoesCompleta();
}

function updateStatusBadges() {
  const apiEl = document.getElementById("status-api");
  const syncEl = document.getElementById("status-sync");
  if (state.config.geminiKey) {
    apiEl.textContent = "API Gemini: Conectada";
    apiEl.className = "status-pill ok";
  } else {
    apiEl.textContent = "API Gemini: Não configurada";
    apiEl.className = "status-pill warn";
  }

  if (state.config.ghUser && state.config.ghRepo && state.config.ghToken) {
    syncEl.textContent = `GitHub DB: ${state.config.ghUser}/${state.config.ghRepo}`;
    syncEl.className = "status-pill ok";
  } else {
    syncEl.textContent = "Armazenamento: Navegador (Local)";
    syncEl.className = "status-pill muted";
  }
}

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => navigateToTab(btn.dataset.tab));
});

// Cronômetro
document.getElementById("btn-timer-start").addEventListener("click", () => {
  if (timerInterval) return;
  timerInterval = setInterval(() => {
    timerSeconds++;
    document.getElementById("timer-display").textContent = formatHMS(timerSeconds);
  }, 1000);
});

document.getElementById("btn-timer-pause").addEventListener("click", () => {
  clearInterval(timerInterval);
  timerInterval = null;
});

function agendarRevisoesCientificas(materia, topico) {
  const intervalos = [
    { dias: 1, etapa: "Rev 1 (24h)" },
    { dias: 7, etapa: "Rev 2 (7d)" },
    { dias: 15, etapa: "Rev 3 (15d)" },
    { dias: 30, etapa: "Rev 4 (30d)" }
  ];
  intervalos.forEach((intv) => {
    state.revisoes.push({
      id: crypto.randomUUID(),
      materia,
      topico,
      etapa: intv.etapa,
      dataPrevista: todayISO(intv.dias),
      concluida: false
    });
  });
}

document.getElementById("btn-timer-save").addEventListener("click", () => {
  clearInterval(timerInterval);
  timerInterval = null;

  const segundosParaSalvar = timerSeconds > 0 ? timerSeconds : 1500;
  const materia = document.getElementById("timer-materia").value;
  const topico = document.getElementById("timer-topico").value.trim() || "Tópico Geral";

  state.sessoes.push({
    id: crypto.randomUUID(),
    data: todayISO(0),
    materia,
    topico,
    segundos: segundosParaSalvar
  });

  agendarRevisoesCientificas(materia, topico);

  timerSeconds = 0;
  document.getElementById("timer-display").textContent = "00:00:00";
  saveState();
  renderDashboard();
  alert(`Sessão registrada (${formatHMS(segundosParaSalvar)}) e revisões científicas (24h, 7d, 15d, 30d) agendadas!`);
});

function renderCalendarStrip() {
  const strip = document.getElementById("calendar-strip");
  strip.innerHTML = "";
  const hoje = todayISO(0);
  for (let i = -2; i <= 4; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const diaSemana = d.toLocaleDateString("pt-BR", { weekday: "short" });
    const diaNum = d.getDate();
    const div = document.createElement("div");
    div.className = `cal-day ${iso === hoje ? "today" : ""}`;
    div.innerHTML = `<div>${diaSemana}</div><strong>${diaNum}</strong>`;
    strip.appendChild(div);
  }
}

function renderDashboard() {
  renderCalendarStrip();
  const hoje = todayISO(0);

  const segHoje = state.sessoes
    .filter((s) => s.data === hoje)
    .reduce((acc, s) => acc + s.segundos, 0);
  const h = Math.floor(segHoje / 3600);
  const m = Math.floor((segHoje % 3600) / 60);
  document.getElementById("kpi-horas-hoje").textContent = `${h}h ${String(m).padStart(2, "0")}m`;

  const revHoje = state.revisoes.filter((r) => !r.concluida && r.dataPrevista <= hoje);
  document.getElementById("kpi-revisoes-hoje").textContent = String(revHoje.length);

  const acuracia =
    state.questoesStats.total > 0
      ? Math.round((state.questoesStats.acertos / state.questoesStats.total) * 100)
      : 0;
  document.getElementById("kpi-acuracia").textContent = `${acuracia}%`;

  const lista = document.getElementById("revisoes-lista");
  lista.innerHTML = "";
  if (revHoje.length === 0) {
    lista.innerHTML = `<div class="rev-item"><span>Nenhuma revisão pendente para hoje.</span></div>`;
  } else {
    revHoje.forEach((r) => {
      const item = document.createElement("div");
      item.className = "rev-item";
      item.innerHTML = `
        <div><strong>${r.etapa}</strong> — ${r.materia}: ${r.topico} <small>(${r.dataPrevista})</small></div>
        <button class="btn success" data-rev-id="${r.id}">Concluir</button>
      `;
      item.querySelector("button").addEventListener("click", () => {
        r.concluida = true;
        saveState();
        renderDashboard();
      });
      lista.appendChild(item);
    });
  }

  renderCharts();
}

function renderCharts() {
  const horasPorMateria = {};
  state.sessoes.forEach((s) => {
    horasPorMateria[s.materia] = (horasPorMateria[s.materia] || 0) + s.segundos / 3600;
  });

  const labelsH = Object.keys(horasPorMateria);
  const valuesH = labelsH.map((k) => Number(horasPorMateria[k].toFixed(2)));

  if (chartHorasInstance) chartHorasInstance.destroy();
  chartHorasInstance = new Chart(document.getElementById("chart-horas"), {
    type: "bar",
    data: {
      labels: labelsH.length ? labelsH : ["Sem registros"],
      datasets: [{
        label: "Horas Líquidas",
        data: valuesH.length ? valuesH : [0],
        backgroundColor: "#3b82f6",
        borderRadius: 6
      }]
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
  });

  const materiasD = Object.keys(state.questoesStats.porMateria);
  const valuesD = materiasD.map((m) => {
    const st = state.questoesStats.porMateria[m];
    return st.total ? Math.round((st.acertos / st.total) * 100) : 0;
  });

  if (chartDesempenhoInstance) chartDesempenhoInstance.destroy();
  chartDesempenhoInstance = new Chart(document.getElementById("chart-desempenho"), {
    type: "bar",
    data: {
      labels: materiasD.length ? materiasD : ["Sem questões"],
      datasets: [{
        label: "% de Acertos",
        data: valuesD.length ? valuesD : [0],
        backgroundColor: "#10b981",
        borderRadius: 6
      }]
    },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 100 } } }
  });
}

// Chamada Gemini API
async function callGemini(promptText, temperature = 0.2, maxOutputTokens = 8192) {
  if (!state.config.geminiKey) {
    throw new Error("Configure sua chave da API do Gemini na aba 'Config & GitHub DB'.");
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(state.config.geminiKey)}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: {
        temperature,
        topP: 0.8,
        maxOutputTokens
      }
    })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error?.message || "Erro ao consultar API Gemini.");
  }
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "Sem resposta.";
}

// Formatação rica + destaque de incidência no Raio-X
function formatarTextoRaioX(texto) {
  const semMarcador = texto.split("---TOPICOS---")[0].trim();
  const escaped = semMarcador
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const comDestaques = escaped
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(
      /(muito alto(?:\s+índice(?:\s+de\s+cobrança)?)?|alto\s+índice(?:\s+de\s+cobrança)?|alta\s+incidência|prioridade\s+máxima)/gi,
      '<span class="destaque-alto">$1</span>'
    )
    .replace(
      /(cobrança\s+intermediária|incidência\s+intermediária|média\s+incidência|prioridade\s+intermediária)/gi,
      '<span class="destaque-intermediario">$1</span>'
    );

  return comDestaques
    .split("\n")
    .map((linha) => {
      const l = linha.trim();
      if (!l) return "";
      if (/^#{1,4}\s+/.test(l) || /^[1-5]\.\s+[A-ZÇÃÕÉÍÓÚ\s&/()-]{6,}$/.test(l)) {
        return `<h4>${l.replace(/^#{1,4}\s+/, "")}</h4>`;
      }
      return `<p>${l}</p>`;
    })
    .join("");
}

function renderizarResultadoRaioX(texto, prefixoAviso = "") {
  const outEl = document.getElementById("edital-output");
  const corpo = formatarTextoRaioX(texto);
  outEl.innerHTML = `${prefixoAviso ? `<p class="hint" style="color:#93c5fd;margin-bottom:10px">${prefixoAviso}</p>` : ""}${corpo}`;
}

// Upload PDF com PDF.js
document.getElementById("edital-pdf").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !window.pdfjsLib) return;
  const outEl = document.getElementById("edital-output");
  outEl.innerHTML = `<p>Extraindo texto de <strong>${file.name}</strong>...</p>`;

  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  let textoExtraido = `ARQUIVO: ${file.name} | TOTAL DE PÁGINAS: ${pdf.numPages}\n`;
  const maxPaginas = Math.min(pdf.numPages, 60);

  for (let p = 1; p <= maxPaginas; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const linha = content.items.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim();
    if (linha) {
      textoExtraido += `\n[PÁGINA ${p}]\n${linha}`;
    }
  }

  document.getElementById("edital-texto").value = textoExtraido.slice(0, 45000);
  outEl.innerHTML = `<p>PDF <strong>${file.name}</strong> carregado (${Math.min(pdf.numPages, 60)} de ${pdf.numPages} páginas extraídas). Clique em <strong>Gerar Edital Simplificado & Raio-X</strong>.</p>`;
});

function extrairTodosTopicosDaAnalise(textoAnalise) {
  if (!textoAnalise) return [];
  const partes = textoAnalise.split("---TOPICOS---");
  const blocoAlvo = partes[1] ? partes[1] : textoAnalise;
  const linhas = blocoAlvo
    .split("\n")
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").replace(/\*\*/g, "").trim())
    .filter(
      (l) =>
        l.length > 5 &&
        !l.startsWith("---") &&
        !l.toUpperCase().startsWith("RAIO-X") &&
        !l.toUpperCase().startsWith("EDITAL SIMPLIFICADO") &&
        !l.toUpperCase().startsWith("CRUZAMENTO") &&
        !l.toUpperCase().startsWith("DIRETRIZ")
    );

  return [...new Set(linhas)];
}

async function executarAnaliseEdital(ignorarCache = false) {
  const tipo = document.getElementById("edital-tipo").value;
  const inst = document.getElementById("edital-instituicao").value.trim() || "Instituto Federal (padrão Rede Federal)";
  const banca = document.getElementById("edital-banca").value.trim() || "Identificar a banca no texto ou indicar a mais provável para o IF/cargo";
  const texto = document.getElementById("edital-texto").value.trim();

  const assinatura = hashText(`${tipo}||${inst}||${banca}||${texto}`);
  const outEl = document.getElementById("edital-output");

  if (!ignorarCache && state.cacheAnalises[assinatura]) {
    const cached = state.cacheAnalises[assinatura];
    state.ultimaAnaliseEdital = cached.resposta;
    if (cached.topicos?.length) {
      state.topicosEdital = cached.topicos;
      state.indiceCicloAtual = 0;
      state.numeroCiclo = 1;
    }
    saveState();
    renderizarResultadoRaioX(cached.resposta, "Análise estável recuperada do cache deste edital.");
    return;
  }

  outEl.innerHTML = "<p>Executando análise profunda, cruzamento histórico TAE/IFs e Raio-X da banca...</p>";

  const prompt = `
Você é um analista sênior de concursos públicos especializados na Rede Federal de Educação Profissional, Científica e Tecnológica (Institutos Federais / CEFET / Pedro II), com foco no cargo TAE (Assistente em Administração — Nível D).

Regras de consistência e profundidade:
- Seja técnico, detalhado, objetivo e estável na estrutura. Deixe claro o que veio do texto/edital e o que veio do cruzamento histórico de editais TAE de Institutos Federais e cargos administrativos correlatos.
- Ao classificar a relevância dos tópicos, use explicitamente expressões como "Muito Alto Índice de Cobrança", "Alto Índice de Cobrança" e "Cobrança Intermediária" para facilitar a leitura.
- Mantenha sempre exatamente estas 5 seções:

1. RAIO-X DA BANCA & IDENTIFICAÇÃO DO CENÁRIO
2. CRUZAMENTO DE EDITAIS (MESMA INSTITUIÇÃO OU SIMILARES TAE / IF)
3. EDITAL SIMPLIFICADO & MATRIZ DE PRIORIDADE (PARETO 80/20)
4. DIRETRIZ DE ESTUDO COESO (CICLO & REVISÕES)
5. LISTA COMPLETA DE TÓPICOS PARA O CICLO
Após o marcador exato abaixo, liste TODOS os tópicos relevantes levantados (um por linha, no formato "Disciplina — Assunto específico", sem numeração extra):
---TOPICOS---

Dados do caso:
- Tipo: ${tipo}
- Instituição: ${inst}
- Banca: ${banca}
- Conteúdo extraído/informado:
${texto ? texto.slice(0, 32000) : "Nenhum texto colado. Realizar análise aprofundada com base no padrão histórico de editais TAE (Assistente em Administração) em Institutos Federais."}
`;

  try {
    const resposta = await callGemini(prompt, 0.1, 8192);
    const topicosExtraidos = extrairTodosTopicosDaAnalise(resposta);

    state.ultimaAnaliseEdital = resposta;
    if (topicosExtraidos.length >= 3) {
      state.topicosEdital = topicosExtraidos;
      state.indiceCicloAtual = 0;
      state.numeroCiclo = 1;
    }
    state.cacheAnalises[assinatura] = {
      resposta,
      topicos: state.topicosEdital,
      atualizadoEm: new Date().toISOString()
    };

    saveState();
    renderizarResultadoRaioX(resposta);
  } catch (err) {
    outEl.innerHTML = `<p style="color:#fca5a5">Erro: ${err.message}</p>`;
  }
}

document.getElementById("btn-analisar-edital").addEventListener("click", () => executarAnaliseEdital(false));
document.getElementById("btn-refazer-edital").addEventListener("click", () => executarAnaliseEdital(true));

// Enviar TODOS os tópicos lançados no Raio-X para o Ciclo
document.getElementById("btn-enviar-ciclo").addEventListener("click", () => {
  const fonteAnalise = state.ultimaAnaliseEdital || document.getElementById("edital-output").textContent;
  const extraidos = extrairTodosTopicosDaAnalise(fonteAnalise);

  if (extraidos.length >= 1) {
    state.topicosEdital = extraidos;
  } else if (!state.topicosEdital || state.topicosEdital.length === 0) {
    state.topicosEdital = structuredClone(DEFAULT_STATE.topicosEdital);
  }

  state.indiceCicloAtual = 0;
  state.numeroCiclo = 1;
  saveState();
  renderCicloCoeso();
  navigateToTab("planejador");
});

// Ciclos com duração em dias e avanço automático dos próximos tópicos
function calcularDuracaoCicloDias(qtdTopicos, horasDia) {
  // Estima ~1.5h líquidas por tópico no ciclo completo
  const horasEstimadas = qtdTopicos * 1.5;
  const dias = Math.max(1, Math.ceil(horasEstimadas / Math.max(0.5, horasDia)));
  return { dias, horasEstimadas: horasEstimadas.toFixed(1) };
}

function renderCicloCoeso() {
  const modo = document.getElementById("modo-planejamento").value;
  const horasDia = Number(document.getElementById("horas-dia").value) || 3;
  const porCiclo = Math.max(2, Number(document.getElementById("topicos-por-ciclo").value) || 6);
  const urlBase = (document.getElementById("url-questoes").value || state.config.urlQuestoes || "https://www.tecconcursos.com.br/questoes/concursos").trim();

  const todosTopicos = state.topicosEdital && state.topicosEdital.length
    ? state.topicosEdital
    : DEFAULT_STATE.topicosEdital;

  if (state.indiceCicloAtual >= todosTopicos.length) {
    state.indiceCicloAtual = 0;
  }

  const fatiaAtual = todosTopicos.slice(state.indiceCicloAtual, state.indiceCicloAtual + porCiclo);
  const { dias, horasEstimadas } = calcularDuracaoCicloDias(fatiaAtual.length, horasDia);

  const banner = document.getElementById("ciclo-resumo-barra");
  banner.innerHTML = `
    <strong>Ciclo #${state.numeroCiclo}</strong>
    <span class="ciclo-duracao-tag">Duração estimada: ${dias} ${dias === 1 ? "dia" : "dias"} (~${horasEstimadas}h)</span>
    <span class="ciclo-duracao-tag">Tópicos neste ciclo: ${fatiaAtual.length} de ${todosTopicos.length} no total</span>
    <div style="margin-top:6px;color:#9fb0cc">
      Mostrando tópicos <strong>${state.indiceCicloAtual + 1}</strong> a <strong>${state.indiceCicloAtual + fatiaAtual.length}</strong>. Ao concluir o ciclo, os próximos tópicos assumem a vez automaticamente.
    </div>
  `;

  const container = document.getElementById("ciclo-output");
  container.innerHTML = "";

  // Intercalação para coesão
  const ordenado = [];
  const metade = Math.ceil(fatiaAtual.length / 2);
  for (let i = 0; i < metade; i++) {
    ordenado.push(fatiaAtual[i]);
    if (fatiaAtual[i + metade]) ordenado.push(fatiaAtual[i + metade]);
  }

  const diasSemana = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const diasPorTopico = Math.max(1, Math.round(dias / Math.max(1, ordenado.length)));

  ordenado.forEach((topico, idx) => {
    const cabecalho = modo === "Cronograma Semanal Fixo"
      ? `${diasSemana[idx % diasSemana.length]} • Janela de ${diasPorTopico}d • Meta ${horasDia}h/dia`
      : `Bloco ${idx + 1} • Duração: ~${diasPorTopico} ${diasPorTopico === 1 ? "dia" : "dias"} • ${horasDia}h/dia`;

    const rotinaSugerida = idx % 3 === 0
      ? "Teoria ativa / Lei seca + Questões da banca + Revisões 24h/7d/15d/30d"
      : idx % 3 === 1
      ? "Resolução focada de questões + Caderno de erros & resumo rápido"
      : "Revisão científica (Recordação Ativa) + Simulado curto do tópico";

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <small style="color:#60a5fa;display:block;font-weight:700">${cabecalho}</small>
      <h3 class="mt-12">${topico}</h3>
      <p style="color:#9fb0cc;font-size:13px;line-height:1.5">${rotinaSugerida}</p>
      <div class="mt-12 flex-gap">
        <button class="btn secondary btn-copy-topic">Copiar Assunto</button>
        <button class="btn success btn-praticar-topico">Praticar Questões</button>
        <a class="btn primary" href="${urlBase}" target="_blank" rel="noopener">Site de Questões</a>
      </div>
    `;

    card.querySelector(".btn-copy-topic").addEventListener("click", () => {
      navigator.clipboard.writeText(topico);
      alert(`Assunto copiado: "${topico}"`);
    });

    card.querySelector(".btn-praticar-topico").addEventListener("click", () => {
      const partes = topico.split("—");
      document.getElementById("q-assunto").value = partes.length > 1 ? partes.slice(1).join("—").trim() : topico;
      navigateToTab("questoes");
    });

    container.appendChild(card);
  });
}

document.getElementById("btn-gerar-ciclo").addEventListener("click", () => {
  renderCicloCoeso();
});

// Concluir ciclo atual e avançar próximos tópicos
document.getElementById("btn-avancar-ciclo").addEventListener("click", () => {
  const porCiclo = Math.max(2, Number(document.getElementById("topicos-por-ciclo").value) || 6);
  const todosTopicos = state.topicosEdital && state.topicosEdital.length
    ? state.topicosEdital
    : DEFAULT_STATE.topicosEdital;

  const concluidos = todosTopicos.slice(state.indiceCicloAtual, state.indiceCicloAtual + porCiclo);
  concluidos.forEach((topico) => {
    const partes = topico.split("—");
    const mat = partes.length > 1 ? partes[0].trim() : "Geral TAE";
    const ass = partes.length > 1 ? partes.slice(1).join("—").trim() : topico;
    agendarRevisoesCientificas(mat, ass);
  });

  state.indiceCicloAtual += porCiclo;
  if (state.indiceCicloAtual >= todosTopicos.length) {
    state.indiceCicloAtual = 0;
    alert("Você concluiu o último bloco do edital! O ciclo reiniciou do início mantendo suas revisões ativas.");
  } else {
    alert(`Ciclo #${state.numeroCiclo} concluído! Revisões agendadas e próximos tópicos carregados.`);
  }
  state.numeroCiclo++;
  saveState();
  renderCicloCoeso();
});

// Gráfico de Pizza de Rendimento & Diagnóstico de Onde Reforçar
function renderPizzaEReforco() {
  const acertos = state.questoesStats.acertos || 0;
  const erros = state.questoesStats.erros || 0;
  const total = acertos + erros;
  const pctAcerto = total > 0 ? Math.round((acertos / total) * 100) : 0;
  const pctErro = total > 0 ? 100 - pctAcerto : 0;

  document.getElementById("pizza-resumo-numeros").innerHTML = `
    <div class="stat-pill-row">
      <div class="stat-box acerto">
        <strong>${acertos} (${pctAcerto}%)</strong>
        <small class="hint" style="margin:0">Acertos</small>
      </div>
      <div class="stat-box erro">
        <strong>${erros} (${pctErro}%)</strong>
        <small class="hint" style="margin:0">Erros</small>
      </div>
    </div>
    <p class="hint" style="margin-top:4px">Total respondido: <strong>${total}</strong> questões.</p>
  `;

  if (chartPizzaInstance) chartPizzaInstance.destroy();
  chartPizzaInstance = new Chart(document.getElementById("chart-pizza-questoes"), {
    type: "pie",
    data: {
      labels: total > 0 ? ["Acertos", "Erros"] : ["Sem respostas ainda"],
      datasets: [{
        data: total > 0 ? [acertos, erros] : [1],
        backgroundColor: total > 0 ? ["#10b981", "#ef4444"] : ["#334155"],
        borderColor: "#111827",
        borderWidth: 2
      }]
    },
    options: {
      plugins: {
        legend: { labels: { color: "#eef4ff", font: { weight: "bold" } } }
      }
    }
  });

  // Diagnóstico de onde precisa reforçar
  const diagEl = document.getElementById("diagnostico-reforco");
  const porMat = state.questoesStats.porMateria || {};
  const ranking = Object.entries(porMat)
    .map(([mat, st]) => {
      const mTotal = st.total || 0;
      const mAcertos = st.acertos || 0;
      const mErros = Math.max(0, mTotal - mAcertos);
      const taxa = mTotal > 0 ? Math.round((mAcertos / mTotal) * 100) : 0;
      return { mat, mTotal, mAcertos, mErros, taxa };
    })
    .filter((item) => item.mTotal > 0)
    .sort((a, b) => a.taxa - b.taxa || b.mErros - a.mErros);

  if (ranking.length === 0) {
    diagEl.innerHTML = `<div class="reforco-item">Responda questões ou registre erros para ver quais matérias exigem reforço prioritário.</div>`;
  } else {
    diagEl.innerHTML = ranking
      .slice(0, 4)
      .map((r) => {
        const alerta = r.taxa < 70
          ? "🔴 Reforço Urgente (<70%)"
          : r.taxa < 85
          ? "🟡 Atenção / Revisão Ativa"
          : "🟢 Bom Rendimento";
        return `
          <div class="reforco-item">
            <strong>${r.mat}</strong> — <span>${alerta}</span><br/>
            <small style="color:#9fb0cc">Aproveitamento: <strong>${r.taxa}%</strong> (${r.mAcertos} acertos / ${r.mErros} erros em ${r.mTotal} questões)</small>
          </div>
        `;
      })
      .join("");
  }
}

function registrarErroENoCaderno({ materia, assunto, enunciado, gabarito, comentario }) {
  state.questoesStats.total++;
  state.questoesStats.erros++;
  if (!state.questoesStats.porMateria[materia]) {
    state.questoesStats.porMateria[materia] = { acertos: 0, total: 0 };
  }
  state.questoesStats.porMateria[materia].total++;

  state.cadernoErros.unshift({
    id: crypto.randomUUID(),
    materia,
    assunto: assunto || "Geral",
    enunciado,
    gabarito,
    comentario: comentario || "Revisar lei seca / conceito cobrado.",
    data: todayISO(0),
    revisado: false
  });

  agendarRevisoesCientificas(materia, `[ERRO] ${assunto || materia}`);
  saveState();
  renderPizzaEReforco();
  renderCadernoErros();
}

function registrarAcerto(materia) {
  state.questoesStats.total++;
  state.questoesStats.acertos++;
  if (!state.questoesStats.porMateria[materia]) {
    state.questoesStats.porMateria[materia] = { acertos: 0, total: 0 };
  }
  state.questoesStats.porMateria[materia].total++;
  state.questoesStats.porMateria[materia].acertos++;
  saveState();
  renderPizzaEReforco();
}

function renderQuestaoCard(q, idx, container, materia, assunto) {
  const qCard = document.createElement("div");
  qCard.className = "questao-card";

  const optsHtml = (q.alternativas || [])
    .map((alt) => `<button class="btn secondary opt-btn" data-alt="${alt}">${alt}</button>`)
    .join(" ");

  qCard.innerHTML = `
    <strong>Questão ${idx + 1} • ${materia} ${assunto ? `— ${assunto}` : ""}</strong>
    <p>${q.enunciado}</p>
    <div class="flex-gap">${optsHtml}</div>
    <div class="gabarito-box" style="display:none"></div>
  `;

  const gabBox = qCard.querySelector(".gabarito-box");

  qCard.querySelectorAll(".opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (gabBox.style.display === "block") return;

      const escolha = btn.dataset.alt.trim();
      const gabLimpo = String(q.gabarito || "").trim();
      const marcouCorreto =
        escolha.toLowerCase() === gabLimpo.toLowerCase() ||
        escolha.toUpperCase().startsWith(gabLimpo.toUpperCase() + ")") ||
        escolha.toUpperCase().startsWith(gabLimpo.toUpperCase() + " -");

      gabBox.style.display = "block";
      if (marcouCorreto) {
        btn.classList.add("certa-escolha");
        qCard.classList.add("certa-card");
        gabBox.classList.remove("erro-gabarito");
        gabBox.innerHTML = `<strong>✅ Acertou! Gabarito: ${q.gabarito}</strong> — ${q.comentario || ""}`;
        registrarAcerto(materia);
      } else {
        btn.classList.add("errada-escolha");
        qCard.classList.add("errada-card");
        gabBox.classList.add("erro-gabarito");
        gabBox.innerHTML = `<strong>❌ Resposta Errada! Gabarito: ${q.gabarito}</strong> — ${q.comentario || ""}<br/><small>Adicionada ao Caderno de Erros e às revisões espaçadas.</small>`;
        registrarErroENoCaderno({
          materia,
          assunto,
          enunciado: q.enunciado,
          gabarito: q.gabarito,
          comentario: q.comentario
        });
      }
    });
  });

  container.appendChild(qCard);
}

// Gerador de 30 a 100 questões em lotes para evitar truncamento
document.getElementById("btn-gerar-questoes").addEventListener("click", async () => {
  const materia = document.getElementById("q-materia").value;
  const formato = document.getElementById("q-formato").value;
  const qtdBruta = Number(document.getElementById("q-qtd").value) || 30;
  const qtdTotal = Math.min(100, Math.max(30, qtdBruta));
  document.getElementById("q-qtd").value = qtdTotal;

  const assunto = document.getElementById("q-assunto").value.trim() || "tópicos centrais do edital";
  const box = document.getElementById("questoes-container");
  const prog = document.getElementById("q-progresso");
  box.innerHTML = "";

  const tamanhoLote = 20;
  let geradasAcumuladas = [];

  try {
    for (let inicio = 0; inicio < qtdTotal; inicio += tamanhoLote) {
      const qtdLote = Math.min(tamanhoLote, qtdTotal - inicio);
      prog.textContent = `Gerando questões ${inicio + 1} a ${inicio + qtdLote} de ${qtdTotal}...`;

      const prompt = `
Crie ${qtdLote} questões inéditas e distintas de concurso público para Assistente em Administração (TAE) em Institutos Federais.
Matéria: ${materia}
Assunto: ${assunto}
Formato: ${formato}

Responda EXCLUSIVAMENTE em um array JSON válido (sem markdown \`\`\`), no formato:
[
  {
    "enunciado": "texto da questão",
    "alternativas": ["Certo", "Errado"],
    "gabarito": "Certo",
    "comentario": "explicação objetiva"
  }
]
`;
      const raw = await callGemini(prompt, 0.35, 8192);
      const matchJson = raw.match(/\[[\s\S]*\]/);
      const clean = matchJson ? matchJson[0] : raw.replace(/```json|```/g, "").trim();
      const loteQuestoes = JSON.parse(clean);

      loteQuestoes.forEach((q) => {
        const idxGlobal = geradasAcumuladas.length;
        geradasAcumuladas.push(q);
        renderQuestaoCard(q, idxGlobal, box, materia, assunto);
      });
    }

    prog.textContent = `Concluído! ${geradasAcumuladas.length} questões prontas para responder.`;
  } catch (err) {
    prog.textContent = "";
    box.innerHTML += `<div class="card" style="border-color:rgba(239,68,68,0.6)"><p style="color:#fca5a5">Erro ao gerar questões: ${err.message}</p></div>`;
  }
});

document.getElementById("btn-limpar-questoes").addEventListener("click", () => {
  document.getElementById("questoes-container").innerHTML = "";
  document.getElementById("q-progresso").textContent = "";
});

// Questões Externas (Banco Próprio para Revisões)
document.getElementById("btn-salvar-externa").addEventListener("click", () => {
  const materia = document.getElementById("ext-materia").value.trim() || "Geral TAE";
  const assunto = document.getElementById("ext-assunto").value.trim() || "Questão Externa";
  const gabarito = document.getElementById("ext-gabarito").value.trim() || "A";
  const enunciado = document.getElementById("ext-enunciado").value.trim();
  const comentario = document.getElementById("ext-comentario").value.trim();

  if (!enunciado) return alert("Cole o enunciado da questão externa.");

  state.questoesExternas.unshift({
    id: crypto.randomUUID(),
    materia,
    assunto,
    enunciado,
    gabarito,
    comentario,
    data: todayISO(0)
  });

  agendarRevisoesCientificas(materia, `[EXTERNA] ${assunto}`);
  document.getElementById("ext-enunciado").value = "";
  document.getElementById("ext-comentario").value = "";
  saveState();
  renderExternas();
  alert("Questão externa salva no banco e agendada nas revisões!");
});

function renderExternas() {
  const wrap = document.getElementById("externas-lista");
  wrap.innerHTML = "";
  if (!state.questoesExternas.length) {
    wrap.innerHTML = `<p class="hint">Nenhuma questão externa cadastrada ainda.</p>`;
    return;
  }

  state.questoesExternas.slice(0, 10).forEach((q) => {
    const div = document.createElement("div");
    div.className = "rev-item";
    div.style.flexDirection = "column";
    div.style.alignItems = "flex-start";
    div.innerHTML = `
      <div><strong>${q.materia}</strong> • ${q.assunto} <small>(${q.data})</small></div>
      <p style="margin:6px 0;font-size:13.5px">${q.enunciado}</p>
      <small style="color:#6ee7b7">Gabarito: <strong>${q.gabarito}</strong>${q.comentario ? ` — ${q.comentario}` : ""}</small>
    `;
    wrap.appendChild(div);
  });
}

// Caderno de Erros
function renderCadernoErros() {
  const wrap = document.getElementById("caderno-erros-lista");
  wrap.innerHTML = "";
  if (!state.cadernoErros.length) {
    wrap.innerHTML = `<p class="hint">Nenhum erro registrado até o momento.</p>`;
    return;
  }

  state.cadernoErros.slice(0, 20).forEach((errItem) => {
    const div = document.createElement("div");
    div.className = "erro-item";
    div.innerHTML = `
      <div class="flex-between">
        <strong>${errItem.materia} • ${errItem.assunto}</strong>
        <span style="font-size:12px;color:${errItem.revisado ? "#6ee7b7" : "#fca5a5"}">
          ${errItem.revisado ? "Revisado" : "Pendente de Revisão"}
        </span>
      </div>
      <p style="margin:8px 0;font-size:14px">${errItem.enunciado}</p>
      <div style="font-size:13px;color:#fecaca"><strong>Gabarito:</strong> ${errItem.gabarito} — ${errItem.comentario}</div>
      <div class="mt-12 flex-gap">
        <button class="btn secondary btn-marcar-rev-erro">${errItem.revisado ? "Reagendar Revisão" : "Marcar Erro como Revisado"}</button>
      </div>
    `;
    div.querySelector(".btn-marcar-rev-erro").addEventListener("click", () => {
      if (!errItem.revisado) {
        errItem.revisado = true;
      } else {
        errItem.revisado = false;
        agendarRevisoesCientificas(errItem.materia, `[ERRO] ${errItem.assunto}`);
      }
      saveState();
      renderCadernoErros();
    });
    wrap.appendChild(div);
  });
}

document.getElementById("btn-agendar-todos-erros").addEventListener("click", () => {
  const pendentes = state.cadernoErros.filter((e) => !e.revisado);
  if (!pendentes.length) return alert("Não há erros pendentes para reagendar.");
  pendentes.forEach((e) => agendarRevisoesCientificas(e.materia, `[ERRO] ${e.assunto}`));
  saveState();
  alert(`${pendentes.length} erro(s) enviados para o ciclo de revisões científicas!`);
});

function renderSecaoQuestoesCompleta() {
  renderPizzaEReforco();
  renderExternas();
  renderCadernoErros();
}

// Resumos
document.getElementById("btn-salvar-nota").addEventListener("click", () => {
  const titulo = document.getElementById("nota-titulo").value.trim();
  const materia = document.getElementById("nota-materia").value.trim() || "Geral";
  const conteudo = document.getElementById("nota-conteudo").value.trim();
  if (!titulo || !conteudo) return alert("Preencha título e resumo.");

  state.notas.unshift({
    id: crypto.randomUUID(),
    titulo,
    materia,
    conteudo,
    data: todayISO(0)
  });
  document.getElementById("nota-titulo").value = "";
  document.getElementById("nota-conteudo").value = "";
  saveState();
  renderNotas();
});

function renderNotas() {
  const lista = document.getElementById("notas-lista");
  lista.innerHTML = "";
  state.notas.forEach((n) => {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <small style="color:#34d399">${n.materia} • ${n.data}</small>
      <h3 class="mt-12">${n.titulo}</h3>
      <p class="markdown-like">${n.conteudo}</p>
    `;
    lista.appendChild(card);
  });
}

// Exportar / Importar JSON
document.getElementById("btn-export-json").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `if-tae-radar-backup-${todayISO(0)}.json`;
  a.click();
});

document.getElementById("input-import-json").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const imported = JSON.parse(await file.text());
  state = { ...structuredClone(DEFAULT_STATE), ...imported };
  saveState();
  renderDashboard();
  renderCicloCoeso();
  renderSecaoQuestoesCompleta();
  alert("Backup importado com sucesso!");
});

// Configurações, Alertas e GitHub DB
function fillConfigInputs() {
  document.getElementById("cfg-gemini-key").value = state.config.geminiKey || "";
  document.getElementById("cfg-whatsapp").value = state.config.whatsapp || "";
  document.getElementById("cfg-email").value = state.config.email || "";
  document.getElementById("url-questoes").value = state.config.urlQuestoes || "";
  document.getElementById("cfg-gh-user").value = state.config.ghUser || "";
  document.getElementById("cfg-gh-repo").value = state.config.ghRepo || "";
  document.getElementById("cfg-gh-path").value = state.config.ghPath || "data/estudos-backup.json";
  document.getElementById("cfg-gh-token").value = state.config.ghToken || "";
}

document.getElementById("btn-salvar-config").addEventListener("click", () => {
  state.config.geminiKey = document.getElementById("cfg-gemini-key").value.trim();
  state.config.whatsapp = document.getElementById("cfg-whatsapp").value.trim();
  state.config.email = document.getElementById("cfg-email").value.trim();
  state.config.urlQuestoes = document.getElementById("url-questoes").value.trim();
  state.config.ghUser = document.getElementById("cfg-gh-user").value.trim();
  state.config.ghRepo = document.getElementById("cfg-gh-repo").value.trim();
  state.config.ghPath = document.getElementById("cfg-gh-path").value.trim();
  state.config.ghToken = document.getElementById("cfg-gh-token").value.trim();
  saveState();
  document.getElementById("config-msg").textContent = "Configurações salvas localmente no navegador.";
});

document.getElementById("btn-alerta-whatsapp").addEventListener("click", () => {
  const hoje = todayISO(0);
  const pendentes = state.revisoes.filter((r) => !r.concluida && r.dataPrevista <= hoje);
  const texto = encodeURIComponent(
    `📚 *IF-TAE Radar — Meta & Revisões (${hoje})*\nRevisões pendentes: ${pendentes.length}\n` +
    pendentes.map((p) => `• [${p.etapa}] ${p.materia}: ${p.topico}`).join("\n")
  );
  const fone = state.config.whatsapp ? `${state.config.whatsapp}?text=${texto}` : `?text=${texto}`;
  window.open(`https://wa.me/${fone}`, "_blank");
});

document.getElementById("btn-baixar-ics").addEventListener("click", () => {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//IF-TAE Radar//PT"];
  state.revisoes.filter((r) => !r.concluida).forEach((r, i) => {
    const dt = r.dataPrevista.replace(/-/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:rev-${i}-${dt}@iftae`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:Revisão (${r.etapa}): ${r.materia} - ${r.topico}`,
      "END:VEVENT"
    );
  });
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "revisoes-if-tae.ics";
  a.click();
});

async function ghRequest(method, bodyObj = null) {
  const { ghUser, ghRepo, ghPath, ghToken } = state.config;
  if (!ghUser || !ghRepo || !ghPath || !ghToken) {
    throw new Error("Preencha Usuário, Repositório, Caminho e Token do GitHub.");
  }
  const url = `https://api.github.com/repos/${ghUser}/${ghRepo}/contents/${ghPath}`;
  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: "application/vnd.github+json"
  };

  let sha = null;
  const getResp = await fetch(url, { headers });
  if (getResp.ok) {
    const info = await getResp.json();
    sha = info.sha;
  }

  if (method === "GET") {
    if (!getResp.ok) throw new Error("Arquivo ainda não existe no repositório GitHub.");
    const info = await getResp.json();
    const decoded = decodeURIComponent(escape(atob(info.content)));
    return JSON.parse(decoded);
  }

  const payload = {
    message: `Sync estudos IF-TAE Radar (${new Date().toISOString()})`,
    content: btoa(unescape(encodeURIComponent(JSON.stringify(bodyObj, null, 2)))),
    ...(sha ? { sha } : {})
  };

  const putResp = await fetch(url, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!putResp.ok) {
    const errData = await putResp.json();
    throw new Error(errData.message || "Falha ao enviar para o GitHub.");
  }
  return true;
}

document.getElementById("btn-gh-push").addEventListener("click", async () => {
  const msg = document.getElementById("config-msg");
  msg.textContent = "Enviando dados para o GitHub...";
  try {
    const snapshot = { ...state, config: { ...state.config, ghToken: "", geminiKey: "" } };
    await ghRequest("PUT", snapshot);
    msg.textContent = "Backup enviado com sucesso para o repositório GitHub!";
  } catch (err) {
    msg.textContent = `Erro: ${err.message}`;
  }
});

document.getElementById("btn-gh-pull").addEventListener("click", async () => {
  const msg = document.getElementById("config-msg");
  msg.textContent = "Carregando dados do GitHub...";
  try {
    const remote = await ghRequest("GET");
    state = {
      ...structuredClone(DEFAULT_STATE),
      ...remote,
      config: { ...remote.config, ghToken: state.config.ghToken, geminiKey: state.config.geminiKey }
    };
    saveState();
    fillConfigInputs();
    renderDashboard();
    renderCicloCoeso();
    renderSecaoQuestoesCompleta();
    msg.textContent = "Dados carregados do GitHub com sucesso!";
  } catch (err) {
    msg.textContent = `Erro: ${err.message}`;
  }
});

// Inicialização
fillConfigInputs();
updateStatusBadges();
if (state.ultimaAnaliseEdital) {
  renderizarResultadoRaioX(state.ultimaAnaliseEdital, "Última análise salva carregada.");
}
renderDashboard();
renderCicloCoeso();
renderSecaoQuestoesCompleta();
renderNotas();
