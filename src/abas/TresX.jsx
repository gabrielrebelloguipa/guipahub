import { useEffect, useRef, useState } from "react";

/* Aba 3x: transforma um vídeo 1x (1088×1632) na versão para o player de
   três telas (3264×1632, a mesma peça repetida lado a lado).

   Quem faz o trabalho não é o navegador: é o "GUIPA 3x", um programa
   pequeno que roda no computador de quem edita e usa o ffmpeg instalado
   lá (Recursos Gerais › Automacoes › 3x-local › Iniciar 3x.bat). No
   navegador o mesmo encode levaria minutos por vídeo; lá leva segundos.

   Por isso a aba só funciona no computador em que o programa está
   aberto. Nada sobe para a internet: o vídeo vai desta página para
   127.0.0.1 e o resultado é gravado direto na pasta escolhida. */

const LOCAL = "http://127.0.0.1:8793";
const CHAVE_PASTA = "guipahub_3x_pasta";
const ACEITA = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

const lerPasta = () => {
  try {
    return localStorage.getItem(CHAVE_PASTA) || "";
  } catch {
    return "";
  }
};

const mb = (b) => (b ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : "");

async function chamar(caminho, opcoes) {
  const r = await fetch(LOCAL + caminho, opcoes);
  const j = await r.json().catch(() => ({ ok: false, erro: "resposta inválida" }));
  if (!r.ok || !j.ok) throw new Error(j.erro || "falhou");
  return j;
}

export default function TresX() {
  const [ligado, setLigado] = useState(null);
  const [pasta, setPasta] = useState(lerPasta);
  const [padrao, setPadrao] = useState("");
  const [itens, setItens] = useState([]);
  const [sobre, setSobre] = useState(false);
  const [aviso, setAviso] = useState("");
  const entrada = useRef(null);
  const seq = useRef(0);

  /* O programa pode ser aberto ou fechado com a aba já na tela: a
     pergunta se repete, mais espaçada quando ele já respondeu. */
  useEffect(() => {
    let vivo = true;
    let t;
    async function ver() {
      try {
        const s = await chamar("/status");
        if (!vivo) return;
        setLigado(true);
        setPadrao(s.pastaPadrao || "");
        t = setTimeout(ver, 8000);
      } catch {
        if (!vivo) return;
        setLigado(false);
        t = setTimeout(ver, 2500);
      }
    }
    ver();
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, []);

  function guardarPasta(v) {
    setPasta(v);
    try {
      if (v.trim()) localStorage.setItem(CHAVE_PASTA, v);
      else localStorage.removeItem(CHAVE_PASTA);
    } catch {
      /* sem localStorage: vale só nesta visita */
    }
  }

  const mudar = (chave, patch) =>
    setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...patch } : i)));

  async function acompanhar(chave, id) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 600));
      let j;
      try {
        j = await chamar(`/trabalho?id=${id}`);
      } catch (e) {
        return mudar(chave, { estado: "erro", erro: "O programa do 3x parou de responder." });
      }
      mudar(chave, {
        estado: j.estado,
        progresso: j.progresso,
        erro: j.erro,
        saida: j.saida,
        tamanho: j.tamanho,
        largura: j.largura,
        altura: j.altura,
      });
      if (j.estado === "pronto" || j.estado === "erro") return;
    }
  }

  async function enviar(arquivos) {
    setAviso("");
    const lista = [...arquivos];
    const bons = lista.filter((a) => ACEITA.test(a.name));
    if (bons.length < lista.length) setAviso("Só vídeo entra aqui (mp4, mov, m4v, webm, mkv, avi).");
    const novos = bons.map((a) => ({
      chave: ++seq.current,
      nome: a.name,
      estado: "enviando",
      progresso: 0,
      erro: "",
      arquivo: a,
    }));
    if (!novos.length) return;
    setItens((l) => [...novos.map(({ arquivo, ...i }) => i), ...l]);
    for (const n of novos) {
      try {
        const q = new URLSearchParams({ nome: n.nome, pasta: pasta.trim() });
        const r = await chamar(`/converter?${q}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: n.arquivo,
        });
        mudar(n.chave, { estado: "na fila" });
        acompanhar(n.chave, r.id);
      } catch (e) {
        mudar(n.chave, {
          estado: "erro",
          erro: e instanceof TypeError ? "O programa do 3x não respondeu." : e.message,
        });
      }
    }
  }

  async function abrirPasta() {
    setAviso("");
    try {
      await chamar(`/abrir?${new URLSearchParams({ pasta: pasta.trim() })}`, { method: "POST" });
    } catch (e) {
      setAviso(e instanceof TypeError ? "O programa do 3x não respondeu." : e.message);
    }
  }

  if (ligado === null) return <div className="empty">Carregando…</div>;

  if (!ligado) {
    return (
      <div className="empty tx-fora">
        <strong>O programa do 3x não está aberto neste computador.</strong>
        <code>Recursos Gerais › Automacoes › 3x-local › Iniciar 3x.bat</code>
      </div>
    );
  }

  const andando = itens.some((i) => !["pronto", "erro"].includes(i.estado));
  const prontos = itens.filter((i) => i.estado === "pronto").length;

  return (
    <div className="tx">
      <div className="card tx-topo">
        <div className="field tx-pasta">
          <label htmlFor="tx-pasta">Pasta de destino</label>
          <input
            id="tx-pasta"
            value={pasta}
            placeholder={padrao}
            spellCheck={false}
            onChange={(e) => guardarPasta(e.target.value)}
          />
        </div>
        <button className="btn" type="button" onClick={abrirPasta}>
          Abrir pasta
        </button>
      </div>

      <div
        className={"tx-solta" + (sobre ? " sobre" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          enviar(e.dataTransfer.files);
        }}
      >
        <div className="tx-solta-t">Solte os vídeos aqui</div>
        <button className="btn primary" type="button" onClick={() => entrada.current?.click()}>
          Escolher vídeos
        </button>
        <input
          ref={entrada}
          type="file"
          accept="video/*,.mkv"
          multiple
          hidden
          onChange={(e) => {
            enviar(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {aviso && <div className="tx-aviso">{aviso}</div>}

      {itens.length > 0 && (
        <div className="card">
          <div className="card-h">
            <div className="t">
              {prontos} de {itens.length} prontos
            </div>
            {!andando && (
              <div className="a">
                <button className="btn sm ghost" type="button" onClick={() => setItens([])}>
                  Limpar lista
                </button>
              </div>
            )}
          </div>
          <div className="tx-lista">
            {itens.map((i) => (
              <div key={i.chave} className={"tx-item " + (i.estado === "erro" ? "erro" : i.estado === "pronto" ? "ok" : "")}>
                <div className="tx-nome" title={i.saida || i.nome}>
                  {i.nome}
                </div>
                <div className="tx-estado">
                  {i.estado === "pronto"
                    ? `${i.largura}×${i.altura} · ${mb(i.tamanho)}`
                    : i.estado === "erro"
                      ? i.erro
                      : i.estado === "convertendo"
                        ? `${Math.round((i.progresso || 0) * 100)}%`
                        : i.estado === "enviando"
                          ? "Enviando"
                          : "Na fila"}
                </div>
                <div className="tx-barra">
                  <span
                    style={{
                      width: `${i.estado === "pronto" || i.estado === "erro" ? 100 : Math.round((i.progresso || 0) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
