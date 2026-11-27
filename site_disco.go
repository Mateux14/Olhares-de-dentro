//go:build web

// Versão para hospedagem (Render): lê o site da pasta "site" ao lado.
package main

import (
	"io/fs"
	"os"
)

func arquivosDoSite() fs.FS { return os.DirFS("site") }
