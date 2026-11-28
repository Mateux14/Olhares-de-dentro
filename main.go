// Exposição virtual "Olhares de dentro" — servidor + executável.
// Serve o site (embutido), recebe os visitantes online (WebSocket /ws)
// e, se houver cloudflared.exe ao lado, cria um link público na internet.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
	qrcode "github.com/skip2/go-qrcode"
)


// listas permitidas (iguais às do site): ninguém consegue escrever texto livre
var nomesA = []string{"Girassol", "Pincel", "Aquarela", "Cometa", "Colibri", "Ipê", "Vagalume", "Origami", "Mosaico", "Cavalete", "Lápis", "Tinta", "Estrela", "Lua", "Sol", "Pena", "Cacto", "Arco-íris", "Beija-flor", "Cata-vento"}
var nomesB = []string{"Azul", "Verde", "Lilás", "Turquesa", "Coral", "Violeta", "Feliz", "Gentil", "Veloz", "Brilhante", "Alegre", "Sorridente"}
var frases = []string{"Que obra linda!", "Olha essa aqui!", "Vem ver esta sala!", "Parabéns aos artistas!", "Essa é a minha favorita!", "Uau, que cores!", "Oi, pessoal!", "Tchau, até mais!"}
var nomesOK = map[string]bool{}
var frasesOK = map[string]bool{}
var corOK = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func init() {
	for _, a := range nomesA {
		for _, b := range nomesB {
			nomesOK[a+" "+b] = true
		}
	}
	for _, f := range frases {
		frasesOK[f] = true
	}
}

type Estado struct {
	X     float64 `json:"x"`
	Z     float64 `json:"z"`
	Yaw   float64 `json:"yaw"`
	Nome  string  `json:"nome"`
	Cor   string  `json:"cor"`
	Frase string  `json:"frase,omitempty"`
	Ft    int64   `json:"ft,omitempty"`
}

type Cliente struct {
	id    string
	conn  *websocket.Conn
	envio chan []byte
}

type Hub struct {
	mu       sync.Mutex
	clientes map[*Cliente]bool
	estados  map[string]Estado
	mudou    bool
	seq      int64
}

var hub = &Hub{clientes: map[*Cliente]bool{}, estados: map[string]Estado{}}
var linkPublico atomic.Value
var porta int

const maxPessoas = 300

var upgrader = websocket.Upgrader{ReadBufferSize: 1024, WriteBufferSize: 8192, CheckOrigin: func(r *http.Request) bool { return true }}

func limpa(e Estado) Estado {
	ok := func(v float64) float64 {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return 0
		}
		return math.Max(-500, math.Min(500, v))
	}
	e.X, e.Z, e.Yaw = ok(e.X), ok(e.Z), ok(e.Yaw)
	if !nomesOK[e.Nome] {
		e.Nome = "Visitante"
	}
	if !corOK.MatchString(e.Cor) {
		e.Cor = "#888888"
	}
	if !frasesOK[e.Frase] {
		e.Frase, e.Ft = "", 0
	}
	return e
}

func (h *Hub) ws(w http.ResponseWriter, r *http.Request) {
	h.mu.Lock()
	cheio := len(h.clientes) >= maxPessoas
	h.mu.Unlock()
	if cheio {
		http.Error(w, "cheio", http.StatusServiceUnavailable)
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(2048)
	id := "p" + strconv.FormatInt(atomic.AddInt64(&h.seq, 1), 36) + strconv.FormatInt(time.Now().UnixNano()%1296, 36)
	c := &Cliente{id: id, conn: conn, envio: make(chan []byte, 16)}
	h.mu.Lock()
	h.clientes[c] = true
	h.mu.Unlock()
	oi, _ := json.Marshal(map[string]string{"t": "oi", "id": id})
	c.envio <- oi

	go func() { // escritor
		ping := time.NewTicker(20 * time.Second)
		defer ping.Stop()
		for {
			select {
			case msg, ok := <-c.envio:
				if !ok {
					return
				}
				conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
				if conn.WriteMessage(websocket.TextMessage, msg) != nil {
					conn.Close()
					return
				}
			case <-ping.C:
				conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
				if conn.WriteMessage(websocket.PingMessage, nil) != nil {
					conn.Close()
					return
				}
			}
		}
	}()

	conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	conn.SetPongHandler(func(string) error { conn.SetReadDeadline(time.Now().Add(60 * time.Second)); return nil })
	ultimo := time.Time{}
	for {
		_, dados, err := conn.ReadMessage()
		if err != nil {
			break
		}
		conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		if time.Since(ultimo) < 60*time.Millisecond { // limita a ~15 msgs/s por pessoa
			continue
		}
		ultimo = time.Now()
		var e Estado
		if json.Unmarshal(dados, &e) != nil {
			continue
		}
		h.mu.Lock()
		h.estados[id] = limpa(e)
		h.mudou = true
		h.mu.Unlock()
	}
	h.mu.Lock()
	delete(h.clientes, c)
	delete(h.estados, id)
	h.mudou = true
	h.mu.Unlock()
	close(c.envio)
	conn.Close()
}

func (h *Hub) transmitir() {
	t := time.NewTicker(100 * time.Millisecond)
	ultimoEnvio := time.Now()
	for range t.C {
		h.mu.Lock()
		if !h.mudou && time.Since(ultimoEnvio) < 3*time.Second {
			h.mu.Unlock()
			continue
		}
		h.mudou = false
		ultimoEnvio = time.Now()
		msg, _ := json.Marshal(map[string]any{"t": "todos", "p": h.estados})
		for c := range h.clientes {
			select {
			case c.envio <- msg:
			default: // cliente lento: pula esta rodada
			}
		}
		h.mu.Unlock()
	}
}

func pessoas() int {
	hub.mu.Lock()
	defer hub.mu.Unlock()
	return len(hub.clientes)
}

func ipsLocais() []string {
	var out []string
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() != nil && !ipn.IP.IsLinkLocalUnicast() {
				out = append(out, ipn.IP.String())
			}
		}
	}
	return out
}

func linkAtual() string {
	if v, ok := linkPublico.Load().(string); ok {
		return v
	}
	return ""
}

func abrirNavegador(url string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		exec.Command("open", url).Start()
	default:
		exec.Command("xdg-open", url).Start()
	}
}

func acharCloudflared() string {
	nome := "cloudflared"
	if runtime.GOOS == "windows" {
		nome = "cloudflared.exe"
	}
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), nome)
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	if p, err := exec.LookPath(nome); err == nil {
		return p
	}
	return ""
}

var reLink = regexp.MustCompile(`https://[a-z0-9-]+\.trycloudflare\.com`)

func tunel(cf string) *exec.Cmd {
	cmd := exec.Command(cf, "tunnel", "--no-autoupdate", "--url", fmt.Sprintf("http://localhost:%d", porta))
	saida, err := cmd.StderrPipe()
	if err != nil {
		return nil
	}
	cmd.Stdout = cmd.Stderr
	if err := cmd.Start(); err != nil {
		fmt.Println("  (não consegui iniciar o link online:", err, ")")
		return nil
	}
	go func() {
		sc := bufio.NewScanner(saida)
		for sc.Scan() {
			if m := reLink.FindString(sc.Text()); m != "" && linkAtual() == "" {
				linkPublico.Store(m)
				fmt.Println()
				fmt.Println("  ================================================================")
				fmt.Println("   LINK ONLINE (qualquer pessoa, de qualquer lugar):")
				fmt.Println("   " + m)
				fmt.Println("  ================================================================")
				fmt.Println("   O QR code e o link também aparecem em http://localhost:" + strconv.Itoa(porta) + "/link")
				fmt.Println("   O link funciona enquanto esta janela estiver aberta.")
				fmt.Println()
			}
		}
	}()
	return cmd
}

const paginaLink = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Link da exposição</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f3ee;font-family:system-ui,Segoe UI,Roboto,sans-serif;color:#1c1a17;text-align:center}
.c{max-width:640px;padding:30px}h1{font-family:Georgia,serif;font-weight:500;font-size:38px;margin:0 0 6px}
.l{font-size:22px;font-weight:600;word-break:break-all;background:#fff;border:1px solid #ddd5c9;border-radius:12px;padding:14px;margin:18px 0}
img{width:300px;height:300px;background:#fff;border-radius:12px;padding:10px}.p{color:#6f675e;font-size:15px;line-height:1.5}
.n{display:inline-block;margin-top:10px;background:#1c1a17;color:#fff;border-radius:999px;padding:6px 14px;font-size:14px}
a{color:#a4552d}</style></head><body><div class="c">
<h1>Olhares de dentro</h1><div class="p">Aponte a câmera do celular para o QR code ou abra o link:</div>
<div class="l" id="l">Criando o link online…</div><img id="q" alt="QR code"><br><span class="n" id="n"></span>
<p class="p" id="r"></p><p class="p"><a href="/">Abrir a exposição neste computador</a></p></div>
<script>
async function at(){try{const j=await (await fetch('/api/online',{cache:'no-store'})).json();
const u=j.link||j.rede||location.origin;document.getElementById('l').textContent=j.link?j.link:(j.rede?('Sem internet? Na mesma rede Wi-Fi: '+j.rede):'Criando o link online…');
document.getElementById('q').src='/link/qr.png?u='+encodeURIComponent(u);
document.getElementById('n').textContent=j.pessoas+(j.pessoas==1?' pessoa':' pessoas')+' na exposição agora';
document.getElementById('r').textContent=j.rede?('Na mesma rede Wi-Fi também funciona: '+j.rede):'';}catch(e){}}
at();setInterval(at,3000);</script></body></html>`

func main() {
	log.SetFlags(0)
	semNavegador := len(os.Args) > 1 && os.Args[1] == "--servidor"
	if p := os.Getenv("PORT"); p != "" { // em serviços de hospedagem (Render etc.)
		porta, _ = strconv.Atoi(p)
		semNavegador = true
	}
	if porta == 0 {
		for porta = 8080; porta < 8100; porta++ {
			if l, err := net.Listen("tcp", fmt.Sprintf(":%d", porta)); err == nil {
				l.Close()
				break
			}
		}
	}
	arquivos := http.FileServer(http.FS(arquivosDoSite()))
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", hub.ws)
	mux.HandleFunc("/api/online", func(w http.ResponseWriter, r *http.Request) {
		rede := ""
		if ips := ipsLocais(); len(ips) > 0 {
			rede = fmt.Sprintf("http://%s:%d", ips[0], porta)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]any{"ws": true, "link": linkAtual(), "rede": rede, "pessoas": pessoas()})
	})
	mux.HandleFunc("/link", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(paginaLink))
	})
	mux.HandleFunc("/link/qr.png", func(w http.ResponseWriter, r *http.Request) {
		u := r.URL.Query().Get("u")
		if u == "" || len(u) > 300 || !(strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://")) {
			http.Error(w, "link inválido", 400)
			return
		}
		png, err := qrcode.Encode(u, qrcode.Medium, 512)
		if err != nil {
			http.Error(w, "erro", 500)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Write(png)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/obras/") {
			w.Header().Set("Cache-Control", "public, max-age=86400")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		arquivos.ServeHTTP(w, r)
	})
	go hub.transmitir()
	votacao.iniciar()
	go votacao.transmitir()
	mux.HandleFunc("/api/votos", votacao.apiVotos)
	mux.HandleFunc("/api/votar", votacao.apiVotar)
	mux.HandleFunc("/api/admin", votacao.apiAdmin)

	srv := &http.Server{Addr: fmt.Sprintf(":%d", porta), Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go func() {
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			fmt.Println("Erro ao iniciar o servidor:", err)
			time.Sleep(10 * time.Second)
			os.Exit(1)
		}
	}()

	fmt.Println()
	fmt.Println("  OLHARES DE DENTRO — Exposição virtual 3D")
	fmt.Println("  CEF 12 de Taguatinga")
	fmt.Println()
	fmt.Printf("  Neste computador:   http://localhost:%d\n", porta)
	for _, ip := range ipsLocais() {
		fmt.Printf("  Na mesma rede Wi-Fi: http://%s:%d\n", ip, porta)
	}
	fmt.Println()

	var cf *exec.Cmd
	if c := acharCloudflared(); c != "" && os.Getenv("PORT") == "" {
		fmt.Println("  Criando o link online (precisa de internet)...")
		cf = tunel(c)
	} else if os.Getenv("PORT") == "" {
		fmt.Println("  (Para ter link online, deixe o cloudflared.exe na mesma pasta deste programa.)")
	}
	if os.Getenv("ADMIN_SENHA") == "" && os.Getenv("ADMIN_SENHA_HASH") == "" && os.Getenv("PORT") == "" {
		fmt.Println("  Senha da professora (votação): " + votacao.senha)
	}
	fmt.Println("  Para encerrar, feche esta janela.")

	if !semNavegador {
		time.Sleep(600 * time.Millisecond)
		abrirNavegador(fmt.Sprintf("http://localhost:%d/", porta))
		if cf != nil {
			go func() { // abre a página do link assim que ele existir
				for i := 0; i < 60 && linkAtual() == ""; i++ {
					time.Sleep(time.Second)
				}
				if linkAtual() != "" {
					abrirNavegador(fmt.Sprintf("http://localhost:%d/link", porta))
				}
			}()
		}
	}

	sinal := make(chan os.Signal, 1)
	signal.Notify(sinal, os.Interrupt, syscall.SIGTERM)
	<-sinal
	if cf != nil && cf.Process != nil {
		cf.Process.Kill()
	}
}
