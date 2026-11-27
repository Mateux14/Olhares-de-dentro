// Prepara as imagens das obras na hora do build (Render):
// baixa as fotos originais da pasta "Exposição 2026" do Google Drive
// e gera site/obras/NNN.jpg (1024 px) e site/obras/grande/NNN.jpg (2560 px).
package main

import (
	"bufio"
	_ "embed"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/draw"
)

//go:embed lista.txt
var lista string

func baixar(id string) ([]byte, error) {
	url := "https://drive.usercontent.google.com/download?id=" + id + "&export=download"
	var ult error
	for t := 0; t < 5; t++ {
		r, err := http.Get(url)
		if err == nil && r.StatusCode == 200 {
			b, err2 := io.ReadAll(r.Body)
			r.Body.Close()
			if err2 == nil && len(b) > 1000 && b[0] == 0xFF && b[1] == 0xD8 {
				return b, nil
			}
			ult = fmt.Errorf("resposta não é JPEG (%d bytes) %v", len(b), err2)
		} else if err == nil {
			ult = fmt.Errorf("status %d %s", r.StatusCode, r.Header.Get("Content-Type"))
			r.Body.Close()
		} else {
			ult = err
		}
		time.Sleep(time.Duration(t+1) * 2 * time.Second)
	}
	return nil, ult
}

func reduzir(src image.Image, lado int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= lado && h <= lado {
		return src
	}
	if w >= h {
		h, w = h*lado/w, lado
	} else {
		w, h = w*lado/h, lado
	}
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Over, nil)
	return dst
}

func salvar(img image.Image, caminho string) error {
	f, err := os.Create(caminho)
	if err != nil {
		return err
	}
	defer f.Close()
	return jpeg.Encode(f, img, &jpeg.Options{Quality: 84})
}

func main() {
	os.MkdirAll("site/obras/grande", 0o755)
	type item struct{ num, id, nome string }
	var itens []item
	sc := bufio.NewScanner(strings.NewReader(lista))
	for sc.Scan() {
		p := strings.Fields(sc.Text())
		if len(p) >= 3 {
			itens = append(itens, item{p[0], p[1], p[2]})
		}
	}
	fila := make(chan item)
	var wg sync.WaitGroup
	var mu sync.Mutex
	falhas := 0
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for it := range fila {
				parede := filepath.Join("site/obras", it.num+".jpg")
				grande := filepath.Join("site/obras/grande", it.num+".jpg")
				if _, e1 := os.Stat(parede); e1 == nil {
					if _, e2 := os.Stat(grande); e2 == nil {
						continue
					}
				}
				b, err := baixar(it.id)
				if err == nil {
					var img image.Image
					img, err = jpeg.Decode(strings.NewReader(string(b)))
					if err == nil {
						err = salvar(reduzir(img, 2560), grande)
					}
					if err == nil {
						err = salvar(reduzir(img, 1024), parede)
					}
				}
				mu.Lock()
				if err != nil {
					falhas++
					fmt.Println("ERRO", it.nome, err)
				} else {
					fmt.Println("ok", it.num, it.nome)
				}
				mu.Unlock()
			}
		}()
	}
	for _, it := range itens {
		fila <- it
	}
	close(fila)
	wg.Wait()
	fmt.Printf("%d obras, %d falhas\n", len(itens), falhas)
	if falhas > 10 {
		os.Exit(1)
	}
}
