import { useEffect, useRef, useState } from "react";
import { useEstado, alterar } from "../lib/estado.js";
import { CATEGORIAS_MATERIAL, GRUPOS_GUIA } from "../lib/constantes.js";
import Modal, { Confirmar } from "../componentes/Modal.jsx";
import { buscarArquivo, copiarImagem } from "../lib/arquivos.js";
import { usePode, usePermissoes, salvarLabelCentral } from "../lib/permissoes.js";
import { useAuth } from "../lib/useAuth.js";
import {
  acharPastaNaRaiz,
  listarMidias,
  baixarBlob,
  ehImagem,
  ehVideo,
  extensaoDe,
  miniatura,
  fmtBytes,
  urlPreview,
  linkDeDownload,
} from "../lib/drive.js";
import {
  useCentral,
  iniciarCentral,
  salvarMaterial,
  excluirMaterial,
  salvarGuia,
  excluirGuia,
  subirImagem,
  renomearImagem,
  excluirImagem,
  linkDaImagem,
  caminhoMini,
  completarMiniaturas,
  baixarImagem,
  baixarArquivo,
  enviarDoNavegador,
  LIMITE_BYTES,
} from "../lib/central.js";

/* Identidade oficial — Manual de Marca GUIPA (Brandbook 2025).
   Só identidade visual, que existe justamente para ser distribuída.
   Nada de preço, carteira, política de BV ou material comercial. */
const MARCA_CORES = [
  { nome: "Laranja GUIPA", hex: "#F76E00", uso: "cor de marca — símbolo e destaques" },
  { nome: "Azul-noite", hex: "#151D23", uso: "fundo escuro padrão" },
  { nome: "Azul-noite alt.", hex: "#141C21", uso: "variação de fundo" },
  { nome: "Azul médio", hex: "#293945", uso: "apoio" },
  { nome: "Cinza", hex: "#AFAFAF", uso: "apoio / neutro" },
  { nome: "Branco", hex: "#FDFDFD", uso: "fundo claro e texto sobre escuro" },
];
const MARCA_TIPO = "SF Pro — toda a comunicação.";
const MARCA_ALERTA =
  "Materiais antigos (kit Canva) usam laranja #FC7309. O oficial do brandbook é #F76E00 — em conflito, vale o brandbook.";

function ErroBanco({ erro }) {
  if (!erro) return null;
  return (
    <div className="banner" style={{ borderColor: "var(--danger)" }}>
      <b>O banco recusou. </b>
      {erro}
    </div>
  );
}

/* ---------- o que mora no Drive ---------- */

/* Mídias e arquivos vêm de duas pastas do 07. Design. O que foi solto na
   Central (Supabase) aparece junto, e some quando há no Drive um arquivo
   de mesmo nome. */
const PASTAS = ["Imagens de Refer", "Materiais de Apoio"];

const semExt = (n) => String(n || "").replace(/\.[^.]+$/, "").trim();
const chave = (n) => semExt(n).toLowerCase();
const ehMidia = (f) => ehImagem(f) || ehVideo(f);
const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true });

async function lerPastas() {
  const achadas = (await Promise.all(PASTAS.map((t) => acharPastaNaRaiz(t)))).filter(Boolean);
  const listas = await Promise.all(achadas.map((p) => listarMidias(p.id)));
  const vistos = new Set();
  const arquivos = [];
  for (const l of listas) {
    for (const f of l.arquivos) {
      if (vistos.has(f.id)) continue;
      vistos.add(f.id);
      arquivos.push(f);
    }
  }
  return arquivos;
}

function useDriveCentral() {
  const auth = useAuth();
  const [d, setD] = useState({ carregando: true, erro: "", arquivos: [] });
  const semAcesso = auth.expirou || auth.acessoDrive === false;
  useEffect(() => {
    if (semAcesso) {
      setD({ carregando: false, erro: "", arquivos: [] });
      return;
    }
    let vivo = true;
    lerPastas()
      .then((arquivos) => vivo && setD({ carregando: false, erro: "", arquivos }))
      .catch((e) => vivo && setD({ carregando: false, erro: "Drive: " + (e.message || "erro"), arquivos: [] }));
    return () => {
      vivo = false;
    };
  }, [semAcesso]);
  return d;
}

/* ---------- Materiais ---------- */

function FormMaterial({ inicial, aoFechar }) {
  const novo = !inicial;
  const [m, setM] = useState(
    inicial || { nome: "", categoria: CATEGORIAS_MATERIAL[0], url: "", notas: "" }
  );
  const [arquivo, setArquivo] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar() {
    const nome = m.nome.trim();
    if (!nome) return;
    if (arquivo && arquivo.size > LIMITE_BYTES) return setErro("O arquivo passa de 25 MB.");
    let url = (m.url || "").trim();
    if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
    setSalvando(true);
    const r = await salvarMaterial({ ...m, nome, url }, arquivo);
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    aoFechar();
  }

  return (
    <Modal
      titulo={novo ? "Novo material" : "Editar material"}
      aoFechar={aoFechar}
      acoes={
        <>
          {erro && <div className="msg-erro" style={{ marginRight: "auto", marginTop: 0 }}>{erro}</div>}
          <button className="btn ghost" type="button" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primary" type="button" onClick={salvar} disabled={salvando}>
            {salvando ? "salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Nome</label>
        <input type="text" value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} />
      </div>
      <div className="f-row">
        <div className="field">
          <label>Categoria</label>
          <select value={m.categoria} onChange={(e) => setM({ ...m, categoria: e.target.value })}>
            {CATEGORIAS_MATERIAL.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Link</label>
          <input
            type="text"
            value={m.url}
            placeholder="Link do Drive"
            onChange={(e) => setM({ ...m, url: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label>Arquivo</label>
        <label className="btn sm" style={{ cursor: "pointer" }}>
          {arquivo ? arquivo.name : m.arquivo_nome ? "Trocar " + m.arquivo_nome : "Escolher arquivo"}
          <input
            type="file"
            style={{ display: "none" }}
            onChange={(e) => setArquivo(e.target.files[0] || null)}
          />
        </label>
      </div>
      <div className="field">
        <label>Descrição</label>
        <textarea
          value={m.notas}
          placeholder="O que é e quando usar"
          onChange={(e) => setM({ ...m, notas: e.target.value })}
        />
      </div>
    </Modal>
  );
}

/* Arquivos que não são imagem nem vídeo: PDF, projeto, zip… */
function Materiais({ busca, drive }) {
  const central = useCentral();
  const estado = useEstado();
  const podeFazer = usePode();
  const [editando, setEditando] = useState(null);
  const [criando, setCriando] = useState(false);
  const [excluindo, setExcluindo] = useState(null);
  const [limpando, setLimpando] = useState(false);
  const [erro, setErro] = useState("");

  const docs = drive.arquivos.filter((f) => !ehMidia(f));
  const nomesDrive = new Set(docs.map((f) => chave(f.name)));
  /* Material com arquivo que já tem cópia no Drive sai da lista. */
  const jaNoDrive = (m) => m.caminho && (nomesDrive.has(chave(m.arquivo_nome)) || nomesDrive.has(chave(m.nome)));
  const copias = central.materiais.filter(jaNoDrive);
  const casa = (txt) => (busca ? txt.toLowerCase().includes(busca.toLowerCase()) : true);

  /* O filtro de categoria continua sendo preferência de quem olha, então
     fica no estado pessoal; o conteúdo é que agora é do time. */
  const lista = central.materiais
    .filter((m) => !jaNoDrive(m))
    .filter((m) => (estado.filtroCat ? m.categoria === estado.filtroCat : true))
    .filter((m) => casa(m.nome + " " + (m.notas || "")));
  const daPasta = estado.filtroCat ? [] : docs.filter((f) => casa(f.name));
  const vazio = !lista.length && !daPasta.length;

  return (
    <>
      <div className="chips">
        <button
          className={"chip" + (!estado.filtroCat ? " on" : "")}
          type="button"
          onClick={() => alterar({ filtroCat: "" })}
        >
          Tudo
        </button>
        {CATEGORIAS_MATERIAL.map((c) => {
          const n = central.materiais.filter((m) => m.categoria === c).length;
          if (!n) return null;
          return (
            <button
              key={c}
              type="button"
              className={"chip" + (estado.filtroCat === c ? " on" : "")}
              onClick={() => alterar({ filtroCat: estado.filtroCat === c ? "" : c })}
            >
              {c} ({n})
            </button>
          );
        })}
        {podeFazer("central", "criar") && (
          <div className="chips-fim">
            {copias.length > 0 && podeFazer("central", "excluir") && (
              <button className="btn sm ghost danger" type="button" onClick={() => setLimpando(true)}>
                Apagar cópias antigas ({copias.length})
              </button>
            )}
            <button className="btn primary sm" type="button" onClick={() => setCriando(true)}>
              ＋ Material
            </button>
          </div>
        )}
      </div>

      <ErroBanco erro={erro} />

      {vazio ? (
        <div className="empty">{drive.carregando ? "Carregando…" : "Nenhum material."}</div>
      ) : (
        <div className="list">
          {daPasta.map((f) => (
            <div className="row" key={f.id} style={{ cursor: "default" }}>
              <div className="bar" style={{ background: "var(--accent)" }} />
              <div className="body">
                <div className="ttl">{semExt(f.name)}</div>
                <div className="meta">
                  <span>{extensaoDe(f)}</span>
                  {f.size && <span>{fmtBytes(f.size)}</span>}
                </div>
              </div>
              <div className="right">
                <a className="btn sm" href={linkDeDownload(f)} target="_blank" rel="noopener">
                  Baixar
                </a>
                <a className="btn sm" href={f.webViewLink} target="_blank" rel="noopener">
                  Abrir
                </a>
              </div>
            </div>
          ))}
          {lista.map((m) => (
            <div className="row" key={m.id} style={{ cursor: "default" }}>
              <div className="bar" style={{ background: "var(--accent)" }} />
              <div className="body">
                <div className="ttl">{m.nome}</div>
                <div className="meta">
                  <span>{m.categoria}</span>
                  {m.arquivo_nome && <span>{m.arquivo_nome}</span>}
                  {m.notas && <span>{m.notas}</span>}
                </div>
              </div>
              <div className="right">
                {m.caminho && (
                  <button
                    className="btn sm"
                    type="button"
                    onClick={() => baixarArquivo(m.caminho, m.arquivo_nome).catch((e) => setErro(e.message))}
                  >
                    Baixar
                  </button>
                )}
                {m.url && (
                  <a className="btn sm" href={m.url} target="_blank" rel="noopener">
                    Abrir
                  </a>
                )}
                {podeFazer("central", "editar") && (
                  <button className="btn sm ghost" type="button" onClick={() => setEditando(m)}>
                    Editar
                  </button>
                )}
                {podeFazer("central", "excluir") && (
                  <button className="btn sm ghost danger" type="button" onClick={() => setExcluindo(m)}>
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {criando && <FormMaterial aoFechar={() => setCriando(false)} />}
      {editando && <FormMaterial inicial={editando} aoFechar={() => setEditando(null)} />}
      {excluindo && (
        <Confirmar
          mensagem={`Excluir “${excluindo.nome}”? Some para o time inteiro.`}
          aoConfirmar={async () => {
            const r = await excluirMaterial(excluindo);
            if (!r.ok) setErro(r.erro);
          }}
          aoFechar={() => setExcluindo(null)}
        />
      )}
      {limpando && (
        <Confirmar
          mensagem={`Apagar do Supabase ${copias.length} material(is) que já estão no Drive?`}
          aoConfirmar={async () => {
            for (const m of copias) {
              const r = await excluirMaterial(m);
              if (!r.ok) setErro(r.erro);
            }
          }}
          aoFechar={() => setLimpando(false)}
        />
      )}
    </>
  );
}

/* ---------- Media GUIPA ---------- */

/* Link assinado do bucket privado: a imagem só abre para quem está
   logado com conta da GUIPA, mesmo que alguém copie o endereço. */
function Miniatura({ caminho, alt, temMini }) {
  const [url, setUrl] = useState("");
  const alvo = temMini ? caminhoMini(caminho) : caminho;
  useEffect(() => {
    let vivo = true;
    linkDaImagem(alvo).then((u) => vivo && setUrl(u));
    return () => {
      vivo = false;
    };
  }, [alvo]);
  if (!url) return <div className="midia-sem">carregando…</div>;
  return <img src={url} alt={alt} loading="lazy" />;
}

const VISIVEIS = 3; // linhas de mídia antes de a grade rolar

function DetalheMidia({ item, labels, copiando, aoCopiar, aoFechar }) {
  const podeFazer = usePode();
  const podeEditar = podeFazer("central", "editar");
  const [label, setLabel] = useState(item.label);
  const [nome, setNome] = useState(item.nome);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState("");
  const mudou = label.trim() !== item.label || (item.i && nome.trim() && nome.trim() !== item.nome);

  async function salvar() {
    setSalvando(true);
    let r = { ok: true };
    if (label.trim() !== item.label) r = await salvarLabelCentral(item.k, label.trim());
    if (r.ok && item.i && nome.trim() && nome.trim() !== item.nome) r = await renomearImagem(item.i.id, nome.trim());
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    aoFechar();
  }

  return (
    <Modal
      titulo={item.nome}
      largo
      aoFechar={aoFechar}
      acoes={
        <>
          {erro && <div className="msg-erro" style={{ marginRight: "auto", marginTop: 0 }}>{erro}</div>}
          {item.i && podeFazer("central", "excluir") && (
            <button className="btn ghost danger" type="button" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          )}
          {!item.video && (
            <button className="btn" type="button" disabled={!!copiando} onClick={aoCopiar}>
              {copiando || "Copiar"}
            </button>
          )}
          {item.f ? (
            <a className="btn" href={linkDeDownload(item.f)} target="_blank" rel="noopener">
              Baixar
            </a>
          ) : (
            <button
              className="btn"
              type="button"
              onClick={() => baixarArquivo(item.i.caminho, item.nome + "." + extDe(item.i)).catch((e) => setErro(e.message))}
            >
              Baixar
            </button>
          )}
          {podeEditar && (
            <button className="btn primary" type="button" disabled={salvando || !mudou} onClick={salvar}>
              {salvando ? "salvando…" : "Salvar"}
            </button>
          )}
        </>
      }
    >
      <div className="midia-grande">
        {item.f && item.video ? (
          <iframe src={urlPreview(item.f)} title={item.nome} allow="autoplay; fullscreen" />
        ) : item.f ? (
          <img src={miniatura(item.f, 1600)} alt={item.nome} referrerPolicy="no-referrer" />
        ) : (
          <Miniatura caminho={item.i.caminho} alt={item.nome} />
        )}
      </div>
      {podeEditar ? (
        <div className="f-row">
          {item.i && (
            <div className="field">
              <label>Nome</label>
              <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label>Label</label>
            <input
              type="text"
              list="central-labels"
              value={label}
              placeholder="template, moto, stand…"
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && mudou && salvar()}
            />
            <datalist id="central-labels">
              {labels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
        </div>
      ) : (
        item.label && <span className="midia-label solta">{item.label}</span>
      )}
      {excluindo && (
        <Confirmar
          mensagem={`Excluir “${item.nome}”? Some para o time inteiro.`}
          aoConfirmar={async () => {
            const r = await excluirImagem(item.i);
            if (!r.ok) setErro(r.erro);
            else aoFechar();
          }}
          aoFechar={() => setExcluindo(false)}
        />
      )}
    </Modal>
  );
}

const extDe = (i) => i.caminho.split(".").pop() || "png";

function Media({ busca, drive }) {
  const central = useCentral();
  const estado = useEstado();
  const { labelsCentral } = usePermissoes();
  const podeFazer = usePode();
  const [aberto, setAberto] = useState(null);
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(0);
  const [soltando, setSoltando] = useState(false);
  const [limpando, setLimpando] = useState(false);
  const [copiando, setCopiando] = useState({});
  const [teto, setTeto] = useState(0);
  const grade = useRef(null);
  const podeSubir = podeFazer("central", "criar");
  const faltaMini = central.imagens.some((i) => !central.minis.has(caminhoMini(i.caminho)));

  useEffect(() => {
    if (podeSubir && faltaMini) completarMiniaturas();
  }, [podeSubir, faltaMini]);

  const doDrive = drive.arquivos.filter(ehMidia);
  const nomesDrive = new Set(doDrive.map((f) => chave(f.name)));
  const copias = central.imagens.filter((i) => nomesDrive.has(chave(i.nome)));
  const rotulos = labelsCentral || {};
  const itens = [
    ...doDrive.map((f) => ({ k: "d:" + f.id, nome: semExt(f.name), video: ehVideo(f), f })),
    ...central.imagens
      .filter((i) => !nomesDrive.has(chave(i.nome)))
      .map((i) => ({ k: "s:" + i.id, nome: i.nome, video: false, i })),
  ]
    .map((x) => ({ ...x, label: rotulos[x.k] || "" }))
    .sort(porNome);
  const labels = [...new Set(itens.map((x) => x.label).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const tipo = estado.centralTipo || "";
  const label = labels.includes(estado.centralLabel) ? estado.centralLabel : "";
  const b = (busca || "").toLowerCase();
  const lista = itens
    .filter((x) => (tipo === "video" ? x.video : tipo === "imagem" ? !x.video : true))
    .filter((x) => (label ? x.label === label : true))
    .filter((x) => (b ? (x.nome + " " + x.label).toLowerCase().includes(b) : true));
  const atual = aberto && itens.find((x) => x.k === aberto);

  /* A grade rola depois de VISIVEIS linhas, para Guias e medidas não
     ficar lá no fim da página. A altura vem do primeiro cartão. */
  useEffect(() => {
    const el = grade.current;
    if (!el) return;
    const medir = () => {
      const c = el.querySelector(".midia");
      if (!c) return setTeto(0);
      const gap = parseFloat(getComputedStyle(el).rowGap) || 14;
      const novo = Math.ceil(c.offsetHeight * VISIVEIS + gap * (VISIVEIS - 1)) + 2;
      /* Só muda com diferença real: reagir a 1 px fazia a grade e o teto
         se empurrarem e as imagens piscarem. */
      setTeto((t) => (Math.abs(t - novo) > 2 ? novo : t));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lista.length]);

  async function processar(arquivos) {
    const problemas = [];
    setEnviando(arquivos.length);
    for (const f of arquivos) {
      if (/^video\//.test(f.type)) {
        problemas.push(`${f.name}: vídeo entra pelo Drive`);
      } else if (!/^image\//.test(f.type)) {
        problemas.push(`${f.name}: não é imagem`);
      } else if (f.size > LIMITE_BYTES) {
        problemas.push(`${f.name}: passa de 25 MB`);
      } else {
        const r = await subirImagem(f);
        if (!r.ok) problemas.push(`${f.name}: ${r.erro}`);
      }
      setEnviando((n) => n - 1);
    }
    setEnviando(0);
    setAviso(problemas.join(" · "));
  }

  async function copiar(x) {
    setCopiando((c) => ({ ...c, [x.k]: "···" }));
    try {
      await copiarImagem(x.f ? () => baixarBlob(x.f) : () => baixarImagem(x.i.caminho));
      setCopiando((c) => ({ ...c, [x.k]: "Copiada" }));
    } catch (e) {
      setAviso("Não consegui copiar: " + (e.message || "erro"));
    }
    setTimeout(() => setCopiando(({ [x.k]: _, ...resto }) => resto), 1600);
  }

  const soltar = podeSubir
    ? {
        onDragOver: (e) => {
          if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
          e.preventDefault();
          setSoltando(true);
        },
        onDragLeave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setSoltando(false);
        },
        onDrop: (e) => {
          e.preventDefault();
          setSoltando(false);
          if (!enviando) processar([...e.dataTransfer.files]);
        },
      }
    : {};

  return (
    <div className={"midia-zona" + (soltando ? " solta" : "")} {...soltar}>
      <div className="chips">
        <select
          className="filtro-carteira"
          value={tipo}
          aria-label="Filtrar por tipo"
          onChange={(e) => alterar({ centralTipo: e.target.value })}
        >
          <option value="">Imagens e vídeos</option>
          <option value="imagem">Só imagens</option>
          <option value="video">Só vídeos</option>
        </select>
        {labels.length > 0 && (
          <select
            className="filtro-carteira"
            value={label}
            aria-label="Filtrar por label"
            onChange={(e) => alterar({ centralLabel: e.target.value })}
          >
            <option value="">Todos os labels</option>
            {labels.map((l) => (
              <option key={l} value={l}>
                {l} ({itens.filter((x) => x.label === l).length})
              </option>
            ))}
          </select>
        )}
        {podeSubir && copias.length > 0 && podeFazer("central", "excluir") && (
          <div className="chips-fim">
            <button className="btn sm ghost danger" type="button" onClick={() => setLimpando(true)}>
              Apagar cópias antigas ({copias.length})
            </button>
          </div>
        )}
      </div>

      {enviando > 0 && <div className="banner">enviando… ({enviando})</div>}
      {aviso && <div className="banner">{aviso}</div>}
      <ErroBanco erro={drive.erro} />

      {!lista.length ? (
        <div className="empty">{drive.carregando ? "Carregando…" : "Nada por aqui."}</div>
      ) : (
        <div className="midia-rolagem" style={teto ? { maxHeight: teto } : undefined}>
          <div className="grid g-assets" ref={grade}>
            {lista.map((x) => (
              <div className="midia" key={x.k}>
                <button className="midia-img" type="button" onClick={() => setAberto(x.k)} aria-label={"Abrir " + x.nome}>
                  {x.f ? (
                    <img src={miniatura(x.f, 400)} alt={x.nome} loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <Miniatura caminho={x.i.caminho} alt={x.nome} temMini={central.minis.has(caminhoMini(x.i.caminho))} />
                  )}
                  {x.video && <span className="midia-play">▶</span>}
                  {x.label && <span className="midia-label">{x.label}</span>}
                </button>
                <div className="midia-nome" title={x.nome}>
                  {x.nome}
                </div>
                <div className="midia-acoes">
                  {x.video ? (
                    <a className="btn sm" href={x.f.webViewLink} target="_blank" rel="noopener">
                      Abrir
                    </a>
                  ) : (
                    <button className="btn sm midia-copiar" type="button" disabled={!!copiando[x.k]} onClick={() => copiar(x)}>
                      {copiando[x.k] || "Copiar"}
                    </button>
                  )}
                  {x.f ? (
                    <a className="btn sm" href={linkDeDownload(x.f)} target="_blank" rel="noopener">
                      Baixar
                    </a>
                  ) : (
                    <button
                      className="btn sm"
                      type="button"
                      onClick={() =>
                        baixarArquivo(x.i.caminho, x.nome + "." + extDe(x.i)).catch((e) =>
                          setAviso("Não consegui baixar: " + e.message)
                        )
                      }
                    >
                      Baixar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {atual && (
        <DetalheMidia
          key={atual.k}
          item={atual}
          labels={labels}
          copiando={copiando[atual.k]}
          aoCopiar={() => copiar(atual)}
          aoFechar={() => setAberto(null)}
        />
      )}
      {limpando && (
        <Confirmar
          mensagem={`Apagar do Supabase ${copias.length} imagem(ns) que já estão no Drive?`}
          aoConfirmar={async () => {
            for (const i of copias) {
              const r = await excluirImagem(i);
              if (!r.ok) setAviso(r.erro);
            }
          }}
          aoFechar={() => setLimpando(false)}
        />
      )}
    </div>
  );
}

/* ---------- Guias e medidas ---------- */

/* As cores moram aqui, e nao em Materiais, porque quem procura cor
   esta procurando medida da marca -- nao um arquivo para baixar. */
function CoresGuipa() {
  const [copiado, setCopiado] = useState("");
  return (
    <div className="card">
      <div className="card-h">
        <div className="t">Cores GUIPA</div>
      </div>
      <div className="sw-grid">
        {MARCA_CORES.map((c) => (
          <button
            className="sw"
            key={c.hex}
            type="button"
            title="Clique para copiar o hex"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(c.hex);
                setCopiado(c.hex);
                setTimeout(() => setCopiado(""), 1400);
              } catch {
                /* clipboard bloqueado: o hex está escrito no card mesmo */
              }
            }}
          >
            <div className="chip-cor" style={{ background: c.hex }} />
            <div className="info">
              <div className="n">{c.nome}</div>
              <div className="h">{copiado === c.hex ? "copiado ✓" : c.hex}</div>
              <div className="u">{c.uso}</div>
            </div>
          </button>
        ))}
      </div>
      <div className="sub" style={{ marginTop: 12 }}>
        <b>Tipografia:</b> {MARCA_TIPO}
      </div>
      <div className="banner" style={{ marginTop: 10 }}>
        {MARCA_ALERTA}
      </div>
    </div>
  );
}

function FormGuia({ inicial, aoFechar }) {
  const novo = !inicial;
  const [g, setG] = useState(
    inicial
      ? { ...inicial, specs: inicial.specs?.length ? inicial.specs : [{ k: "", v: "" }] }
      : { titulo: "", grupo: GRUPOS_GUIA[0], specs: [{ k: "", v: "" }], notas: "" }
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const podeFazer = usePode();

  const mudaSpec = (i, patch) =>
    setG({ ...g, specs: g.specs.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  async function salvar() {
    const titulo = g.titulo.trim();
    if (!titulo) return;
    setSalvando(true);
    const r = await salvarGuia({ ...g, titulo });
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    aoFechar();
  }

  return (
    <Modal
      titulo={novo ? "Novo guia" : "Editar guia"}
      aoFechar={aoFechar}
      acoes={
        <>
          {!novo && podeFazer("central", "excluir") && (
            <button
              className="btn sm ghost danger"
              type="button"
              style={{ marginRight: "auto" }}
              onClick={async () => {
                const r = await excluirGuia(g.id);
                if (!r.ok) return setErro(r.erro);
                aoFechar();
              }}
            >
              Excluir guia
            </button>
          )}
          {erro && <div className="msg-erro" style={{ marginRight: "auto", marginTop: 0 }}>{erro}</div>}
          <button className="btn ghost" type="button" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="btn primary" type="button" onClick={salvar} disabled={salvando}>
            {salvando ? "salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <div className="f-row">
        <div className="field">
          <label>Título</label>
          <input
            type="text"
            value={g.titulo}
            placeholder="Ex: Tela LED do baú"
            onChange={(e) => setG({ ...g, titulo: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Grupo</label>
          <select value={g.grupo} onChange={(e) => setG({ ...g, grupo: e.target.value })}>
            {GRUPOS_GUIA.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label>Medidas</label>
        <div className="guia-specs-form">
          {g.specs.map((x, i) => (
            <div className="guia-spec-linha" key={i}>
              <input
                type="text"
                value={x.k}
                placeholder="Ex: Largura"
                onChange={(e) => mudaSpec(i, { k: e.target.value })}
              />
              <input
                type="text"
                value={x.v}
                placeholder="vazio = a confirmar"
                onChange={(e) => mudaSpec(i, { v: e.target.value })}
              />
              <button
                className="btn sm ghost danger"
                type="button"
                aria-label="Tirar medida"
                onClick={() => setG({ ...g, specs: g.specs.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </div>
          ))}
          <button
            className="btn sm ghost"
            type="button"
            onClick={() => setG({ ...g, specs: [...g.specs, { k: "", v: "" }] })}
          >
            ＋ Medida
          </button>
        </div>
      </div>
      <div className="field">
        <label>Notas</label>
        <textarea value={g.notas} onChange={(e) => setG({ ...g, notas: e.target.value })} />
      </div>
    </Modal>
  );
}

function Guias({ busca }) {
  const central = useCentral();
  const podeFazer = usePode();
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);

  const lista = central.guias.filter((g) =>
    busca
      ? (g.titulo + " " + g.specs.map((x) => x.k + " " + x.v).join(" ") + " " + (g.notas || "")).toLowerCase().includes(busca.toLowerCase())
      : true
  );
  const pendentes = central.guias.filter((g) => g.pendente).length;

  return (
    <>
      <CoresGuipa />

      <div className="chips" style={{ marginTop: 16 }}>
        {pendentes > 0 && (
          <span className="tag" style={{ color: "var(--warn)", borderColor: "var(--warn)" }}>
            {pendentes} a confirmar
          </span>
        )}
        {podeFazer("central", "criar") && (
          <button
            className="btn primary sm"
            type="button"
            style={{ marginLeft: "auto" }}
            onClick={() => setCriando(true)}
          >
            ＋ Guia
          </button>
        )}
      </div>

      {!lista.length ? (
        <div className="empty">Nenhum guia.</div>
      ) : (
        GRUPOS_GUIA.map((grupo) => {
          const doGrupo = lista.filter((g) => g.grupo === grupo);
          if (!doGrupo.length) return null;
          return (
            <div key={grupo} style={{ marginBottom: 18 }}>
              <div className="guia-grupo">{grupo}</div>
              <div className="guia-grade">
                {doGrupo.map((g) => (
                  <div className={"card guia-card" + (g.pendente ? " pendente" : "")} key={g.id}>
                    <div className="card-h">
                      <div className="t guia-titulo">{g.titulo}</div>
                      <div className="a">
                        {g.pendente && <span className="guia-selo">a confirmar</span>}
                        {podeFazer("central", "editar") && (
                          <button className="btn sm ghost" type="button" onClick={() => setEditando(g)}>
                            Editar
                          </button>
                        )}
                      </div>
                    </div>
                    {g.specs.map((x, i) => (
                      <div className="guia-spec" key={i}>
                        <span className={"guia-ok" + (x.v ? "" : " falta")}>{x.v ? "✓" : "!"}</span>
                        {x.k && <span className="guia-k">{x.k}</span>}
                        <span className={"guia-v" + (x.v ? "" : " falta")}>{x.v || "a confirmar"}</span>
                      </div>
                    ))}
                    {g.notas && <div className="guia-notas">{g.notas}</div>}
                  </div>
                ))}
              </div>
            </div>
          );
        })
      )}

      {criando && <FormGuia aoFechar={() => setCriando(false)} />}
      {editando && <FormGuia inicial={editando} aoFechar={() => setEditando(null)} />}
    </>
  );
}

/* ---------- o que ficou no navegador ---------- */

/* Quem usou a Central quando ela era local tem conteúdo no próprio
   navegador que ninguém mais vê. Este aviso aparece só para essa pessoa,
   e só se ela pode criar na Central. Nada vai sozinho: enviar torna o
   conteúdo visível para o time inteiro, então é a pessoa quem decide. */
function SobrasDoNavegador() {
  const estado = useEstado();
  const podeFazer = usePode();
  const [enviando, setEnviando] = useState(false);
  const [relato, setRelato] = useState(null);

  const n = {
    materiais: (estado.central || []).length,
    guias: (estado.guias || []).length,
    imagens: (estado.imagensGuipa || []).length,
  };
  const total = n.materiais + n.guias + n.imagens;
  if (!total || !podeFazer("central", "criar")) return null;

  async function enviar() {
    setEnviando(true);
    const r = await enviarDoNavegador({
      materiais: estado.central,
      guias: estado.guias,
      imagens: estado.imagensGuipa,
      lerArquivo: buscarArquivo,
    });
    setEnviando(false);
    setRelato(r);
    /* Só limpa o navegador se nada deu erro: com erro, a pessoa ainda
       tem a cópia local para tentar de novo. */
    if (!r.erros.length) alterar({ central: [], guias: [], imagensGuipa: [] });
  }

  return (
    <div className="banner" style={{ marginBottom: 18 }}>
      {relato ? (
        <>
          <b>Enviado.</b> {relato.materiais} materiais, {relato.guias} guias e{" "}
          {relato.imagens} imagens foram para a Central do time
          {relato.pulados ? ` (${relato.pulados} já existiam e foram pulados)` : ""}.
          {relato.erros.length > 0 && (
            <div style={{ marginTop: 6 }}>
              Não foram: {relato.erros.join(" · ")}. A cópia local ficou guardada
              para tentar de novo.
            </div>
          )}
        </>
      ) : (
        <>
          <b>Você tem conteúdo da Central guardado só neste navegador:</b>{" "}
          {n.materiais} materiais, {n.guias} guias e {n.imagens} imagens, de quando
          a Central ainda não era compartilhada. Ninguém mais vê isso.
          <div className="chips" style={{ marginTop: 10, marginBottom: 0 }}>
            <button className="btn primary sm" type="button" disabled={enviando} onClick={enviar}>
              {enviando ? "enviando…" : "Enviar para a Central do time"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- a aba ---------- */

/* Antes eram tres sub-abas. O problema nao era o conteudo, era ter que
   lembrar em qual delas cada coisa estava -- e a Central e consultada no
   meio de outra tarefa, quando ninguem quer navegar. Empilhado, rolar
   resolve, e a busca do topo atravessa as tres de uma vez. */
/* Cada seção fecha e abre pela seta; quem fecha o quê é preferência de
   tela, então fica no estado pessoal. */
function Secao({ id, titulo, children }) {
  const estado = useEstado();
  const fechada = !!(estado.centralFechadas || {})[id];
  return (
    <section className={"secao" + (fechada ? " fechada" : "")}>
      <button
        className="secao-h secao-tg"
        type="button"
        aria-expanded={!fechada}
        onClick={() => alterar((e) => ({ centralFechadas: { ...(e.centralFechadas || {}), [id]: !fechada } }))}
      >
        <span className="secao-t">{titulo}</span>
        <svg className="secao-seta" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M5 12.5 10 7.5l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {!fechada && children}
    </section>
  );
}

export default function Central({ busca }) {
  const central = useCentral();
  const drive = useDriveCentral();
  useEffect(() => {
    iniciarCentral();
  }, []);

  if (central.carregando) return <div className="empty">Carregando a Central…</div>;

  return (
    <>
      <SobrasDoNavegador />
      <ErroBanco erro={central.erro} />

      <Secao id="materiais" titulo="Materiais">
        <Materiais busca={busca} drive={drive} />
      </Secao>

      <Secao id="media" titulo="Media GUIPA">
        <Media busca={busca} drive={drive} />
      </Secao>

      <Secao id="guias" titulo="Guias e medidas">
        <Guias busca={busca} />
      </Secao>
    </>
  );
}
