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
  questoesStats: { acertos: 0, total: 0, porMateria: {} },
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
  ultimaAnaliseEdital: "",
  cacheAnalises: {}
};

let state = loadState();
let timerSeconds = 0;
let timerInterval = null;
let chartHorasInstance = null;
let chartDesempenhoInstance = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      config: { ...DEFAULT_STATE.config, ...(parsed.config || {}) },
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

// Navegação entre abas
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

// Chamada Gemini API com temperatura baixa para maior consistência
async function callGemini(promptText, temperature = 0.2) {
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
        topP: 0.8
      }
    })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error?.message || "Erro ao consultar API Gemini.");
  }
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "Sem resposta.";
}

// Upload PDF com PDF.js (lê mais páginas e preserva estrutura por página)
document.getElementById("edital-pdf").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !window.pdfjsLib) return;
  const outEl = document.getElementById("edital-output");
  outEl.textContent = `Extraindo texto de "${file.name}"...`;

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
  outEl.textContent = `PDF "${file.name}" carregado (${Math.min(pdf.numPages, 60)} de ${pdf.numPages} páginas extraídas). Clique em "Gerar Edital Simplificado & Raio-X".`;
});

function extrairTopicosDaAnalise(textoAnalise) {
  if (!textoAnalise) return [];
  const partes = textoAnalise.split("---TOPICOS---");
  const blocoAlvo = partes[1] ? partes[1] : textoAnalise;
  const linhas = blocoAlvo
    .split("\n")
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l.length > 6 && !l.startsWith("===") && !l.toUpperCase().startsWith("RAIO-X") && !l.toUpperCase().startsWith("EDITAL SIMPLIFICADO"));

  return [...new Set(linhas)].slice(0, 16);
}

// Análise de Edital & Raio-X (aprofundada, estável e com cache por conteúdo)
document.getElementById("btn-analisar-edital").addEventListener("click", async () => {
  const tipo = document.getElementById("edital-tipo").value;
  const inst = document.getElementById("edital-instituicao").value.trim() || "Instituto Federal (padrão Rede Federal)";
  const banca = document.getElementById("edital-banca").value.trim() || "Identificar a banca no texto ou indicar a mais provável para o IF/cargo";
  const texto = document.getElementById("edital-texto").value.trim();

  const assinatura = hashText(`${tipo}||${inst}||${banca}||${texto}`);
  const outEl = document.getElementById("edital-output");

  if (state.cacheAnalises[assinatura]) {
    const cached = state.cacheAnalises[assinatura];
    state.ultimaAnaliseEdital = cached.resposta;
    if (cached.topicos?.length) state.topicosEdital = cached.topicos;
    saveState();
    outEl.textContent = `[ANÁLISE ESTÁVEL RECUPERADA DO CACHE DESTE EDITAL]\n\n${cached.resposta}`;
    return;
  }

  outEl.textContent = "Executando análise profunda, cruzamento histórico TAE/IFs e Raio-X da banca...";

  const prompt = `
Você é um analista sênior de concursos públicos especializados na Rede Federal de Educação Profissional, Científica e Tecnológica (Institutos Federais / CEFET / Pedro II), com foco no cargo TAE (Assistente em Administração — Nível D).

Regras de consistência e profundidade:
- Seja técnico, detalhado, objetivo e estável na estrutura. Não invente dados que contradigam o texto colado; quando o texto for parcial ou pré-edital, deixe explícito o que veio do documento e o que veio do cruzamento histórico de editais TAE de Institutos Federais e cargos administrativos correlatos.
- Mantenha sempre exatamente as 5 seções abaixo, nesta ordem:

1. RAIO-X DA BANCA & IDENTIFICAÇÃO DO CENÁRIO
- Banca identificada ou mais provável (e por que).
- Estilo de prova (múltipla escolha vs. certo/errado, peso de lei seca literal, jurisprudência/normas internas, interpretação e cálculos/RLM).
- Armadilhas e padrões recorrentes em provas TAE de Institutos Federais.

2. CRUZAMENTO DE EDITAIS (MESMA INSTITUIÇÃO OU SIMILARES TAE / IF)
- Como este edital se compara ao histórico da instituição informada ou, na ausência de histórico específico, aos editais mais próximos de Assistente em Administração em Institutos Federais.
- Diferenças críticas entre Pré-Edital e Pós-Edital (ou pontos de atenção para monitorar).

3. EDITAL SIMPLIFICADO & MATRIZ DE PRIORIDADE (PARETO 80/20)
- Organize por disciplina (Legislação Específica / IF / RJU, Direito Administrativo, Direito Constitucional, Administração Pública / Licitações, Língua Portuguesa, Raciocínio Lógico, Informática, etc.).
- Para cada disciplina, aponte: Peso/Relevância estimada, Tópicos de Alta Incidência (Prioridade Máxima), Tópicos Intermediários e Tópicos de Baixa Incidência/Custo-Benefício menor.

4. DIRETRIZ DE ESTUDO COESO (CICLO & REVISÕES)
- Ordem recomendada de ataque das matérias e como intercalar blocos teóricos, resolução de questões e revisões espaçadas (24h, 7d, 15d, 30d).

5. LISTA ESTRUTURADA DE TÓPICOS PARA O CICLO
Após o marcador exato abaixo, liste de 8 a 14 tópicos objetivos (um por linha, no formato "Disciplina — Assunto específico"), prontos para importação no ciclo de estudos:
---TOPICOS---

Dados do caso:
- Tipo: ${tipo}
- Instituição: ${inst}
- Banca: ${banca}
- Conteúdo extraído/informado:
${texto ? texto.slice(0, 32000) : "Nenhum texto colado. Realizar análise aprofundada com base no padrão histórico de editais TAE (Assistente em Administração) em Institutos Federais."}
`;

  try {
    const resposta = await callGemini(prompt, 0.1);
    const topicosExtraidos = extrairTopicosDaAnalise(resposta);

    state.ultimaAnaliseEdital = resposta;
    if (topicosExtraidos.length >= 4) {
      state.topicosEdital = topicosExtraidos;
    }
    state.cacheAnalises[assinatura] = {
      resposta,
      topicos: state.topicosEdital,
      atualizadoEm: new Date().toISOString()
    };

    saveState();
    outEl.textContent = resposta;
  } catch (err) {
    outEl.textContent = `Erro: ${err.message}`;
  }
});

// Botão "Enviar Tópicos para o Ciclo de Estudos" (na aba de Editais)
document.getElementById("btn-enviar-ciclo").addEventListener("click", () => {
  const textoAtualOutput = document.getElementById("edital-output").textContent;
  const fonteAnalise = state.ultimaAnaliseEdital || textoAtualOutput;
  const extraidos = extrairTopicosDaAnalise(fonteAnalise);

  if (extraidos.length >= 3) {
    state.topicosEdital = extraidos;
  } else if (!state.topicosEdital || state.topicosEdital.length === 0) {
    state.topicosEdital = structuredClone(DEFAULT_STATE.topicosEdital);
  }

  saveState();
  renderCicloCoeso();
  navigateToTab("planejador");
});

// Montar / Renderizar Ciclo Coeso ou Cronograma Semanal
function renderCicloCoeso() {
  const modo = document.getElementById("modo-planejamento").value;
  const horasDia = Number(document.getElementById("horas-dia").value) || 3;
  const urlBase = (document.getElementById("url-questoes").value || state.config.urlQuestoes || "https://www.tecconcursos.com.br/questoes/concursos").trim();
  const container = document.getElementById("ciclo-output");
  container.innerHTML = "";

  const topicos = state.topicosEdital && state.topicosEdital.length
    ? state.topicosEdital
    : DEFAULT_STATE.topicosEdital;

  // Intercalação para coesão: alterna blocos de legislação/administração com exatas/linguagens/prática
  const ordenadoPorCoesao = [];
  const metade = Math.ceil(topicos.length / 2);
  for (let i = 0; i < metade; i++) {
    ordenadoPorCoesao.push(topicos[i]);
    if (topicos[i + metade]) {
      ordenadoPorCoesao.push(topicos[i + metade]);
    }
  }

  const minutosPorBloco = Math.max(30, Math.round((horasDia * 60) / 2));
  const diasSemana = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];

  ordenadoPorCoesao.forEach((topico, idx) => {
    const cabecalho = modo === "Cronograma Semanal Fixo"
      ? `${diasSemana[idx % diasSemana.length]} • ~${minutosPorBloco} min/bloco`
      : `Bloco ${idx + 1} do Ciclo • ~${minutosPorBloco} min • Meta ${horasDia}h/dia`;

    const rotinaSugerida = idx % 3 === 0
      ? "Teoria ativa / Lei seca (60%) + Questões da banca (40%) + Revisão 24h/7d/15d/30d"
      : idx % 3 === 1
      ? "Resolução focada de questões (70%) + Caderno de erros & resumo rápido (30%)"
      : "Revisão espaçada (Recordação Ativa) + Simulado curto do tópico";

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <small style="color:#60a5fa;display:block">${cabecalho}</small>
      <h3 class="mt-12">${topico}</h3>
      <p style="color:#94a3b8;font-size:13px;line-height:1.45">${rotinaSugerida}</p>
      <div class="mt-12 flex-gap">
        <button class="btn secondary btn-copy-topic">Copiar Assunto</button>
        <button class="btn success btn-praticar-topico">Praticar Aqui</button>
        <a class="btn primary" href="${urlBase}" target="_blank" rel="noopener">Site de Questões</a>
      </div>
    `;

    card.querySelector(".btn-copy-topic").addEventListener("click", () => {
      navigator.clipboard.writeText(topico);
      alert(`Assunto copiado: "${topico}"`);
    });

    card.querySelector(".btn-praticar-topico").addEventListener("click", () => {
      const partes = topico.split("—");
      if (partes.length > 1) {
        document.getElementById("q-assunto").value = partes.slice(1).join("—").trim();
      } else {
        document.getElementById("q-assunto").value = topico;
      }
      navigateToTab("questoes");
    });

    container.appendChild(card);
  });
}

document.getElementById("btn-gerar-ciclo").addEventListener("click", () => {
  renderCicloCoeso();
});

// Gerador de Questões
document.getElementById("btn-gerar-questoes").addEventListener("click", async () => {
  const materia = document.getElementById("q-materia").value;
  const formato = document.getElementById("q-formato").value;
  const qtd = document.getElementById("q-qtd").value;
  const assunto = document.getElementById("q-assunto").value || "tópicos centrais do edital";
  const box = document.getElementById("questoes-container");
  box.innerHTML = `<div class="card">Gerando ${qtd} questões no estilo ${formato}...</div>`;

  const prompt = `
Crie ${qtd} questões inéditas de concurso público para o cargo de Assistente em Administração (TAE) em Institutos Federais.
Matéria: ${materia}
Assunto: ${assunto}
Formato: ${formato}

Responda EXCLUSIVAMENTE em JSON válido (sem markdown \`\`\`), no formato:
[
  {
    "enunciado": "texto da questão",
    "alternativas": ["Certo", "Errado"] ou ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],
    "gabarito": "Certo" ou "C",
    "comentario": "explicação objetiva do gabarito"
  }
]
`;

  try {
    const raw = await callGemini(prompt, 0.35);
    const clean = raw.replace(/```json|```/g, "").trim();
    const questoes = JSON.parse(clean);
    box.innerHTML = "";

    questoes.forEach((q, idx) => {
      const qCard = document.createElement("div");
      qCard.className = "questao-card";
      const optsHtml = (q.alternativas || [])
        .map((alt) => `<button class="btn secondary opt-btn" data-alt="${alt}">${alt}</button>`)
        .join(" ");

      qCard.innerHTML = `
        <strong>Questão ${idx + 1} • ${materia}</strong>
        <p>${q.enunciado}</p>
        <div class="flex-gap">${optsHtml}</div>
        <div class="gabarito-box" style="display:none">
          <strong>Gabarito: ${q.gabarito}</strong> — ${q.comentario}
        </div>
      `;

      qCard.querySelectorAll(".opt-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const gabBox = qCard.querySelector(".gabarito-box");
          if (gabBox.style.display === "block") return;
          gabBox.style.display = "block";

          const marcouCorreto =
            btn.dataset.alt.trim().toLowerCase() === String(q.gabarito).trim().toLowerCase() ||
            btn.dataset.alt.trim().toUpperCase().startsWith(String(q.gabarito).trim().toUpperCase() + ")");

          state.questoesStats.total++;
          if (!state.questoesStats.porMateria[materia]) {
            state.questoesStats.porMateria[materia] = { acertos: 0, total: 0 };
          }
          state.questoesStats.porMateria[materia].total++;

          if (marcouCorreto) {
            state.questoesStats.acertos++;
            state.questoesStats.porMateria[materia].acertos++;
          }
          saveState();
        });
      });

      box.appendChild(qCard);
    });
  } catch (err) {
    box.innerHTML = `<div class="card">Erro ao gerar/interpretar questões: ${err.message}</div>`;
  }
});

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

// GitHub Contents API (Push / Pull JSON)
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
    msg.textContent = "Dados carregados do GitHub com sucesso!";
  } catch (err) {
    msg.textContent = `Erro: ${err.message}`;
  }
});

// Inicialização
fillConfigInputs();
updateStatusBadges();
renderDashboard();
renderCicloCoeso();
renderNotas();
