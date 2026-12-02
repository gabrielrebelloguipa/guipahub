import { useEffect, useRef, useState } from "react";

/* Aba 3x: transforma um vídeo 1x (1088×1632) na versão para o player de
   três telas (3264×1632, a mesma peça repetida lado a lado).

   Quem faz o trabalho não é o navegador: é o "GUIPA 3x", um programa
   pequeno que roda no computador de quem edita e usa o ffmpeg instalado
   lá (Recursos Gerais › Automacoes › 3x-local › Iniciar 3x.bat). No
   navegador o mesmo encode levaria minutos por vídeo; lá leva segundos.

   Por isso a aba só funciona no computador em que o programa está
   aberto. Nada sobe para a internet: o vídeo vai desta página para
   127.0.0.1, o programa guarda o 3x numa pasta temporária dele e a
   página mostra e baixa a partir de lá. */

const LOCAL = "http://127.0.0.1:8793";
const ACEITA = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

const mb = (b) => (b ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : "");
const urlDoResultado = (id) => `${LOCAL}/arquivo?id=${id}`;

async function chamar(caminho, opcoes) {
  const r = await fetch(LOCAL + caminho, opcoes);
  const j = await r.json().catch(() => ({ ok: false, erro: "resposta inválida" }));
  if (!r.ok || !j.ok) throw new Error(j.erro || "falhou");
  return j;
}

/* O 3x vem do programa local, que é outra origem: o atributo `download`
   de um link não vale entre origens. Por isso o arquivo é lido inteiro e
   entregue ao navegador como se tivesse nascido nesta página. */
async function baixar(item) {
  const r = await fetch(urlDoResultado(item.id));
  if (!r.ok) throw new Error("O arquivo não está mais no programa do 3x.");
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = item.arquivo || item.nome.replace(/\.[^.]+$/, "") + "_3x.mp4";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Cartao({ item, aoBaixar }) {
  const pronto = item.estado === "pronto";
  const erro = item.estado === "erro";
  const pct = Math.round((item.progresso || 0) * 100);
  return (
    <div className={"tx-card" + (pronto ? " ok" : erro ? " erro" : "")}>
      <div className="tx-tela">
        {pronto ? (
          <video src={urlDoResultado(item.id)} crossOrigin="anonymous" controls loop muted playsInline preload="metadata" />
        ) : (
          <video src={item.previa} muted playsInline preload="metadata" />
        )}
        {!pronto && !erro && (
          <div className="tx-veu">
            <div className="tx-pct">
              {item.estado === "convertendo" ? `${pct}%` : item.estado === "enviando" ? "Enviando" : "Na fila"}
            </div>
            <div className="tx-barra">
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>
      <div className="tx-pe">
        <div className="tx-txt">
          <div className="tx-nome" title={item.arquivo || item.nome}>
            {pronto ? item.arquivo : item.nome}
          </div>
          <div className="tx-estado">
            {pronto ? `${item.largura}×${item.altura} · ${mb(item.tamanho)}` : erro ? item.erro : ""}
          </div>
        </div>
        {pronto && (
          <button className="btn primary" type="button" disabled={item.baixando} onClick={() => aoBaixar(item)}>
            {item.baixando ? "Baixando…" : item.baixado ? "Baixar de novo" : "Baixar"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function TresX() {
  const [ligado, setLigado] = useState(null);
  const [itens, setItens] = useState([]);
  const [sobre, setSobre] = useState(false);
  const [aviso, setAviso] = useState("");
  const entrada = useRef(null);
  const seq = useRef(0);
  const previas = useRef(new Set());

  /* O programa pode ser aberto ou fechado com a aba já na tela: a
     pergunta se repete, mais espaçada quando ele já respondeu. */
  useEffect(() => {
    let vivo = true;
    let t;
    async function ver() {
      try {
        await chamar("/status");
        if (!vivo) return;
        setLigado(true);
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

  /* As prévias dos vídeos enviados são endereços que seguram o arquivo na
     memória: soltam quando a lista é limpa e quando a aba fecha. */
  function soltarPrevias() {
    previas.current.forEach((u) => URL.revokeObjectURL(u));
    previas.current.clear();
  }
  useEffect(() => soltarPrevias, []);

  const mudar = (chave, patch) =>
    setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...patch } : i)));

  async function acompanhar(chave, id) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 600));
      let j;
      try {
        j = await chamar(`/trabalho?id=${id}`);
      } catch {
        return mudar(chave, { estado: "erro", erro: "O programa do 3x parou de responder." });
      }
      mudar(chave, {
        estado: j.estado,
        progresso: j.progresso,
        erro: j.erro,
        arquivo: j.arquivo,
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
    const novos = bons.map((a) => {
      const previa = URL.createObjectURL(a);
      previas.current.add(previa);
      return { chave: ++seq.current, nome: a.name, estado: "enviando", progresso: 0, erro: "", previa, arquivoLocal: a };
    });
    if (!novos.length) return;
    setItens((l) => [...l, ...novos.map(({ arquivoLocal, ...i }) => i)]);
    for (const n of novos) {
      try {
        const r = await chamar(`/converter?${new URLSearchParams({ nome: n.nome })}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: n.arquivoLocal,
        });
        mudar(n.chave, { estado: "na fila", id: r.id });
        acompanhar(n.chave, r.id);
      } catch (e) {
        mudar(n.chave, {
          estado: "erro",
          erro: e instanceof TypeError ? "O programa do 3x não respondeu." : e.message,
        });
      }
    }
  }

  async function baixarUm(item) {
    setAviso("");
    mudar(item.chave, { baixando: true });
    try {
      await baixar(item);
      mudar(item.chave, { baixando: false, baixado: true });
    } catch (e) {
      mudar(item.chave, { baixando: false });
      setAviso(e instanceof TypeError ? "O programa do 3x não respondeu." : e.message);
    }
  }

  /* Um depois do outro, com um respiro: vários downloads disparados no
     mesmo instante o navegador pode barrar. */
  async function baixarTodos() {
    for (const i of itens.filter((x) => x.estado === "pronto")) {
      await baixarUm(i);
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  function limpar() {
    soltarPrevias();
    setItens([]);
    setAviso("");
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
      <div
        className={"tx-solta" + (sobre ? " sobre" : "") + (itens.length ? " baixa" : "")}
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
        <>
          <div className="tx-linha">
            <div className="tx-conta">
              {prontos} de {itens.length} prontos
            </div>
            {prontos > 1 && (
              <button className="btn primary" type="button" onClick={baixarTodos}>
                Baixar todos
              </button>
            )}
            {!andando && (
              <button className="btn ghost" type="button" onClick={limpar}>
                Limpar
              </button>
            )}
          </div>
          <div className="tx-grade">
            {itens.map((i) => (
              <Cartao key={i.chave} item={i} aoBaixar={baixarUm} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
