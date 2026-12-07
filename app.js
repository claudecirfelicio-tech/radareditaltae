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
    "Regime Jurídico Único (Lei 8.112/90)",
    "Plano de Carreira dos Cargos TAE (Lei 11.091/05)",
    "Licitações e Contratos Administrativos (Lei 14.133/21)",
    "Atos e Poderes Administrativos",
    "Redação Oficial e Correspondência",
    "Concordância, Regência e Crase",
    "Raciocínio Proposicional e Tabelas-Verdade",
    "Planilhas, Documentos e Segurança da Informação"
  ],
  ultimaAnaliseEdital: ""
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
      config: { ...DEFAULT_STATE.config, ...(parsed.config || {}) }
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
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    if (btn.dataset.tab === "dashboard") renderDashboard();
    if (btn.dataset.tab === "resumos") renderNotas();
  });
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

  const segundosParaSalvar = timerSeconds > 0 ? timerSeconds : 1500; // 25 min se clicar direto no teste
  const materia = document.getElementById("timer-materia").value;
  const topico = document.getElementById("timer-topico").value.trim() || "Tópico Geral";

  state.sessoes.push({
    id: crypto.randomUUID(),
    data: todayISO(0),
    materia,
    topico,
    segundos: segundosParaSalvar
  });

  // Algoritmo de Repetição Espaçada (24h, 7d, 15d, 30d)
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

// Chamada Gemini API
async function callGemini(promptText) {
  if (!state.config.geminiKey) {
    throw new Error("Configure a sua chave da API do Gemini na aba 'Config & GitHub DB'.");
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(state.config.geminiKey)}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }]
    })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error?.message || "Erro ao consultar API Gemini.");
  }
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "Sem resposta.";
}

// Upload PDF com PDF.js
document.getElementById("edital-pdf").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !window.pdfjsLib) return;
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  let textoExtraido = "";
  const maxPaginas = Math.min(pdf.numPages, 25);
  for (let p = 1; p <= maxPaginas; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    textoExtraido += `\n--- Página ${p} ---\n` + content.items.map((i) => i.str).join(" ");
  }
  document.getElementById("edital-texto").value = textoExtraido.slice(0, 22000);
});

// Análise de Edital & Raio-X
document.getElementById("btn-analisar-edital").addEventListener("click", async () => {
  const tipo = document.getElementById("edital-tipo").value;
  const inst = document.getElementById("edital-instituicao").value || "Instituto Federal (genérico)";
  const banca = document.getElementById("edital-banca").value || "Identificar a banca provável ou oficial";
  const texto = document.getElementById("edital-texto").value;

  const outEl = document.getElementById("edital-output");
  outEl.textContent = "Analisando edital e cruzando padrões de provas TAE de Institutos Federais...";

  const prompt = `
Você é um especialista em concursos públicos para Institutos Federais (IFs), cargo TAE (Assistente em Administração).
Analise o cenário abaixo:
- Tipo de envio: ${tipo}
- Instituição: ${inst}
- Banca: ${banca}
- Conteúdo fornecido: ${texto || "Sem texto colado; use o padrão histórico de concursos TAE de Institutos Federais e cruzamento de editais similares para o cargo."}

Entregue de forma clara e estruturada:
1. RAIO-X DA BANCA & CARGO TAE: perfil de cobrança, nível de literalidade/lei seca vs. interpretação e pegadinhas comuns.
2. EDITAL SIMPLIFICADO & PRIORIDADE (PARETO 80/20): tópicos mais cobrados por matéria, destacando o que tem maior peso.
3. CRUZAMENTO / ATUALIZAÇÃO PÓS-EDITAL: pontos de atenção, mudanças ou o que priorizar primeiro.
4. LISTA LIMPA DE TÓPICOS (um por linha no final após a linha "---TOPICOS---" para importação no ciclo).
`;

  try {
    const resposta = await callGemini(prompt);
    state.ultimaAnaliseEdital = resposta;
    outEl.textContent = resposta;

    const partes = resposta.split("---TOPICOS---");
    if (partes[1]) {
      const novosTopicos = partes[1]
        .split("\n")
        .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
        .filter((l) => l.length > 3);
      if (novosTopicos.length) state.topicosEdital = novosTopicos.slice(0, 24);
    }
    saveState();
  } catch (err) {
    outEl.textContent = `Erro: ${err.message}`;
  }
});

// Ciclo Coeso
document.getElementById("btn-gerar-ciclo").addEventListener("click", () => {
  const modo = document.getElementById("modo-planejamento").value;
  const horasDia = Number(document.getElementById("horas-dia").value) || 3;
  const urlBase = state.config.urlQuestoes || "https://www.tecconcursos.com.br/questoes/concursos";
  const container = document.getElementById("ciclo-output");
  container.innerHTML = "";

  const blocos = [
    { fase: "Bloco 1 — Teoria Ativa & Lei Seca", foco: "Alta incidência TAE / IF" },
    { fase: "Bloco 2 — Resolução de Questões da Banca", foco: "Fixação + Caderno de Erros" },
    { fase: "Bloco 3 — Revisão Científica (24h/7d/15d/30d)", foco: "Recordação Ativa" }
  ];

  state.topicosEdital.slice(0, 8).forEach((topico, idx) => {
    const bloco = blocos[idx % blocos.length];
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <small style="color:#60a5fa">${modo} • ~${horasDia}h/dia • ${bloco.fase}</small>
      <h3 class="mt-12">${topico}</h3>
      <p style="color:#94a3b8;font-size:13px">Foco: ${bloco.foco}. Intercale com outra disciplina ao trocar de bloco.</p>
      <div class="mt-12 flex-gap">
        <button class="btn secondary btn-copy-topic">Copiar Assunto</button>
        <a class="btn primary" href="${urlBase}" target="_blank" rel="noopener">Abrir Site de Questões</a>
      </div>
    `;
    card.querySelector(".btn-copy-topic").addEventListener("click", () => {
      navigator.clipboard.writeText(topico);
      alert(`Assunto copiado: "${topico}"`);
    });
    container.appendChild(card);
  });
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
    const raw = await callGemini(prompt);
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
    msg.textContent = "Dados carregados do GitHub com sucesso!";
  } catch (err) {
    msg.textContent = `Erro: ${err.message}`;
  }
});

// Inicialização
fillConfigInputs();
updateStatusBadges();
renderDashboard();
renderNotas();
