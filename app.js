/* Acervo · lógica da aplicação */
const MAIL = "seuemail@dominio.com"; // Polite Pool do OpenAlex: troque pelo seu e-mail
const API = "https://api.openalex.org";
const POR_PAGINA = 10;
const MAX_PAGINAS = 1000; // OpenAlex só permite até 10.000 resultados por consulta
const DOI = /^(https?:\/\/(dx\.)?doi\.org\/|doi:)?(10\.\d{4,9}\/\S+)$/i;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let estado = { data: null, page: 1 };

/* ---------- Comunicação com a API ---------- */
async function api(caminho, params = {}) {
  const url = new URL(API + caminho);
  Object.entries({ ...params, mailto: MAIL }).forEach(([k, v]) => { if (v) url.searchParams.set(k, v); });
  let r;
  try { r = await fetch(url); }
  catch { throw new Error("Sem conexão com a base OpenAlex. Verifique sua internet e tente de novo."); }
  if (r.status === 429) throw new Error("Muitas consultas em pouco tempo. Aguarde alguns segundos.");
  if (!r.ok) throw new Error("A base OpenAlex está instável agora. Tente novamente em instantes.");
  return r.json();
}

/* ---------- Busca e filtros ---------- */
function filtros() {
  const f = [];
  const a0 = $("ano0").value, a1 = $("ano1").value;
  if (a0 && a1) f.push(`publication_year:${a0}-${a1}`);
  else if (a0) f.push(`publication_year:>${a0 - 1}`);
  else if (a1) f.push(`publication_year:<${+a1 + 1}`);
  if ($("oa").checked) f.push("is_oa:true");
  return f;
}

async function buscar(page = 1) {
  const q = $("q").value.trim();
  if (!q) return;
  if (location.hash && location.hash !== "#/") location.hash = "#/";
  const doi = q.match(DOI);
  const f = filtros();
  let ordem = $("ord").value;
  if (doi) {
    f.push(`doi:https://doi.org/${doi[3]}`);
    if (ordem.startsWith("relevance")) ordem = "cited_by_count:desc";
  }
  $("lista").innerHTML = "";
  $("paginacao").innerHTML = "";
  $("status").textContent = "Buscando…";
  try {
    estado = {
      page,
      data: await api("/works", { search: doi ? "" : q, filter: f.join(","), sort: ordem, "per-page": POR_PAGINA, page })
    };
    renderLista();
  } catch (e) {
    $("status").textContent = "";
    $("lista").innerHTML = `<div class="msg" role="alert">${esc(e.message)}</div>`;
  }
}

/* ---------- Renderização da lista ---------- */
function resumoDe(inv) {
  if (!inv) return "";
  const pos = [];
  for (const [palavra, indices] of Object.entries(inv)) indices.forEach(i => pos[i] = palavra);
  return pos.join(" ").replace(/\s+/g, " ").trim();
}

function renderLista() {
  if (!estado.data) return;
  const { results, meta } = estado.data;
  $("status").textContent = `${meta.count.toLocaleString("pt-BR")} resultado(s)`;
  if (!results.length) {
    $("lista").innerHTML = `<div class="vazio">Nada encontrado. Tente outros termos ou ajuste os filtros.</div>`;
    return;
  }
  $("lista").innerHTML = results.map(cardHTML).join("");
  const total = Math.min(Math.ceil(meta.count / POR_PAGINA), MAX_PAGINAS);
  $("paginacao").innerHTML = total > 1 ? `
    <button data-p="${estado.page - 1}" ${estado.page <= 1 ? "disabled" : ""}>← Anterior</button>
    <span class="meta">Página ${estado.page} de ${total}</span>
    <button data-p="${estado.page + 1}" ${estado.page >= total ? "disabled" : ""}>Próxima →</button>` : "";
}

function cardHTML(w) {
  const id = w.id.split("/").pop();
  const au = w.authorships || [];
  const autores = au.slice(0, 3).map(a => a.author?.display_name).filter(Boolean).join(", ") + (au.length > 3 ? " et al." : "");
  const local = w.primary_location?.source?.display_name;
  const txt = resumoDe(w.abstract_inverted_index);
  const resumo = txt ? txt.slice(0, 280) + (txt.length > 280 ? "…" : "") : "Resumo indisponível.";
  return `<article class="card">
    <h2><a href="#/obra/${id}">${esc(w.display_name || "Sem título")}</a></h2>
    <div class="meta">${esc(autores || "Autores não informados")} · ${w.publication_year ?? "s.d."}${local ? " · " + esc(local) : ""}</div>
    <p class="resumo">${esc(resumo)}</p>
    <div class="rodape-card">
      <span class="selo">${w.cited_by_count} citações</span>
      ${w.open_access?.is_oa ? '<span class="selo oa">Acesso aberto</span>' : ""}
    </div>
  </article>`;
}

/* ---------- Citações ---------- */
const separarNome = nome => {
  const p = nome.trim().split(/\s+/);
  const sobrenome = p.pop() || "";
  return { sobrenome, nomes: p.join(" ") };
};

function dadosObra(w) {
  return {
    autores: (w.authorships || []).map(a => a.author?.display_name).filter(Boolean).map(separarNome),
    titulo: w.display_name || "",
    ano: w.publication_year || "s.d.",
    local: w.primary_location?.source?.display_name || "",
    doi: w.doi ? w.doi.replace("https://doi.org/", "") : ""
  };
}

function gerarCitacao(formato, w) {
  const { autores, titulo, ano, local, doi } = dadosObra(w);
  if (formato === "abnt") {
    const lista = autores.length > 3
      ? `${autores[0].sobrenome.toUpperCase()}, ${autores[0].nomes} et al.`
      : autores.map(a => `${a.sobrenome.toUpperCase()}, ${a.nomes}`).join("; ");
    return `${lista || "S.n."}. ${titulo}. ${local ? local + ", " : ""}${ano}.${doi ? " DOI: " + doi + "." : ""}`;
  }
  if (formato === "apa") {
    const lista = autores.map(a => `${a.sobrenome}, ${a.nomes.split(" ").map(p => p[0] + ".").join(" ")}`).join(", ");
    return `${lista || "Autor desconhecido"} (${ano}). ${titulo}. ${local ? local + "." : ""}${doi ? " https://doi.org/" + doi : ""}`;
  }
  const chave = ((autores[0]?.sobrenome || "ref") + ano + (titulo.split(" ")[0] || ""))
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\W]/g, "");
  return `@article{${chave},\n  title = {${titulo}},\n  author = {${autores.map(a => `${a.nomes} ${a.sobrenome}`).join(" and ")}},\n  journal = {${local}},\n  year = {${ano}},\n  doi = {${doi}}\n}`;
}

/* ---------- Página de detalhes ---------- */
function mostrarLista() {
  $("detalhe").classList.add("hidden");
  $("inicio").classList.remove("hidden");
  ["lista", "paginacao", "status"].forEach(id => $(id).classList.remove("hidden"));
  document.title = "Acervo · Busca de artigos";
  renderLista();
}

async function mostrarDetalhe(id) {
  ["inicio", "lista", "paginacao", "status"].forEach(x => $(x).classList.add("hidden"));
  const area = $("detalhe");
  area.classList.remove("hidden");
  area.innerHTML = `<p class="vazio">Carregando artigo…</p>`;
  try {
    const w = await api(`/works/${id}`);
    const { autores, titulo, ano, local, doi } = dadosObra(w);
    const acesso = w.open_access?.oa_url || w.doi || "";
    const textoBotao = w.open_access?.oa_url ? "Baixar PDF gratuito" : "Abrir DOI oficial";

    const cby = (w.counts_by_year || []).slice(0, 10).reverse();
    const maior = Math.max(1, ...cby.map(c => c.cited_by_count));
    const grafico = cby.length
      ? `<div class="grafico" role="img" aria-label="Citações por ano">${cby.map(c =>
          `<div style="height:${(c.cited_by_count / maior) * 100}%"><span>${c.cited_by_count}</span></div>`).join("")}</div>
         <div class="eixo">${cby.map(c => `<span>${c.year}</span>`).join("")}</div>`
      : `<p class="meta">Sem histórico de citações.</p>`;

    let relacionados = `<p class="meta">Nenhum artigo relacionado disponível.</p>`;
    const ids = (w.related_works || []).slice(0, 5).map(u => u.split("/").pop());
    if (ids.length) {
      try {
        const r = await api("/works", { filter: "openalex:" + ids.join("|"), "per-page": 5 });
        relacionados = `<ul class="rel">${r.results.map(x =>
          `<li><a href="#/obra/${x.id.split("/").pop()}">${esc(x.display_name)}</a><div class="meta">${x.publication_year ?? "s.d."}</div></li>`).join("")}</ul>`;
      } catch { relacionados = `<p class="msg">Não foi possível carregar os relacionados agora.</p>`; }
    }

    area.innerHTML = `
      <a class="voltar" href="#/">← Voltar à busca</a>
      <div class="detalhe-grid">
        <div>
          <article class="painel">
            <h2 class="titulo-obra">${esc(titulo)}</h2>
            <div class="meta">${esc(autores.map(a => a.nomes + " " + a.sobrenome).join(", ") || "Autores não informados")}</div>
            <div class="meta">${ano}${local ? " · " + esc(local) : ""}${doi ? " · DOI " + esc(doi) : ""}</div>
            <div class="rodape-card" style="margin-top:.75rem">
              <span class="selo">${w.cited_by_count} citações</span>
              ${w.open_access?.is_oa ? '<span class="selo oa">Acesso aberto</span>' : ""}
            </div>
            <p class="resumo-longo">${esc(resumoDe(w.abstract_inverted_index) || "Resumo indisponível.")}</p>
            ${acesso ? `<a class="botao" href="${esc(acesso)}" target="_blank" rel="noopener">${textoBotao} ↗</a>` : ""}
          </article>
          <section class="painel" aria-labelledby="h-rel">
            <h3 id="h-rel">Artigos relacionados</h3>
            ${relacionados}
          </section>
        </div>
        <aside>
          <section class="painel" aria-labelledby="h-cit">
            <h3 id="h-cit">Citar</h3>
            <div class="abas" role="group" aria-label="Formato">
              <button data-f="abnt" aria-pressed="true">ABNT</button>
              <button data-f="apa" aria-pressed="false">APA</button>
              <button data-f="bibtex" aria-pressed="false">BibTeX</button>
            </div>
            <pre id="cit" tabindex="0"></pre>
            <button class="copiar" id="copiar">Copiar citação</button>
          </section>
          <section class="painel" aria-labelledby="h-graf">
            <h3 id="h-graf">Citações por ano</h3>
            ${grafico}
          </section>
        </aside>
      </div>`;

    document.title = `${titulo} · Acervo`;
    const mostrarCitacao = formato => {
      $("cit").textContent = gerarCitacao(formato, w);
      area.querySelectorAll("[data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === formato)));
    };
    area.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => mostrarCitacao(b.dataset.f)));
    $("copiar").addEventListener("click", async () => {
      const botao = $("copiar");
      try { await navigator.clipboard.writeText($("cit").textContent); botao.textContent = "Copiado ✓"; }
      catch { botao.textContent = "Copie manualmente"; }
      setTimeout(() => botao.textContent = "Copiar citação", 2000);
    });
    mostrarCitacao("abnt");
  } catch (e) {
    area.innerHTML = `<a class="voltar" href="#/">← Voltar</a><div class="msg" role="alert">${esc(e.message)}</div>`;
  }
}

/* ---------- Roteamento e eventos ---------- */
function rota() {
  const m = location.hash.match(/^#\/obra\/(W\d+)$/);
  if (m) mostrarDetalhe(m[1]);
  else mostrarLista();
}

$("form").addEventListener("submit", e => { e.preventDefault(); buscar(1); });
$("paginacao").addEventListener("click", e => {
  const botao = e.target.closest("button[data-p]");
  if (!botao || botao.disabled) return;
  buscar(Number(botao.dataset.p));
  window.scrollTo({ top: 0, behavior: "smooth" });
});
document.querySelectorAll(".filtros input, .filtros select").forEach(el =>
  el.addEventListener("change", () => { if ($("q").value.trim()) buscar(1); }));
window.addEventListener("hashchange", rota);
rota();