# Olhares de dentro: A arte de ser quem somos

Exposição virtual 3D dos alunos do 8º ano e 9º A–F do **CEF 12 de Taguatinga**
(Professora Solange Bueno). Colaboração: Rafaela Santiago Sardinha (9º B) e Mateus dos Santos Lustosa.

- 214 obras em 15 salas (uma por turma), hall de entrada, busca, visita guiada e apresentação em loop.
- Visitantes online: cada pessoa vira um bonequinho com apelido sorteado e frases prontas.

## Rodar
- **Hospedagem (Render):** o arquivo `render.yaml` já configura tudo (Go, plano grátis).
- **No computador:** `go run -tags web .` e abrir http://localhost:8080
- **Executável Windows (site embutido):** `GOOS=windows go build -o exposicao.exe .`

Feito com Three.js (site) e Go (servidor).
