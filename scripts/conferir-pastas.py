#!/usr/bin/env python3
"""Relatório de conferência das pastas do notebook × plataforma (Etapa 5).

Lê as pastinhas "NN - NOME DO FUNCIONÁRIO" com as subpastas 1–8, classifica cada arquivo com as MESMAS regras do
importador (app/admin/importar/importador.tsx), calcula o SHA-256 dos candidatos e compara com os hashes já gravados
na plataforma (documentos.hash_arquivo). Nada é enviado: o resultado é um JSON com uma linha por arquivo.

Uso:
  python3 scripts/conferir-pastas.py "<pasta das pastinhas>" hashes.txt saida.json
  hashes.txt: um hash (ou só os 10 primeiros caracteres) por linha/espaço, obtido com
    select hash_arquivo from treinamento.documentos where hash_arquivo is not null;
Situações: IMPORTADO, FALTA_IMPORTAR (certificado/OS ou exame), NAO_IMPORTADO_PESSOAL (documentos pessoais,
desligados por padrão no importador), DUPLICADO_NA_PASTA e IGNORADO (com o motivo).
"""
import collections, hashlib, json, os, re, sys, unicodedata

RAIZ, HASHES, SAIDA = sys.argv[1], sys.argv[2], sys.argv[3]
ACEITOS = re.compile(r"\.(pdf|jpe?g|png|webp)$", re.I)
MOTIVO = {"2": "modelo para imprimir", "6": "mensais (ponto/holerite)", "7": "atestados (saúde: fora do escopo)", "8": "férias"}


def norm(t):
    t = "".join(c for c in unicodedata.normalize("NFD", t) if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z ]", " ", t.upper())).strip()


def classificar(cat, nome):
    n = norm(re.sub(r"\.[^.]+$", "", nome))
    m = re.match(r"^\s*(\d+)", cat)
    num = m.group(1) if m else None
    if num == "4":
        if "ANUENCIA" in n or re.search(r"AVALIA|\bAV\b|PROVA|\bOS\b|ORDEM DE SERVICO", n):
            return "CERT", "OUTRO"
        return "CERT", "CERTIFICADO_EXTERNO"
    if num == "5":
        return "EXAME", ("ASO" if re.search(r"\bASO\b", n) else "OUTRO")
    if num in ("1", "3"):
        return "PESSOAL", "ADMISSIONAL"
    return None


def sha256(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


prefixos = {x[:10] for x in open(HASHES).read().split() if x.strip()}
linhas, vistos = [], collections.Counter()
for pasta in sorted(os.listdir(RAIZ)):
    if not re.match(r"^\s*\d+\s*-\s*[A-Za-zÀ-ú]", pasta) or pasta.startswith("00"):
        continue
    func = re.sub(r"^\s*\d+\s*-\s*", "", pasta).split(" - ")[0].strip()
    for dp, _, fs in os.walk(os.path.join(RAIZ, pasta)):
        rel = [x for x in os.path.relpath(dp, os.path.join(RAIZ, pasta)).split(os.sep) if x != "."]
        cat = rel[0] if rel else ""
        for f in sorted(fs):
            p = os.path.join(dp, f)
            r = {"funcionario": func, "subpasta": cat, "arquivo": f, "bytes": os.path.getsize(p)}
            c = classificar(cat, f) if ACEITOS.search(f) else None
            if not ACEITOS.search(f):
                r.update(situacao="IGNORADO", motivo="formato (Word/outros: modelos e rascunhos)")
            elif any(re.match(r"^(antigos?|superados?)$", x.strip(), re.I) for x in rel):
                r.update(situacao="IGNORADO", motivo="pasta de versões antigas")
            elif not c:
                r.update(situacao="IGNORADO", motivo=MOTIVO.get((re.match(r"^\s*(\d+)", cat) or [None, "?"])[1], "fora das categorias"))
            else:
                h = sha256(p)
                r.update(grupo=c[0], tipo=c[1], hash=h)
                vistos[(func, h)] += 1
                if vistos[(func, h)] > 1:
                    r["situacao"] = "DUPLICADO_NA_PASTA"
                elif h[:10] in prefixos:
                    r["situacao"] = "IMPORTADO"
                elif c[0] == "PESSOAL":
                    r["situacao"] = "NAO_IMPORTADO_PESSOAL"
                else:
                    r["situacao"] = "FALTA_IMPORTAR"
            linhas.append(r)

json.dump(linhas, open(SAIDA, "w"), ensure_ascii=False, indent=0)
print(len(linhas), "arquivos:", dict(collections.Counter((x["situacao"], x.get("grupo")) for x in linhas)))
achados = {x["hash"][:10] for x in linhas if x["situacao"] == "IMPORTADO"}
print("Na plataforma sem arquivo correspondente nas pastas:", len(prefixos - achados))
