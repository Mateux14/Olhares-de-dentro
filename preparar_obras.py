#!/usr/bin/env python3
"""
Prepara as imagens para a galeria 3D.

O que faz:
  1. Lê todas as imagens de uma pasta (inclusive arquivos sem extensão,
     como vêm do Google Drive: "8A1", "9C20"...). Também olha subpastas.
  2. Corrige a rotação e gera DUAS versões de cada obra:
       obras/001.jpg         -> leve, para a parede do museu 3D (1280 px)
       obras/grande/001.jpg  -> nítida, para ver a obra aberta e o loop (2560 px)
  3. Gera o arquivo obras.js.

Nomes no padrão TURMA + NÚMERO (ex.: 8A1, 9C20) viram automaticamente:
  placa "8º ano A · Obra 1" e uma sala do museu para cada turma.

Uso (no terminal, dentro da pasta do site):
  pip install pillow
  python ferramentas/preparar_obras.py "C:/Users/.../Exposição 2026"

Opções:
  --planilha obras.csv   títulos/autores/descrições (colunas arquivo;titulo;autor;descricao)
  --modelo               cria obras_planilha.csv para preencher no Excel e sai
  --parede 1280          tamanho da versão da parede (lado maior, px)
  --grande 2560          tamanho da versão nítida (lado maior, px)
  --qualidade-grande 90  qualidade JPEG da versão nítida
  --sem-turma            não separar por turma (ignora o padrão 8A1)
"""
import argparse, csv, io, json, re, shutil, sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Falta a biblioteca Pillow. Instale com:  pip install pillow")

Image.MAX_IMAGE_PIXELS = None
EXTS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".bmp", ".heic"}
IGNORAR = {".csv", ".txt", ".js", ".html", ".md", ".py", ".zip", ".pdf", ".ini", ".db", ".json"}
SITE = Path(__file__).resolve().parent.parent
PADRAO_TURMA = re.compile(r"^\s*(\d{1,2})\s*[ºo°]?\s*([A-Za-z])\s*[-_ ]?\s*(\d{1,3})\s*$")


def ordem_natural(nome):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", nome)]


def chave(nome):
    p = Path(str(nome).strip())
    stem = p.stem if p.suffix.lower() in EXTS else p.name
    return stem.strip().lower()


def eh_imagem(p):
    if p.suffix.lower() in EXTS:
        return True
    if p.suffix.lower() in IGNORAR or p.name.startswith("."):
        return False
    try:  # arquivo sem extensão (comum ao baixar do Drive)
        with Image.open(p) as im:
            im.verify()
        return True
    except Exception:
        return False


def turma_do_nome(p):
    m = PADRAO_TURMA.match(chave(p.name).upper())
    if not m:
        return None
    ano, letra, num = m.group(1), m.group(2).upper(), int(m.group(3))
    return {"ano": int(ano), "letra": letra, "num": num,
            "sala": f"{ano}º ano {letra}", "turma": f"{ano}{letra}",
            "titulo": f"{ano}º ano {letra} · Obra {num}"}


def ler_planilha(caminho):
    dados = Path(caminho).read_bytes()
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            texto = dados.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    amostra = texto[:4000]
    sep = ";" if amostra.count(";") >= amostra.count(",") else ","
    out = {}
    for l in csv.DictReader(io.StringIO(texto), delimiter=sep):
        l = {(k or "").strip().lower(): (v or "").strip() for k, v in l.items()}
        if not l.get("arquivo"):
            continue
        out[chave(l["arquivo"])] = {
            "titulo": l.get("titulo", l.get("título", "")),
            "autor": l.get("autor", l.get("aluno", l.get("nome", ""))),
            "descricao": l.get("descricao", l.get("descrição", "")),
        }
    return out


def abrir_rgb(origem):
    im = Image.open(origem)
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        fundo = Image.new("RGB", im.size, (255, 255, 255))
        fundo.paste(im, mask=im.split()[-1])
        return fundo
    return im.convert("RGB")


def salvar(im, destino, lado, qualidade):
    c = im.copy()
    c.thumbnail((lado, lado), Image.LANCZOS)
    c.save(destino, "JPEG", quality=qualidade, optimize=True, progressive=True)
    return c.size


def main():
    ap = argparse.ArgumentParser(description="Prepara as imagens da galeria 3D")
    ap.add_argument("pasta")
    ap.add_argument("--planilha")
    ap.add_argument("--modelo", action="store_true")
    ap.add_argument("--parede", type=int, default=1280)
    ap.add_argument("--grande", type=int, default=2560)
    ap.add_argument("--qualidade", type=int, default=85)
    ap.add_argument("--qualidade-grande", type=int, default=90)
    ap.add_argument("--sem-turma", action="store_true")
    a = ap.parse_args()

    pasta = Path(a.pasta)
    if not pasta.is_dir():
        sys.exit(f"Pasta não encontrada: {pasta}")
    candidatos = [p for p in pasta.rglob("*") if p.is_file()]
    imagens = [p for p in candidatos if eh_imagem(p)]
    if not imagens:
        sys.exit("Nenhuma imagem encontrada na pasta.")

    # repetidos (mesmo nome em subpastas diferentes): fica o primeiro
    vistos, unicas = {}, []
    for p in sorted(imagens, key=lambda p: ordem_natural(str(p))):
        k = chave(p.name)
        if k in vistos:
            print(f"  aviso: '{p}' tem o mesmo nome de '{vistos[k]}' — ignorado")
            continue
        vistos[k] = p
        unicas.append(p)
    imagens = unicas

    info = {p: (None if a.sem_turma else turma_do_nome(p)) for p in imagens}
    com_turma = sum(1 for v in info.values() if v)
    usar_turma = com_turma >= len(imagens) * 0.6
    if usar_turma:
        imagens.sort(key=lambda p: (0, info[p]["ano"], info[p]["letra"], info[p]["num"]) if info[p] else (1, ordem_natural(p.name)))
        fora = [p.name for p in imagens if not info[p]]
        print(f"{len(imagens)} imagens · separadas por turma ({len({info[p]['turma'] for p in imagens if info[p]})} turmas)")
        if fora:
            print(f"  aviso: {len(fora)} arquivo(s) fora do padrão TURMA+NÚMERO vão para a sala 'Outras obras': {', '.join(fora[:10])}")
    else:
        imagens.sort(key=lambda p: ordem_natural(p.name))
        print(f"{len(imagens)} imagens encontradas")

    if a.modelo:
        saida = Path.cwd() / "obras_planilha.csv"
        with open(saida, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(["arquivo", "titulo", "autor", "descricao"])
            for p in imagens:
                t = info[p]["titulo"] if (usar_turma and info[p]) else ""
                w.writerow([p.name, t, "", ""])
        print(f"Planilha criada: {saida}")
        return

    planilha = ler_planilha(a.planilha) if a.planilha else {}

    destino = SITE / "obras"
    grande_dir = destino / "grande"
    destino.mkdir(exist_ok=True)
    if grande_dir.exists():
        shutil.rmtree(grande_dir)
    grande_dir.mkdir()
    for velho in destino.glob("*.jpg"):
        if re.fullmatch(r"\d{3,4}\.jpg", velho.name):
            velho.unlink()

    obras = []
    for n, p in enumerate(imagens, 1):
        t = info[p] if usar_turma else None
        item = {"arquivo": "", "titulo": t["titulo"] if t else "", "autor": ""}
        if usar_turma:
            item["sala"] = t["sala"] if t else "Outras obras"
            if t:
                item["turma"] = t["turma"]
        extra = planilha.get(chave(p.name), {})
        for campo in ("titulo", "autor", "descricao"):
            if extra.get(campo):
                item[campo] = extra[campo]
        nome = f"{n:03d}.jpg"
        try:
            im = abrir_rgb(p)
            w, h = salvar(im, destino / nome, a.parede, a.qualidade)
            salvar(im, grande_dir / nome, a.grande, a.qualidade_grande)
            item.update(arquivo=f"obras/{nome}", grande=f"obras/grande/{nome}", largura=w, altura=h)
            print(f"  {nome}  <-  {p.name}  {item.get('sala', '')}")
        except Exception as e:
            print(f"  ERRO ao converter {p.name}: {e}")
        obras.append(item)

    js = ("// Gerado por ferramentas/preparar_obras.py — pode editar títulos e autores aqui.\n"
          "window.OBRAS = [\n" +
          ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in obras) +
          "\n];\n")
    (SITE / "obras.js").write_text(js, encoding="utf-8")
    mb = lambda d: sum(f.stat().st_size for f in d.glob("*.jpg")) / 1e6
    print(f"\nPronto: {len(obras)} obras · parede {mb(destino):.0f} MB · nítidas {mb(grande_dir):.0f} MB")


if __name__ == "__main__":
    main()
