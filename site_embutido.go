//go:build !web

// Versão executável: o site vai dentro do programa.
package main

import (
	"embed"
	"io/fs"
)

//go:embed all:site
var siteFS embed.FS

func arquivosDoSite() fs.FS {
	sub, _ := fs.Sub(siteFS, "site")
	return sub
}
