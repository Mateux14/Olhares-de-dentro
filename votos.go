// Votação: cada visitante (identificado por um código guardado no navegador)
// escolhe até 3 obras favoritas. A professora abre/encerra/zera com a senha.
// Os votos ficam no Postgres (Render, DATABASE_URL) ou num arquivo votos.json.
package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	_ "github.com/lib/pq"
)

const maxVotos = 3
const maxObra = 1000

type Votacao struct {
	mu       sync.Mutex
	aberta   bool
	votos    map[string]map[int]bool // código do visitante -> obras
	db       *sql.DB
	arquivo  string
	senha    string
	hash     string // resumo da senha (para não deixar a senha visível no GitHub)
	mudou    chan struct{}
	ipJanela map[string][]time.Time
}

var votacao = &Votacao{votos: map[string]map[int]bool{}, mudou: make(chan struct{}, 1), ipJanela: map[string][]time.Time{}}
var reToken = regexp.MustCompile(`^[a-f0-9]{16,64}$`)

func (v *Votacao) iniciar() {
	v.senha = strings.TrimSpace(os.Getenv("ADMIN_SENHA"))
	v.hash = strings.ToLower(strings.TrimSpace(os.Getenv("ADMIN_SENHA_HASH")))
	if v.senha == "" && v.hash == "" {
		v.senha = "olhares2026" // padrão do programa no computador (troque pela variável ADMIN_SENHA)
	}
	if url := os.Getenv("DATABASE_URL"); url != "" {
		if err := v.abrirBanco(url); err != nil {
			fmt.Println("  banco indisponível, usando arquivo:", err)
		}
	}
	if v.db == nil {
		dir := "."
		if exe, err := os.Executable(); err == nil && os.Getenv("PORT") == "" {
			dir = filepath.Dir(exe)
		}
		v.arquivo = filepath.Join(dir, "votos.json")
		v.carregarArquivo()
	}
}

func (v *Votacao) abrirBanco(url string) error {
	tentar := func(u string) (*sql.DB, error) {
		db, err := sql.Open("postgres", u)
		if err != nil {
			return nil, err
		}
		if err = db.Ping(); err != nil {
			db.Close()
			return nil, err
		}
		return db, nil
	}
	db, err := tentar(url)
	if err != nil && !strings.Contains(url, "sslmode") {
		sep := "?"
		if strings.Contains(url, "?") {
			sep = "&"
		}
		db, err = tentar(url + sep + "sslmode=disable")
	}
	if err != nil {
		return err
	}
	for _, q := range []string{
		`CREATE TABLE IF NOT EXISTS votos (token TEXT NOT NULL, obra INT NOT NULL, quando TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (token, obra))`,
		`CREATE TABLE IF NOT EXISTS estado (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)`,
	} {
		if _, err := db.Exec(q); err != nil {
			return err
		}
	}
	rows, err := db.Query(`SELECT token, obra FROM votos`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var t string
		var o int
		if rows.Scan(&t, &o) == nil {
			if v.votos[t] == nil {
				v.votos[t] = map[int]bool{}
			}
			v.votos[t][o] = true
		}
	}
	rows.Close()
	var ab string
	if db.QueryRow(`SELECT valor FROM estado WHERE chave='aberta'`).Scan(&ab) == nil {
		v.aberta = ab == "1"
	}
	v.db = db
	fmt.Println("  votos no banco de dados:", len(v.votos), "visitantes")
	return nil
}

type arquivoVotos struct {
	Aberta bool             `json:"aberta"`
	Votos  map[string][]int `json:"votos"`
}

func (v *Votacao) carregarArquivo() {
	b, err := os.ReadFile(v.arquivo)
	if err != nil {
		return
	}
	var a arquivoVotos
	if json.Unmarshal(b, &a) != nil {
		return
	}
	v.aberta = a.Aberta
	for t, obras := range a.Votos {
		v.votos[t] = map[int]bool{}
		for _, o := range obras {
			v.votos[t][o] = true
		}
	}
}

func (v *Votacao) salvarArquivo() { // chamado com mu travado
	if v.arquivo == "" {
		return
	}
	a := arquivoVotos{Aberta: v.aberta, Votos: map[string][]int{}}
	for t, m := range v.votos {
		for o := range m {
			a.Votos[t] = append(a.Votos[t], o)
		}
	}
	b, _ := json.Marshal(a)
	tmp := v.arquivo + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		os.Rename(tmp, v.arquivo)
	}
}

func (v *Votacao) avisar() {
	select {
	case v.mudou <- struct{}{}:
	default:
	}
}

// ranking: [[obra, votos], ...] em ordem decrescente
func (v *Votacao) ranking() ([][2]int, int) { // chamado com mu travado
	cont := map[int]int{}
	total := 0
	for _, m := range v.votos {
		for o := range m {
			cont[o]++
			total++
		}
	}
	out := make([][2]int, 0, len(cont))
	for o, n := range cont {
		out = append(out, [2]int{o, n})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i][1] != out[j][1] {
			return out[i][1] > out[j][1]
		}
		return out[i][0] < out[j][0]
	})
	if len(out) > 30 {
		out = out[:30]
	}
	return out, total
}

func (v *Votacao) estado(token string) map[string]any { // chamado com mu travado
	top, total := v.ranking()
	meus := []int{}
	for o := range v.votos[token] {
		meus = append(meus, o)
	}
	sort.Ints(meus)
	return map[string]any{"aberta": v.aberta, "top": top, "total": total, "votantes": len(v.votos), "meus": meus, "max": maxVotos}
}

func ipDe(r *http.Request) string {
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		return strings.TrimSpace(strings.Split(f, ",")[0])
	}
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

func (v *Votacao) limiteIP(ip string) bool { // true = passou do limite; mu travado
	agora := time.Now()
	lst := v.ipJanela[ip][:0]
	for _, t := range v.ipJanela[ip] {
		if agora.Sub(t) < time.Minute {
			lst = append(lst, t)
		}
	}
	if len(lst) >= 40 {
		v.ipJanela[ip] = lst
		return true
	}
	v.ipJanela[ip] = append(lst, agora)
	return false
}

func responder(w http.ResponseWriter, status int, dado any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(dado)
}

func (v *Votacao) apiVotos(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("t")
	v.mu.Lock()
	defer v.mu.Unlock()
	responder(w, 200, v.estado(token))
}

func (v *Votacao) apiVotar(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		responder(w, 405, map[string]string{"erro": "método"})
		return
	}
	var req struct {
		T    string `json:"t"`
		Obra int    `json:"obra"`
		Voto bool   `json:"voto"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 512)).Decode(&req) != nil || !reToken.MatchString(req.T) || req.Obra < 1 || req.Obra > maxObra {
		responder(w, 400, map[string]string{"erro": "pedido inválido"})
		return
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.limiteIP(ipDe(r)) {
		responder(w, 429, map[string]string{"erro": "muitos votos seguidos, espere um pouco"})
		return
	}
	if !v.aberta {
		responder(w, 409, map[string]any{"erro": "A votação está fechada.", "estado": v.estado(req.T)})
		return
	}
	m := v.votos[req.T]
	if m == nil {
		m = map[int]bool{}
	}
	if req.Voto && !m[req.Obra] {
		if len(m) >= maxVotos {
			responder(w, 409, map[string]any{"erro": fmt.Sprintf("Você já usou seus %d votos. Tire um voto para votar em outra obra.", maxVotos), "estado": v.estado(req.T)})
			return
		}
		if v.db != nil {
			if _, err := v.db.Exec(`INSERT INTO votos (token, obra) VALUES ($1,$2) ON CONFLICT DO NOTHING`, req.T, req.Obra); err != nil {
				responder(w, 500, map[string]string{"erro": "não consegui salvar o voto"})
				return
			}
		}
		m[req.Obra] = true
	} else if !req.Voto && m[req.Obra] {
		if v.db != nil {
			if _, err := v.db.Exec(`DELETE FROM votos WHERE token=$1 AND obra=$2`, req.T, req.Obra); err != nil {
				responder(w, 500, map[string]string{"erro": "não consegui tirar o voto"})
				return
			}
		}
		delete(m, req.Obra)
	}
	if len(m) == 0 {
		delete(v.votos, req.T)
	} else {
		v.votos[req.T] = m
	}
	v.salvarArquivo()
	v.avisar()
	responder(w, 200, v.estado(req.T))
}

func (v *Votacao) apiAdmin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		responder(w, 405, map[string]string{"erro": "método"})
		return
	}
	var req struct {
		Senha string `json:"senha"`
		Acao  string `json:"acao"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 512)).Decode(&req)
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.limiteIP("admin:" + ipDe(r)) {
		responder(w, 429, map[string]string{"erro": "muitas tentativas, espere um minuto"})
		return
	}
	if !v.senhaCerta(req.Senha) {
		time.Sleep(600 * time.Millisecond)
		responder(w, 403, map[string]string{"erro": "Senha incorreta."})
		return
	}
	switch req.Acao {
	case "abrir", "fechar":
		v.aberta = req.Acao == "abrir"
		if v.db != nil {
			val := "0"
			if v.aberta {
				val = "1"
			}
			v.db.Exec(`INSERT INTO estado (chave, valor) VALUES ('aberta',$1) ON CONFLICT (chave) DO UPDATE SET valor=$1`, val)
		}
	case "zerar":
		v.votos = map[string]map[int]bool{}
		if v.db != nil {
			v.db.Exec(`DELETE FROM votos`)
		}
	case "status":
	default:
		responder(w, 400, map[string]string{"erro": "ação desconhecida"})
		return
	}
	v.salvarArquivo()
	v.avisar()
	responder(w, 200, v.estado(""))
}

// resumoSenha: sha-256 repetido (o mesmo cálculo de ferramentas/resumo_senha.py)
func resumoSenha(senha string) string {
	h := sha256.Sum256([]byte("olhares-de-dentro:" + senha))
	for i := 0; i < 200000; i++ {
		h = sha256.Sum256(h[:])
	}
	return hex.EncodeToString(h[:])
}

// normalizar: ignora maiúsculas, acentos, espaços e aspas (o celular costuma
// colocar maiúscula no início ou trocar "ipe" por "ipê")
var trocaAcentos = strings.NewReplacer("á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a", "é", "e", "è", "e", "ê", "e", "í", "i", "î", "i", "ó", "o", "ô", "o", "õ", "o", "ö", "o", "ú", "u", "ü", "u", "ç", "c",
	"–", "-", "—", "-", "‐", "-", "‑", "-", "−", "-")

func normalizar(s string) string {
	s = trocaAcentos.Replace(strings.ToLower(s))
	var b strings.Builder
	for _, r := range s {
		switch r {
		case ' ', '\t', '\n', '\r', '\u00a0', '"', '\'', '*', '`', '“', '”', '‘', '’':
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

func (v *Votacao) senhaCerta(s string) bool {
	s = normalizar(s)
	if s == "" {
		return false
	}
	if v.hash != "" {
		return subtle.ConstantTimeCompare([]byte(resumoSenha(s)), []byte(v.hash)) == 1
	}
	return subtle.ConstantTimeCompare([]byte(s), []byte(normalizar(v.senha))) == 1
}

// transmite o ranking para todos os visitantes conectados (no máximo 1 vez por segundo)
func (v *Votacao) transmitir() {
	for range v.mudou {
		time.Sleep(time.Second)
		v.mu.Lock()
		top, total := v.ranking()
		msg, _ := json.Marshal(map[string]any{"t": "votos", "aberta": v.aberta, "top": top, "total": total, "votantes": len(v.votos)})
		v.mu.Unlock()
		hub.mu.Lock()
		for c := range hub.clientes {
			select {
			case c.envio <- msg:
			default:
			}
		}
		hub.mu.Unlock()
	}
}
